import { DAMAGE_TYPE_LABELS, UNIT_SPECS } from './catalog';
import {
  canTargetDomain,
  getUnitWeapons,
  isDirectFireBlocked,
  isInsideTerritory,
} from './combat';
import { getHqCombatProfile } from './hqTree';
import { distance } from './mapGen';
import {
  Building,
  FactionId,
  Headquarter,
  Obstacle,
  SkyAltitude,
  Unit,
  UnitSpec,
  WeaponHudReadout,
  WeaponSpec,
} from './types';

export function resolveWeaponRange(
  w: WeaponSpec,
  rangeBonus: number,
  onPlateau?: boolean
): number {
  return w.range * (1 + rangeBonus + (onPlateau ? 0.2 : 0));
}

export function getUnitMaxEffectiveRange(
  spec: UnitSpec,
  rangeBonus: number,
  onPlateau?: boolean
): number {
  const weapons = getUnitWeapons(spec);
  let maxR = spec.range;
  for (const w of weapons) {
    if (w.range > maxR) maxR = w.range;
  }
  return maxR * (1 + rangeBonus + (onPlateau ? 0.2 : 0));
}

export function syncUnitWeaponTimers(u: Unit, spec: UnitSpec): number[] {
  const weapons = getUnitWeapons(spec);
  if (!u.weaponReloadTimers || u.weaponReloadTimers.length !== weapons.length) {
    u.weaponReloadTimers = weapons.map((_, idx) => (idx === 0 ? Math.max(0, u.reloadTimer) : 0));
  }
  return u.weaponReloadTimers;
}

export function decayUnitTimers(u: Unit, spec: UnitSpec, dt: number, reloadRateMult = 1) {
  const stepReload = dt * reloadRateMult;
  if (u.reloadTimer > 0) u.reloadTimer = Math.max(0, u.reloadTimer - stepReload);
  const timers = syncUnitWeaponTimers(u, spec);
  for (let i = 0; i < timers.length; i++) {
    if (timers[i] > 0) timers[i] = Math.max(0, timers[i] - stepReload);
  }
  if (timers.length > 0) {
    u.reloadTimer = timers[0];
  }
  if ((u.proxyCooldown ?? 0) > 0) {
    u.proxyCooldown = Math.max(0, (u.proxyCooldown ?? 0) - dt);
  }
  if ((u.stealthRevealedTimer ?? 0) > 0) {
    u.stealthRevealedTimer = Math.max(0, (u.stealthRevealedTimer ?? 0) - dt);
  }
  if ((u.flareCooldown ?? 0) > 0) {
    u.flareCooldown = Math.max(0, (u.flareCooldown ?? 0) - dt);
  }
  if ((u.recoil ?? 0) > 0) {
    u.recoil = Math.max(0, (u.recoil ?? 0) - dt * 5.2);
  }
}

export function pickReadyWeaponForTarget(
  u: Unit,
  spec: UnitSpec,
  targetX: number,
  targetY: number,
  targetRadius: number,
  targetIsAir: boolean,
  targetAltitude: SkyAltitude | undefined,
  rangeBonus: number,
  obstacles: Obstacle[],
  buildings: Building[],
  targetBuildingId?: string | null
): { weaponIndex: number; weapon: WeaponSpec } | null {
  const weapons = getUnitWeapons(spec);
  const timers = syncUnitWeaponTimers(u, spec);
  const dist = Math.max(0, distance(u.x, u.y, targetX, targetY) - targetRadius);
  const isShooterAir = spec.category === 'air';

  for (let i = 0; i < weapons.length; i++) {
    if ((timers[i] ?? 0) > 0) continue;
    const w = weapons[i];
    if (!canTargetDomain(w.targetDomain, targetIsAir, w.targetAltitudes, targetAltitude)) {
      continue;
    }
    const effRange = resolveWeaponRange(w, rangeBonus, u.onPlateau);
    if (dist > effRange) continue;
    if (
      isDirectFireBlocked(u.x, u.y, targetX, targetY, obstacles, buildings, w.arcing, {
        shooterBuildingId: u.boardedInId,
        targetBuildingId,
        isTargetAir: targetIsAir,
        isShooterAir,
      })
    ) {
      continue;
    }
    return { weaponIndex: i, weapon: w };
  }
  return null;
}

export function buildWeaponHudReadouts(u: Unit, spec: UnitSpec): WeaponHudReadout[] {
  const weapons = getUnitWeapons(spec);
  const timers = syncUnitWeaponTimers(u, spec);
  return weapons.map((w, idx) => ({
    id: w.id,
    name: w.name,
    damage: w.damage,
    damageTypeLabel: DAMAGE_TYPE_LABELS[w.damageType],
    range: w.range,
    reloadTime: w.reloadTime,
    cooldownLeft: Math.max(0, Number((timers[idx] ?? 0).toFixed(1))),
    targetDomain: w.targetDomain,
  }));
}

