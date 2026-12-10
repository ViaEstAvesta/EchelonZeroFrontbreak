import { BUILDING_SPECS } from './catalog';
import { calculateDamage } from './combat';
import { getHqCombatProfile, HQ_FINAL_SPECS } from './hqTree';
import { distance } from './mapGen';
import { isPointInsideFriendlyProxyZone } from './proxy';
import {
  Building,
  BuildingType,
  FactionId,
  Headquarter,
  PendingNukeLaunch,
  Projectile,
  ProxyZone,
  Unit,
  Vec2,
} from './types';

export function countFactionBuildings(
  buildings: Building[],
  faction: FactionId,
  type?: BuildingType
): number {
  let count = 0;
  for (const b of buildings) {
    if (b.hp <= 0 || b.isRuin) continue;
    if (b.faction !== faction) continue;
    if (type && b.type !== type) continue;
    count++;
  }
  return count;
}

export function getFactionBuildingCounts(
  buildings: Building[],
  faction: FactionId
): Partial<Record<BuildingType, number>> {
  const counts: Partial<Record<BuildingType, number>> = {};
  for (const b of buildings) {
    if (b.hp <= 0 || b.isRuin || b.faction !== faction) continue;
    counts[b.type] = (counts[b.type] ?? 0) + 1;
  }
  return counts;
}

export function canBuildUnderFactionLimit(
  buildings: Building[],
  faction: FactionId,
  type: BuildingType
): { ok: boolean; current: number; max: number | null } {
  const spec = BUILDING_SPECS[type];
  const max = spec.maxPerFaction ?? null;
  const current = countFactionBuildings(buildings, faction, type);
  if (max !== null && current >= max) {
    return { ok: false, current, max };
  }
  return { ok: true, current, max };
}

export function computeFactionExtractorIncome(
  buildings: Building[],
  faction: FactionId
): number {
  let bonus = 0;
  for (const b of buildings) {
    if (b.hp <= 0 || b.isRuin || b.underConstruction) continue;
    if (b.faction !== faction) continue;
    const spec = BUILDING_SPECS[b.type];
    if (spec.incomeBonus && spec.incomeBonus > 0) {
      bonus += spec.incomeBonus;
    }
  }
  return bonus;
}

export function isPointBoostedByFriendlyRadar(
  x: number,
  y: number,
  faction: FactionId,
  buildings: Building[],
  isFriendly: (a: FactionId, b: FactionId) => boolean,
  jammedBuildingIds?: Set<string>
): boolean {
  for (const b of buildings) {
    if (b.hp <= 0 || b.isRuin || b.underConstruction) continue;
    if (b.type !== 'radar_station' || !isFriendly(faction, b.faction)) continue;
    if (jammedBuildingIds?.has(b.id)) continue;
    const r = BUILDING_SPECS.radar_station.radarRadiusBoost ?? 300;
    if (distance(x, y, b.x, b.y) <= r) return true;
  }
  return false;
}

