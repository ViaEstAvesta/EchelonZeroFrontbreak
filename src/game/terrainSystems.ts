import { BUILDING_SPECS } from './catalog';
import {
  Building,
  DamageType,
  MapData,
  ProjectileKind,
  ScorchMark,
  Unit,
  UnitSpec,
  Vec2,
  WaterRipple,
} from './types';

export type CoverKind = 'bunker' | 'forest' | 'rubble' | 'ruins' | 'crater';

export const FOREST_INFANTRY_COVER_BONUS = 0.28; // -28% incoming small-arms/direct damage
export const RUBBLE_INFANTRY_COVER_BONUS = 0.20; // -20% incoming kinetic/direct damage
export const CRATER_INFANTRY_COVER_BONUS = 0.20; // -20% incoming kinetic/direct damage
export const FOREST_VEHICLE_SPEED_MULT = 0.60; // ~40% slowdown for vehicles through woods
export const SHALLOWS_GROUND_SPEED_MULT = 0.75; // ~25% slowdown on shallow shores & fords
export const ROCK_VEHICLE_SPEED_MULT = 0.85; // Slight drag skirting/pushing across loose rock scatter
export const LARGE_CRATER_MIN_RADIUS = 20;
export const MAX_WATER_RIPPLES = 96;

export interface UnitTerrainEvaluation {
  inCover: boolean;
  coverKind: CoverKind | null;
  coverBonus: number;
  onPlateau: boolean;
  inShallows: boolean;
  inForest: boolean;
  speedMult: number;
}

interface ShallowMaskCache {
  cols: number;
  rows: number;
  cellSize: number;
  mask: Uint8Array; // 0 = dry/ocean, 1 = shallow coastal edge or ford
}

const shallowMaskByMap = new WeakMap<MapData, ShallowMaskCache>();

function pointInPoly(x: number, y: number, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function buildShallowMask(map: MapData): ShallowMaskCache {
  const cellSize = 18;
  const cols = Math.max(1, Math.ceil(map.width / cellSize));
  const rows = Math.max(1, Math.ceil(map.height / cellSize));
  const raw = new Uint8Array(cols * rows); // 0 = water, 1 = land, 2 = ford
  const landPolys =
    map.landPolygons && map.landPolygons.length > 0 ? map.landPolygons : [map.islandPolygon];
  const fordPolys = map.fordPolygons ?? [];

  const landBoxes = landPolys.map((poly) => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of poly) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return { poly, minX, minY, maxX, maxY };
  });

  const fordBoxes = fordPolys.map((poly) => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const p of poly) {
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return { poly, minX, minY, maxX, maxY };
  });

  const half = cellSize * 0.5;
  for (let gy = 0; gy < rows; gy++) {
    const wy = gy * cellSize + half;
    const rowOff = gy * cols;
    for (let gx = 0; gx < cols; gx++) {
      const wx = gx * cellSize + half;
      let val = 0;
      for (let i = 0; i < landBoxes.length; i++) {
        const b = landBoxes[i];
        if (wx >= b.minX && wx <= b.maxX && wy >= b.minY && wy <= b.maxY) {
          if (pointInPoly(wx, wy, b.poly)) {
            val = 1;
            break;
          }
        }
      }
      if (val === 0) {
        for (let i = 0; i < fordBoxes.length; i++) {
          const b = fordBoxes[i];
          if (wx >= b.minX && wx <= b.maxX && wy >= b.minY && wy <= b.maxY) {
            if (pointInPoly(wx, wy, b.poly)) {
              val = 2;
              break;
            }
          }
        }
      }
      raw[rowOff + gx] = val;
    }
  }

  const mask = new Uint8Array(cols * rows);
  for (let gy = 0; gy < rows; gy++) {
    const rowOff = gy * cols;
    for (let gx = 0; gx < cols; gx++) {
      const idx = rowOff + gx;
      const v = raw[idx];
      if (v === 2) {
        mask[idx] = 1;
        continue;
      }
      if (v === 1) {
        // Coastal shallow strip: land cells bordering deep ocean (not interior)
        let touchesOcean = false;
        for (let dy = -1; dy <= 1 && !touchesOcean; dy++) {
          const ny = gy + dy;
          if (ny < 0 || ny >= rows) {
            touchesOcean = true;
            break;
          }
          for (let dx = -1; dx <= 1; dx++) {
            const nx = gx + dx;
            if (nx < 0 || nx >= cols || raw[ny * cols + nx] === 0) {
              touchesOcean = true;
              break;
            }
          }
        }
        if (touchesOcean) mask[idx] = 1;
      }
    }
  }

  return { cols, rows, cellSize, mask };
}

