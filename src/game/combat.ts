import {
  BUILDING_SPECS,
  DAMAGE_MATRIX,
  ECONOMY_TIERS,
  UNIT_SPECS,
} from './catalog';
import { distance } from './mapGen';
import {
  canPlaceBuildingInTerritory,
  getEffectiveHqTerritoryRadius,
  isPointInContestedTerritory,
} from './territory';
import {
  ArmorClass,
  BattleMode,
  BotConfig,
  Building,
  DamageType,
  EconLevel,
  EconomyState,
  Faction,
  FormationType,
  Headquarter,
  MapData,
  ObserverBattleFormat,
  Obstacle,
  SkyAltitude,
  TargetDomain,
  TeamId,
  Unit,
  UnitSpec,
  Vec2,
  WeaponSpec,
} from './types';

export function areFactionsHostile(
  a: Faction,
  b: Faction,
  battleMode: BattleMode = 'ffa',
  teamMap: Partial<Record<Faction, TeamId>> = {},
  observerFormat: ObserverBattleFormat = 'ffa'
): boolean {
  if (a === b) return false;
  if (battleMode === 'ffa') return true;
  if (battleMode === 'observer' && observerFormat === 'ffa') return true;
  const teamA = teamMap[a] ?? (a === 'player' ? 1 : 2);
  const teamB = teamMap[b] ?? (b === 'player' ? 1 : 2);
  return teamA !== teamB;
}

export function hasAtLeastTwoTeams(
  battleMode: BattleMode,
  botCount: number,
  playerTeam: TeamId,
  botConfigs: BotConfig[],
  observerFormat: ObserverBattleFormat = 'ffa'
): boolean {
  if (battleMode === 'ffa') return true;
  if (battleMode === 'observer') {
    if (botCount < 2) return false;
    if (observerFormat === 'ffa') return true;
    const teams = new Set<TeamId>();
    for (let i = 0; i < botCount; i++) {
      teams.add(botConfigs[i]?.team ?? (i % 2 === 0 ? 2 : 1));
    }
    return teams.size >= 2;
  }
  const teams = new Set<TeamId>();
  teams.add(playerTeam);
  for (let i = 0; i < botCount; i++) {
    teams.add(botConfigs[i]?.team ?? (i % 2 === 0 ? 2 : 1));
  }
  return teams.size >= 2;
}

export function getAliveTeams(
  hqs: Headquarter[],
  _units: Unit[],
  _battleMode: BattleMode,
  teamMap: Partial<Record<Faction, TeamId>>
): TeamId[] {
  const alive = new Set<TeamId>();
  for (const hq of hqs) {
    if (!hq.destroyed) {
      const t = teamMap[hq.faction] ?? hq.team ?? (hq.faction === 'player' ? 1 : 2);
      alive.add(t);
    }
  }
  return Array.from(alive).sort((a, b) => a - b);
}

export interface DamageModifiers {
  inCover?: boolean;
  coverBonus?: number;
  ignoresCover?: boolean;
  attackerOnPlateau?: boolean;
  targetOnPlateau?: boolean;
  nearDepot?: boolean;
  isAirTarget?: boolean;
  targetAltitude?: SkyAltitude;
  altitudeDamageMult?: Partial<Record<SkyAltitude, number>>;
  underConstruction?: boolean;
  hqArmorMult?: number;
  targetIsSignaler?: boolean;
  signalerDamageMult?: number;
  fortificationDamageMult?: number;
}

export function canTargetDomain(
  domain: TargetDomain,
  targetIsAirOrLegacy: boolean | ArmorClass | 'air',
  allowedAltitudes?: SkyAltitude[],
  targetAltitude?: SkyAltitude
): boolean {
  const isAir =
    typeof targetIsAirOrLegacy === 'boolean'
      ? targetIsAirOrLegacy
      : targetIsAirOrLegacy === 'air';

  if (domain === 'ground') return !isAir;

  if (isAir) {
    if (allowedAltitudes && allowedAltitudes.length > 0 && targetAltitude) {
      return allowedAltitudes.includes(targetAltitude);
    }
    return true;
  }

  return domain === 'both';
}