export function resolveExtractorExplosion(
  destroyedBuilding: Building,
  units: Unit[],
  buildings: Building[],
  hqs: Headquarter[]
): {
  triggered: boolean;
  radius: number;
  damagedUnitIds: string[];
  damagedBuildingIds: string[];
  chainDestroyedBuildings: Building[];
  damagedHqIds: string[];
} {
  const spec = BUILDING_SPECS[destroyedBuilding.type];
  const radius = spec.explosionRadius ?? 0;
  const baseDamage = spec.explosionDamage ?? 0;
  if (destroyedBuilding.underConstruction || destroyedBuilding.isRuin || radius <= 0 || baseDamage <= 0) {
    return {
      triggered: false,
      radius: 0,
      damagedUnitIds: [],
      damagedBuildingIds: [],
      chainDestroyedBuildings: [],
      damagedHqIds: [],
    };
  }

  const damagedUnitIds: string[] = [];
  const damagedBuildingIds: string[] = [];
  const chainDestroyedBuildings: Building[] = [];
  const damagedHqIds: string[] = [];

  // Damages ALL units near the extractor (including friendlies!)
  for (const u of units) {
    if (u.hp <= 0 || u.boardedInId) continue;
    const d = distance(destroyedBuilding.x, destroyedBuilding.y, u.x, u.y);
    if (d <= radius) {
      const falloff = 1 - (d / radius) * 0.52;
      u.hp -= baseDamage * falloff;
      u.hitFlash = 0.14;
      damagedUnitIds.push(u.id);
    }
  }

  // Damages ALL buildings near the extractor (including friendlies -> chain detonations!)
  for (const b of buildings) {
    if (b.id === destroyedBuilding.id || b.hp <= 0) continue;
    const d = distance(destroyedBuilding.x, destroyedBuilding.y, b.x, b.y) - b.radius;
    if (d <= radius) {
      const falloff = 1 - Math.max(0, d / radius) * 0.45;
      const dmg = calculateDamage(
        baseDamage * 0.9 * falloff,
        'explosive',
        BUILDING_SPECS[b.type].armorClass,
        { ignoresCover: true, underConstruction: b.underConstruction }
      );
      b.hp -= dmg;
      b.hitFlash = 0.14;
      damagedBuildingIds.push(b.id);
      if (b.hp <= 0) {
        chainDestroyedBuildings.push(b);
      }
    }
  }

  for (const hq of hqs) {
    if (hq.destroyed) continue;
    const d = distance(destroyedBuilding.x, destroyedBuilding.y, hq.x, hq.y) - hq.radius;
    if (d <= radius) {
      const falloff = 1 - Math.max(0, d / radius) * 0.45;
      const dmg = calculateDamage(
        baseDamage * 0.75 * falloff,
        'explosive',
        'fortification',
        { ignoresCover: true, hqArmorMult: getHqCombatProfile(hq).armorDamageMult }
      );
      hq.hp = Math.max(0, hq.hp - dmg);
      hq.hitFlash = 0.14;
      damagedHqIds.push(hq.id);
    }
  }

  return {
    triggered: true,
    radius,
    damagedUnitIds,
    damagedBuildingIds,
    chainDestroyedBuildings,
    damagedHqIds,
  };
}

export function stepProStations(
  buildings: Building[],
  projectiles: Projectile[],
  dt: number,
  isHostile: (a: FactionId, b: FactionId) => boolean,
  jammedBuildingIds?: Set<string>
): { intercepted: Projectile; station: Building }[] {
  const intercepts: { intercepted: Projectile; station: Building }[] = [];
  for (const b of buildings) {
    if (b.hp <= 0 || b.isRuin || b.underConstruction) continue;
    if (b.type !== 'pro_station') continue;
    const spec = BUILDING_SPECS.pro_station;
    const jammed = jammedBuildingIds?.has(b.id) ?? false;
    const cdRate = jammed ? 0.62 : 1;
    if ((b.proCooldown ?? 0) > 0) {
      b.proCooldown = Math.max(0, (b.proCooldown ?? 0) - dt * cdRate);
    }
    if ((b.proCooldown ?? 0) > 0) continue;

    const proR = (spec.proRadius ?? 230) * (jammed ? 0.72 : 1);
    for (const p of projectiles) {
      if (p.intercepted || !p.isInterceptableMissile) continue;
      if (p.isNuke) continue; // Tactical nuke impact is defended by hunting the guiding Signaler before impact
      if (!isHostile(b.faction, p.faction)) continue;
      if (distance(b.x, b.y, p.x, p.y) <= proR) {
        p.intercepted = true;
        b.proCooldown = spec.proCooldown ?? 3.2;
        intercepts.push({ intercepted: p, station: b });
        break;
      }
    }
  }
  return intercepts;
}

