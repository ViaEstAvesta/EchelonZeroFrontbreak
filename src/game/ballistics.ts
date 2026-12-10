import { UNIT_SPECS } from './catalog';
import { canTargetDomain } from './combat';
import {
  Building,
  Headquarter,
  Obstacle,
  ProjectileKind,
  SkyAltitude,
  TargetDomain,
  Unit,
  UnitSpec,
  WeaponSpec,
} from './types';

export interface BallisticShotInput {
  attackerSpec: UnitSpec;
  attackerX: number;
  attackerY: number;
  attackerVx: number;
  attackerVy: number;
  attackerAngle: number;
  weapon: Pick<
    WeaponSpec,
    'projectileKind' | 'damageType' | 'splashRadius' | 'arcing' | 'projectileSpeed'
  > & { id?: string };
  rawTargetX: number;
  rawTargetY: number;
  targetVx?: number;
  targetVy?: number;
  shotIndex?: number;
  salvoTotal?: number;
  salvoHeading?: number;
  mapWidth: number;
  mapHeight: number;
  rng?: () => number;
}

export interface BallisticShotResult {
  targetX: number;
  targetY: number;
  maxArcHeight?: number;
  isHoming: boolean;
}

/**
 * Only guided self-propelled missiles track moving targets in flight.
 * Bullets, tank/AT shells, mortar/howitzer rounds, unguided rockets, and bombs fly ballistically.
 */
export function isHomingProjectileKind(kind?: ProjectileKind): boolean {
  return (
    kind === 'aa_missile' ||
    kind === 'missile' ||
    kind === 'cruise_missile' ||
    kind === 'tactical_missile' ||
    kind === 'nuke_missile'
  );
}

function clampToMap(x: number, y: number, w: number, h: number): { x: number; y: number } {
  return {
    x: Math.max(16, Math.min(w - 16, x)),
    y: Math.max(16, Math.min(h - 16, y)),
  };
}

