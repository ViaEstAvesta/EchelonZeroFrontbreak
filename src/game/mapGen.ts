import { MAP_SIZE_CONFIGS } from './catalog';
import {
  BridgeWaypoint,
  CoverDensity,
  IslandShape,
  MapData,
  MapSizeLevel,
  Obstacle,
  ObstacleType,
  TerrainTemplate,
  Vec2,
} from './types';

export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function pointInPolygon(x: number, y: number, poly: Vec2[]): boolean {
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

export function distance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

function pointToSegmentDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 1e-6) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / lenSq));
  const cx = ax + vx * t;
  const cy = ay + vy * t;
  return Math.hypot(px - cx, py - cy);
}

function makeBlobPolygon(
  rng: () => number,
  radius: number,
  vertices: number,
  jaggedness: number
): Vec2[] {
  const pts: Vec2[] = [];
  const phase = rng() * Math.PI * 2;
  for (let i = 0; i < vertices; i++) {
    const a = (i / vertices) * Math.PI * 2;
    const n =
      1 +
      jaggedness *
        (Math.sin(a * 2 + phase) * 0.45 +
          Math.cos(a * 3 - phase * 0.7) * 0.35 +
          (rng() - 0.5) * 0.5);
    pts.push({
      x: Math.cos(a) * radius * n,
      y: Math.sin(a) * radius * n,
    });
  }
  return pts;
}

const ISLAND_SHAPES: IslandShape[] = ['crescent', 'hourglass', 'fjord', 'bastion', 'ridge'];
const CONCRETE_TERRAINS: Exclude<TerrainTemplate, 'random'>[] = [
  'plains',
  'ridges',
  'cliffs',
  'archipelago',
];

function isSpotSafeInsidePoly(x: number, y: number, poly: Vec2[], clearance: number): boolean {
  if (!pointInPolygon(x, y, poly)) return false;
  for (let k = 0; k < 8; k++) {
    const ka = (k / 8) * Math.PI * 2;
    if (!pointInPolygon(x + Math.cos(ka) * clearance, y + Math.sin(ka) * clearance, poly)) {
      return false;
    }
  }
  return true;
}

function generateSingleIslandGeometry(
  rng: () => number,
  center: Vec2,
  radiusX: number,
  radiusY: number,
  shape: IslandShape,
  resolvedTerrain: Exclude<TerrainTemplate, 'random'>
): {
  islandPolygon: Vec2[];
  shallowPolygon: Vec2[];
  mainAngle: number;
} {
  const coastCount = 72;
  const p1 = rng() * Math.PI * 2;
  const p2 = rng() * Math.PI * 2;
  const p3 = rng() * Math.PI * 2;
  const mainAngle = rng() * Math.PI * 2;
  const islandPolygon: Vec2[] = [];
  const shallowPolygon: Vec2[] = [];

  for (let i = 0; i < coastCount; i++) {
    const a = (i / coastCount) * Math.PI * 2;
    const rel = a - mainAngle;
    let radialScale = 1;

    if (resolvedTerrain === 'ridges') {
      // Narrower elongated island built around a fighting spine
      const along = Math.cos(rel);
      const across = Math.sin(rel);
      const ellipseFactor = 1 / Math.hypot(along * 0.84, across * 1.46);
      const waist = shape === 'hourglass' ? Math.pow(Math.abs(across), 2.4) * 0.14 : 0;
      radialScale =
        ellipseFactor *
        (0.95 - waist + 0.08 * Math.sin(a * 3 + p1) + 0.05 * Math.cos(a * 5 + p2));
    } else if (resolvedTerrain === 'plains') {
      // Smooth wide open field island
      radialScale =
        0.96 +
        0.07 * Math.cos(a * 2 + p1) +
        0.05 * Math.sin(a * 3 + p2) +
        0.03 * Math.cos(a * 5 + p3);
    } else if (shape === 'crescent') {
      const bayAlign = Math.max(0, Math.cos(rel));
      const bayIndent = Math.pow(bayAlign, 2.2) * 0.42;
      const hornBulge = Math.sin(rel * 2) * 0.08 + Math.cos(rel * 3 + p2) * 0.07;
      radialScale = 1.04 - bayIndent + hornBulge;
    } else if (shape === 'hourglass') {
      const waist = Math.pow(Math.abs(Math.sin(rel)), 2.6) * 0.34;
      const lobeBend = 0.09 * Math.sin(rel * 3 + p1) + 0.06 * Math.cos(rel * 5 + p2);
      radialScale = 1.06 - waist + lobeBend;
    } else if (shape === 'fjord') {
      radialScale =
        0.95 +
        0.16 * Math.sin(a * 4 + p1) +
        0.13 * Math.cos(a * 5 + p2) +
        0.07 * Math.sin(a * 7 + p3);
    } else if (shape === 'bastion') {
      radialScale =
        0.98 +
        0.11 * Math.cos(a * 3 + p1) +
        0.09 * Math.sin(a * 4 + p2) +
        0.05 * Math.cos(a * 6 + p3);
    } else {
      const along = Math.cos(rel);
      const across = Math.sin(rel);
      const ellipseFactor = 1 / Math.hypot(along * 0.86, across * 1.18);
      radialScale =
        ellipseFactor *
        (0.95 + 0.09 * Math.sin(a * 3 + p1) + 0.06 * Math.cos(a * 5 + p2));
    }

    const jitterScale = resolvedTerrain === 'cliffs' ? 0.045 : 0.028;
    const jitter = (rng() - 0.5) * jitterScale;
    const finalScale = Math.max(0.54, Math.min(1.24, radialScale + jitter));

    const ix = center.x + Math.cos(a) * radiusX * finalScale;
    const iy = center.y + Math.sin(a) * radiusY * finalScale;
    islandPolygon.push({ x: ix, y: iy });

    const sx = center.x + Math.cos(a) * (radiusX * finalScale + 54);
    const sy = center.y + Math.sin(a) * (radiusY * finalScale + 46);
    shallowPolygon.push({ x: sx, y: sy });
  }

  return { islandPolygon, shallowPolygon, mainAngle };
}