export function computeBuildingConstructionSpeedMult(
  b: Building,
  buildings: Building[],
  hqs: Headquarter[],
  units: Unit[],
  isHostile: (a: FactionId, c: FactionId) => boolean
): number {
  let mult = 1.0;
  const ownerHq = hqs.find((h) => h.faction === b.faction && !h.destroyed);
  if (
    ownerHq &&
    ownerHq.hqFinal === 'command_industry' &&
    isInsideTerritory(b.x, b.y, ownerHq, buildings, hqs, isHostile)
  ) {
    mult *= getHqCombatProfile(ownerHq).buildSpeedMult;
  }

  for (const u of units) {
    if (u.hp <= 0 || u.boardedInId || u.faction !== b.faction) continue;
    const uSpec = UNIT_SPECS[u.specId];
    if (!uSpec.canRepair) continue;
    const r = (uSpec.repairAuraRadius ?? 88) + b.radius;
    if (distance(u.x, u.y, b.x, b.y) <= r) {
      mult += 0.55;
    }
  }
  return mult;
}

export function computeReloadAuraMap(units: Unit[]): Map<string, number> {
  const boosts = new Map<string, number>();
  const providers: { faction: FactionId; x: number; y: number; r: number; boost: number }[] = [];
  for (const u of units) {
    if (u.hp <= 0 || u.boardedInId) continue;
    const spec = UNIT_SPECS[u.specId];
    if (spec.reloadAuraRadius && spec.reloadAuraBoost && spec.reloadAuraBoost > 1) {
      providers.push({
        faction: u.faction,
        x: u.x,
        y: u.y,
        r: spec.reloadAuraRadius,
        boost: spec.reloadAuraBoost,
      });
    }
  }
  if (providers.length === 0) return boosts;

  for (const u of units) {
    if (u.hp <= 0 || u.boardedInId) continue;
    let best = 1;
    for (const p of providers) {
      if (p.faction !== u.faction) continue;
      if (distance(u.x, u.y, p.x, p.y) <= p.r && p.boost > best) {
        best = p.boost;
      }
    }
    if (best > 1) boosts.set(u.id, best);
  }
  return boosts;
}

export function tickSupportAuras(
  units: Unit[],
  buildings: Building[],
  hqs: Headquarter[],
  dt: number,
  onHealEffect?: (x: number, y: number, color: string) => void
) {
  for (const provider of units) {
    if (provider.hp <= 0 || provider.boardedInId) continue;
    const spec = UNIT_SPECS[provider.specId];

    // 1. Medic infantry heal aura
    if (spec.healAuraRadius && spec.healRate) {
      for (const ally of units) {
        if (ally === provider || ally.hp <= 0 || ally.boardedInId || ally.hp >= ally.maxHp) {
          continue;
        }
        if (ally.faction !== provider.faction) continue;
        if (UNIT_SPECS[ally.specId].category !== 'infantry') continue;
        if (distance(provider.x, provider.y, ally.x, ally.y) <= spec.healAuraRadius) {
          ally.hp = Math.min(ally.maxHp, ally.hp + spec.healRate * dt);
          if (onHealEffect && Math.random() < 0.08) {
            onHealEffect(ally.x, ally.y, '#22C55E');
          }
        }
      }
    }

    // 2. Engineer passive vehicle/building/HQ repair aura
    if (spec.repairAuraRadius && spec.repairAuraRate) {
      for (const ally of units) {
        if (ally === provider || ally.hp <= 0 || ally.boardedInId || ally.hp >= ally.maxHp) {
          continue;
        }
        if (ally.faction !== provider.faction) continue;
        if (UNIT_SPECS[ally.specId].category !== 'vehicle') continue;
        if (distance(provider.x, provider.y, ally.x, ally.y) <= spec.repairAuraRadius) {
          ally.hp = Math.min(ally.maxHp, ally.hp + spec.repairAuraRate * dt);
          if (onHealEffect && Math.random() < 0.08) {
            onHealEffect(ally.x, ally.y, '#10B981');
          }
        }
      }
      for (const b of buildings) {
        if (b.isRuin || b.underConstruction || b.hp <= 0 || b.hp >= b.maxHp) continue;
        if (b.faction !== provider.faction) continue;
        if (distance(provider.x, provider.y, b.x, b.y) <= spec.repairAuraRadius + b.radius) {
          b.hp = Math.min(b.maxHp, b.hp + spec.repairAuraRate * dt);
          if (onHealEffect && Math.random() < 0.08) {
            onHealEffect(b.x, b.y, '#10B981');
          }
        }
      }
      const hq = hqs.find((h) => h.faction === provider.faction && !h.destroyed);
      if (hq && hq.hp < hq.maxHp && distance(provider.x, provider.y, hq.x, hq.y) <= spec.repairAuraRadius + hq.radius) {
        hq.hp = Math.min(hq.maxHp, hq.hp + spec.repairAuraRate * dt);
        if (onHealEffect && Math.random() < 0.08) {
          onHealEffect(hq.x, hq.y, '#10B981');
        }
      }
    }
  }
}