export function computeShotBallistics(input: BallisticShotInput): BallisticShotResult {
  const rng = input.rng ?? Math.random;
  const kind = input.weapon.projectileKind;
  const homing = isHomingProjectileKind(kind);

  if (homing) {
    return {
      targetX: input.rawTargetX,
      targetY: input.rawTargetY,
      isHoming: true,
    };
  }

  // 1. Bombers drop sticks linearly along bomber flight vector
  if (kind === 'bomb') {
    const heading = input.salvoHeading ?? input.attackerAngle;
    const total = Math.max(1, input.salvoTotal ?? 1);
    const idx = Math.max(0, Math.min(total - 1, input.shotIndex ?? 0));
    const tNorm = total > 1 ? idx / (total - 1) - 0.5 : 0;
    const stickLen = total >= 5 ? 148 : total >= 3 ? 92 : 42;
    const along = tNorm * stickLen + (rng() - 0.5) * 14;
    const across = (rng() - 0.5) * 18;
    const cos = Math.cos(heading);
    const sin = Math.sin(heading);
    const pt = clampToMap(
      input.rawTargetX + cos * along - sin * across,
      input.rawTargetY + sin * along + cos * across,
      input.mapWidth,
      input.mapHeight
    );
    return {
      targetX: pt.x,
      targetY: pt.y,
      maxArcHeight: 48 + rng() * 10,
      isHoming: false,
    };
  }

  const dx = input.rawTargetX - input.attackerX;
  const dy = input.rawTargetY - input.attackerY;
  const dist = Math.max(12, Math.hypot(dx, dy));

  // 2. TOS-1 «Солнцепёк» — steep skyward arc & broad thermobaric area blanket
  if (input.attackerSpec.id === 'veh_tos') {
    const total = Math.max(1, input.salvoTotal ?? 7);
    const idx = Math.max(0, Math.min(total - 1, input.shotIndex ?? 0));
    const baseTheta = (idx / total) * Math.PI * 2 + (rng() - 0.5) * 0.9;
    const r = (0.28 + Math.sqrt(rng()) * 0.72) * 68;
    const pt = clampToMap(
      input.rawTargetX + Math.cos(baseTheta) * r,
      input.rawTargetY + Math.sin(baseTheta) * r,
      input.mapWidth,
      input.mapHeight
    );
    return {
      targetX: pt.x,
      targetY: pt.y,
      maxArcHeight: 138 + rng() * 24,
      isHoming: false,
    };
  }

  // 3. MLRS — wide circular salvo dispersion across rear area
  if (input.attackerSpec.id === 'veh_mlrs') {
    const total = Math.max(1, input.salvoTotal ?? 6);
    const idx = Math.max(0, Math.min(total - 1, input.shotIndex ?? 0));
    const theta = (idx / total) * Math.PI * 2 + (rng() - 0.5) * 0.85;
    const r = (0.22 + Math.sqrt(rng()) * 0.78) * 58;
    const pt = clampToMap(
      input.rawTargetX + Math.cos(theta) * r,
      input.rawTargetY + Math.sin(theta) * r,
      input.mapWidth,
      input.mapHeight
    );
    return {
      targetX: pt.x,
      targetY: pt.y,
      maxArcHeight: 84 + rng() * 16,
      isHoming: false,
    };
  }

  // 4. Arcing artillery / mortars / grenades
  if (input.weapon.arcing) {
    let scatterR = Math.min(28, Math.max(12, input.weapon.splashRadius * 0.42));
    let maxArcHeight: number | undefined;
    if (input.attackerSpec.id === 'veh_howitzer') {
      scatterR = 25;
      maxArcHeight = 68 + rng() * 10;
    } else if (input.attackerSpec.id === 'veh_spg' || input.weapon.id === 'ac130_howitzer') {
      scatterR = 23;
      maxArcHeight = 56 + rng() * 8;
    } else if (input.attackerSpec.id === 'veh_mortar') {
      scatterR = 21;
      maxArcHeight = 62 + rng() * 8;
    }
    const theta = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * scatterR;
    const pt = clampToMap(
      input.rawTargetX + Math.cos(theta) * r,
      input.rawTargetY + Math.sin(theta) * r,
      input.mapWidth,
      input.mapHeight
    );
    return {
      targetX: pt.x,
      targetY: pt.y,
      maxArcHeight,
      isHoming: false,
    };
  }

  // 5. Direct-fire weapons (bullets, autocannons, tank AP/HE shells, flamethrowers)
  const isMoving = Math.hypot(input.attackerVx, input.attackerVy) > 10;
  let sigmaRad = isMoving ? 0.052 : 0.032;
  if (input.attackerSpec.id === 'inf_sniper') {
    sigmaRad = 0.007;
  } else if (input.attackerSpec.id === 'inf_mg') {
    sigmaRad = 0.125; // Wide suppression cone that catches adjacent infantry
  } else if (input.attackerSpec.category === 'vehicle') {
    sigmaRad = isMoving ? 0.044 : 0.014;
  } else if (input.attackerSpec.category === 'air') {
    sigmaRad = 0.052;
  } else if (kind === 'flame') {
    sigmaRad = 0.068;
  }

  // Subtle lead on moving targets (~38% lead, never perfect homing)
  const leadTime = Math.min(0.16, (dist / Math.max(260, input.weapon.projectileSpeed)) * 0.38);
  const aimedX = input.rawTargetX + (input.targetVx ?? 0) * leadTime;
  const aimedY = input.rawTargetY + (input.targetVy ?? 0) * leadTime;
  const baseAngle = Math.atan2(aimedY - input.attackerY, aimedX - input.attackerX);

  // Triangular distribution clusters around center while letting real stray shots go wide
  const angleSpread = (rng() + rng() - 1) * sigmaRad;
  const finalAngle = baseAngle + angleSpread;

  // Stray off-axis shots overshoot slightly proportional to actual angular deflection
  const distScale =
    input.attackerSpec.id === 'inf_sniper'
      ? 1.0
      : 1.0 + Math.min(0.1, Math.abs(angleSpread) * 1.15) + (rng() - 0.5) * 0.008;
  const shotDist = Math.max(20, dist * distScale);

  const pt = clampToMap(
    input.attackerX + Math.cos(finalAngle) * shotDist,
    input.attackerY + Math.sin(finalAngle) * shotDist,
    input.mapWidth,
    input.mapHeight
  );
  return {
    targetX: pt.x,
    targetY: pt.y,
    isHoming: false,
  };
}