function generateArchipelagoGeometry(
  rng: () => number,
  center: Vec2,
  radiusX: number,
  radiusY: number,
  sizeLevel: MapSizeLevel,
  totalHqs: number
): {
  landPolygons: Vec2[][];
  shallowPolygons: Vec2[][];
  fordPolygons: Vec2[][];
  bridgeWaypoints: BridgeWaypoint[];
  islandCenters: Vec2[];
  islandRadii: number[];
  hqPositions: Vec2[];
} {
  // 1 central hub island + 3..7 outer islands around it connected by wide walkable fords
  const outerCount =
    sizeLevel <= 2
      ? 3
      : sizeLevel === 3
        ? 4
        : sizeLevel <= 5
          ? Math.min(5, Math.max(4, totalHqs - 1))
          : sizeLevel === 6
            ? Math.min(6, Math.max(5, totalHqs - 1))
            : Math.min(7, Math.max(6, totalHqs - 1));
  const islandCount = 1 + outerCount;
  const hubRx =
    radiusX * (sizeLevel <= 2 ? 0.31 : outerCount >= 7 ? 0.255 : outerCount === 6 ? 0.265 : 0.28);
  const hubRy =
    radiusY * (sizeLevel <= 2 ? 0.34 : outerCount >= 7 ? 0.28 : outerCount === 6 ? 0.29 : 0.31);

  const islandCenters: Vec2[] = [
    {
      x: center.x + (rng() - 0.5) * radiusX * 0.06,
      y: center.y + (rng() - 0.5) * radiusY * 0.06,
    },
  ];
  const islandAxes: { rx: number; ry: number }[] = [{ rx: hubRx, ry: hubRy }];

  const baseRingAngle = rng() * Math.PI * 2;
  const outerRxBase =
    radiusX *
    (outerCount >= 7
      ? 0.215
      : outerCount === 6
        ? 0.235
        : outerCount >= 5
          ? 0.265
          : outerCount === 4
            ? 0.29
            : 0.32);
  const outerRyBase =
    radiusY *
    (outerCount >= 7
      ? 0.24
      : outerCount === 6
        ? 0.26
        : outerCount >= 5
          ? 0.295
          : outerCount === 4
            ? 0.325
            : 0.355);

  for (let i = 0; i < outerCount; i++) {
    const angle = baseRingAngle + (i / outerCount) * Math.PI * 2 + (rng() - 0.5) * 0.2;
    const ringFactorX = (outerCount >= 7 ? 0.74 : outerCount === 6 ? 0.72 : 0.69) + (rng() - 0.5) * 0.05;
    const ringFactorY = (outerCount >= 7 ? 0.72 : outerCount === 6 ? 0.70 : 0.67) + (rng() - 0.5) * 0.05;
    islandCenters.push({
      x: center.x + Math.cos(angle) * radiusX * ringFactorX,
      y: center.y + Math.sin(angle) * radiusY * ringFactorY,
    });
    const rx = outerRxBase * (0.94 + rng() * 0.14);
    const ry = outerRyBase * (0.94 + rng() * 0.14);
    islandAxes.push({ rx, ry });
  }

  const landPolygons: Vec2[][] = [];
  const shallowPolygons: Vec2[][] = [];
  const islandRadii: number[] = [];

  for (let idx = 0; idx < islandCount; idx++) {
    const ic = islandCenters[idx];
    const { rx, ry } = islandAxes[idx];
    islandRadii.push(Math.min(rx, ry));
    const polyPts = 44;
    const p1 = rng() * Math.PI * 2;
    const p2 = rng() * Math.PI * 2;
    const land: Vec2[] = [];
    const shallow: Vec2[] = [];

    for (let k = 0; k < polyPts; k++) {
      const a = (k / polyPts) * Math.PI * 2;
      const wave =
        1 +
        0.09 * Math.sin(a * 3 + p1) +
        0.07 * Math.cos(a * 4 + p2) +
        (rng() - 0.5) * 0.03;
      land.push({
        x: ic.x + Math.cos(a) * rx * wave,
        y: ic.y + Math.sin(a) * ry * wave,
      });
      shallow.push({
        x: ic.x + Math.cos(a) * (rx * wave + 44),
        y: ic.y + Math.sin(a) * (ry * wave + 38),
      });
    }
    landPolygons.push(land);
    shallowPolygons.push(shallow);
  }

  // Connect all outer islands to central hub (0) + select ring fords so pathing is always robust
  const edgePairs: [number, number][] = [];
  for (let i = 1; i < islandCount; i++) {
    edgePairs.push([0, i]);
  }
  // Add ring bridges between neighboring outer islands so units don't bottleneck strictly through hub
  const ringStep = outerCount >= 5 ? 2 : 2;
  for (let i = 0; i < outerCount; i++) {
    if (i % ringStep === 0 || outerCount <= 3) {
      const next = (i + 1) % outerCount;
      const a = 1 + i;
      const b = 1 + next;
      if (distance(islandCenters[a].x, islandCenters[a].y, islandCenters[b].x, islandCenters[b].y) < radiusX * 1.45) {
        edgePairs.push([a, b]);
      }
    }
  }

  const fordPolygons: Vec2[][] = [];
  const bridgeWaypoints: BridgeWaypoint[] = [];
  const fordHalfWidth = sizeLevel === 1 ? 82 : sizeLevel === 2 ? 88 : 96; // >= 164px wide navigable fords!

  for (const [ia, ib] of edgePairs) {
    const ca = islandCenters[ia];
    const cb = islandCenters[ib];
    const dist = distance(ca.x, ca.y, cb.x, cb.y);
    if (dist < 60) continue;
    const ux = (cb.x - ca.x) / dist;
    const uy = (cb.y - ca.y) / dist;
    const nx = -uy;
    const ny = ux;

    // Anchor bridge endpoints well inside both islands so zero gap can ever appear
    const startOffset = Math.max(20, islandRadii[ia] * 0.35);
    const endOffset = Math.max(20, islandRadii[ib] * 0.35);
    const ax = ca.x + ux * startOffset;
    const ay = ca.y + uy * startOffset;
    const bx = cb.x - ux * endOffset;
    const by = cb.y - uy * endOffset;
    const mid = { x: (ax + bx) * 0.5, y: (ay + by) * 0.5 };

    const perpJitter = (rng() - 0.5) * 28;
    const midBend = { x: mid.x + nx * perpJitter, y: mid.y + ny * perpJitter };

    // Build 6-point flared sandy ford causeway polygon (wider near island mouths)
    const poly: Vec2[] = [
      { x: ax + nx * (fordHalfWidth * 1.18), y: ay + ny * (fordHalfWidth * 1.18) },
      { x: midBend.x + nx * fordHalfWidth, y: midBend.y + ny * fordHalfWidth },
      { x: bx + nx * (fordHalfWidth * 1.18), y: by + ny * (fordHalfWidth * 1.18) },
      { x: bx - nx * (fordHalfWidth * 1.18), y: by - ny * (fordHalfWidth * 1.18) },
      { x: midBend.x - nx * fordHalfWidth, y: midBend.y - ny * fordHalfWidth },
      { x: ax - nx * (fordHalfWidth * 1.18), y: ay - ny * (fordHalfWidth * 1.18) },
    ];
    fordPolygons.push(poly);
    bridgeWaypoints.push({
      a: ca,
      mid: midBend,
      b: cb,
      islandA: ia,
      islandB: ib,
    });
  }

  // Assign HQs evenly across distinct islands (prioritizing outer islands first, then hub or extra slots)
  const hqPositions: Vec2[] = [];
  const islandHqCounts = new Array<number>(islandCount).fill(0);
  const slotOrder: number[] = [];
  for (let i = 1; i < islandCount; i++) slotOrder.push(i);
  slotOrder.push(0);

  const chosenIslands: number[] = [];
  const islandTargetCounts = new Array<number>(islandCount).fill(0);
  for (let h = 0; h < totalHqs; h++) {
    let chosenIsl = slotOrder[h % slotOrder.length];
    let minAssigned = Infinity;
    for (const isl of slotOrder) {
      if (islandTargetCounts[isl] < minAssigned) {
        minAssigned = islandTargetCounts[isl];
        chosenIsl = isl;
      }
    }
    islandTargetCounts[chosenIsl]++;
    chosenIslands.push(chosenIsl);
  }

  for (let h = 0; h < totalHqs; h++) {
    const chosenIsl = chosenIslands[h];
    const priorOnIsland = islandHqCounts[chosenIsl];
    islandHqCounts[chosenIsl]++;
    const multiOnIsland = islandTargetCounts[chosenIsl] > 1;

    const ic = islandCenters[chosenIsl];
    const poly = landPolygons[chosenIsl];
    const irx = islandAxes[chosenIsl].rx;
    const iry = islandAxes[chosenIsl].ry;
    const clearance = sizeLevel === 1 ? 68 : 82;

    let bestSpot: Vec2 | null = null;
    let bestMinDist = -1;

    for (let attempt = 0; attempt < 140; attempt++) {
      const ang = rng() * Math.PI * 2;
      const rad = multiOnIsland
        ? 0.26 + rng() * 0.32
        : priorOnIsland === 0
          ? rng() * 0.34
          : 0.24 + rng() * 0.30;
      const cx = ic.x + Math.cos(ang) * irx * rad;
      const cy = ic.y + Math.sin(ang) * iry * rad;
      if (!isSpotSafeInsidePoly(cx, cy, poly, clearance)) continue;

      const minDist =
        hqPositions.length === 0
          ? 9999
          : Math.min(...hqPositions.map((p) => distance(p.x, p.y, cx, cy)));
      if (minDist > bestMinDist) {
        bestMinDist = minDist;
        bestSpot = { x: cx, y: cy };
      }
    }

    if (!bestSpot || bestMinDist < 420) {
      for (let k = 0; k < 24; k++) {
        const ang = (k / 24) * Math.PI * 2;
        for (const rad of [0.35, 0.5, 0.2]) {
          const cx = ic.x + Math.cos(ang) * irx * rad;
          const cy = ic.y + Math.sin(ang) * iry * rad;
          if (!isSpotSafeInsidePoly(cx, cy, poly, clearance * 0.8)) continue;
          const minDist =
            hqPositions.length === 0
              ? 9999
              : Math.min(...hqPositions.map((p) => distance(p.x, p.y, cx, cy)));
          if (minDist > bestMinDist) {
            bestMinDist = minDist;
            bestSpot = { x: cx, y: cy };
          }
        }
      }
    }

    hqPositions.push(bestSpot ?? { x: ic.x, y: ic.y });
  }

  return {
    landPolygons,
    shallowPolygons,
    fordPolygons,
    bridgeWaypoints,
    islandCenters,
    islandRadii,
    hqPositions,
  };
}