export function getUnitWeapons(spec: UnitSpec): WeaponSpec[] {
  if (spec.weapons && spec.weapons.length > 0) {
    return spec.weapons;
  }
  return [
    {
      id: `${spec.id}_main`,
      name: spec.shortName,
      damage: spec.damage,
      damageType: spec.damageType,
      targetDomain: spec.targetDomain,
      targetAltitudes: spec.targetAltitudes,
      altitudeDamageMult: spec.altitudeDamageMult,
      range: spec.range,
      reloadTime: spec.reloadTime,
      splashRadius: spec.splashRadius,
      arcing: spec.arcing,
      ignoresCover: spec.ignoresCover,
      projectileSpeed: spec.projectileSpeed,
      projectileKind: spec.projectileKind,
      isInterceptableMissile: spec.isInterceptableMissile,
      burstCount: spec.burstCount,
      burstInterval: spec.burstInterval,
      proxyBoosted: spec.proxyBoosted,
    },
  ];
}

export function canUnitTargetSpec(attacker: UnitSpec, target: UnitSpec): boolean {
  const isAir = target.category === 'air';
  const targetAlt = target.skyAltitude;
  for (const w of getUnitWeapons(attacker)) {
    if (canTargetDomain(w.targetDomain, isAir, w.targetAltitudes, targetAlt)) {
      return true;
    }
  }
  return false;
}

export function calculateDamage(
  baseDamage: number,
  damageType: DamageType,
  targetArmor: ArmorClass,
  mods: DamageModifiers = {}
): number {
  const typeMult = DAMAGE_MATRIX[damageType][targetArmor] ?? 1;
  let dmg = baseDamage * typeMult;

  if (mods.isAirTarget) {
    if (damageType === 'aa') {
      dmg *= 1.95;
    }
    if (mods.targetAltitude && mods.altitudeDamageMult?.[mods.targetAltitude] !== undefined) {
      dmg *= mods.altitudeDamageMult[mods.targetAltitude]!;
    }
  }

  // Elevation advantage: shooting downhill gives +18% damage, uphill -12%
  if (mods.attackerOnPlateau && !mods.targetOnPlateau) {
    dmg *= 1.18;
  } else if (!mods.attackerOnPlateau && mods.targetOnPlateau) {
    dmg *= 0.88;
  }

  // Cover & Garrison protection (thermal & siege explosive ignore cover)
  if (!mods.ignoresCover) {
    if (mods.coverBonus && mods.coverBonus > 0) {
      dmg *= 1 - Math.min(0.8, mods.coverBonus);
    } else if (mods.inCover) {
      dmg *= 0.65;
    }
  }

  // Repair depot armor aura for vehicles
  if (mods.nearDepot && !mods.isAirTarget && (targetArmor === 'light' || targetArmor === 'heavy')) {
    dmg *= 0.8;
  }

  // Under-construction vulnerability (+45% damage)
  if (mods.underConstruction) {
    dmg *= 1.45;
  }

  // HQ Citadel armor reduction
  if (mods.hqArmorMult !== undefined) {
    dmg *= mods.hqArmorMult;
  }

  // Saboteur bonus vs signalers & C4 bonus vs fortifications
  if (mods.targetIsSignaler && mods.signalerDamageMult) {
    dmg *= mods.signalerDamageMult;
  }
  if (targetArmor === 'fortification' && mods.fortificationDamageMult) {
    dmg *= mods.fortificationDamageMult;
  }

  return Math.max(1, Math.round(dmg));
}

