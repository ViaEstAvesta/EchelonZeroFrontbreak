import { BUILDING_SPECS, UNIT_SPECS } from './catalog';
import { distance } from './mapGen';
import { Building, FactionId, Projectile, Unit, UnitSpec, Vec2 } from './types';

export interface EwJamField {
  faction: FactionId;
  x: number;
  y: number;
  radius: number;
}

export function collectEwJamFields(units: Unit[]): EwJamField[] {
  const fields: EwJamField[] = [];
  for (const u of units) {
    if (u.hp <= 0 || u.boardedInId) continue;
    const spec = UNIT_SPECS[u.specId];
    if (spec.ewJamRadius && spec.ewJamRadius > 0) {
      fields.push({
        faction: u.faction,
        x: u.x,
        y: u.y,
        radius: spec.ewJamRadius,
      });
    }
  }
  return fields;
}

export function isPositionEwJammed(
  x: number,
  y: number,
  defenderFaction: FactionId,
  ewFields: EwJamField[],
  isHostile: (a: FactionId, b: FactionId) => boolean
): boolean {
  for (const f of ewFields) {
    if (!isHostile(defenderFaction, f.faction)) continue;
    if (distance(x, y, f.x, f.y) <= f.radius) return true;
  }
  return false;
}

/**
 * Returns effective range & reload speed multipliers for SAM/AA/Radar entities under EW jamming.
 */
export function getEwCombatPenalty(jammed: boolean): {
  rangeMult: number;
  reloadMult: number;
  missChance: number;
} {
  if (!jammed) {
    return { rangeMult: 1, reloadMult: 1, missChance: 0 };
  }
  return {
    rangeMult: 0.72,
    reloadMult: 0.62,
    missChance: 0.25,
  };
}

/**
 * Checks whether a transport can board the given passenger unit.
 * - Normal transports accept infantry up to `transportCapacity`.
 * - Dropship (`dropsLightVehicle`) accepts EITHER up to `transportCapacity` infantry OR 1 light vehicle (`car` / `apc` / `veh_light_tank`), never mixed.
 */
export function canUnitBoardTransport(
  passenger: Unit,
  transport: Unit,
  allUnits: Unit[]
): boolean {
  if (passenger.id === transport.id || passenger.hp <= 0 || transport.hp <= 0) return false;
  if (passenger.faction !== transport.faction || passenger.boardedInId || transport.boardedInId) {
    return false;
  }
  const tSpec = UNIT_SPECS[transport.specId];
  const pSpec = UNIT_SPECS[passenger.specId];
  const cap = tSpec.transportCapacity ?? 0;
  if (cap <= 0) return false;

  const existing = transport.passengers
    .map((pid) => allUnits.find((u) => u.id === pid && u.hp > 0))
    .filter((u): u is Unit => Boolean(u));
  const hasVehicle = existing.some((u) => UNIT_SPECS[u.specId].category === 'vehicle');
  if (hasVehicle) return false;

  if (pSpec.category === 'infantry') {
    return existing.length < cap;
  }

  if (
    tSpec.dropsLightVehicle &&
    pSpec.category === 'vehicle' &&
    (pSpec.subType === 'car' || pSpec.subType === 'apc' || pSpec.id === 'veh_light_tank')
  ) {
    return existing.length === 0;
  }

  return false;
}

/**
 * Computes interceptor target priority bonus so `air_interceptor` hunts Strategic Bombers,
 * AWACS, Gunships, EW planes, and Dropships first.
 */
export function scoreAirTargetForSpec(attackerSpec: UnitSpec, candidate: Unit): number {
  let score = 100 - candidate.hp * 0.08;
  if (attackerSpec.priorityAirTargets?.includes(candidate.specId)) {
    score += 180;
  }
  const cSpec = UNIT_SPECS[candidate.specId];
  if (cSpec.category === 'air' && (cSpec.subType === 'support_plane' || cSpec.subType === 'gunship' || cSpec.subType === 'dropship')) {
    score += 75;
  }
  return score;
}

/**
 * Computes steering goal for fixed-wing aircraft so they execute realistic strafing passes
 * (overshoot past target then bank back) or circular AC-130/AWACS/EW orbits instead of hovering motionless.
 */
