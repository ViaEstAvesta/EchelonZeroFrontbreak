import {
  createDefaultObstacleSettings,
  getDefaultRockStyleForTerrain,
  MAP_SIZE_CONFIGS,
} from './catalog';
import {
  BridgeWaypoint,
  CoverDensity,
  IslandShape,
  MapData,
  MapObstacleSettings,
  MapSizeLevel,
  Obstacle,
  ObstacleCountLevel,
  ObstacleSizeLevel,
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

const OBSTACLE_COUNT_MULT: Record<ObstacleCountLevel, number> = {
  none: 0,
  low: 0.44,
  medium: 1.0,
  high: 1.88,
  max: 3.45,
};

function carveGuaranteedHqPasses(
  obstacles: Obstacle[],
  hqPositions: Vec2[],
  landPolygons: Vec2[][],
  fordPolygons: Vec2[][],
  width: number,
  height: number
): void {
  if (hqPositions.length <= 1) return;
  let hasBoulders = false;
  for (let i = 0; i < obstacles.length; i++) {
    if (obstacles[i].type === 'boulder') {
      hasBoulders = true;
      break;
    }
  }
  if (!hasBoulders) return;

  const cellSize = 26;
  const cols = Math.max(8, Math.ceil(width / cellSize));
  const rows = Math.max(8, Math.ceil(height / cellSize));
  const total = cols * rows;
  const half = cellSize * 0.5;

  const allPolys = [...landPolygons, ...fordPolygons].filter((p) => p.length >= 3);
  const polyBounds = allPolys.map((poly) => {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of poly) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    return { poly, minX, maxX, minY, maxY };
  });

  const landGrid = new Uint8Array(total);
  for (let gy = 0; gy < rows; gy++) {
    const wy = gy * cellSize + half;
    const rowOff = gy * cols;
    for (let gx = 0; gx < cols; gx++) {
      const wx = gx * cellSize + half;
      for (let i = 0; i < polyBounds.length; i++) {
        const b = polyBounds[i];
        if (wx >= b.minX && wx <= b.maxX && wy >= b.minY && wy <= b.maxY) {
          if (pointInPolygon(wx, wy, b.poly)) {
            landGrid[rowOff + gx] = 1;
            break;
          }
        }
      }
    }
  }

  const findNearestLandCell = (wx: number, wy: number): number => {
    const cx = Math.max(0, Math.min(cols - 1, Math.floor(wx / cellSize)));
    const cy = Math.max(0, Math.min(rows - 1, Math.floor(wy / cellSize)));
    if (landGrid[cy * cols + cx] === 1) return cy * cols + cx;
    let bestIdx = cy * cols + cx;
    let bestD = Infinity;
    for (let r = 1; r <= 6; r++) {
      for (let dy = -r; dy <= r; dy++) {
        const ny = cy + dy;
        if (ny < 0 || ny >= rows) continue;
        for (let dx = -r; dx <= r; dx++) {
          const nx = cx + dx;
          if (nx < 0 || nx >= cols) continue;
          const idx = ny * cols + nx;
          if (landGrid[idx] === 1) {
            const d = dx * dx + dy * dy;
            if (d < bestD) {
              bestD = d;
              bestIdx = idx;
            }
          }
        }
      }
      if (bestD < Infinity) return bestIdx;
    }
    return bestIdx;
  };

  const hqCells = hqPositions.map((hq) => findNearestLandCell(hq.x, hq.y));
  const DIRS: readonly [number, number, number][] = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, Math.SQRT2],
    [1, -1, Math.SQRT2],
    [-1, 1, Math.SQRT2],
    [-1, -1, Math.SQRT2],
  ];

  const passable = new Uint8Array(total);
  const bfsVisited = new Uint8Array(total);
  const bfsQueue = new Int32Array(total);

  const computeReachable = (): number[] => {
    passable.set(landGrid);
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      if (obs.type !== 'boulder') continue;
      const rad = obs.radius + 20;
      const radSq = rad * rad;
      const minGx = Math.max(0, Math.floor((obs.x - rad) / cellSize));
      const maxGx = Math.min(cols - 1, Math.floor((obs.x + rad) / cellSize));
      const minGy = Math.max(0, Math.floor((obs.y - rad) / cellSize));
      const maxGy = Math.min(rows - 1, Math.floor((obs.y + rad) / cellSize));
      for (let gy = minGy; gy <= maxGy; gy++) {
        const dy = gy * cellSize + half - obs.y;
        const dySq = dy * dy;
        const rowOff = gy * cols;
        for (let gx = minGx; gx <= maxGx; gx++) {
          const dx = gx * cellSize + half - obs.x;
          if (dx * dx + dySq <= radSq) {
            passable[rowOff + gx] = 0;
          }
        }
      }
    }

    bfsVisited.fill(0);
    const startIdx = hqCells[0];
    passable[startIdx] = 1;
    bfsVisited[startIdx] = 1;
    let head = 0;
    let tail = 0;
    bfsQueue[tail++] = startIdx;

    while (head < tail) {
      const cur = bfsQueue[head++];
      const cx = cur % cols;
      const cy = Math.floor(cur / cols);
      for (let d = 0; d < 8; d++) {
        const dx = DIRS[d][0];
        const dy = DIRS[d][1];
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
        const nIdx = ny * cols + nx;
        if (bfsVisited[nIdx] || passable[nIdx] === 0) continue;
        if (dx !== 0 && dy !== 0) {
          if (passable[cy * cols + nx] === 0 || passable[ny * cols + cx] === 0) continue;
        }
        bfsVisited[nIdx] = 1;
        bfsQueue[tail++] = nIdx;
      }
    }

    const missing: number[] = [];
    for (let k = 1; k < hqCells.length; k++) {
      if (!bfsVisited[hqCells[k]]) {
        missing.push(k);
      }
    }
    return missing;
  };

  let unreachable = computeReachable();
  if (unreachable.length === 0) return;

  // Allocate Dijkstra buffers only if at least one HQ is sealed off
  const cellPenalty = new Float32Array(total);
  const distArr = new Float32Array(total);
  const parentArr = new Int32Array(total);
  const closedArr = new Uint8Array(total);
  const heapIdx = new Int32Array(total);
  const heapDist = new Float32Array(total);
  const heapPos = new Int32Array(total);

  for (let pass = 0; pass < hqPositions.length + 2 && unreachable.length > 0; pass++) {
    cellPenalty.fill(1);
    for (let i = 0; i < total; i++) {
      if (landGrid[i] === 0) cellPenalty[i] = 1e6;
    }
    for (let i = 0; i < obstacles.length; i++) {
      const obs = obstacles[i];
      if (obs.type !== 'boulder') continue;
      const rad = obs.radius + 22;
      const radSq = rad * rad;
      const minGx = Math.max(0, Math.floor((obs.x - rad) / cellSize));
      const maxGx = Math.min(cols - 1, Math.floor((obs.x + rad) / cellSize));
      const minGy = Math.max(0, Math.floor((obs.y - rad) / cellSize));
      const maxGy = Math.min(rows - 1, Math.floor((obs.y + rad) / cellSize));
      for (let gy = minGy; gy <= maxGy; gy++) {
        const dy = gy * cellSize + half - obs.y;
        const dySq = dy * dy;
        const rowOff = gy * cols;
        for (let gx = minGx; gx <= maxGx; gx++) {
          const dx = gx * cellSize + half - obs.x;
          if (dx * dx + dySq <= radSq) {
            cellPenalty[rowOff + gx] += 250;
          }
        }
      }
    }

    const unreachableMask = new Uint8Array(total);
    for (let k = 0; k < unreachable.length; k++) {
      unreachableMask[hqCells[unreachable[k]]] = 1;
    }

    distArr.fill(Infinity);
    parentArr.fill(-1);
    closedArr.fill(0);
    heapPos.fill(-1);
    let heapLen = 0;

    const pushOrDecrease = (cell: number, d: number) => {
      let pos = heapPos[cell];
      if (pos === -1) {
        pos = heapLen++;
        heapIdx[pos] = cell;
        heapDist[pos] = d;
        heapPos[cell] = pos;
      } else if (d < heapDist[pos]) {
        heapDist[pos] = d;
      } else {
        return;
      }
      while (pos > 0) {
        const p = (pos - 1) >> 1;
        if (heapDist[pos] >= heapDist[p]) break;
        const idxA = heapIdx[pos];
        const distA = heapDist[pos];
        heapIdx[pos] = heapIdx[p];
        heapDist[pos] = heapDist[p];
        heapPos[heapIdx[pos]] = pos;
        heapIdx[p] = idxA;
        heapDist[p] = distA;
        heapPos[idxA] = p;
        pos = p;
      }
    };

    const popMin = (): number => {
      const top = heapIdx[0];
      heapPos[top] = -1;
      heapLen--;
      if (heapLen > 0) {
        const lastIdx = heapIdx[heapLen];
        const lastD = heapDist[heapLen];
        let pos = 0;
        while (true) {
          const left = (pos << 1) + 1;
          if (left >= heapLen) break;
          const right = left + 1;
          let smallest = left;
          if (right < heapLen && heapDist[right] < heapDist[left]) {
            smallest = right;
          }
          if (lastD <= heapDist[smallest]) break;
          heapIdx[pos] = heapIdx[smallest];
          heapDist[pos] = heapDist[smallest];
          heapPos[heapIdx[pos]] = pos;
          pos = smallest;
        }
        heapIdx[pos] = lastIdx;
        heapDist[pos] = lastD;
        heapPos[lastIdx] = pos;
      }
      return top;
    };

    // Multi-source Dijkstra from all currently reachable passable cells toward nearest sealed HQ
    for (let i = 0; i < total; i++) {
      if (bfsVisited[i]) {
        distArr[i] = 0;
        pushOrDecrease(i, 0);
      }
    }

    let foundGoal = -1;
    while (heapLen > 0) {
      const cur = popMin();
      if (closedArr[cur]) continue;
      closedArr[cur] = 1;
      if (unreachableMask[cur]) {
        foundGoal = cur;
        break;
      }
      const cx = cur % cols;
      const cy = Math.floor(cur / cols);
      const baseD = distArr[cur];
      for (let d = 0; d < 8; d++) {
        const dx = DIRS[d][0];
        const dy = DIRS[d][1];
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
        const nIdx = ny * cols + nx;
        if (closedArr[nIdx]) continue;
        if (dx !== 0 && dy !== 0) {
          if (landGrid[cy * cols + nx] === 0 && landGrid[ny * cols + cx] === 0) continue;
        }
        const candD = baseD + DIRS[d][2] * cellPenalty[nIdx];
        if (candD < distArr[nIdx]) {
          distArr[nIdx] = candD;
          parentArr[nIdx] = cur;
          pushOrDecrease(nIdx, candD);
        }
      }
    }

    if (foundGoal === -1) break;

    const pathPoints: Vec2[] = [];
    let trace = foundGoal;
    while (trace !== -1) {
      const tx = (trace % cols) * cellSize + half;
      const ty = Math.floor(trace / cols) * cellSize + half;
      pathPoints.push({ x: tx, y: ty });
      trace = parentArr[trace];
    }

    let removedCount = 0;
    for (let i = obstacles.length - 1; i >= 0; i--) {
      const obs = obstacles[i];
      if (obs.type !== 'boulder') continue;
      const clearRadSq = (obs.radius + 42) * (obs.radius + 42);
      let blocksCorridor = false;
      for (let p = 0; p < pathPoints.length; p++) {
        const dx = pathPoints[p].x - obs.x;
        const dy = pathPoints[p].y - obs.y;
        if (dx * dx + dy * dy <= clearRadSq) {
          blocksCorridor = true;
          break;
        }
      }
      if (blocksCorridor) {
        obstacles.splice(i, 1);
        removedCount++;
      }
    }

    if (removedCount === 0) break;
    unreachable = computeReachable();
  }
}