export function generateIslandMap(
  seedInput?: number,
  sizeLevel: MapSizeLevel = 3,
  botCount = 1,
  forcedShape?: IslandShape,
  terrainTemplate: TerrainTemplate = 'random',
  coverDensity: CoverDensity = 'medium'
): MapData {
  const seed = seedInput ?? Math.floor(100000 + Math.random() * 899999);
  const rng = createRng(seed);

  const cfg = MAP_SIZE_CONFIGS[sizeLevel] ?? MAP_SIZE_CONFIGS[3];
  const width = cfg.width;
  const height = cfg.height;
  const center: Vec2 = { x: width / 2, y: height / 2 };
  const radiusX = cfg.rx;
  const radiusY = cfg.ry;
  const totalHqs = 1 + Math.max(1, Math.min(11, botCount));

  // Resolve concrete terrain template deterministically
  let resolvedTerrain: Exclude<TerrainTemplate, 'random'>;
  if (terrainTemplate === 'random') {
    if (forcedShape) {
      resolvedTerrain =
        forcedShape === 'ridge' ? 'ridges' : forcedShape === 'fjord' ? 'cliffs' : 'plains';
    } else {
      resolvedTerrain = CONCRETE_TERRAINS[Math.floor(rng() * CONCRETE_TERRAINS.length)];
    }
  } else {
    resolvedTerrain = terrainTemplate;
  }

  let shape: IslandShape;
  if (forcedShape) {
    shape = forcedShape;
  } else if (resolvedTerrain === 'ridges') {
    shape = rng() < 0.65 ? 'ridge' : 'hourglass';
  } else if (resolvedTerrain === 'cliffs') {
    shape = rng() < 0.6 ? 'fjord' : 'bastion';
  } else if (resolvedTerrain === 'plains') {
    shape = rng() < 0.55 ? 'bastion' : 'crescent';
  } else {
    shape = ISLAND_SHAPES[Math.floor(rng() * ISLAND_SHAPES.length)];
  }

  let islandPolygon: Vec2[] = [];
  let shallowPolygon: Vec2[] = [];
  let landPolygons: Vec2[][] = [];
  let shallowPolygons: Vec2[][] = [];
  let fordPolygons: Vec2[][] = [];
  let bridgeWaypoints: BridgeWaypoint[] = [];
  let bestHqs: Vec2[] = [];
  let mainAngle = 0;

  if (resolvedTerrain === 'archipelago') {
    const arch = generateArchipelagoGeometry(rng, center, radiusX, radiusY, sizeLevel, totalHqs);
    landPolygons = arch.landPolygons;
    shallowPolygons = arch.shallowPolygons;
    fordPolygons = arch.fordPolygons;
    bridgeWaypoints = arch.bridgeWaypoints;
    islandPolygon = arch.landPolygons[0] ?? [];
    shallowPolygon = arch.shallowPolygons[0] ?? [];
    bestHqs = arch.hqPositions;
  } else {
    const geom = generateSingleIslandGeometry(
      rng,
      center,
      radiusX,
      radiusY,
      shape,
      resolvedTerrain
    );
    islandPolygon = geom.islandPolygon;
    shallowPolygon = geom.shallowPolygon;
    mainAngle = geom.mainAngle;
    landPolygons = [islandPolygon];
    shallowPolygons = [shallowPolygon];

    // Safely place 1 + botCount HQs inside the single island with generous clearance
    const inlandClearance = sizeLevel === 1 ? 84 : sizeLevel === 2 ? 98 : 114;
    const inlandCandidates: Vec2[] = [];
    for (let i = 0; i < 1400; i++) {
      const a = rng() * Math.PI * 2;
      const r = 0.2 + rng() * 0.7;
      const cx = center.x + Math.cos(a) * radiusX * r;
      const cy = center.y + Math.sin(a) * radiusY * r;
      if (isSpotSafeInsidePoly(cx, cy, islandPolygon, inlandClearance)) {
        inlandCandidates.push({ x: cx, y: cy });
      }
    }
    if (inlandCandidates.length < totalHqs * 3) {
      for (const r of [0.28, 0.46, 0.64, 0.78]) {
        const ringSteps = Math.max(16, totalHqs * 3);
        for (let i = 0; i < ringSteps; i++) {
          const a = (i / ringSteps) * Math.PI * 2;
          const cx = center.x + Math.cos(a) * radiusX * r;
          const cy = center.y + Math.sin(a) * radiusY * r;
          if (isSpotSafeInsidePoly(cx, cy, islandPolygon, inlandClearance * 0.72)) {
            inlandCandidates.push({ x: cx, y: cy });
          }
        }
      }
    }
    if (inlandCandidates.length === 0) {
      inlandCandidates.push({ x: center.x, y: center.y });
    }

    const desiredMinDist =
      Math.min(radiusX, radiusY) *
      (totalHqs === 2
        ? 1.14
        : totalHqs === 3
          ? 0.94
          : totalHqs === 4
            ? 0.78
            : totalHqs === 5
              ? 0.66
              : totalHqs <= 7
                ? 0.54
                : totalHqs <= 9
                  ? 0.44
                  : 0.36);

    let bestMinPairDist = -1;
    for (let attempt = 0; attempt < 320; attempt++) {
      const chosen: Vec2[] = [];
      const baseAngle = rng() * Math.PI * 2;
      for (let slot = 0; slot < totalHqs; slot++) {
        const targetAngle = baseAngle + (slot / totalHqs) * Math.PI * 2 + (rng() - 0.5) * 0.45;
        let bestSpot: Vec2 | null = null;
        let bestScore = -Infinity;

        const batchLimit = Math.min(84, inlandCandidates.length);
        for (let k = 0; k < batchLimit; k++) {
          const cand = inlandCandidates[Math.floor(rng() * inlandCandidates.length)];
          const minToExisting =
            chosen.length === 0
              ? 9999
              : Math.min(...chosen.map((p) => distance(p.x, p.y, cand.x, cand.y)));
          const angleToCenter = Math.atan2(cand.y - center.y, cand.x - center.x);
          const angleDiff = Math.abs(
            Math.atan2(Math.sin(angleToCenter - targetAngle), Math.cos(angleToCenter - targetAngle))
          );
          const radial = Math.hypot(
            (cand.x - center.x) / radiusX,
            (cand.y - center.y) / radiusY
          );
          const score =
            (chosen.length === 0 ? radial * 240 : minToExisting) - angleDiff * 110;
          if (score > bestScore) {
            bestScore = score;
            bestSpot = cand;
          }
        }
        if (bestSpot) chosen.push(bestSpot);
      }

      if (chosen.length === totalHqs) {
        let minPair = Infinity;
        for (let i = 0; i < chosen.length; i++) {
          for (let j = i + 1; j < chosen.length; j++) {
            minPair = Math.min(minPair, distance(chosen[i].x, chosen[i].y, chosen[j].x, chosen[j].y));
          }
        }
        if (minPair > bestMinPairDist) {
          bestMinPairDist = minPair;
          bestHqs = chosen;
          if (minPair >= desiredMinDist * 1.04 && attempt > 24) break;
        }
      }
    }

    if (bestHqs.length < totalHqs) {
      bestHqs = [];
      for (let i = 0; i < totalHqs; i++) {
        let bestCand = inlandCandidates[0];
        let bestMinD = -1;
        for (const cand of inlandCandidates) {
          const d =
            bestHqs.length === 0
              ? 9999
              : Math.min(...bestHqs.map((p) => distance(p.x, p.y, cand.x, cand.y)));
          if (d > bestMinD) {
            bestMinD = d;
            bestCand = cand;
          }
        }
        bestHqs.push(bestCand);
      }
    }
  }

  // Build obstacles respecting coverDensity + resolvedTerrain + HQ safety + clear Archipelago fords
  const obstacles: Obstacle[] = [];
  let obsCounter = 1;
  const hqClearance = sizeLevel === 1 ? 148 : 168;

  const isOnAnyLandPoly = (x: number, y: number): boolean => {
    for (const poly of landPolygons) {
      if (pointInPolygon(x, y, poly)) return true;
    }
    return false;
  };

  const isNearAnyFord = (x: number, y: number, pad: number): boolean => {
    for (const bw of bridgeWaypoints) {
      const d1 = pointToSegmentDist(x, y, bw.a.x, bw.a.y, bw.mid.x, bw.mid.y);
      const d2 = pointToSegmentDist(x, y, bw.mid.x, bw.mid.y, bw.b.x, bw.b.y);
      if (Math.min(d1, d2) < pad) return true;
    }
    return false;
  };

  const tryAddObstacle = (
    type: ObstacleType,
    minR: number,
    maxR: number,
    jaggedness: number,
    verts: number,
    minGap: number,
    biasMode: 'uniform' | 'center' | 'spine' = 'uniform'
  ) => {
    for (let t = 0; t < 64; t++) {
      let x = center.x;
      let y = center.y;
      if (biasMode === 'spine') {
        const along = (rng() - 0.5) * 1.35 * radiusX;
        const across = (rng() - 0.5) * 0.52 * radiusY;
        x = center.x + Math.cos(mainAngle) * along - Math.sin(mainAngle) * across;
        y = center.y + Math.sin(mainAngle) * along + Math.cos(mainAngle) * across;
      } else {
        const a = rng() * Math.PI * 2;
        const radialMax = biasMode === 'center' ? 0.65 : 0.89;
        const distFactor = Math.sqrt(rng()) * radialMax;
        x = center.x + Math.cos(a) * radiusX * distFactor;
        y = center.y + Math.sin(a) * radiusY * distFactor;
      }
      const radius = minR + rng() * (maxR - minR);

      if (!isOnAnyLandPoly(x, y)) continue;
      let insideCoast = true;
      for (let k = 0; k < 6; k++) {
        const ka = (k / 6) * Math.PI * 2;
        if (!isOnAnyLandPoly(x + Math.cos(ka) * (radius + 26), y + Math.sin(ka) * (radius + 26))) {
          insideCoast = false;
          break;
        }
      }
      if (!insideCoast) continue;

      // Never place blocking terrain inside or near Archipelago ford mouths
      if (bridgeWaypoints.length > 0 && isNearAnyFord(x, y, radius + 115)) {
        continue;
      }

      let tooCloseToHq = false;
      for (const hq of bestHqs) {
        if (distance(x, y, hq.x, hq.y) < radius + hqClearance) {
          tooCloseToHq = true;
          break;
        }
      }
      if (tooCloseToHq) continue;

      let overlaps = false;
      for (const existing of obstacles) {
        if (existing.type === 'plateau' && (type === 'tree' || type === 'rock')) {
          if (distance(x, y, existing.x, existing.y) < existing.radius + radius + 12) {
            overlaps = true;
            break;
          }
        } else if (distance(x, y, existing.x, existing.y) < existing.radius + radius + minGap) {
          overlaps = true;
          break;
        }
      }
      if (overlaps) continue;

      obstacles.push({
        id: `obs_${obsCounter++}`,
        type,
        x,
        y,
        radius,
        rotation: rng() * Math.PI * 2,
        points: makeBlobPolygon(rng, radius, verts, jaggedness),
        heightLevel: type === 'plateau' ? 1 : 0,
      });
      return true;
    }
    return false;
  };

  const densityMult = coverDensity === 'low' ? 0.44 : coverDensity === 'high' ? 1.72 : 1.0;
  const s = cfg.obsScale * densityMult;

  const terrainMults =
    resolvedTerrain === 'plains'
      ? { plateau: 0.42, boulder: 0.24, rough: 0.72, tree: 0.85, rock: 0.24 }
      : resolvedTerrain === 'cliffs'
        ? { plateau: 1.45, boulder: 1.8, rough: 1.05, tree: 0.8, rock: 1.85 }
        : resolvedTerrain === 'ridges'
          ? { plateau: 1.25, boulder: 1.05, rough: 1.0, tree: 0.9, rock: 1.15 }
          : resolvedTerrain === 'archipelago'
            ? { plateau: 0.72, boulder: 0.68, rough: 0.85, tree: 0.9, rock: 0.8 }
            : { plateau: 1.0, boulder: 1.0, rough: 1.0, tree: 1.0, rock: 1.0 };

  const minFloor = coverDensity === 'low' ? 1 : 3;
  const plateauCount = Math.max(
    minFloor,
    Math.round((4 + Math.floor(rng() * 3)) * s * terrainMults.plateau)
  );
  for (let i = 0; i < plateauCount; i++) {
    tryAddObstacle(
      'plateau',
      68,
      114,
      0.2,
      10,
      46,
      resolvedTerrain === 'ridges' ? 'spine' : resolvedTerrain === 'cliffs' ? 'center' : 'uniform'
    );
  }

  const boulderCount = Math.max(
    coverDensity === 'low' && resolvedTerrain === 'plains' ? 1 : minFloor,
    Math.round((9 + Math.floor(rng() * 5)) * s * terrainMults.boulder)
  );
  for (let i = 0; i < boulderCount; i++) {
    tryAddObstacle(
      'boulder',
      26,
      44,
      0.28,
      8,
      30,
      resolvedTerrain === 'cliffs' ? 'center' : 'uniform'
    );
  }

  const roughCount = Math.max(
    minFloor,
    Math.round((6 + Math.floor(rng() * 4)) * s * terrainMults.rough)
  );
  for (let i = 0; i < roughCount; i++) {
    tryAddObstacle('rough', 46, 78, 0.24, 9, 22);
  }

  const treeCount = Math.max(
    minFloor + 1,
    Math.round((15 + Math.floor(rng() * 7)) * s * terrainMults.tree)
  );
  for (let i = 0; i < treeCount; i++) {
    tryAddObstacle('tree', 21, 36, 0.22, 7, 15);
  }

  const rockCount = Math.max(
    coverDensity === 'low' && resolvedTerrain === 'plains' ? 1 : minFloor,
    Math.round((14 + Math.floor(rng() * 7)) * s * terrainMults.rock)
  );
  for (let i = 0; i < rockCount; i++) {
    tryAddObstacle(
      'rock',
      16,
      27,
      0.3,
      6,
      16,
      resolvedTerrain === 'cliffs' ? 'center' : 'uniform'
    );
  }

  return {
    seed,
    sizeLevel,
    shape,
    terrainTemplate,
    resolvedTerrain,
    coverDensity,
    width,
    height,
    islandPolygon,
    shallowPolygon,
    landPolygons,
    shallowPolygons,
    fordPolygons,
    bridgeWaypoints,
    islandCenter: center,
    islandRadiusX: radiusX,
    islandRadiusY: radiusY,
    obstacles,
    hqPositions: bestHqs,
  };
}