export function computeAircraftFlightGoal(
  u: Unit,
  spec: UnitSpec,
  combatTargetPos: Vec2 | null,
  effectiveRange: number,
  dt: number,
  mapWidth: number,
  mapHeight: number
): { goal: Vec2; stopDistance: number } | null {
  const mode = spec.airPassMode;
  if (!mode || mode === 'hover') return null;

  const clampPt = (x: number, y: number): Vec2 => ({
    x: Math.max(48, Math.min(mapWidth - 48, x)),
    y: Math.max(48, Math.min(mapHeight - 48, y)),
  });

  if (mode === 'orbit') {
    const anchor = combatTargetPos ?? u.targetPos ?? u.anchorPos ?? { x: u.x, y: u.y };
    const orbitR =
      spec.id === 'air_gunship'
        ? Math.max(105, Math.min(155, effectiveRange * 0.56))
        : 120;
    const angularRate = spec.speed / Math.max(70, orbitR);
    const curAngle =
      u.airOrbitAngle ?? Math.atan2(u.y - anchor.y, u.x - anchor.x);
    const nextAngle = curAngle + angularRate * dt;
    u.airOrbitAngle = nextAngle;
    // Lead slightly ahead along the circle tangent for smooth banking
    const leadAngle = nextAngle + 0.35;
    return {
      goal: clampPt(
        anchor.x + Math.cos(leadAngle) * orbitR,
        anchor.y + Math.sin(leadAngle) * orbitR
      ),
      stopDistance: 4,
    };
  }

  if (mode === 'strafe') {
    if ((u.airPassUntil ?? 0) > 0) {
      u.airPassUntil = Math.max(0, (u.airPassUntil ?? 0) - dt);
      if (u.airPassUntil > 0 && u.airPassAnchor) {
        return {
          goal: clampPt(u.airPassAnchor.x, u.airPassAnchor.y),
          stopDistance: 12,
        };
      }
      u.airPassPhase = 'approach';
      u.airPassAnchor = null;
    }

    if (combatTargetPos) {
      const d = distance(u.x, u.y, combatTargetPos.x, combatTargetPos.y);
      if (d <= Math.max(60, effectiveRange * 0.48)) {
        const passHeading = Math.atan2(combatTargetPos.y - u.y, combatTargetPos.x - u.x);
        const overshootDist = spec.id === 'air_strat_bomber' || spec.id === 'air_interceptor' ? 255 : 210;
        u.airPassPhase = 'overshoot';
        u.airPassUntil = Math.min(1.6, overshootDist / Math.max(80, spec.speed));
        u.airPassAnchor = clampPt(
          combatTargetPos.x + Math.cos(passHeading) * overshootDist,
          combatTargetPos.y + Math.sin(passHeading) * overshootDist
        );
        return {
          goal: u.airPassAnchor,
          stopDistance: 12,
        };
      }
      return {
        goal: clampPt(combatTargetPos.x, combatTargetPos.y),
        stopDistance: 10,
      };
    }
  }

  return null;
}

/**
 * Checks nearby hostile AA missiles approaching an aircraft and pops heat flares with decoy chance.
 */
export function evaluateAircraftFlareDefense(
  aircraft: Unit,
  projectiles: Projectile[],
  isHostile: (a: FactionId, b: FactionId) => boolean
): { popped: boolean; decoyedProjectile: Projectile | null } {
  const spec = UNIT_SPECS[aircraft.specId];
  if (spec.category !== 'air' || (aircraft.flareCooldown ?? 0) > 0) {
    return { popped: false, decoyedProjectile: null };
  }
  const cd = spec.flareCooldown ?? 7.5;
  for (const p of projectiles) {
    if (p.intercepted || p.projectileKind !== 'aa_missile') continue;
    if (!isHostile(aircraft.faction, p.faction)) continue;
    if (p.targetEntityId !== aircraft.id) continue;
    const d = distance(aircraft.x, aircraft.y, p.x, p.y);
    if (d <= 125 && p.progress < 0.88) {
      aircraft.flareCooldown = cd;
      const decoyChance =
        spec.subType === 'plane' || spec.subType === 'gunship' ? 0.34 : 0.22;
      if (Math.random() < decoyChance) {
        p.intercepted = true;
        return { popped: true, decoyedProjectile: p };
      }
      return { popped: true, decoyedProjectile: null };
    }
  }
  return { popped: false, decoyedProjectile: null };
}

export function getAircraftReloadPenaltySummary(
  buildings: Building[],
  ewFields: EwJamField[],
  isHostile: (a: FactionId, b: FactionId) => boolean
): Set<string> {
  const jammedIds = new Set<string>();
  for (const b of buildings) {
    if (b.hp <= 0 || b.isRuin || b.underConstruction) continue;
    const bSpec = BUILDING_SPECS[b.type];
    if (
      b.type === 'sam_turret' ||
      b.type === 'radar_station' ||
      b.type === 'pro_station' ||
      bSpec.targetDomain === 'air'
    ) {
      if (isPositionEwJammed(b.x, b.y, b.faction, ewFields, isHostile)) {
        jammedIds.add(b.id);
      }
    }
  }
  return jammedIds;
}
