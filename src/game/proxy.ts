import { BUILDING_SPECS, UNIT_SPECS } from './catalog';
import { getHqCombatProfile } from './hqTree';
import { distance } from './mapGen';
import { Building, FactionId, Headquarter, ProxyZone, Unit, Vec2 } from './types';

export interface StealthRevealSource {
  faction: FactionId;
  x: number;
  y: number;
  radius: number;
}

export function createUnitProxyZone(
  unit: Unit,
  targetPos: Vec2,
  allocId: () => number
): ProxyZone | null {
  const spec = UNIT_SPECS[unit.specId];
  if (!spec.isSignaler || !spec.proxyRadius || !spec.proxyDuration) return null;
  const sourceKind =
    unit.specId === 'air_awacs'
      ? 'awacs'
      : unit.specId === 'veh_command'
        ? 'command'
        : 'radio';
  return {
    id: `proxy_${allocId()}`,
    faction: unit.faction,
    sourceUnitId: unit.id,
    sourceKind,
    x: targetPos.x,
    y: targetPos.y,
    radius: spec.proxyRadius,
    ttl: spec.proxyDuration,
    maxTtl: spec.proxyDuration,
    revealsStealth: unit.specId === 'veh_command' || unit.specId === 'air_awacs',
  };
}

export function createOrbitalProxyZone(
  faction: FactionId,
  targetPos: Vec2,
  allocId: () => number
): ProxyZone {
  return {
    id: `proxy_orb_${allocId()}`,
    faction,
    sourceUnitId: null,
    sourceKind: 'orbital',
    x: targetPos.x,
    y: targetPos.y,
    radius: 175,
    ttl: 15,
    maxTtl: 15,
    revealsStealth: true,
  };
}

export function updateProxyZones(zones: ProxyZone[], dt: number): ProxyZone[] {
  const alive: ProxyZone[] = [];
  for (const z of zones) {
    z.ttl -= dt;
    if (z.ttl > 0) alive.push(z);
  }
  return alive;
}

export function collectStealthRevealSources(
  units: Unit[],
  hqs: Headquarter[],
  buildings: Building[],
  proxyZones: ProxyZone[]
): StealthRevealSource[] {
  const sources: StealthRevealSource[] = [];

  for (const u of units) {
    if (u.hp <= 0 || u.boardedInId) continue;
    const spec = UNIT_SPECS[u.specId];
    const detectR = Math.max(spec.radarRadius ?? 0, spec.stealthDetectRange ?? 0, 56);
    sources.push({ faction: u.faction, x: u.x, y: u.y, radius: detectR });
  }

  for (const hq of hqs) {
    if (hq.destroyed) continue;
    const profile = getHqCombatProfile(hq);
    const r = Math.max(hq.radius + 68, profile.stealthRadarRadius);
    sources.push({ faction: hq.faction, x: hq.x, y: hq.y, radius: r });
  }

  for (const b of buildings) {
    if (b.isRuin || b.underConstruction || b.hp <= 0) continue;
    const bSpec = BUILDING_SPECS[b.type];
    const r = Math.max(b.radius + 55, bSpec?.stealthDetectRange ?? 0);
    sources.push({ faction: b.faction, x: b.x, y: b.y, radius: r });
  }

  for (const z of proxyZones) {
    if (!z.revealsStealth) continue;
    sources.push({ faction: z.faction, x: z.x, y: z.y, radius: z.radius });
  }

  return sources;
}

/**
 * Returns true if `unit` is currently hidden/cloaked from `observerFaction` (e.g. a hostile Saboteur
 * not firing recently and outside enemy scouts/radars/buildings/orbital Proxy).
 */
export function isUnitStealthedFromFaction(
  unit: Unit,
  observerFaction: FactionId,
  isAlly: (a: FactionId, b: FactionId) => boolean,
  revealSources: StealthRevealSource[]
): boolean {
  if (unit.hp <= 0 || unit.boardedInId) return false;
  const spec = UNIT_SPECS[unit.specId];
  if (!spec.isStealth) return false;
  if (isAlly(unit.faction, observerFaction)) return false;
  if ((unit.stealthRevealedTimer ?? 0) > 0) return false;

  for (const src of revealSources) {
    if (!isAlly(src.faction, observerFaction)) continue;
    if (distance(unit.x, unit.y, src.x, src.y) <= src.radius) {
      return false;
    }
  }
  return true;
}