export function canSiloFireAt(
  silo: Building,
  targetPos: Vec2,
  proxyZones: ProxyZone[],
  isFriendly: (a: FactionId, b: FactionId) => boolean,
  goldAvailable: number
): { ok: boolean; reason?: string; inProxy: boolean; matchingProxy: ProxyZone | null } {
  if (silo.hp <= 0 || silo.isRuin || silo.underConstruction) {
    return { ok: false, reason: 'Шахта ещё строится', inProxy: false, matchingProxy: null };
  }
  const spec = BUILDING_SPECS[silo.type];
  const cost = spec.launchCost ?? 0;
  if ((silo.siloCooldown ?? 0) > 0) {
    return {
      ok: false,
      reason: `Перезарядка шахты (${Math.ceil(silo.siloCooldown ?? 0)}с)`,
      inProxy: false,
      matchingProxy: null,
    };
  }
  if (goldAvailable < cost) {
    return {
      ok: false,
      reason: `Нужно ${cost} з для пуска`,
      inProxy: false,
      matchingProxy: null,
    };
  }

  let matchingProxy: ProxyZone | null = null;
  for (const z of proxyZones) {
    if (z.ttl <= 0 || !isFriendly(silo.faction, z.faction)) continue;
    if (distance(targetPos.x, targetPos.y, z.x, z.y) <= z.radius) {
      matchingProxy = z;
      break;
    }
  }
  const inProxy = Boolean(matchingProxy);

  if (silo.type === 'nuke_silo') {
    if (!inProxy) {
      return {
        ok: false,
        reason: 'ТЯО наводится СТРОГО в активную Прокси-зону!',
        inProxy: false,
        matchingProxy: null,
      };
    }
    return { ok: true, inProxy: true, matchingProxy };
  }

  if (silo.type === 'missile_silo') {
    const d = distance(silo.x, silo.y, targetPos.x, targetPos.y);
    const maxDirectRange = spec.attackRange || 900;
    if (!inProxy && d > maxDirectRange) {
      return {
        ok: false,
        reason: 'Цель вне дальности шахты (вне Прокси радиус ограничен)',
        inProxy: false,
        matchingProxy: null,
      };
    }
    return { ok: true, inProxy, matchingProxy };
  }

  return { ok: false, reason: 'Объект не является ракетной шахтой', inProxy: false, matchingProxy: null };
}

export function verifyNukeGuidanceLink(
  lock: PendingNukeLaunch,
  proxyZones: ProxyZone[],
  units: Unit[],
  hqs: Headquarter[],
  isFriendly: (a: FactionId, b: FactionId) => boolean
): boolean {
  // 1. Check original guiding unit if lock came from a Signaler unit
  if (lock.sourceUnitId) {
    const guide = units.find(
      (u) => u.id === lock.sourceUnitId && u.hp > 0 && !u.boardedInId
    );
    if (!guide) {
      // Allow handoff ONLY if another active friendly proxy zone currently covers the lock point
      return isPointInsideFriendlyProxyZone(
        { x: lock.x, y: lock.y },
        lock.faction,
        proxyZones,
        isFriendly
      );
    }
  }

  // 2. Check active friendly proxy zone still covers target
  const covered = isPointInsideFriendlyProxyZone(
    { x: lock.x, y: lock.y },
    lock.faction,
    proxyZones,
    isFriendly
  );
  if (!covered) return false;

  // 3. Check faction HQ / silo is still standing
  const hqAlive = hqs.some((h) => h.faction === lock.faction && !h.destroyed);
  return hqAlive;
}