export function isPointInShallowWater(map: MapData, x: number, y: number): boolean {
  let cache = shallowMaskByMap.get(map);
  if (!cache) {
    cache = buildShallowMask(map);
    shallowMaskByMap.set(map, cache);
  }
  const gx = Math.floor(x / cache.cellSize);
  const gy = Math.floor(y / cache.cellSize);
  if (gx < 0 || gx >= cache.cols || gy < 0 || gy >= cache.rows) return false;
  return cache.mask[gy * cache.cols + gx] === 1;
}

export function clearShallowMaskCache(map: MapData): void {
  shallowMaskByMap.delete(map);
}

/**
 * Evaluates terrain cover, elevation, shallow water/ford slowdown, and forest drag for a unit.
 */
export function evaluateUnitTerrainState(
  u: Unit,
  spec: UnitSpec,
  map: MapData,
  buildings: Building[],
  scorchMarks: ScorchMark[]
): UnitTerrainEvaluation {
  if (spec.category === 'air') {
    return {
      inCover: false,
      coverKind: null,
      coverBonus: 0,
      onPlateau: false,
      inShallows: false,
      inForest: false,
      speedMult: 1.0,
    };
  }

  let speedMult = 1.0;
  let onPlateau = false;
  let inForest = false;
  let coverKind: CoverKind | null = null;
  let coverBonus = 0;

  const setCover = (kind: CoverKind, bonus: number) => {
    if (bonus > coverBonus) {
      coverBonus = bonus;
      coverKind = kind;
    }
  };

  // 1. Garrisoned inside bunker/pillbox takes precedence
  if (u.boardedInId) {
    const hostBld = buildings.find((b) => b.id === u.boardedInId);
    if (hostBld && hostBld.hp > 0 && !hostBld.isRuin && !hostBld.underConstruction) {
      const bBonus = BUILDING_SPECS[hostBld.type]?.coverBonus ?? 0.65;
      setCover('bunker', bBonus);
    }
  }

  // 2. Map obstacles (plateaus, forests, rough terrain, rock rubble)
  for (let i = 0; i < map.obstacles.length; i++) {
    const obs = map.obstacles[i];
    const odx = u.x - obs.x;
    const ody = u.y - obs.y;
    const effR = obs.radius + (obs.type === 'rock' ? 6 : 0);
    if (odx * odx + ody * ody > effR * effR) continue;

    if (obs.type === 'plateau') {
      onPlateau = true;
    } else if (obs.type === 'tree' && !obs.burned) {
      inForest = true;
      if (spec.category === 'infantry') {
        setCover('forest', FOREST_INFANTRY_COVER_BONUS);
      } else if (spec.category === 'vehicle') {
        speedMult *= FOREST_VEHICLE_SPEED_MULT;
      }
    } else if (obs.type === 'rough') {
      speedMult *= spec.subType === 'car' ? 0.55 : 0.72;
    } else if (obs.type === 'rock') {
      if (spec.category === 'infantry') {
        setCover('rubble', RUBBLE_INFANTRY_COVER_BONUS);
        speedMult *= 0.88;
      } else if (spec.category === 'vehicle') {
        speedMult *= ROCK_VEHICLE_SPEED_MULT;
      }
    }
  }

  // 3. Ruined buildings (neutral rubble walls) provide light infantry cover nearby
  if (spec.category === 'infantry' && !u.boardedInId) {
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (!b.isRuin || b.hp <= 0) continue;
      const bdx = u.x - b.x;
      const bdy = u.y - b.y;
      const coverR = b.radius + 24;
      if (bdx * bdx + bdy * bdy <= coverR * coverR) {
        setCover('ruins', RUBBLE_INFANTRY_COVER_BONUS);
        break;
      }
    }
  }

  // 4. Large craters from artillery/rockets/missiles/nukes give infantry foxhole cover
  if (spec.category === 'infantry' && !u.boardedInId) {
    for (let i = 0; i < scorchMarks.length; i++) {
      const m = scorchMarks[i];
      if (!m.craterRim && m.radius < LARGE_CRATER_MIN_RADIUS) continue;
      if (m.alpha <= 0.04) continue;
      const mdx = u.x - m.x;
      const mdy = u.y - m.y;
      const craterR = m.radius * 0.92;
      if (mdx * mdx + mdy * mdy <= craterR * craterR) {
        setCover('crater', CRATER_INFANTRY_COVER_BONUS);
        break;
      }
    }
  }

  // 5. Shallow shoreline & Archipelago fords slow ground forces (~25%)
  const inShallows = !u.boardedInId && isPointInShallowWater(map, u.x, u.y);
  if (inShallows) {
    speedMult *= SHALLOWS_GROUND_SPEED_MULT;
  }

  return {
    inCover: coverBonus > 0,
    coverKind,
    coverBonus,
    onPlateau,
    inShallows,
    inForest,
    speedMult,
  };
}

