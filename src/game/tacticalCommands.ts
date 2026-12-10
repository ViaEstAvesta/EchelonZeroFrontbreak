import { UNIT_SPECS } from './catalog';
import { canTargetDomain } from './combat';
import { distance } from './mapGen';
import {
  ArmorClass,
  Building,
  FactionId,
  Headquarter,
  HqRallyMode,
  HqRallyPoints,
  OrderType,
  TacticalAreaRect,
  TargetDomain,
  Unit,
  UnitCategory,
  Vec2,
} from './types';

export const MAX_HQ_RALLY_POINTS = 10;

export interface HqRallyModeMeta {
  id: HqRallyMode;
  label: string;
  shortTag: string;
  hotkey: string;
  color: string;
}

export const HQ_RALLY_MODES: HqRallyModeMeta[] = [
  { id: 'all', label: 'Все юниты', shortTag: 'ВСЕ', hotkey: 'F', color: '#F59E0B' },
  { id: 'infantry', label: 'Пехота', shortTag: 'ПЕХ', hotkey: 'Q', color: '#10B981' },
  { id: 'vehicle', label: 'Техника', shortTag: 'ТЕХ', hotkey: 'E', color: '#0EA5E9' },
  { id: 'air', label: 'ВВС', shortTag: 'ВВС', hotkey: 'R', color: '#A855F7' },
];

export const HQ_RALLY_MODE_BY_ID: Record<HqRallyMode, HqRallyModeMeta> = {
  all: HQ_RALLY_MODES[0],
  infantry: HQ_RALLY_MODES[1],
  vehicle: HQ_RALLY_MODES[2],
  air: HQ_RALLY_MODES[3],
};

export function createEmptyHqRallyPoints(): HqRallyPoints {
  return {
    all: [],
    infantry: [],
    vehicle: [],
    air: [],
  };
}

export function cloneHqRallyPoints(src: HqRallyPoints): HqRallyPoints {
  return {
    all: src.all.map((p) => ({ x: p.x, y: p.y })),
    infantry: src.infantry.map((p) => ({ x: p.x, y: p.y })),
    vehicle: src.vehicle.map((p) => ({ x: p.x, y: p.y })),
    air: src.air.map((p) => ({ x: p.x, y: p.y })),
  };
}

/**
 * Sets a single rally point or appends up to `maxPerMode` (10) rally points
 * inside `mode` without erasing other categories or `'all'`.
 */
export function setOrAppendHqRallyPoint(
  points: HqRallyPoints,
  mode: HqRallyMode,
  pt: Vec2,
  append: boolean,
  maxPerMode = MAX_HQ_RALLY_POINTS
): { points: HqRallyPoints; added: boolean; capped: boolean } {
  const next = cloneHqRallyPoints(points);
  const cleanPt = { x: pt.x, y: pt.y };
  if (!append) {
    next[mode] = [cleanPt];
    return { points: next, added: true, capped: false };
  }
  if (next[mode].length >= maxPerMode) {
    return { points: next, added: false, capped: true };
  }
  next[mode].push(cleanPt);
  return { points: next, added: true, capped: false };
}

export function clearHqRallyPointsForMode(
  points: HqRallyPoints,
  mode?: HqRallyMode
): HqRallyPoints {
  if (!mode) return createEmptyHqRallyPoints();
  const next = cloneHqRallyPoints(points);
  next[mode] = [];
  return next;
}

/**
 * Resolves the rally point pool for a newly spawned unit of `category`:
 * - Uses `[...categoryPoints, ...allPoints]` so `'all'` never erases specific category points
 *   and acts as an equal candidate alongside them (or sole fallback when category has none).
 * - Distributes sequentially across the candidate pool using per-category round-robin cursors.
 */
export function pickHqRallyPointForUnit(
  points: HqRallyPoints,
  category: UnitCategory,
  cursors: Record<UnitCategory, number>
): Vec2 | null {
  const catPts = points[category];
  const allPts = points.all;
  const pool = [...catPts, ...allPts];
  if (pool.length === 0) return null;
  const idx = (cursors[category] ?? 0) % pool.length;
  cursors[category] = (cursors[category] ?? 0) + 1;
  const chosen = pool[idx];
  return { x: chosen.x, y: chosen.y };
}

export interface NormalizedAttackArea {
  rect: TacticalAreaRect;
  center: Vec2;
  isPointTap: boolean;
  tapRadius: number;
}

export function normalizeAttackAreaRect(
  start: Vec2,
  end: Vec2,
  tapThreshold = 18,
  tapRadius = 46,
  pad = 10
): NormalizedAttackArea {
  const dragDist = Math.hypot(end.x - start.x, end.y - start.y);
  if (dragDist <= tapThreshold) {
    return {
      rect: {
        x1: end.x - tapRadius,
        y1: end.y - tapRadius,
        x2: end.x + tapRadius,
        y2: end.y + tapRadius,
      },
      center: { x: end.x, y: end.y },
      isPointTap: true,
      tapRadius,
    };
  }
  const x1 = Math.min(start.x, end.x) - pad;
  const y1 = Math.min(start.y, end.y) - pad;
  const x2 = Math.max(start.x, end.x) + pad;
  const y2 = Math.max(start.y, end.y) + pad;
  return {
    rect: { x1, y1, x2, y2 },
    center: { x: (x1 + x2) * 0.5, y: (y1 + y2) * 0.5 },
    isPointTap: false,
    tapRadius,
  };
}