export function generateIslandMap(
  seedInput?: number,
  sizeLevel: MapSizeLevel = 3,
  botCount = 1,
  forcedShape?: IslandShape,
  terrainTemplate: TerrainTemplate = 'random',
  coverDensity: CoverDensity = 'medium',
  obstacleSettingsInput?: MapObstacleSettings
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

  const resolvedObs: MapObstacleSettings = obstacleSettingsInput
    ? {
        rocks: { ...obstacleSettingsInput.rocks },
        forests: { ...obstacleSettingsInput.forests },
        rubble: { ...obstacleSettingsInput.rubble },
        rockStyle: obstacleSettingsInput.rockStyleCustom
          ? obstacleSettingsInput.rockStyle
          : getDefaultRockStyleForTerrain(resolvedTerrain),
        rockStyleCustom: Boolean(obstacleSettingsInput.rockStyleCustom),
      }
    : createDefaultObstacleSettings(coverDensity, resolvedTerrain);

  // Build obstacles respecting per-category counts, massif sizes, rock formation style, HQ safety & clear fords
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

  const canPlaceObstacleAt = (
    type: ObstacleType,
    x: number,
    y: number,
    radius: number,
    minGap: number,
    ignoreIds?: Set<string>
  ): boolean => {
    if (!isOnAnyLandPoly(x, y)) return false;
    const coastPad = type === 'tree' || type === 'rock' ? radius + 16 : radius + 26;
    for (let k = 0; k < 6; k++) {
      const ka = (k / 6) * Math.PI * 2;
      if (!isOnAnyLandPoly(x + Math.cos(ka) * coastPad, y + Math.sin(ka) * coastPad)) {
        return false;
      }
    }
    if (bridgeWaypoints.length > 0 && isNearAnyFord(x, y, radius + 115)) {
      return false;
    }
    for (const hq of bestHqs) {
      if (distance(x, y, hq.x, hq.y) < radius + hqClearance) {
        return false;
      }
    }
    for (const existing of obstacles) {
      if (ignoreIds && ignoreIds.has(existing.id)) continue;
      if (type === 'tree') {
        if (existing.type === 'boulder' || existing.type === 'plateau') {
          if (distance(x, y, existing.x, existing.y) < existing.radius + radius + 8) {
            return false;
          }
        } else if (existing.type === 'rock') {
          if (distance(x, y, existing.x, existing.y) < existing.radius + radius + 4) {
            return false;
          }
        } else if (existing.type === 'tree') {
          const minCenterSep = Math.max(
            (existing.radius + radius) * 0.44,
            existing.radius + radius + minGap
          );
          if (distance(x, y, existing.x, existing.y) < minCenterSep) {
            return false;
          }
        }
      } else if (type === 'rock') {
        if (existing.type === 'rock') {
          const minCenterSep = Math.max(
            (existing.radius + radius) * 0.56,
            existing.radius + radius + minGap
          );
          if (distance(x, y, existing.x, existing.y) < minCenterSep) {
            return false;
          }
        } else if (existing.type !== 'rough') {
          if (distance(x, y, existing.x, existing.y) < existing.radius + radius + 10) {
            return false;
          }
        }
      } else if (existing.type === 'plateau' && type !== 'plateau') {
        if (distance(x, y, existing.x, existing.y) < existing.radius + radius + 14) {
          return false;
        }
      } else if (distance(x, y, existing.x, existing.y) < existing.radius + radius + minGap) {
        return false;
      }
    }
    return true;
  };

  const sampleCandidatePos = (
    biasMode: 'uniform' | 'center' | 'spine' = 'uniform'
  ): { x: number; y: number } => {
    if (biasMode === 'spine') {
      const along = (rng() - 0.5) * 1.38 * radiusX;
      const across = (rng() - 0.5) * 0.62 * radiusY;
      return {
        x: center.x + Math.cos(mainAngle) * along - Math.sin(mainAngle) * across,
        y: center.y + Math.sin(mainAngle) * along + Math.cos(mainAngle) * across,
      };
    }
    const a = rng() * Math.PI * 2;
    const radialMax = biasMode === 'center' ? 0.68 : 0.9;
    const distFactor = Math.sqrt(rng()) * radialMax;
    return {
      x: center.x + Math.cos(a) * radiusX * distFactor,
      y: center.y + Math.sin(a) * radiusY * distFactor,
    };
  };

  const pushObs = (
    type: ObstacleType,
    x: number,
    y: number,
    radius: number,
    jaggedness: number,
    verts: number
  ): Obstacle => {
    const obs: Obstacle = {
      id: `obs_${obsCounter++}`,
      type,
      x,
      y,
      radius,
      rotation: rng() * Math.PI * 2,
      points: makeBlobPolygon(rng, radius, verts, jaggedness),
      heightLevel: type === 'plateau' ? 1 : 0,
    };
    obstacles.push(obs);
    return obs;
  };

  const tryAddObstacle = (
    type: ObstacleType,
    minR: number,
    maxR: number,
    jaggedness: number,
    verts: number,
    minGap: number,
    biasMode: 'uniform' | 'center' | 'spine' = 'uniform'
  ): Obstacle | null => {
    for (let t = 0; t < 64; t++) {
      const pt = sampleCandidatePos(biasMode);
      const radius = minR + rng() * (maxR - minR);
      if (!canPlaceObstacleAt(type, pt.x, pt.y, radius, minGap)) continue;
      return pushObs(type, pt.x, pt.y, radius, jaggedness, verts);
    }
    return null;
  };

  const largeMapBoost = sizeLevel >= 4 ? 1 + (sizeLevel - 3) * 0.16 : 1.0;
  const baseScale = cfg.obsScale * largeMapBoost;

  const terrainMults =
    resolvedTerrain === 'plains'
      ? { plateau: 0.42, boulder: 0.22, rough: 0.72, tree: 0.95, rock: 0.24 }
      : resolvedTerrain === 'cliffs'
        ? { plateau: 1.42, boulder: 1.9, rough: 1.05, tree: 0.78, rock: 1.85 }
        : resolvedTerrain === 'ridges'
          ? { plateau: 1.28, boulder: 1.5, rough: 1.0, tree: 0.95, rock: 1.2 }
          : resolvedTerrain === 'archipelago'
            ? { plateau: 0.72, boulder: 0.72, rough: 0.85, tree: 0.95, rock: 0.8 }
            : { plateau: 1.0, boulder: 1.0, rough: 1.0, tree: 1.0, rock: 1.0 };

  const ROCK_SIZE_CFG: Record<
    ObstacleSizeLevel,
    { minR: number; maxR: number; gap: number; chainBonus: number; plateauMin: number; plateauMax: number }
  > = {
    small: { minR: 17, maxR: 26, gap: 46, chainBonus: 0, plateauMin: 54, plateauMax: 84 },
    normal: { minR: 25, maxR: 42, gap: 56, chainBonus: 1, plateauMin: 68, plateauMax: 114 },
    large: { minR: 34, maxR: 52, gap: 60, chainBonus: 3, plateauMin: 84, plateauMax: 138 },
    giant: { minR: 43, maxR: 64, gap: 64, chainBonus: 5, plateauMin: 98, plateauMax: 162 },
  };
  const rockSpec = ROCK_SIZE_CFG[resolvedObs.rocks.size];
  const rockCountMult = OBSTACLE_COUNT_MULT[resolvedObs.rocks.count];

  if (rockCountMult > 0) {
    const rockMinFloor = resolvedObs.rocks.count === 'low' ? 1 : 3;
    const effPlateauMult =
      resolvedObs.rocks.count === 'max' ? Math.max(1.1, terrainMults.plateau) : terrainMults.plateau;
    const plateauCount = Math.max(
      rockMinFloor,
      Math.round((4 + Math.floor(rng() * 3)) * baseScale * rockCountMult * effPlateauMult)
    );
    for (let i = 0; i < plateauCount; i++) {
      tryAddObstacle(
        'plateau',
        rockSpec.plateauMin,
        rockSpec.plateauMax,
        0.2,
        10,
        50,
        resolvedTerrain === 'ridges' ? 'spine' : resolvedTerrain === 'cliffs' ? 'center' : 'uniform'
      );
    }

    const effBoulderMult =
      resolvedObs.rocks.count === 'max'
        ? Math.max(1.2, terrainMults.boulder)
        : resolvedObs.rocks.count === 'high'
          ? Math.max(0.55, terrainMults.boulder)
          : terrainMults.boulder;
    const maxScaleBonus = resolvedObs.rocks.count === 'max' ? 1.38 : 1.0;
    const sizeMassBonus =
      resolvedObs.rocks.size === 'giant' ? 1.24 : resolvedObs.rocks.size === 'large' ? 1.12 : 1.0;
    const targetBoulders = Math.max(
      resolvedObs.rocks.count === 'low' && resolvedTerrain === 'plains' ? 1 : rockMinFloor,
      Math.round(
        (10 + Math.floor(rng() * 4)) *
          baseScale *
          rockCountMult *
          effBoulderMult *
          maxScaleBonus *
          sizeMassBonus
      )
    );

    const extGap = resolvedObs.rocks.count === 'max' ? Math.max(36, rockSpec.gap - 18) : rockSpec.gap;
    let placedBoulders = 0;
    let ridgeAttempts = 0;

    while (placedBoulders < targetBoulders && ridgeAttempts < targetBoulders * 5) {
      ridgeAttempts++;
      const styleChoice =
        resolvedObs.rockStyle === 'mixed'
          ? ridgeAttempts % 2 === 0
            ? 'ridges'
            : 'boulders'
          : resolvedObs.rockStyle;

      const bias =
        resolvedObs.rocks.count === 'max'
          ? ridgeAttempts % 3 === 0 && resolvedTerrain === 'ridges'
            ? 'spine'
            : 'uniform'
          : resolvedTerrain === 'ridges' || styleChoice === 'ridges'
            ? ridgeAttempts % 2 === 0
              ? 'spine'
              : 'uniform'
            : resolvedTerrain === 'cliffs'
              ? 'center'
              : 'uniform';

      const anchor = tryAddObstacle(
        'boulder',
        rockSpec.minR * 1.05,
        rockSpec.maxR,
        0.28,
        8,
        extGap,
        bias
      );
      if (!anchor) break;
      placedBoulders++;

      if (placedBoulders >= targetBoulders || targetBoulders <= 2) continue;

      const minChain =
        styleChoice === 'ridges'
          ? 3 + Math.floor(rockSpec.chainBonus * 0.65)
          : styleChoice === 'boulders'
            ? 1
            : 2;
      const maxChain =
        styleChoice === 'ridges'
          ? 5 + rockSpec.chainBonus
          : styleChoice === 'boulders'
            ? 2 + Math.floor(rockSpec.chainBonus * 0.4)
            : 3 + rockSpec.chainBonus;

      const chainIds = new Set<string>([anchor.id]);
      const chainTarget = Math.min(
        targetBoulders - placedBoulders,
        Math.max(0, minChain - 1 + Math.floor(rng() * Math.max(1, maxChain - minChain + 1)))
      );

      let prev = anchor;
      let chainDir =
        styleChoice === 'ridges' && resolvedTerrain === 'ridges'
          ? mainAngle + (rng() - 0.5) * 0.95
          : rng() * Math.PI * 2;

      for (let step = 0; step < chainTarget; step++) {
        let added = false;
        for (let retry = 0; retry < 12; retry++) {
          const nextR = rockSpec.minR + rng() * (rockSpec.maxR - rockSpec.minR);
          const turnSpread = styleChoice === 'ridges' ? 0.44 : 1.05;
          const stepAng = chainDir + (rng() - 0.5) * turnSpread;
          const stepFactor = styleChoice === 'ridges' ? 0.54 + rng() * 0.14 : 0.72 + rng() * 0.18;
          const stepDist = (prev.radius + nextR) * stepFactor;
          const nx = prev.x + Math.cos(stepAng) * stepDist;
          const ny = prev.y + Math.sin(stepAng) * stepDist;
          if (!canPlaceObstacleAt('boulder', nx, ny, nextR, extGap, chainIds)) continue;
          const nextObs = pushObs('boulder', nx, ny, nextR, 0.28, 8);
          chainIds.add(nextObs.id);
          prev = nextObs;
          chainDir = stepAng;
          placedBoulders++;
          added = true;
          break;
        }
        if (!added) break;
      }
    }
  }

  const RUBBLE_SIZE_CFG: Record<
    ObstacleSizeLevel,
    {
      minR: number;
      maxR: number;
      clusterMin: number;
      clusterMax: number;
      roughMin: number;
      roughMax: number;
      gap: number;
    }
  > = {
    small: { minR: 12, maxR: 19, clusterMin: 1, clusterMax: 2, roughMin: 30, roughMax: 48, gap: 18 },
    normal: { minR: 16, maxR: 27, clusterMin: 1, clusterMax: 3, roughMin: 46, roughMax: 78, gap: 14 },
    large: { minR: 23, maxR: 35, clusterMin: 3, clusterMax: 5, roughMin: 62, roughMax: 100, gap: 6 },
    giant: { minR: 29, maxR: 44, clusterMin: 5, clusterMax: 9, roughMin: 78, roughMax: 128, gap: -2 },
  };
  const rubbleSpec = RUBBLE_SIZE_CFG[resolvedObs.rubble.size];
  const rubbleCountMult = OBSTACLE_COUNT_MULT[resolvedObs.rubble.count];

  if (rubbleCountMult > 0) {
    const rubbleFloor = resolvedObs.rubble.count === 'low' ? 1 : 3;
    const effRoughMult =
      resolvedObs.rubble.count === 'max' ? Math.max(1.15, terrainMults.rough) : terrainMults.rough;
    const roughCount = Math.max(
      rubbleFloor,
      Math.round((6 + Math.floor(rng() * 4)) * baseScale * rubbleCountMult * effRoughMult)
    );
    for (let i = 0; i < roughCount; i++) {
      tryAddObstacle('rough', rubbleSpec.roughMin, rubbleSpec.roughMax, 0.24, 9, 20);
    }

    const effRockMult =
      resolvedObs.rubble.count === 'max'
        ? Math.max(1.2, terrainMults.rock)
        : resolvedObs.rubble.count === 'high'
          ? Math.max(0.55, terrainMults.rock)
          : terrainMults.rock;
    const sizeRockBonus =
      resolvedObs.rubble.size === 'giant' ? 1.55 : resolvedObs.rubble.size === 'large' ? 1.25 : 1.0;
    const targetRocks = Math.max(
      resolvedObs.rubble.count === 'low' && resolvedTerrain === 'plains' ? 1 : rubbleFloor,
      Math.round((14 + Math.floor(rng() * 7)) * baseScale * rubbleCountMult * effRockMult * sizeRockBonus)
    );

    let placedRocks = 0;
    let rubbleAttempts = 0;
    while (placedRocks < targetRocks && rubbleAttempts < targetRocks * 4) {
      rubbleAttempts++;
      const seedRock = tryAddObstacle(
        'rock',
        rubbleSpec.minR,
        rubbleSpec.maxR,
        0.3,
        6,
        rubbleSpec.gap,
        resolvedTerrain === 'cliffs' ? 'center' : 'uniform'
      );
      if (!seedRock) break;
      placedRocks++;

      const clusterIds = new Set<string>([seedRock.id]);
      const clusterNodes: Obstacle[] = [seedRock];
      const desiredExtra = Math.min(
        targetRocks - placedRocks,
        rubbleSpec.clusterMin -
          1 +
          Math.floor(rng() * Math.max(1, rubbleSpec.clusterMax - rubbleSpec.clusterMin + 1))
      );

      for (let c = 0; c < desiredExtra; c++) {
        for (let retry = 0; retry < 10; retry++) {
          const host = clusterNodes[Math.floor(rng() * clusterNodes.length)];
          const childR = rubbleSpec.minR + rng() * (rubbleSpec.maxR - rubbleSpec.minR);
          const ang = rng() * Math.PI * 2;
          const dist = (host.radius + childR) * (0.68 + rng() * 0.28);
          const rx = host.x + Math.cos(ang) * dist;
          const ry = host.y + Math.sin(ang) * dist;
          let tooPacked = false;
          for (const ex of clusterNodes) {
            if (distance(rx, ry, ex.x, ex.y) < (ex.radius + childR) * 0.56) {
              tooPacked = true;
              break;
            }
          }
          if (tooPacked) continue;
          if (!canPlaceObstacleAt('rock', rx, ry, childR, rubbleSpec.gap, clusterIds)) continue;
          const child = pushObs('rock', rx, ry, childR, 0.3, 6);
          clusterIds.add(child.id);
          clusterNodes.push(child);
          placedRocks++;
          break;
        }
      }
    }
  }

  // Build dense, layered overlapping forest massifs (scalable from small copses to island-blanketing woods)
  const FOREST_SIZE_CFG: Record<
    ObstacleSizeLevel,
    { minR: number; maxR: number; minGrove: number; maxGrove: number; gap: number; areaBoost: number }
  > = {
    small: { minR: 18, maxR: 26, minGrove: 2, maxGrove: 4, gap: 24, areaBoost: 0.9 },
    normal: { minR: 25, maxR: 40, minGrove: 4, maxGrove: 7, gap: 16, areaBoost: 1.0 },
    large: { minR: 34, maxR: 50, minGrove: 8, maxGrove: 14, gap: -4, areaBoost: 1.28 },
    giant: { minR: 42, maxR: 62, minGrove: 14, maxGrove: 26, gap: -14, areaBoost: 1.62 },
  };
  const forestSpec = FOREST_SIZE_CFG[resolvedObs.forests.size];
  const forestCountMult = OBSTACLE_COUNT_MULT[resolvedObs.forests.count];

  if (forestCountMult > 0) {
    const effTreeMult =
      resolvedObs.forests.count === 'max'
        ? Math.max(1.15, terrainMults.tree)
        : terrainMults.tree;
    const baseTrees = Math.round(
      (22 + Math.floor(rng() * 8)) *
        baseScale *
        forestCountMult *
        effTreeMult *
        forestSpec.areaBoost
    );
    const maxCoverCap =
      resolvedObs.forests.count === 'max'
        ? Math.min(
            520,
            Math.max(
              baseTrees,
              Math.round((radiusX * radiusY) / (resolvedObs.forests.size === 'giant' ? 4200 : 3500))
            )
          )
        : baseTrees;
    const targetTrees = Math.max(resolvedObs.forests.count === 'low' ? 4 : 10, maxCoverCap);

    // Pre-build a jittered spatial grid of seed anchors when forest density is high/max for full-island coverage
    const gridAnchors: Vec2[] = [];
    if (resolvedObs.forests.count === 'high' || resolvedObs.forests.count === 'max') {
      const step = resolvedObs.forests.size === 'giant' ? 145 : 115;
      for (let gx = center.x - radiusX * 0.92; gx <= center.x + radiusX * 0.92; gx += step) {
        for (let gy = center.y - radiusY * 0.92; gy <= center.y + radiusY * 0.92; gy += step) {
          gridAnchors.push({
            x: gx + (rng() - 0.5) * step * 0.72,
            y: gy + (rng() - 0.5) * step * 0.72,
          });
        }
      }
      // Fisher-Yates shuffle deterministically
      for (let i = gridAnchors.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = gridAnchors[i];
        gridAnchors[i] = gridAnchors[j];
        gridAnchors[j] = tmp;
      }
    }

    let placedTrees = 0;
    let groveAttempts = 0;
    let gridCursor = 0;

    while (placedTrees < targetTrees && groveAttempts < targetTrees * 3) {
      groveAttempts++;
      let seedTree: Obstacle | null = null;
      while (gridCursor < gridAnchors.length && !seedTree) {
        const pt = gridAnchors[gridCursor++];
        const r = forestSpec.minR + rng() * (forestSpec.maxR - forestSpec.minR);
        if (canPlaceObstacleAt('tree', pt.x, pt.y, r, forestSpec.gap)) {
          seedTree = pushObs('tree', pt.x, pt.y, r, 0.22, 8);
        }
      }
      if (!seedTree) {
        seedTree = tryAddObstacle('tree', forestSpec.minR, forestSpec.maxR, 0.22, 8, forestSpec.gap);
      }
      if (!seedTree) break;
      placedTrees++;

      const groveIds = new Set<string>([seedTree.id]);
      const groveNodes: Obstacle[] = [seedTree];
      const desiredExtra = Math.min(
        targetTrees - placedTrees,
        forestSpec.minGrove -
          1 +
          Math.floor(rng() * Math.max(1, forestSpec.maxGrove - forestSpec.minGrove + 1))
      );

      for (let g = 0; g < desiredExtra; g++) {
        let added = false;
        for (let retry = 0; retry < 16; retry++) {
          const host = groveNodes[Math.floor(rng() * groveNodes.length)];
          const childR = forestSpec.minR + rng() * (forestSpec.maxR - forestSpec.minR);
          const ang = rng() * Math.PI * 2;
          const dist = (host.radius + childR) * (0.46 + rng() * 0.28);
          const gx = host.x + Math.cos(ang) * dist;
          const gy = host.y + Math.sin(ang) * dist;

          let tooPacked = false;
          for (const existingGrove of groveNodes) {
            if (distance(gx, gy, existingGrove.x, existingGrove.y) < (existingGrove.radius + childR) * 0.42) {
              tooPacked = true;
              break;
            }
          }
          if (tooPacked) continue;
          if (!canPlaceObstacleAt('tree', gx, gy, childR, forestSpec.gap, groveIds)) continue;

          const child = pushObs('tree', gx, gy, childR, 0.22, 8);
          groveIds.add(child.id);
          groveNodes.push(child);
          placedTrees++;
          added = true;
          break;
        }
        if (!added) continue;
      }
    }
  }

  // Verify and carve navigable land passes between all HQs under any rock density/style
  carveGuaranteedHqPasses(obstacles, bestHqs, landPolygons, fordPolygons, width, height);

  return {
    seed,
    sizeLevel,
    shape,
    terrainTemplate,
    resolvedTerrain,
    coverDensity,
    obstacleSettings: resolvedObs,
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