export function pointToSegmentClosest(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): { distSq: number; t: number; x: number; y: number } {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 0.0001) {
    const dx = px - ax;
    const dy = py - ay;
    return { distSq: dx * dx + dy * dy, t: 0, x: ax, y: ay };
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / lenSq));
  const cx = ax + vx * t;
  const cy = ay + vy * t;
  const dx = px - cx;
  const dy = py - cy;
  return { distSq: dx * dx + dy * dy, t, x: cx, y: cy };
}

export function findSegmentBoulderHit(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  obstacles: Obstacle[]
): { x: number; y: number } | null {
  let bestT = 2;
  let hitPt: { x: number; y: number } | null = null;
  for (let i = 0; i < obstacles.length; i++) {
    const obs = obstacles[i];
    if (obs.type !== 'boulder') continue;
    const r = obs.radius * 0.85;
    const res = pointToSegmentClosest(obs.x, obs.y, ax, ay, bx, by);
    if (res.distSq <= r * r && res.t < bestT) {
      bestT = res.t;
      hitPt = { x: res.x, y: res.y };
    }
  }
  return hitPt;
}

export interface DirectSegmentHit {
  kind: 'unit' | 'building' | 'hq';
  unit?: Unit;
  building?: Building;
  hq?: Headquarter;
  hitX: number;
  hitY: number;
  t: number;
}

export function findDirectHitOnSegment(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  attackerFaction: Unit['faction'],
  sourceUnitId: string,
  targetDomain: TargetDomain,
  targetAltitudes: SkyAltitude[] | undefined,
  units: Unit[],
  buildings: Building[],
  hqs: Headquarter[],
  isHostile: (a: Unit['faction'], b: Unit['faction']) => boolean
): DirectSegmentHit | null {
  let best: DirectSegmentHit | null = null;

  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (u.hp <= 0 || u.boardedInId || u.id === sourceUnitId) continue;
    if (!isHostile(attackerFaction, u.faction)) continue;
    const uSpec = UNIT_SPECS[u.specId];
    const isAir = uSpec.category === 'air';
    if (!canTargetDomain(targetDomain, isAir, targetAltitudes, uSpec.skyAltitude)) continue;

    const hitR = uSpec.radius + 3.5;
    const res = pointToSegmentClosest(u.x, u.y, ax, ay, bx, by);
    if (res.distSq <= hitR * hitR && (!best || res.t < best.t)) {
      best = {
        kind: 'unit',
        unit: u,
        hitX: res.x,
        hitY: res.y,
        t: res.t,
      };
    }
  }

  if (targetDomain !== 'air') {
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (b.hp <= 0 || b.id === sourceUnitId) continue;
      if (!b.isRuin && !isHostile(attackerFaction, b.faction)) continue;
      const hitR = b.radius + 3;
      const res = pointToSegmentClosest(b.x, b.y, ax, ay, bx, by);
      if (res.distSq <= hitR * hitR && (!best || res.t < best.t)) {
        best = {
          kind: 'building',
          building: b,
          hitX: res.x,
          hitY: res.y,
          t: res.t,
        };
      }
    }

    for (let i = 0; i < hqs.length; i++) {
      const h = hqs[i];
      if (h.destroyed || !isHostile(attackerFaction, h.faction)) continue;
      const hitR = h.radius + 3;
      const res = pointToSegmentClosest(h.x, h.y, ax, ay, bx, by);
      if (res.distSq <= hitR * hitR && (!best || res.t < best.t)) {
        best = {
          kind: 'hq',
          hq: h,
          hitX: res.x,
          hitY: res.y,
          t: res.t,
        };
      }
    }
  }

  return best;
}