export function isPointOnIsland(map: MapData, x: number, y: number): boolean {
  if (map.landPolygons && map.landPolygons.length > 0) {
    for (const poly of map.landPolygons) {
      if (pointInPolygon(x, y, poly)) return true;
    }
    if (map.fordPolygons) {
      for (const ford of map.fordPolygons) {
        if (pointInPolygon(x, y, ford)) return true;
      }
    }
    return false;
  }
  return pointInPolygon(x, y, map.islandPolygon);
}

/**
 * Resolves an intermediate walkable waypoint when a straight ground path between
 * `(fromX, fromY)` and `(toX, toY)` crosses ocean (used on Archipelago fords).
 */
export function findGroundNavigationTarget(
  map: MapData,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number
): Vec2 | null {
  if (!map.bridgeWaypoints || map.bridgeWaypoints.length === 0) return null;

  // Quick line-of-land check: if all points along segment are walkable land/ford, march directly
  const samples = 10;
  let crossesWater = false;
  for (let i = 1; i < samples; i++) {
    const t = i / samples;
    const sx = fromX + (toX - fromX) * t;
    const sy = fromY + (toY - fromY) * t;
    if (!isPointOnIsland(map, sx, sy)) {
      crossesWater = true;
      break;
    }
  }
  if (!crossesWater) return null;

  const findIslandIndex = (px: number, py: number): number => {
    for (let i = 0; i < map.landPolygons.length; i++) {
      if (pointInPolygon(px, py, map.landPolygons[i])) return i;
    }
    // Check if standing on a ford bridge: pick whichever connected endpoint is closer
    let bestIdx = 0;
    let bestDist = Infinity;
    for (const bw of map.bridgeWaypoints) {
      const da = distance(px, py, bw.a.x, bw.a.y);
      if (da < bestDist) {
        bestDist = da;
        bestIdx = bw.islandA;
      }
      const db = distance(px, py, bw.b.x, bw.b.y);
      if (db < bestDist) {
        bestDist = db;
        bestIdx = bw.islandB;
      }
    }
    return bestIdx;
  };

  const startIsl = findIslandIndex(fromX, fromY);
  const goalIsl = findIslandIndex(toX, toY);

  if (startIsl === goalIsl) {
    // Steer gently around concave coast via nearest bridge center if needed
    return null;
  }

  // BFS on tiny 3..6 island graph to find first bridge toward goalIsl
  const adj = new Map<number, { next: number; bw: BridgeWaypoint }[]>();
  for (const bw of map.bridgeWaypoints) {
    if (!adj.has(bw.islandA)) adj.set(bw.islandA, []);
    if (!adj.has(bw.islandB)) adj.set(bw.islandB, []);
    adj.get(bw.islandA)!.push({ next: bw.islandB, bw });
    adj.get(bw.islandB)!.push({ next: bw.islandA, bw });
  }

  const queue: number[] = [startIsl];
  const parent = new Map<number, { prev: number; bw: BridgeWaypoint }>();
  const visited = new Set<number>([startIsl]);

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (cur === goalIsl) break;
    for (const edge of adj.get(cur) ?? []) {
      if (!visited.has(edge.next)) {
        visited.add(edge.next);
        parent.set(edge.next, { prev: cur, bw: edge.bw });
        queue.push(edge.next);
      }
    }
  }

  if (!parent.has(goalIsl)) return null;

  // Walk back to extract the very first bridge edge from startIsl
  let cur = goalIsl;
  let firstBw: BridgeWaypoint | null = null;
  let nextIsl = goalIsl;
  while (cur !== startIsl) {
    const p = parent.get(cur);
    if (!p) break;
    firstBw = p.bw;
    nextIsl = cur;
    cur = p.prev;
  }
  if (!firstBw) return null;

  const targetAnchor = firstBw.islandB === nextIsl ? firstBw.b : firstBw.a;
  const distToMid = distance(fromX, fromY, firstBw.mid.x, firstBw.mid.y);
  const distMidToDest = distance(firstBw.mid.x, firstBw.mid.y, toX, toY);
  const distMeToDest = distance(fromX, fromY, toX, toY);

  // Move across the ford midpoint first, then toward the destination island anchor
  if (distToMid > 58 && distMeToDest > distMidToDest * 0.7) {
    return firstBw.mid;
  }
  return targetAnchor;
}