export function stepPendingNukeLaunches(
  pending: PendingNukeLaunch[],
  dt: number,
  proxyZones: ProxyZone[],
  units: Unit[],
  hqs: Headquarter[],
  buildings: Building[],
  isFriendly: (a: FactionId, b: FactionId) => boolean
): {
  remaining: PendingNukeLaunch[];
  readyToDetonate: PendingNukeLaunch[];
  newlyAborted: PendingNukeLaunch[];
} {
  const remaining: PendingNukeLaunch[] = [];
  const readyToDetonate: PendingNukeLaunch[] = [];
  const newlyAborted: PendingNukeLaunch[] = [];

  for (const lock of pending) {
    if (lock.aborted) {
      lock.abortedTimer = (lock.abortedTimer ?? 1.2) - dt;
      if ((lock.abortedTimer ?? 0) > 0) {
        remaining.push(lock);
      }
      continue;
    }

    const silo = buildings.find((b) => b.id === lock.siloId && b.hp > 0 && !b.isRuin);
    const linkOk =
      Boolean(silo) &&
      verifyNukeGuidanceLink(lock, proxyZones, units, hqs, isFriendly);
    if (!linkOk) {
      lock.aborted = true;
      lock.abortedTimer = 1.4;
      newlyAborted.push(lock);
      remaining.push(lock);
      continue;
    }

    lock.timer -= dt;
    if (lock.timer <= 0) {
      readyToDetonate.push(lock);
    } else {
      remaining.push(lock);
    }
  }

  return { remaining, readyToDetonate, newlyAborted };
}

export function resolveNuclearBlast(
  x: number,
  y: number,
  attackerFaction: FactionId,
  radius: number,
  maxDamage: number,
  units: Unit[],
  buildings: Building[],
  hqs: Headquarter[],
  isHostile: (a: FactionId, b: FactionId) => boolean
): {
  killedUnits: Unit[];
  destroyedBuildings: Building[];
  damagedHqs: Headquarter[];
  totalDamageDealt: number;
} {
  const killedUnits: Unit[] = [];
  const destroyedBuildings: Building[] = [];
  const damagedHqs: Headquarter[] = [];
  let totalDamageDealt = 0;

  for (const u of units) {
    if (u.hp <= 0 || u.boardedInId) continue;
    const d = distance(x, y, u.x, u.y);
    if (d <= radius) {
      const falloff = 1 - (d / radius) * 0.48;
      // Nuke damages enemies heavily and also devastates units caught at ground zero
      const dmg = maxDamage * falloff;
      const dealt = Math.min(u.hp, dmg);
      u.hp -= dmg;
      u.hitFlash = 0.2;
      if (isHostile(attackerFaction, u.faction)) {
        totalDamageDealt += dealt;
      }
      if (u.hp <= 0) {
        killedUnits.push(u);
      }
    }
  }

  for (const b of buildings) {
    if (b.hp <= 0) continue;
    const d = distance(x, y, b.x, b.y) - b.radius;
    if (d <= radius) {
      const falloff = 1 - Math.max(0, d / radius) * 0.45;
      const dmg = calculateDamage(
        maxDamage * 0.95 * falloff,
        'thermal',
        BUILDING_SPECS[b.type].armorClass,
        { ignoresCover: true, underConstruction: b.underConstruction }
      );
      const dealt = Math.min(b.hp, dmg);
      b.hp -= dmg;
      b.hitFlash = 0.2;
      if (!b.isRuin && isHostile(attackerFaction, b.faction)) {
        totalDamageDealt += dealt;
      }
      if (b.hp <= 0) {
        destroyedBuildings.push(b);
      }
    }
  }

  for (const hq of hqs) {
    if (hq.destroyed || !isHostile(attackerFaction, hq.faction)) continue;
    const d = distance(x, y, hq.x, hq.y) - hq.radius;
    if (d <= radius) {
      const falloff = 1 - Math.max(0, d / radius) * 0.5;
      const dmg = calculateDamage(
        maxDamage * 0.72 * falloff,
        'explosive',
        'fortification',
        { ignoresCover: true, hqArmorMult: getHqCombatProfile(hq).armorDamageMult }
      );
      totalDamageDealt += Math.min(hq.hp, dmg);
      hq.hp = Math.max(0, hq.hp - dmg);
      hq.hitFlash = 0.22;
      damagedHqs.push(hq);
    }
  }

  void HQ_FINAL_SPECS;
  return { killedUnits, destroyedBuildings, damagedHqs, totalDamageDealt };
}
