import { BUILDING_SPECS } from './catalog';
import { getHqTerritoryMultiplier } from './hqTree';
import { distance } from './mapGen';
import {
  BattleMode,
  Building,
  BuildingType,
  FactionId,
  Headquarter,
  MapData,
  ObserverBattleFormat,
  TeamId,
  Vec2,
} from './types';

export interface InfluenceSource {
  faction: FactionId;
  x: number;
  y: number;
  radius: number;
  isPrimaryHq: boolean;
}

export function getEffectiveHqTerritoryRadius(hq: Headquarter): number {
  return Math.round(hq.territoryRadius * getHqTerritoryMultiplier(hq));
}

export function getFactionInfluenceSources(
  faction: FactionId,
  hqs: Headquarter[],
  buildings: Building[]
): InfluenceSource[] {
  const sources: InfluenceSource[] = [];
  const hq = hqs.find((h) => h.faction === faction && !h.destroyed);
  if (!hq) return sources;

  sources.push({
    faction,
    x: hq.x,
    y: hq.y,
    radius: getEffectiveHqTerritoryRadius(hq),
    isPrimaryHq: true,
  });

  for (const b of buildings) {
    if (b.isRuin || b.underConstruction || b.faction !== faction || b.hp <= 0) continue;
    const bonusRadius = BUILDING_SPECS[b.type]?.territoryRadiusBonus ?? 0;
    if (bonusRadius > 0) {
      sources.push({
        faction,
        x: b.x,
        y: b.y,
        radius: bonusRadius,
        isPrimaryHq: false,
      });
    }
  }
  return sources;
}

/**
 * Computes raw influence margin = effectiveRadius - dist(point, source).
 * Positive values mean point falls inside faction's natural radius.
 */
function getFactionInfluenceMargin(
  x: number,
  y: number,
  faction: FactionId,
  hqs: Headquarter[],
  buildings: Building[]
): number {
  const hq = hqs.find((h) => h.faction === faction && !h.destroyed);
  if (!hq) return -Infinity;
  const hqRadius = getEffectiveHqTerritoryRadius(hq);
  let best = hqRadius - distance(x, y, hq.x, hq.y);

  for (const b of buildings) {
    if (b.isRuin || b.underConstruction || b.faction !== faction || b.hp <= 0) continue;
    const bonusRadius = BUILDING_SPECS[b.type]?.territoryRadiusBonus ?? 0;
    if (bonusRadius > 0) {
      const m = bonusRadius - distance(x, y, b.x, b.y);
      if (m > best) best = m;
    }
  }
  return best;
}

/**
 * Checks whether point `(x, y)` lies inside `faction`'s sphere of influence
 * after dynamically splitting overlapping frontiers against all alive hostile HQs & relays.
 */
export function isPointInContestedTerritory(
  x: number,
  y: number,
  faction: FactionId,
  hqs: Headquarter[],
  buildings: Building[],
  isHostile: (a: FactionId, b: FactionId) => boolean
): boolean {
  const myMargin = getFactionInfluenceMargin(x, y, faction, hqs, buildings);
  if (myMargin < 0) return false;

  for (const rival of hqs) {
    if (rival.destroyed || rival.faction === faction) continue;
    if (!isHostile(faction, rival.faction)) continue;
    const rivalMargin = getFactionInfluenceMargin(x, y, rival.faction, hqs, buildings);
    if (rivalMargin >= 0 && rivalMargin > myMargin) {
      return false;
    }
  }
  return true;
}

/**
 * Generates a smooth closed polygon representing a circular influence source (HQ or Relay Post)
 * clipped by half-plane weighted bisectors against all overlapping hostile influence sources.
 */