/**
 * Generates a fresh, well-separated arrangement of bot HQ coordinates on an existing map
 * (keeping island geometry, seed, obstacles, and Player HQ intact) so clicking the active
 * bot count again gives players a new tactical spawn layout.
 */
export function reshuffleBotPositionsOnMap(
  map: MapData,
  botCount: number,
  salt: number,
  reshufflePlayer = false
): Vec2[] {
  const safeCount = Math.max(1, Math.min(11, botCount));
  const prevPlayerPos: Vec2 = map.hqPositions[0] ?? {
    x: map.islandCenter.x - map.islandRadiusX * 0.42,
    y: map.islandCenter.y,
  };
  const prevBots = map.hqPositions.slice(1, 1 + safeCount);

  const mixedSeed =
    (map.seed ^ Math.imul(salt + 1, 0x9e3779b1) ^ Math.imul(safeCount + 3, 0x85ebca6b)) >>> 0;
  const rng = createRng(mixedSeed || 1337);

  const obsClearance = (x: number, y: number): boolean => {
    for (const obs of map.obstacles) {
      if (obs.type === 'rough') continue;
      if (distance(x, y, obs.x, obs.y) < obs.radius + 54) {
        return false;
      }
    }
    return true;
  };

  const fordClearance = (x: number, y: number): boolean => {
    for (const bw of map.bridgeWaypoints ?? []) {
      const d1 = pointToSegmentDist(x, y, bw.a.x, bw.a.y, bw.mid.x, bw.mid.y);
      const d2 = pointToSegmentDist(x, y, bw.mid.x, bw.mid.y, bw.b.x, bw.b.y);
      if (Math.min(d1, d2) < 92) return false;
    }
    return true;
  };

  const landList =
    map.landPolygons && map.landPolygons.length > 0 ? map.landPolygons : [map.islandPolygon];
  const coastClearance = map.sizeLevel === 1 ? 68 : map.sizeLevel === 2 ? 84 : 96;

  // Build valid inland candidate pool across all land polygons
  const candidates: Vec2[] = [];
  for (let pIdx = 0; pIdx < landList.length; pIdx++) {
    const poly = landList[pIdx];
    if (poly.length < 3) continue;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const pt of poly) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
    const perPolySamples = landList.length > 1 ? 220 : 1000;
    for (let s = 0; s < perPolySamples; s++) {
      const cx = minX + rng() * Math.max(1, maxX - minX);
      const cy = minY + rng() * Math.max(1, maxY - minY);
      if (!isSpotSafeInsidePoly(cx, cy, poly, coastClearance)) continue;
      if (!obsClearance(cx, cy)) continue;
      if (!fordClearance(cx, cy)) continue;
      candidates.push({ x: cx, y: cy });
    }
  }

  // Fallback relaxed candidates (ignoring coast clearance slightly if dense map)
  if (candidates.length < safeCount * 4) {
    for (const poly of landList) {
      for (let s = 0; s < 160; s++) {
        const pt = poly[Math.floor(rng() * poly.length)];
        const cx = pt.x + (map.islandCenter.x - pt.x) * (0.28 + rng() * 0.45);
        const cy = pt.y + (map.islandCenter.y - pt.y) * (0.28 + rng() * 0.45);
        if (pointInPolygon(cx, cy, poly) && obsClearance(cx, cy)) {
          candidates.push({ x: cx, y: cy });
        }
      }
    }
  }

  let playerPos: Vec2 = prevPlayerPos;
  if (reshufflePlayer) {
    if (candidates.length > 0) {
      const targetAngle =
        Math.atan2(prevPlayerPos.y - map.islandCenter.y, prevPlayerPos.x - map.islandCenter.x) +
        Math.PI * (0.45 + rng() * 1.1);
      let bestPlayerCand = prevPlayerPos;
      let bestPlayerScore = -Infinity;
      const sampleCount = Math.min(80, candidates.length);
      for (let k = 0; k < sampleCount; k++) {
        const cand = candidates[Math.floor(rng() * candidates.length)];
        const moveFromOld = distance(cand.x, cand.y, prevPlayerPos.x, prevPlayerPos.y);
        const ang = Math.atan2(cand.y - map.islandCenter.y, cand.x - map.islandCenter.x);
        const angDiff = Math.abs(Math.atan2(Math.sin(ang - targetAngle), Math.cos(ang - targetAngle)));
        const score = Math.min(480, moveFromOld) - angDiff * 90 + rng() * 32;
        if (score > bestPlayerScore) {
          bestPlayerScore = score;
          bestPlayerCand = cand;
        }
      }
      playerPos = bestPlayerCand;
    } else {
      const newAng =
        Math.atan2(prevPlayerPos.y - map.islandCenter.y, prevPlayerPos.x - map.islandCenter.x) +
        Math.PI * 0.72;
      playerPos = {
        x: map.islandCenter.x + Math.cos(newAng) * map.islandRadiusX * 0.42,
        y: map.islandCenter.y + Math.sin(newAng) * map.islandRadiusY * 0.42,
      };
    }
  }

  let bestBots: Vec2[] = [];
  let bestScore = -Infinity;

  // Evaluate salted randomized layouts prioritizing separation AND novelty vs previous bot positions
  const trials = 180;
  for (let t = 0; t < trials; t++) {
    const chosen: Vec2[] = [];
    const baseAngle = rng() * Math.PI * 2;

    for (let b = 0; b < safeCount; b++) {
      const sectorAng = baseAngle + ((b + 0.5) / safeCount) * Math.PI * 2 + (rng() - 0.5) * 0.7;
      let pick: Vec2 | null = null;
      let pickScore = -Infinity;

      const batchSize = Math.min(64, candidates.length);
      for (let k = 0; k < batchSize; k++) {
        const cand = candidates[Math.floor(rng() * candidates.length)];
        const distToPlayer = distance(cand.x, cand.y, playerPos.x, playerPos.y);
        const minToOtherBots =
          chosen.length === 0
            ? Infinity
            : Math.min(...chosen.map((p) => distance(p.x, p.y, cand.x, cand.y)));
        const minPair = Math.min(distToPlayer, minToOtherBots);

        const ang = Math.atan2(cand.y - map.islandCenter.y, cand.x - map.islandCenter.x);
        const angDiff = Math.abs(Math.atan2(Math.sin(ang - sectorAng), Math.cos(ang - sectorAng)));

        const prev = prevBots[b];
        const moveDist = prev ? distance(cand.x, cand.y, prev.x, prev.y) : 180;
        const noveltyBonus = Math.min(220, moveDist) * 0.55;

        const score = minPair - angDiff * 70 + noveltyBonus + rng() * 26;
        if (score > pickScore) {
          pickScore = score;
          pick = cand;
        }
      }

      if (pick) chosen.push(pick);
    }

    if (chosen.length === safeCount) {
      const allHqs = [playerPos, ...chosen];
      let minPair = Infinity;
      for (let i = 0; i < allHqs.length; i++) {
        for (let j = i + 1; j < allHqs.length; j++) {
          minPair = Math.min(minPair, distance(allHqs[i].x, allHqs[i].y, allHqs[j].x, allHqs[j].y));
        }
      }
      let avgDisplacement = 0;
      for (let i = 0; i < chosen.length; i++) {
        const prev = prevBots[i];
        avgDisplacement += prev ? distance(chosen[i].x, chosen[i].y, prev.x, prev.y) : 200;
      }
      avgDisplacement /= chosen.length;

      const totalScore = minPair + Math.min(260, avgDisplacement) * 0.65;
      if (totalScore > bestScore) {
        bestScore = totalScore;
        bestBots = chosen;
      }
    }
  }

  if (bestBots.length < safeCount) {
    bestBots = [];
    for (let i = 0; i < safeCount; i++) {
      if (candidates.length > 0) {
        const existing = [playerPos, ...bestBots];
        let bestCand = candidates[0];
        let bestMinD = -1;
        for (const cand of candidates) {
          const d = Math.min(...existing.map((p) => distance(p.x, p.y, cand.x, cand.y)));
          if (d > bestMinD) {
            bestMinD = d;
            bestCand = cand;
          }
        }
        bestBots.push(bestCand);
      } else {
        const a = (i / safeCount) * Math.PI * 2;
        bestBots.push({
          x: map.islandCenter.x + Math.cos(a) * map.islandRadiusX * 0.44,
          y: map.islandCenter.y + Math.sin(a) * map.islandRadiusY * 0.44,
        });
      }
    }
  }

  return [playerPos, ...bestBots];
}

