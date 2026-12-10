import { UNIT_SPECS } from './catalog';
import { canTargetDomain } from './combat';
import { distance } from './mapGen';
import { ArmorClass, CombatStance, SkyAltitude, Unit, Vec2 } from './types';

export const MAX_PATROL_WAYPOINTS = 48;
export const CLUSTER_ALERT_HOP_RADIUS = 145;
export const CLUSTER_ALERT_MAX_DIST = 390;

export const COMBAT_STANCE_LABELS: Record<CombatStance, string> = {
  aggressive: 'Натиск',
  defensive: 'Оборона',
  hold: 'Держать',
};

export function getUnitStance(u: Pick<Unit, 'stance'>): CombatStance {
  return u.stance ?? 'defensive';
}

/**
 * Collects all living non-boarded allied units that share tactical threat alerts
 * with the seed unit:
 * - If `seed.squadId !== null`: every unit in the same numbered squad.
 * - If `seed.squadId === null`: the nearest connected cluster of unnumbered allies.
 */
export function collectAlliedAlertCluster(seed: Unit, units: Unit[]): Unit[] {
  const sameFaction = units.filter(
    (u) => u.faction === seed.faction && u.hp > 0 && !u.boardedInId
  );

  if (seed.squadId !== null) {
    return sameFaction.filter((u) => u.squadId === seed.squadId);
  }

  const unnumbered = sameFaction.filter((u) => u.squadId === null);
  const visited = new Set<string>([seed.id]);
  const result: Unit[] = [seed];
  const queue: Unit[] = [seed];
  const hopSq = CLUSTER_ALERT_HOP_RADIUS * CLUSTER_ALERT_HOP_RADIUS;
  const maxSq = CLUSTER_ALERT_MAX_DIST * CLUSTER_ALERT_MAX_DIST;

  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const cand of unnumbered) {
      if (visited.has(cand.id)) continue;
      const dxHop = cand.x - cur.x;
      const dyHop = cand.y - cur.y;
      if (dxHop * dxHop + dyHop * dyHop > hopSq) continue;
      const dxSeed = cand.x - seed.x;
      const dySeed = cand.y - seed.y;
      if (dxSeed * dxSeed + dySeed * dySeed > maxSq) continue;
      visited.add(cand.id);
      result.push(cand);
      queue.push(cand);
    }
  }

  return result;
}

/**
 * Propagates a combat threat alert (damage taken or hostile spotted) to all units
 * in the seed unit's squad or adjacent unnumbered allied cluster.
 */
export function propagateThreatAlert(
  seed: Unit,
  units: Unit[],
  entityId: string | null,
  pos: Vec2,
  kind: 'damage' | 'spotted',
  ttlSec?: number
): Unit[] {
  const duration = ttlSec ?? (kind === 'damage' ? 5.0 : 2.0);
  const cluster = collectAlliedAlertCluster(seed, units);

  for (const member of cluster) {
    const hasActiveDamageAlert =
      (member.alertTimer ?? 0) > 1.2 && member.alertSourceKind === 'damage';

    if (kind === 'spotted' && hasActiveDamageAlert && member.id !== seed.id) {
      continue;
    }

    // Preserve damage status if refreshing the same threat on a brief spot
    const nextKind: 'damage' | 'spotted' =
      kind === 'damage'
        ? 'damage'
        : member.alertEntityId === entityId && hasActiveDamageAlert
          ? 'damage'
          : 'spotted';

    member.alertEntityId = entityId;
    member.alertPos = { x: pos.x, y: pos.y };
    member.alertTimer = Math.max(member.alertTimer ?? 0, duration);
    member.alertSourceKind = nextKind;
  }

  return cluster;
}

export function advancePatrolWaypoint(
  routeLen: number,
  currentIndex: number,
  dir: 1 | -1
): { index: number; dir: 1 | -1 } {
  if (routeLen <= 1) return { index: 0, dir: 1 };
  const clampedIdx = Math.max(0, Math.min(routeLen - 1, currentIndex));
  const next = clampedIdx + dir;
  if (next >= routeLen) {
    return { index: Math.max(0, routeLen - 2), dir: -1 };
  }
  if (next < 0) {
    return { index: Math.min(routeLen - 1, 1), dir: 1 };
  }
  return { index: next, dir };
}