export function computeContestedSourcePolygon(
  source: InfluenceSource,
  rivalSources: InfluenceSource[],
  minRadius = 32,
  steps = 72
): Vec2[] {
  if (source.radius <= 0) return [];
  const overlappingRivals = rivalSources.filter(
    (other) => distance(source.x, source.y, other.x, other.y) < source.radius + other.radius
  );

  const pts: Vec2[] = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    let maxT = source.radius;

    for (const rival of overlappingRivals) {
      const dx = rival.x - source.x;
      const dy = rival.y - source.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1) continue;

      const c = source.radius - rival.radius;
      const uDotD = ux * dx + uy * dy;
      const denom = uDotD - c;
      const rhs = dist * dist - c * c;

      if (denom > 0.001 && rhs >= 0) {
        const tInt = rhs / (2 * denom);
        if (tInt >= 0 && tInt < maxT) {
          const px = source.x + ux * tInt;
          const py = source.y + uy * tInt;
          if (distance(px, py, rival.x, rival.y) <= rival.radius + 1.5) {
            maxT = tInt;
          }
        }
      }
    }

    pts.push({
      x: source.x + ux * Math.max(minRadius, maxT),
      y: source.y + uy * Math.max(minRadius, maxT),
    });
  }
  return pts;
}

/**
 * Generates a smooth closed polygon representing a faction's HQ influence sphere
 * clipped by half-plane weighted bisectors against all overlapping hostile HQs & Relays.
 */
export function computeContestedTerritoryPolygon(
  hq: Headquarter,
  allHqs: Headquarter[],
  isHostile: (a: FactionId, b: FactionId) => boolean,
  steps = 72,
  buildings: Building[] = []
): Vec2[] {
  if (hq.destroyed) return [];
  const rSelf = getEffectiveHqTerritoryRadius(hq);
  if (rSelf <= 0) return [];

  const rivalSources: InfluenceSource[] = [];
  for (const other of allHqs) {
    if (other.destroyed || other.faction === hq.faction || !isHostile(hq.faction, other.faction)) {
      continue;
    }
    const sources = getFactionInfluenceSources(other.faction, allHqs, buildings);
    for (const s of sources) rivalSources.push(s);
  }

  return computeContestedSourcePolygon(
    { faction: hq.faction, x: hq.x, y: hq.y, radius: rSelf, isPrimaryHq: true },
    rivalSources,
    hq.radius + 8,
    steps
  );
}

export function canPlaceBuildingInTerritory(
  map: MapData,
  hq: Headquarter,
  allHqs: Headquarter[],
  buildings: Building[],
  x: number,
  y: number,
  radius: number,
  isPointLand: (mx: number, my: number) => boolean,
  isHostile: (a: FactionId, b: FactionId) => boolean = (a, b) => a !== b,
  buildingType?: BuildingType
): { ok: boolean; reason?: string } {
  if (!isPointLand(x, y)) {
    return { ok: false, reason: 'Можно строить только на суше острова' };
  }

  if (buildingType === 'relay_post') {
    for (const rival of allHqs) {
      if (rival.destroyed || rival.faction === hq.faction || !isHostile(hq.faction, rival.faction)) {
        continue;
      }
      if (distance(x, y, rival.x, rival.y) < rival.radius + 115) {
        return {
          ok: false,
          reason: 'Нельзя ставить релейный пост вплотную к вражескому штабу',
        };
      }
    }
  } else if (!isPointInContestedTerritory(x, y, hq.faction, allHqs, buildings, isHostile)) {
    return {
      ok: false,
      reason: 'Строительство разрешено только внутри вашей освоенной сферы влияния',
    };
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

export function makeDefaultHostilityChecker(
  battleMode: BattleMode = 'ffa',
  teamMap: Partial<Record<FactionId, TeamId>> = {},
  observerFormat: ObserverBattleFormat = 'ffa'
): (a: FactionId, b: FactionId) => boolean {
  return (a, b) => {
    if (a === b) return false;
    if (battleMode === 'ffa') return true;
    if (battleMode === 'observer' && observerFormat === 'ffa') return true;
    const ta = teamMap[a] ?? (a === 'player' ? 1 : 2);
    const tb = teamMap[b] ?? (b === 'player' ? 1 : 2);
    return ta !== tb;
  };
}
