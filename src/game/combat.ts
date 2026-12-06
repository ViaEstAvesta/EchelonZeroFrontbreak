import {
  BUILDING_SPECS,
  DAMAGE_MATRIX,
  ECONOMY_TIERS,
  UNIT_SPECS,
} from './catalog';
import { distance } from './mapGen';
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
  TargetDomain,
  TeamId,
  Unit,
  Vec2,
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
}

export function canTargetDomain(domain: TargetDomain, targetArmor: ArmorClass): boolean {
  if (domain === 'both') return true;
  if (domain === 'air') return targetArmor === 'air';
  return targetArmor !== 'air';
}

export function calculateDamage(
  baseDamage: number,
  damageType: DamageType,
  targetArmor: ArmorClass,
  mods: DamageModifiers = {}
): number {
  const typeMult = DAMAGE_MATRIX[damageType][targetArmor] ?? 1;
  let dmg = baseDamage * typeMult;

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
  if (mods.nearDepot && (targetArmor === 'light' || targetArmor === 'heavy')) {
    dmg *= 0.8;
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
  buildings: Building[]
): boolean {
  if (hq.destroyed) return false;
  if (distance(x, y, hq.x, hq.y) <= hq.territoryRadius) return true;
  // Intact bunkers & repair depots extend forward buildable territory slightly
  for (const b of buildings) {
    if (
      !b.isRuin &&
      b.faction === hq.faction &&
      b.hp > 0 &&
      (b.type === 'bunker' || b.type === 'repair_depot')
    ) {
      if (distance(x, y, b.x, b.y) <= 130) return true;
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
  isPointLand: (mx: number, my: number) => boolean
): { ok: boolean; reason?: string } {
  if (!isPointLand(x, y)) {
    return { ok: false, reason: 'Можно строить только на суше острова' };
  }
  if (!isInsideTerritory(x, y, hq, buildings)) {
    return { ok: false, reason: 'Строительство разрешено только внутри своей территории' };
  }
  if (distance(x, y, hq.x, hq.y) < hq.radius + radius + 24) {
    return { ok: false, reason: 'Слишком близко к штабу' };
  }
  for (const b of buildings) {
    if (b.hp > 0 && distance(x, y, b.x, b.y) < b.radius + radius + 10) {
      return { ok: false, reason: 'Место занято другой постройкой' };
    }
  }
  for (const obs of map.obstacles) {
    if (obs.type === 'boulder' || obs.type === 'rock' || obs.type === 'tree') {
      if (distance(x, y, obs.x, obs.y) < obs.radius + radius + 4) {
        return { ok: false, reason: 'Мешает природное препятствие' };
      }
    }
  }
  return { ok: true };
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
    const rank = (c: ArmorClass) => (c === 'heavy' ? 0 : c === 'light' ? 1 : c === 'infantry' ? 2 : 3);
    return rank(sa.armorClass) - rank(sb.armorClass);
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
    // Dispersed (anti-artillery / anti-bomber spread)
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
  if (arcing) return false; // Artillery, mortars, AA missiles and bombs fly over obstacles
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
    if (b && b.hp > 0 && !b.isRuin) {
      const bSpec = BUILDING_SPECS[b.type];
      return { coverBonus: bSpec.coverBonus, rangeBonus: bSpec.rangeBonus };
    }
  }
  // Check nearby sandbags (own active sandbags OR neutral ruined sandbags)
  for (const b of buildings) {
    if (b.hp > 0 && b.type === 'sandbags' && (b.isRuin || b.faction === unit.faction)) {
      if (distance(unit.x, unit.y, b.x, b.y) <= b.radius + 22) {
        return { coverBonus: BUILDING_SPECS.sandbags.coverBonus, rangeBonus: 0 };
      }
    }
  }
  return { coverBonus: 0, rangeBonus: 0 };
}