export function advanceEconomy(econ: EconomyState, dt: number): EconomyState {
  if (econ.gold >= econ.maxGold) {
    return econ;
  }
  const gained = econ.incomePerSec * dt;
  const nextGold = Math.min(econ.maxGold, econ.gold + gained);
  return {
    ...econ,
    gold: nextGold,
    totalEarned: econ.totalEarned + Math.max(0, nextGold - econ.gold),
  };
}

export function upgradeEconomy(econ: EconomyState): { econ: EconomyState; upgraded: boolean } {
  const tier = ECONOMY_TIERS[econ.econLevel];
  if (!tier || tier.upgradeCost === null || econ.gold < tier.upgradeCost) {
    return { econ, upgraded: false };
  }
  const nextLevel = (econ.econLevel + 1) as EconLevel;
  const nextTier = ECONOMY_TIERS[nextLevel];
  return {
    upgraded: true,
    econ: {
      ...econ,
      gold: econ.gold - tier.upgradeCost,
      totalSpent: econ.totalSpent + tier.upgradeCost,
      econLevel: nextLevel,
      maxGold: nextTier.maxGold,
      incomePerSec: nextTier.income,
    },
  };
}

export function isInsideTerritory(
  x: number,
  y: number,
  hq: Headquarter,
  buildings: Building[],
  allHqs?: Headquarter[],
  isHostile?: (a: Faction, b: Faction) => boolean
): boolean {
  if (hq.destroyed) return false;
  if (allHqs && allHqs.length > 1) {
    return isPointInContestedTerritory(
      x,
      y,
      hq.faction,
      allHqs,
      buildings,
      isHostile ?? ((a, b) => a !== b)
    );
  }
  if (distance(x, y, hq.x, hq.y) <= getEffectiveHqTerritoryRadius(hq)) return true;
  for (const b of buildings) {
    if (!b.isRuin && !b.underConstruction && b.faction === hq.faction && b.hp > 0) {
      const bonus = BUILDING_SPECS[b.type]?.territoryRadiusBonus ?? 0;
      if (bonus > 0 && distance(x, y, b.x, b.y) <= bonus) return true;
    }
  }
  return false;
}

export function canPlaceBuilding(
  map: MapData,
  hq: Headquarter,
  buildings: Building[],
  x: number,
  y: number,
  radius: number,
  isPointLand: (mx: number, my: number) => boolean,
  allHqs?: Headquarter[],
  isHostile?: (a: Faction, b: Faction) => boolean,
  buildingType?: Building['type']
): { ok: boolean; reason?: string } {
  return canPlaceBuildingInTerritory(
    map,
    hq,
    allHqs ?? [hq],
    buildings,
    x,
    y,
    radius,
    isPointLand,
    isHostile ?? ((a, b) => a !== b),
    buildingType
  );
}

export function getCurrentFormationBaseAngle(units: Unit[], fallback = 0): number {
  if (units.length === 0) return fallback;
  let sx = 0;
  let sy = 0;
  for (const u of units) {
    sx += Math.cos(u.angle);
    sy += Math.sin(u.angle);
  }
  if (Math.hypot(sx, sy) < 0.01) return fallback;
  return Math.atan2(sy, sx);
}