/**
 * Appends additional well-separated HQ slots on an existing map while keeping all
 * previously placed HQ positions completely unchanged (used when expanding slots across format changes).
 */
export function extendHqPositionsOnMap(
  map: MapData,
  targetTotalHqs: number,
  salt = 0
): Vec2[] {
  const clampedTarget = Math.max(2, Math.min(12, Math.round(targetTotalHqs)));
  const existing = map.hqPositions.map((p) => ({ x: p.x, y: p.y }));
  if (existing.length >= clampedTarget) {
    return existing;
  }

  const mixedSeed =
    (map.seed ^ Math.imul(salt + 17, 0x9e3779b1) ^ Math.imul(clampedTarget + 5, 0x85ebca6b)) >>> 0;
  const rng = createRng(mixedSeed || 4242);

  const obsClearance = (x: number, y: number): boolean => {
    for (const obs of map.obstacles) {
      if (obs.type === 'rough') continue;
      if (distance(x, y, obs.x, obs.y) < obs.radius + 54) {
        return false;
      }
    }
    return true;
  };

  const fordClearance = (x: number, y: number): boolean => {
    for (const bw of map.bridgeWaypoints ?? []) {
      const d1 = pointToSegmentDist(x, y, bw.a.x, bw.a.y, bw.mid.x, bw.mid.y);
      const d2 = pointToSegmentDist(x, y, bw.mid.x, bw.mid.y, bw.b.x, bw.b.y);
      if (Math.min(d1, d2) < 92) return false;
    }
    return true;
  };

  const landList =
    map.landPolygons && map.landPolygons.length > 0 ? map.landPolygons : [map.islandPolygon];
  const coastClearance = map.sizeLevel === 1 ? 68 : map.sizeLevel === 2 ? 84 : 96;

  const candidates: Vec2[] = [];
  for (const poly of landList) {
    if (poly.length < 3) continue;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const pt of poly) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
    const perPolySamples = landList.length > 1 ? 220 : 900;
    for (let s = 0; s < perPolySamples; s++) {
      const cx = minX + rng() * Math.max(1, maxX - minX);
      const cy = minY + rng() * Math.max(1, maxY - minY);
      if (!isSpotSafeInsidePoly(cx, cy, poly, coastClearance)) continue;
      if (!obsClearance(cx, cy)) continue;
      if (!fordClearance(cx, cy)) continue;
      candidates.push({ x: cx, y: cy });
    }
  }

  while (existing.length < clampedTarget) {
    if (candidates.length > 0) {
      let bestCand = candidates[0];
      let bestMinD = -1;
      for (const cand of candidates) {
        const d =
          existing.length === 0
            ? 9999
            : Math.min(...existing.map((p) => distance(p.x, p.y, cand.x, cand.y)));
        if (d > bestMinD) {
          bestMinD = d;
          bestCand = cand;
        }
      }
      existing.push(bestCand);
    } else {
      const idx = existing.length;
      const a = (idx / clampedTarget) * Math.PI * 2;
      existing.push({
        x: map.islandCenter.x + Math.cos(a) * map.islandRadiusX * 0.44,
        y: map.islandCenter.y + Math.sin(a) * map.islandRadiusY * 0.44,
      });
    }
  }

  return existing;
}