export function pointToSegmentDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 0.0001) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / lenSq));
  const projX = ax + vx * t;
  const projY = ay + vy * t;
  return Math.hypot(px - projX, py - projY);
}

export function distanceToPatrolRoute(x: number, y: number, route: Vec2[]): number {
  if (route.length === 0) return Infinity;
  if (route.length === 1) return distance(x, y, route[0].x, route[0].y);
  let best = Infinity;
  for (let i = 0; i < route.length - 1; i++) {
    const d = pointToSegmentDist(x, y, route[i].x, route[i].y, route[i + 1].x, route[i + 1].y);
    if (d < best) best = d;
  }
  return best;
}

export interface ResolvedThreatTarget {
  entityId: string;
  x: number;
  y: number;
  armorClass: ArmorClass;
  isAir?: boolean;
  skyAltitude?: SkyAltitude;
  radius: number;
}

export function getPatrolInterceptRadius(
  u: Unit,
  effectiveRange: number
): { aggroRadius: number; maxRouteLeash: number } {
  const spec = UNIT_SPECS[u.specId];
  const stance = getUnitStance(u);
  if (stance === 'hold') {
    return { aggroRadius: 0, maxRouteLeash: 0 };
  }
  if (stance === 'aggressive') {
    return {
      aggroRadius: Math.max(effectiveRange + 220, spec.visionRange * 1.25),
      maxRouteLeash: 540,
    };
  }
  return {
    aggroRadius: Math.max(effectiveRange + 135, spec.visionRange * 0.95),
    maxRouteLeash: 280,
  };
}

export function shouldIdleUnitRespondToThreat(
  u: Unit,
  effectiveRange: number,
  threat: ResolvedThreatTarget
): { respond: boolean; stopDistance: number; updateAnchorForward: boolean } {
  const spec = UNIT_SPECS[u.specId];
  const stance = getUnitStance(u);

  if (stance === 'hold') {
    return { respond: false, stopDistance: 6, updateAnchorForward: false };
  }

  const canAnyWeaponHit = spec.weapons?.length
    ? spec.weapons.some((w) =>
        canTargetDomain(w.targetDomain, Boolean(threat.isAir), w.targetAltitudes, threat.skyAltitude)
      )
    : canTargetDomain(spec.targetDomain, Boolean(threat.isAir), spec.targetAltitudes, threat.skyAltitude);

  if (!canAnyWeaponHit) {
    return { respond: false, stopDistance: 6, updateAnchorForward: false };
  }

  const anchor = u.anchorPos ?? { x: u.x, y: u.y };
  const distFromAnchor = distance(anchor.x, anchor.y, threat.x, threat.y) - threat.radius;

  if (stance === 'aggressive') {
    const maxChase = Math.max(effectiveRange + 340, spec.visionRange * 1.65, 620);
    if (u.alertSourceKind === 'damage' || distFromAnchor <= maxChase) {
      return {
        respond: true,
        stopDistance: Math.max(14, effectiveRange * 0.82),
        updateAnchorForward: true,
      };
    }
    return { respond: false, stopDistance: 6, updateAnchorForward: false };
  }

  // 'defensive' (Default):
  // Respond when taking long-range fire (or squadmate taking fire) OR when spotted threat
  // is right outside firing range of siblings in formation, pushing ONLY to edge of weapon range.
  const defensivePushLimit =
    u.alertSourceKind === 'damage'
      ? Math.max(effectiveRange + 420, 620)
      : effectiveRange + 185;

  if (distFromAnchor <= defensivePushLimit) {
    return {
      respond: true,
      stopDistance: Math.max(16, effectiveRange * 0.88),
      updateAnchorForward: false,
    };
  }

  return { respond: false, stopDistance: 6, updateAnchorForward: false };
}