export function computeFormationPositions(
  target: Vec2,
  facingAngle: number | null,
  units: Unit[],
  formation: FormationType,
  spacing: number,
  currentBaseAngle?: number
): Map<string, Vec2> {
  const result = new Map<string, Vec2>();
  if (units.length === 0) return result;
  if (units.length === 1) {
    result.set(units[0].id, { x: target.x, y: target.y });
    return result;
  }

  if (formation === 'current') {
    const cx = units.reduce((s, u) => s + u.x, 0) / units.length;
    const cy = units.reduce((s, u) => s + u.y, 0) / units.length;
    if (facingAngle === null) {
      for (const u of units) {
        result.set(u.id, {
          x: target.x + (u.x - cx),
          y: target.y + (u.y - cy),
        });
      }
      return result;
    }
    const baseAngle = currentBaseAngle ?? getCurrentFormationBaseAngle(units, facingAngle);
    const delta = facingAngle - baseAngle;
    const cosD = Math.cos(delta);
    const sinD = Math.sin(delta);
    for (const u of units) {
      const rx = u.x - cx;
      const ry = u.y - cy;
      result.set(u.id, {
        x: target.x + rx * cosD - ry * sinD,
        y: target.y + rx * sinD + ry * cosD,
      });
    }
    return result;
  }

  // Sort heavier armored units toward the front for tactical sense
  const ordered = [...units].sort((a, b) => {
    const sa = UNIT_SPECS[a.specId];
    const sb = UNIT_SPECS[b.specId];
    const rank = (c: ArmorClass, isAir: boolean) =>
      isAir ? 3 : c === 'heavy' ? 0 : c === 'light' ? 1 : 2;
    return rank(sa.armorClass, sa.category === 'air') - rank(sb.armorClass, sb.category === 'air');
  });

  const n = ordered.length;
  const resolvedAngle = facingAngle ?? getCurrentFormationBaseAngle(units, 0);
  const fwdX = Math.cos(resolvedAngle);
  const fwdY = Math.sin(resolvedAngle);
  const rightX = -fwdY;
  const rightY = fwdX;
  const gap = Math.max(24, Math.min(72, spacing));

  const placeOffset = (forwardOff: number, rightOff: number): Vec2 => ({
    x: target.x + fwdX * forwardOff + rightX * rightOff,
    y: target.y + fwdY * forwardOff + rightY * rightOff,
  });

  if (formation === 'line') {
    const cols = Math.min(n, Math.max(4, Math.ceil(Math.sqrt(n) * 1.8)));
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / cols);
      const col = i % cols;
      const rowCount = Math.min(cols, n - row * cols);
      const rightOff = (col - (rowCount - 1) / 2) * gap;
      const forwardOff = -row * gap;
      result.set(ordered[i].id, placeOffset(forwardOff, rightOff));
    }
  } else if (formation === 'column') {
    const cols = n > 8 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / cols);
      const col = i % cols;
      const rightOff = cols === 2 ? (col - 0.5) * gap : 0;
      const forwardOff = -row * gap;
      result.set(ordered[i].id, placeOffset(forwardOff, rightOff));
    }
  } else if (formation === 'wedge') {
    let idx = 0;
    let row = 0;
    while (idx < n) {
      const rowSize = row + 1;
      const countInRow = Math.min(rowSize, n - idx);
      for (let c = 0; c < countInRow; c++) {
        const rightOff = (c - (countInRow - 1) / 2) * gap * 1.1;
        const forwardOff = -row * gap * 0.9;
        result.set(ordered[idx].id, placeOffset(forwardOff, rightOff));
        idx++;
      }
      row++;
    }
  } else {
    const spreadGap = gap * 1.65;
    const cols = Math.ceil(Math.sqrt(n));
    const rows = Math.ceil(n / cols);
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const stagger = r % 2 === 0 ? 0 : spreadGap * 0.45;
      const rightOff = (c - (cols - 1) / 2) * spreadGap + stagger;
      const forwardOff = ((rows - 1) / 2 - r) * spreadGap;
      result.set(ordered[i].id, placeOffset(forwardOff, rightOff));
    }
  }

  return result;
}

export function isLineBlockedByObstacle(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  obstacles: Obstacle[],
  arcing: boolean
): boolean {
  if (arcing) return false;
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1) return false;

  for (const obs of obstacles) {
    if (obs.type !== 'boulder') continue;
    const t = Math.max(0, Math.min(1, ((obs.x - ax) * dx + (obs.y - ay) * dy) / lenSq));
    const px = ax + t * dx;
    const py = ay + t * dy;
    const d = Math.hypot(obs.x - px, obs.y - py);
    if (d < obs.radius * 0.85) return true;
  }
  return false;
}