export interface ProxyArtilleryTarget {
  zone: ProxyZone;
  targetPos: Vec2;
  targetEntityId: string | null;
  score: number;
}

/**
 * Finds the best enemy target or cluster inside an allied Proxy zone within extended
 * proxy range (`baseRange * 1.25`) for proxy-boosted artillery/salvo systems.
 */
export function findProxyTargetForArtillery(
  shooterPos: Vec2,
  shooterFaction: FactionId,
  baseRange: number,
  proxyZones: ProxyZone[],
  units: Unit[],
  buildings: Building[],
  hqs: Headquarter[],
  isAlly: (a: FactionId, b: FactionId) => boolean,
  isHostile: (a: FactionId, b: FactionId) => boolean,
  revealSources: StealthRevealSource[]
): ProxyArtilleryTarget | null {
  const maxProxyRange = baseRange * 1.25;
  let best: ProxyArtilleryTarget | null = null;

  for (const zone of proxyZones) {
    if (zone.ttl <= 0) continue;
    if (!isAlly(shooterFaction, zone.faction)) continue;
    if (distance(shooterPos.x, shooterPos.y, zone.x, zone.y) > maxProxyRange + zone.radius * 0.4) {
      continue;
    }

    // Score hostile units, buildings, HQs inside this Proxy zone
    let bestTargetPos: Vec2 | null = null;
    let bestTargetId: string | null = null;
    let bestWeight = -1;

    for (const u of units) {
      if (u.hp <= 0 || u.boardedInId || !isHostile(shooterFaction, u.faction)) continue;
      if (UNIT_SPECS[u.specId].category === 'air') continue;
      if (isUnitStealthedFromFaction(u, shooterFaction, isAlly, revealSources)) continue;
      const dZone = distance(u.x, u.y, zone.x, zone.y);
      const dShooter = distance(shooterPos.x, shooterPos.y, u.x, u.y);
      if (dZone <= zone.radius && dShooter <= maxProxyRange) {
        const w = UNIT_SPECS[u.specId].cost;
        if (w > bestWeight) {
          bestWeight = w;
          bestTargetPos = { x: u.x, y: u.y };
          bestTargetId = u.id;
        }
      }
    }

    for (const b of buildings) {
      if (b.hp <= 0 || b.isRuin || !isHostile(shooterFaction, b.faction)) continue;
      const dZone = distance(b.x, b.y, zone.x, zone.y);
      const dShooter = distance(shooterPos.x, shooterPos.y, b.x, b.y);
      if (dZone <= zone.radius && dShooter <= maxProxyRange) {
        const w = 65;
        if (w > bestWeight) {
          bestWeight = w;
          bestTargetPos = { x: b.x, y: b.y };
          bestTargetId = b.id;
        }
      }
    }

    for (const h of hqs) {
      if (h.destroyed || !isHostile(shooterFaction, h.faction)) continue;
      const dZone = distance(h.x, h.y, zone.x, zone.y);
      const dShooter = distance(shooterPos.x, shooterPos.y, h.x, h.y);
      if (dZone <= zone.radius + h.radius && dShooter <= maxProxyRange) {
        const w = 110;
        if (w > bestWeight) {
          bestWeight = w;
          bestTargetPos = { x: h.x, y: h.y };
          bestTargetId = h.id;
        }
      }
    }

    if (bestTargetPos && (!best || bestWeight > best.score)) {
      best = {
        zone,
        targetPos: bestTargetPos,
        targetEntityId: bestTargetId,
        score: bestWeight,
      };
    }
  }

  return best;
}

export function isPointInsideFriendlyProxyZone(
  pos: Vec2,
  faction: FactionId,
  proxyZones: ProxyZone[],
  isAlly: (a: FactionId, b: FactionId) => boolean
): boolean {
  for (const z of proxyZones) {
    if (z.ttl <= 0 || !isAlly(faction, z.faction)) continue;
    if (distance(pos.x, pos.y, z.x, z.y) <= z.radius) return true;
  }
  return false;
}