export function isEntityInsideAttackArea(
  ex: number,
  ey: number,
  entityRadius: number,
  area: NormalizedAttackArea
): boolean {
  if (area.isPointTap) {
    return distance(ex, ey, area.center.x, area.center.y) <= area.tapRadius + entityRadius;
  }
  return (
    ex + entityRadius >= area.rect.x1 &&
    ex - entityRadius <= area.rect.x2 &&
    ey + entityRadius >= area.rect.y1 &&
    ey - entityRadius <= area.rect.y2
  );
}

export interface TacticalAreaTarget {
  kind: 'unit' | 'building' | 'hq';
  order: 'attack_unit' | 'attack_building' | 'attack_hq';
  id: string;
  faction: FactionId;
  x: number;
  y: number;
  armorClass: ArmorClass;
  isAir: boolean;
  skyAltitude?: import('./types').SkyAltitude;
  dist: number;
}

/**
 * Collects all hostile alive targets inside `area`, ordered strictly from nearest to farthest
 * relative to `refPoint`.
 */
export function collectHostileTargetsInArea(
  area: NormalizedAttackArea,
  refPoint: Vec2,
  units: Unit[],
  buildings: Building[],
  hqs: Headquarter[],
  isHostile: (a: FactionId, b: FactionId) => boolean
): TacticalAreaTarget[] {
  const out: TacticalAreaTarget[] = [];

  for (const u of units) {
    if (u.hp <= 0 || u.boardedInId) continue;
    if (!isHostile('player', u.faction)) continue;
    const spec = UNIT_SPECS[u.specId];
    if (isEntityInsideAttackArea(u.x, u.y, spec.radius * 0.65, area)) {
      out.push({
        kind: 'unit',
        order: 'attack_unit',
        id: u.id,
        faction: u.faction,
        x: u.x,
        y: u.y,
        armorClass: spec.armorClass,
        isAir: spec.category === 'air',
        skyAltitude: spec.skyAltitude,
        dist: distance(refPoint.x, refPoint.y, u.x, u.y),
      });
    }
  }

  for (const b of buildings) {
    if (b.hp <= 0 || b.isRuin) continue;
    if (!isHostile('player', b.faction)) continue;
    if (isEntityInsideAttackArea(b.x, b.y, b.radius * 0.75, area)) {
      out.push({
        kind: 'building',
        order: 'attack_building',
        id: b.id,
        faction: b.faction,
        x: b.x,
        y: b.y,
        armorClass: 'fortification',
        isAir: false,
        dist: distance(refPoint.x, refPoint.y, b.x, b.y),
      });
    }
  }

  for (const h of hqs) {
    if (h.destroyed) continue;
    if (!isHostile('player', h.faction)) continue;
    if (isEntityInsideAttackArea(h.x, h.y, h.radius * 0.75, area)) {
      out.push({
        kind: 'hq',
        order: 'attack_hq',
        id: h.id,
        faction: h.faction,
        x: h.x,
        y: h.y,
        armorClass: 'fortification',
        isAir: false,
        dist: distance(refPoint.x, refPoint.y, h.x, h.y),
      });
    }
  }

  out.sort((a, b) => a.dist - b.dist);
  return out;
}

export interface StructuredAttackStep {
  order: OrderType;
  targetPos: Vec2;
  targetEntityId: string;
}

export function buildStructuredAttackChain(
  targetDomain: TargetDomain,
  sortedTargets: TacticalAreaTarget[],
  maxSteps = 24,
  allowedAltitudes?: import('./types').SkyAltitude[]
): StructuredAttackStep[] {
  const steps: StructuredAttackStep[] = [];
  for (const t of sortedTargets) {
    if (!canTargetDomain(targetDomain, t.isAir, allowedAltitudes, t.skyAltitude)) continue;
    steps.push({
      order: t.order,
      targetPos: { x: t.x, y: t.y },
      targetEntityId: t.id,
    });
    if (steps.length >= maxSteps) break;
  }
  return steps;
}

export function findDominantHostileFaction(targets: TacticalAreaTarget[]): FactionId | null {
  if (targets.length === 0) return null;
  const counts = new Map<FactionId, number>();
  for (const t of targets) {
    const w = t.kind === 'hq' ? 5 : t.kind === 'building' ? 2 : 1;
    counts.set(t.faction, (counts.get(t.faction) ?? 0) + w);
  }
  let bestFaction: FactionId | null = null;
  let bestScore = -1;
  for (const [faction, score] of counts.entries()) {
    if (score > bestScore) {
      bestScore = score;
      bestFaction = faction;
    }
  }
  return bestFaction;
}