export interface DirectFireBlockOptions {
  shooterBuildingId?: string | null;
  targetBuildingId?: string | null;
  isTargetAir?: boolean;
  isShooterAir?: boolean;
}

/**
 * Checks Line of Fire (`Линия огня`):
 * Direct-fire ground shots are blocked by boulders AND intervening front fortifications/buildings
 * (skipping the shooter's own garrison/adjacent cover and the target building itself).
 * Arcing projectiles (mortars, artillery, rockets, grenades) and aircraft fly over!
 */
export function isDirectFireBlocked(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  obstacles: Obstacle[],
  buildings: Building[],
  arcing: boolean,
  options: DirectFireBlockOptions = {}
): boolean {
  if (arcing || options.isTargetAir || options.isShooterAir) return false;
  if (isLineBlockedByObstacle(ax, ay, bx, by, obstacles, false)) return true;

  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1) return false;

  for (const b of buildings) {
    if (b.hp <= 0 || b.isRuin) continue;
    if (options.targetBuildingId && b.id === options.targetBuildingId) continue;
    if (options.shooterBuildingId && b.id === options.shooterBuildingId) continue;

    // Only solid vertical structures block low-trajectory line of fire
    const bSpec = BUILDING_SPECS[b.type];
    const blocksFire =
      bSpec.blocksVehicles ||
      bSpec.blocksInfantry ||
      b.type === 'bunker' ||
      b.type === 'pillbox' ||
      b.type === 'sam_turret' ||
      b.type === 'at_turret';
    if (!blocksFire) continue;

    // Shooter firing immediately from behind adjacent cover doesn't block own shot
    if (distance(ax, ay, b.x, b.y) <= b.radius + 26) continue;
    // Target standing inside/tightly touching that building
    if (distance(bx, by, b.x, b.y) <= b.radius + 14) continue;

    const t = Math.max(0, Math.min(1, ((b.x - ax) * dx + (b.y - ay) * dy) / lenSq));
    if (t <= 0.02 || t >= 0.98) continue;
    const px = ax + t * dx;
    const py = ay + t * dy;
    const d = Math.hypot(b.x - px, b.y - py);
    if (d < b.radius * 0.85) return true;
  }

  return false;
}

export function destroyFactionOnHqFall(
  losingFaction: Faction,
  units: Unit[],
  buildings: Building[]
): { killedUnitIds: string[]; ruinedBuildingIds: string[] } {
  const killedUnitIds: string[] = [];
  const ruinedBuildingIds: string[] = [];

  for (const u of units) {
    if (u.faction === losingFaction && u.hp > 0) {
      u.hp = 0;
      u.isDying = true;
      u.deathTimer = 0.45;
      u.boardedInId = null;
      u.passengers = [];
      killedUnitIds.push(u.id);
    }
  }
  for (const b of buildings) {
    if (b.faction === losingFaction && b.hp > 0 && !b.isRuin) {
      b.isRuin = true;
      b.ruinFade = b.ruinFade ?? 0;
      b.garrisonIds = [];
      b.reloadTimer = 0;
      ruinedBuildingIds.push(b.id);
    }
  }
  return { killedUnitIds, ruinedBuildingIds };
}

export function getBuildingCoverForUnit(
  unit: Unit,
  buildings: Building[]
): { coverBonus: number; rangeBonus: number } {
  const spec = UNIT_SPECS[unit.specId];
  if (spec.category !== 'infantry') {
    return { coverBonus: 0, rangeBonus: 0 };
  }
  if (unit.boardedInId) {
    const b = buildings.find((item) => item.id === unit.boardedInId);
    if (b && b.hp > 0 && !b.isRuin && !b.underConstruction) {
      const bSpec = BUILDING_SPECS[b.type];
      return { coverBonus: bSpec.coverBonus, rangeBonus: bSpec.rangeBonus };
    }
  }
  return { coverBonus: 0, rangeBonus: 0 };
}