export function canDamageBurnTrees(
  damageType: DamageType,
  splashRadius: number,
  projectileKind?: ProjectileKind,
  isNuclear?: boolean
): boolean {
  if (isNuclear) return true;
  if (damageType === 'thermal' || projectileKind === 'flame') {
    return true;
  }
  return splashRadius >= 50;
}

export function burnTreesInRadius(
  map: MapData,
  x: number,
  y: number,
  burnRadius: number
): Array<{ x: number; y: number; radius: number }> {
  const burned: Array<{ x: number; y: number; radius: number }> = [];
  for (let i = 0; i < map.obstacles.length; i++) {
    const obs = map.obstacles[i];
    if (obs.type !== 'tree' || obs.burned) continue;
    const dx = obs.x - x;
    const dy = obs.y - y;
    const reach = obs.radius + burnRadius;
    if (dx * dx + dy * dy <= reach * reach) {
      obs.burned = true;
      burned.push({ x: obs.x, y: obs.y, radius: obs.radius });
    }
  }
  if (burned.length > 0) {
    map.terrainRevision = (map.terrainRevision ?? 0) + 1;
  }
  return burned;
}

export function pushWaterRipple(
  ripples: WaterRipple[],
  x: number,
  y: number,
  baseRadius: number
): void {
  if (ripples.length >= MAX_WATER_RIPPLES) {
    ripples.shift();
  }
  ripples.push({
    x,
    y,
    radius: Math.max(4, baseRadius * 0.65),
    maxRadius: Math.max(16, baseRadius * 2.2),
    alpha: 0.72,
    life: 0.65,
    maxLife: 0.65,
  });
}

export function stepWaterRipples(ripples: WaterRipple[], dt: number): WaterRipple[] {
  if (ripples.length === 0) return ripples;
  const out: WaterRipple[] = [];
  for (let i = 0; i < ripples.length; i++) {
    const r = ripples[i];
    r.life -= dt;
    if (r.life <= 0) continue;
    const progress = 1 - r.life / Math.max(0.01, r.maxLife);
    r.radius = r.radius + (r.maxRadius - r.radius) * Math.min(1, dt * 4.5);
    r.alpha = 0.72 * (1 - progress);
    out.push(r);
  }
  return out;
}
