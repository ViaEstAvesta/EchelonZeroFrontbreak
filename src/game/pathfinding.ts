import { BUILDING_SPECS, UNIT_SPECS } from './catalog';
import { pointInPolygon } from './mapGen';
import { Building, Headquarter, MapData, UnitId, Vec2 } from './types';

export type NavDomain = 'infantry' | 'vehicle';

interface PolyBounds {
  poly: Vec2[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

const SQRT2 = Math.SQRT2;
const DIRS_8: readonly [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, SQRT2],
  [1, -1, SQRT2],
  [-1, 1, SQRT2],
  [-1, -1, SQRT2],
];

export function getNavDomainForSpec(specId: UnitId): NavDomain | null {
  const cat = UNIT_SPECS[specId].category;
  if (cat === 'air') return null;
  return cat === 'vehicle' ? 'vehicle' : 'infantry';
}

function buildPolyBounds(polys: Vec2[][]): PolyBounds[] {
  const out: PolyBounds[] = [];
  for (const poly of polys) {
    if (!poly || poly.length < 3) continue;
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
    out.push({ poly, minX, maxX, minY, maxY });
  }
  return out;
}

export class GroundNavigationGrid {
  public readonly map: MapData;
  public readonly cellSize = 26;
  public readonly cols: number;
  public readonly rows: number;
  public readonly totalCells: number;
  public version = 1;

  private readonly landBounds: PolyBounds[];
  private readonly fordBounds: PolyBounds[];

  private readonly staticInf: Uint8Array;
  private readonly staticVeh: Uint8Array;
  private readonly gridInf: Uint8Array;
  private readonly gridVeh: Uint8Array;
  private readonly vehCostExtra: Uint8Array; // 0..255 tenths of extra traversal cost for vehicles

  // Preallocated A* buffers (zero per-query allocation)
  private readonly gScore: Float32Array;
  private readonly closedStamp: Uint32Array;
  private readonly openStamp: Uint32Array;
  private readonly parentIdx: Int32Array;
  private readonly heapIdx: Int32Array;
  private readonly heapF: Float32Array;
  private readonly heapPos: Int32Array;
  private currentStamp = 1;

  private lastDynSig = '';
  private lastTerrainRevision = 0;

  constructor(map: MapData) {
    this.map = map;
    this.cols = Math.max(8, Math.ceil(map.width / this.cellSize));
    this.rows = Math.max(8, Math.ceil(map.height / this.cellSize));
    this.totalCells = this.cols * this.rows;

    const rawLands =
      map.landPolygons && map.landPolygons.length > 0 ? map.landPolygons : [map.islandPolygon];
    this.landBounds = buildPolyBounds(rawLands);
    this.fordBounds = buildPolyBounds(map.fordPolygons ?? []);

    this.staticInf = new Uint8Array(this.totalCells);
    this.staticVeh = new Uint8Array(this.totalCells);
    this.gridInf = new Uint8Array(this.totalCells);
    this.gridVeh = new Uint8Array(this.totalCells);
    this.vehCostExtra = new Uint8Array(this.totalCells);

    this.gScore = new Float32Array(this.totalCells);
    this.closedStamp = new Uint32Array(this.totalCells);
    this.openStamp = new Uint32Array(this.totalCells);
    this.parentIdx = new Int32Array(this.totalCells);
    this.heapIdx = new Int32Array(this.totalCells);
    this.heapF = new Float32Array(this.totalCells);
    this.heapPos = new Int32Array(this.totalCells);

    this.bakeStaticTerrain();
    this.rebuildVehicleTerrainWeights();
    this.lastTerrainRevision = map.terrainRevision ?? 0;
    this.gridInf.set(this.staticInf);
    this.gridVeh.set(this.staticVeh);
  }

  public isPointOnPassableTerrain(x: number, y: number): boolean {
    for (let i = 0; i < this.landBounds.length; i++) {
      const b = this.landBounds[i];
      if (x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY) {
        if (pointInPolygon(x, y, b.poly)) return true;
      }
    }
    for (let i = 0; i < this.fordBounds.length; i++) {
      const b = this.fordBounds[i];
      if (x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY) {
        if (pointInPolygon(x, y, b.poly)) return true;
      }
    }
    return false;
  }

  private bakeStaticTerrain() {
    const cs = this.cellSize;
    const half = cs * 0.5;

    for (let gy = 0; gy < this.rows; gy++) {
      const wy = gy * cs + half;
      const rowOffset = gy * this.cols;
      for (let gx = 0; gx < this.cols; gx++) {
        const wx = gx * cs + half;
        const onLand = this.isPointOnPassableTerrain(wx, wy) ? 1 : 0;
        this.staticInf[rowOffset + gx] = onLand;
        this.staticVeh[rowOffset + gx] = onLand;
      }
    }

    // Stamp static impassable obstacles (only basalt boulders block movement completely)
    for (const obs of this.map.obstacles) {
      if (obs.type === 'boulder') {
        this.stampBlockedCircle(this.staticInf, obs.x, obs.y, obs.radius + 10);
        this.stampBlockedCircle(this.staticVeh, obs.x, obs.y, obs.radius + 16);
      }
    }
  }

  private stampCostCircle(cx: number, cy: number, radius: number, costTenths: number) {
    const cs = this.cellSize;
    const half = cs * 0.5;
    const minGx = Math.max(0, Math.floor((cx - radius) / cs));
    const maxGx = Math.min(this.cols - 1, Math.floor((cx + radius) / cs));
    const minGy = Math.max(0, Math.floor((cy - radius) / cs));
    const maxGy = Math.min(this.rows - 1, Math.floor((cy + radius) / cs));
    const rSq = radius * radius;

    for (let gy = minGy; gy <= maxGy; gy++) {
      const dy = gy * cs + half - cy;
      const dySq = dy * dy;
      const rowOff = gy * this.cols;
      for (let gx = minGx; gx <= maxGx; gx++) {
        const dx = gx * cs + half - cx;
        if (dx * dx + dySq <= rSq) {
          const idx = rowOff + gx;
          if (costTenths > this.vehCostExtra[idx]) {
            this.vehCostExtra[idx] = costTenths;
          }
        }
      }
    }
  }

  public rebuildVehicleTerrainWeights() {
    this.vehCostExtra.fill(0);
    for (const obs of this.map.obstacles) {
      if (obs.type === 'tree' && !obs.burned) {
        // ~40% slower through woods -> gently prefer open bypass when short, or drive straight through
        this.stampCostCircle(obs.x, obs.y, obs.radius + 8, 7);
      } else if (obs.type === 'rock') {
        // Light scatter drag: vehicles roll through or skirt smoothly without getting trapped
        this.stampCostCircle(obs.x, obs.y, obs.radius + 4, 2);
      }
    }
  }

  private stampBlockedCircle(grid: Uint8Array, cx: number, cy: number, radius: number) {
    const cs = this.cellSize;
    const half = cs * 0.5;
    const minGx = Math.max(0, Math.floor((cx - radius) / cs));
    const maxGx = Math.min(this.cols - 1, Math.floor((cx + radius) / cs));
    const minGy = Math.max(0, Math.floor((cy - radius) / cs));
    const maxGy = Math.min(this.rows - 1, Math.floor((cy + radius) / cs));
    const rSq = radius * radius;

    for (let gy = minGy; gy <= maxGy; gy++) {
      const dy = gy * cs + half - cy;
      const dySq = dy * dy;
      const rowOff = gy * this.cols;
      for (let gx = minGx; gx <= maxGx; gx++) {
        const dx = gx * cs + half - cx;
        if (dx * dx + dySq <= rSq) {
          grid[rowOff + gx] = 0;
        }
      }
    }
  }

  public syncDynamic(buildings: Building[], hqs: Headquarter[]) {
    const rev = this.map.terrainRevision ?? 0;
    if (rev !== this.lastTerrainRevision) {
      this.lastTerrainRevision = rev;
      this.rebuildVehicleTerrainWeights();
      this.version++;
    }
    let sig = '';
    for (let i = 0; i < hqs.length; i++) {
      const h = hqs[i];
      if (!h.destroyed) {
        sig += `H${h.id}:${Math.round(h.x)},${Math.round(h.y)},${h.radius};`;
      }
    }
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (b.hp <= 0) continue;
      const bSpec = BUILDING_SPECS[b.type];
      if (!bSpec.blocksInfantry && !bSpec.blocksVehicles) continue;
      sig += `B${b.id}:${b.type}:${Math.round(b.x)},${Math.round(b.y)};`;
    }

    if (sig === this.lastDynSig) return;
    this.lastDynSig = sig;
    this.version++;

    this.gridInf.set(this.staticInf);
    this.gridVeh.set(this.staticVeh);

    for (let i = 0; i < hqs.length; i++) {
      const h = hqs[i];
      if (h.destroyed) continue;
      this.stampBlockedCircle(this.gridInf, h.x, h.y, h.radius + 10);
      this.stampBlockedCircle(this.gridVeh, h.x, h.y, h.radius + 16);
    }

    // Both intact AND colorless ruined structures with hp > 0 physically block movement
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (b.hp <= 0) continue;
      const bSpec = BUILDING_SPECS[b.type];
      if (bSpec.blocksInfantry) {
        this.stampBlockedCircle(this.gridInf, b.x, b.y, b.radius + 10);
      }
      if (bSpec.blocksVehicles) {
        this.stampBlockedCircle(this.gridVeh, b.x, b.y, b.radius + 15);
      }
    }
  }

  private gridFor(domain: NavDomain): Uint8Array {
    return domain === 'vehicle' ? this.gridVeh : this.gridInf;
  }

  private worldToCellX(x: number): number {
    return Math.max(0, Math.min(this.cols - 1, Math.floor(x / this.cellSize)));
  }

  private worldToCellY(y: number): number {
    return Math.max(0, Math.min(this.rows - 1, Math.floor(y / this.cellSize)));
  }

  private cellCenterX(gx: number): number {
    return gx * this.cellSize + this.cellSize * 0.5;
  }

  private cellCenterY(gy: number): number {
    return gy * this.cellSize + this.cellSize * 0.5;
  }

  public isWorldWalkable(x: number, y: number, domain: NavDomain): boolean {
    if (x < 0 || y < 0 || x >= this.map.width || y >= this.map.height) return false;
    const gx = Math.floor(x / this.cellSize);
    const gy = Math.floor(y / this.cellSize);
    if (gx < 0 || gx >= this.cols || gy < 0 || gy >= this.rows) return false;
    return this.gridFor(domain)[gy * this.cols + gx] === 1;
  }

  public hasLineOfSight(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    domain: NavDomain,
    avoidHeavyTerrain = false
  ): boolean {
    const grid = this.gridFor(domain);
    const dx = bx - ax;
    const dy = by - ay;
    const dist = Math.hypot(dx, dy);
    if (dist <= 4) {
      return this.isWorldWalkable(bx, by, domain);
    }

    const stepSize = 7;
    const steps = Math.max(2, Math.ceil(dist / stepSize));
    const cs = this.cellSize;
    const cols = this.cols;
    const rows = this.rows;

    let prevGx = -1;
    let prevGy = -1;

    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const sx = ax + dx * t;
      const sy = ay + dy * t;
      const gx = Math.floor(sx / cs);
      const gy = Math.floor(sy / cs);
      if (gx < 0 || gx >= cols || gy < 0 || gy >= rows) return false;
      const idx = gy * cols + gx;
      if (grid[idx] === 0) return false;
      if (avoidHeavyTerrain && domain === 'vehicle' && this.vehCostExtra[idx] >= 6) {
        return false;
      }

      // Prevent diagonal seam clipping between two touching corner blockers
      if (prevGx >= 0 && gx !== prevGx && gy !== prevGy) {
        if (grid[prevGy * cols + gx] === 0 || grid[gy * cols + prevGx] === 0) {
          return false;
        }
      }
      prevGx = gx;
      prevGy = gy;
    }
    return true;
  }

  public findClosestPassablePoint(
    x: number,
    y: number,
    domain: NavDomain,
    refX?: number,
    refY?: number,
    maxSearchCells = 24
  ): Vec2 {
    const cx = Math.max(24, Math.min(this.map.width - 24, x));
    const cy = Math.max(24, Math.min(this.map.height - 24, y));
    if (this.isWorldWalkable(cx, cy, domain)) {
      return { x: cx, y: cy };
    }

    const grid = this.gridFor(domain);
    const startGx = this.worldToCellX(cx);
    const startGy = this.worldToCellY(cy);
    const hasRef = typeof refX === 'number' && typeof refY === 'number';

    let bestX = cx;
    let bestY = cy;
    let bestScore = Infinity;
    let foundRing = -1;

    for (let r = 1; r <= maxSearchCells; r++) {
      if (foundRing >= 0 && r > foundRing + 1) break;
      for (let dy = -r; dy <= r; dy++) {
        const gy = startGy + dy;
        if (gy < 0 || gy >= this.rows) continue;
        const rowOff = gy * this.cols;
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const gx = startGx + dx;
          if (gx < 0 || gx >= this.cols) continue;
          if (grid[rowOff + gx] === 0) continue;

          const wx = this.cellCenterX(gx);
          const wy = this.cellCenterY(gy);
          const distGoal = Math.hypot(wx - cx, wy - cy);
          const distRef = hasRef ? Math.hypot(wx - refX!, wy - refY!) * 0.28 : 0;
          const score = distGoal + distRef;
          if (score < bestScore) {
            bestScore = score;
            bestX = wx;
            bestY = wy;
            if (foundRing < 0) foundRing = r;
          }
        }
      }
    }

    return { x: bestX, y: bestY };
  }

  private findNearestPassableCell(
    gx: number,
    gy: number,
    domain: NavDomain,
    refX: number,
    refY: number,
    maxRadius = 10
  ): { gx: number; gy: number } | null {
    const grid = this.gridFor(domain);
    if (grid[gy * this.cols + gx] === 1) return { gx, gy };

    let bestGx = -1;
    let bestGy = -1;
    let bestScore = Infinity;
    let foundRing = -1;

    const ox = this.cellCenterX(gx);
    const oy = this.cellCenterY(gy);

    for (let r = 1; r <= maxRadius; r++) {
      if (foundRing >= 0 && r > foundRing + 1) break;
      for (let dy = -r; dy <= r; dy++) {
        const ny = gy + dy;
        if (ny < 0 || ny >= this.rows) continue;
        const rowOff = ny * this.cols;
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const nx = gx + dx;
          if (nx < 0 || nx >= this.cols) continue;
          if (grid[rowOff + nx] === 0) continue;

          const wx = this.cellCenterX(nx);
          const wy = this.cellCenterY(ny);
          const score = Math.hypot(wx - ox, wy - oy) + Math.hypot(wx - refX, wy - refY) * 0.12;
          if (score < bestScore) {
            bestScore = score;
            bestGx = nx;
            bestGy = ny;
            if (foundRing < 0) foundRing = r;
          }
        }
      }
    }

    return bestGx >= 0 ? { gx: bestGx, gy: bestGy } : null;
  }

  private nextStamp(): number {
    this.currentStamp++;
    if (this.currentStamp >= 0xfffffffe) {
      this.closedStamp.fill(0);
      this.openStamp.fill(0);
      this.currentStamp = 1;
    }
    return this.currentStamp;
  }

  private cellEdgePenalty(grid: Uint8Array, gx: number, gy: number): number {
    const cols = this.cols;
    const rows = this.rows;
    const idx = gy * cols + gx;
    if (
      (gx > 0 && grid[idx - 1] === 0) ||
      (gx + 1 < cols && grid[idx + 1] === 0) ||
      (gy > 0 && grid[idx - cols] === 0) ||
      (gy + 1 < rows && grid[idx + cols] === 0)
    ) {
      return 0.28;
    }
    return 0;
  }

  public findPath(
    startX: number,
    startY: number,
    goalX: number,
    goalY: number,
    domain: NavDomain,
    options?: { maxExpansions?: number }
  ): Vec2[] {
    const sx = Math.max(24, Math.min(this.map.width - 24, startX));
    const sy = Math.max(24, Math.min(this.map.height - 24, startY));
    const gxWorld = Math.max(24, Math.min(this.map.width - 24, goalX));
    const gyWorld = Math.max(24, Math.min(this.map.height - 24, goalY));

    const resolvedGoal = this.findClosestPassablePoint(gxWorld, gyWorld, domain, sx, sy, 26);

    const startWalkable = this.isWorldWalkable(sx, sy, domain);
    if (
      startWalkable &&
      this.hasLineOfSight(sx, sy, resolvedGoal.x, resolvedGoal.y, domain, domain === 'vehicle')
    ) {
      return [resolvedGoal];
    }

    const startGxRaw = this.worldToCellX(sx);
    const startGyRaw = this.worldToCellY(sy);
    const goalGx = this.worldToCellX(resolvedGoal.x);
    const goalGy = this.worldToCellY(resolvedGoal.y);

    const startCell = this.findNearestPassableCell(
      startGxRaw,
      startGyRaw,
      domain,
      resolvedGoal.x,
      resolvedGoal.y,
      10
    );
    if (!startCell) {
      return [resolvedGoal];
    }

    const grid = this.gridFor(domain);
    const cols = this.cols;
    const rows = this.rows;
    const startIdx = startCell.gy * cols + startCell.gx;
    const goalIdx = goalGy * cols + goalGx;

    if (startIdx === goalIdx) {
      return [resolvedGoal];
    }

    const stamp = this.nextStamp();
    const gScore = this.gScore;
    const closed = this.closedStamp;
    const open = this.openStamp;
    const parent = this.parentIdx;
    const heapIdx = this.heapIdx;
    const heapF = this.heapF;
    const heapPos = this.heapPos;

    let heapSize = 0;

    const heapSwap = (a: number, b: number) => {
      const ia = heapIdx[a];
      const ib = heapIdx[b];
      const fa = heapF[a];
      const fb = heapF[b];
      heapIdx[a] = ib;
      heapF[a] = fb;
      heapPos[ib] = a;
      heapIdx[b] = ia;
      heapF[b] = fa;
      heapPos[ia] = b;
    };

    const heapPush = (nodeIdx: number, fVal: number) => {
      let pos = heapSize++;
      heapIdx[pos] = nodeIdx;
      heapF[pos] = fVal;
      heapPos[nodeIdx] = pos;
      while (pos > 0) {
        const p = (pos - 1) >> 1;
        if (heapF[pos] >= heapF[p]) break;
        heapSwap(pos, p);
        pos = p;
      }
    };

    const heapUpdateUp = (pos: number) => {
      while (pos > 0) {
        const p = (pos - 1) >> 1;
        if (heapF[pos] >= heapF[p]) break;
        heapSwap(pos, p);
        pos = p;
      }
    };

    const heapPop = (): number => {
      const top = heapIdx[0];
      heapSize--;
      if (heapSize > 0) {
        const lastIdx = heapIdx[heapSize];
        heapIdx[0] = lastIdx;
        heapF[0] = heapF[heapSize];
        heapPos[lastIdx] = 0;
        let pos = 0;
        while (true) {
          const left = (pos << 1) + 1;
          const right = left + 1;
          let smallest = pos;
          if (left < heapSize && heapF[left] < heapF[smallest]) smallest = left;
          if (right < heapSize && heapF[right] < heapF[smallest]) smallest = right;
          if (smallest === pos) break;
          heapSwap(pos, smallest);
          pos = smallest;
        }
      }
      return top;
    };

    const heuristic = (ax: number, ay: number): number => {
      const dx = Math.abs(ax - goalGx);
      const dy = Math.abs(ay - goalGy);
      const minD = dx < dy ? dx : dy;
      return (dx + dy + (SQRT2 - 2) * minD) * 1.002;
    };

    gScore[startIdx] = 0;
    parent[startIdx] = -1;
    open[startIdx] = stamp;
    heapPush(startIdx, heuristic(startCell.gx, startCell.gy));

    const maxExpansions = options?.maxExpansions ?? 18000;
    let expansions = 0;
    let found = false;
    let bestPartialIdx = startIdx;
    let bestPartialH = heuristic(startCell.gx, startCell.gy);

    while (heapSize > 0 && expansions < maxExpansions) {
      const cur = heapPop();
      if (cur === goalIdx) {
        found = true;
        break;
      }
      closed[cur] = stamp;
      expansions++;

      const cx = cur % cols;
      const cy = (cur / cols) | 0;
      const curG = gScore[cur];

      for (let d = 0; d < 8; d++) {
        const dx = DIRS_8[d][0];
        const dy = DIRS_8[d][1];
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
        const nIdx = ny * cols + nx;
        if (grid[nIdx] === 0 || closed[nIdx] === stamp) continue;

        // Strictly forbid diagonal corner cutting through adjacent blocked cells
        if (dx !== 0 && dy !== 0) {
          if (grid[cy * cols + nx] === 0 || grid[ny * cols + cx] === 0) {
            continue;
          }
        }

        const terrainPenalty =
          domain === 'vehicle' ? this.vehCostExtra[nIdx] * 0.1 : 0;
        const stepCost = DIRS_8[d][2] + this.cellEdgePenalty(grid, nx, ny) + terrainPenalty;
        const tentG = curG + stepCost;

        if (open[nIdx] !== stamp) {
          open[nIdx] = stamp;
          gScore[nIdx] = tentG;
          parent[nIdx] = cur;
          const h = heuristic(nx, ny);
          if (h < bestPartialH) {
            bestPartialH = h;
            bestPartialIdx = nIdx;
          }
          heapPush(nIdx, tentG + h);
        } else if (tentG < gScore[nIdx]) {
          gScore[nIdx] = tentG;
          parent[nIdx] = cur;
          heapF[heapPos[nIdx]] = tentG + heuristic(nx, ny);
          heapUpdateUp(heapPos[nIdx]);
        }
      }
    }

    const endNode = found ? goalIdx : bestPartialIdx;
    const rawCells: Vec2[] = [];
    let trace = endNode;
    let safety = 0;
    while (trace !== -1 && safety < this.totalCells) {
      const tx = trace % cols;
      const ty = (trace / cols) | 0;
      rawCells.push({ x: this.cellCenterX(tx), y: this.cellCenterY(ty) });
      if (trace === startIdx) break;
      trace = parent[trace];
      safety++;
    }
    rawCells.reverse();

    if (rawCells.length === 0) {
      return [resolvedGoal];
    }

    const finalEnd = found
      ? resolvedGoal
      : rawCells[rawCells.length - 1];

    // Build candidate polyline starting from passable anchor
    const anchor: Vec2 = startWalkable
      ? { x: sx, y: sy }
      : { x: this.cellCenterX(startCell.gx), y: this.cellCenterY(startCell.gy) };

    const pts: Vec2[] = [anchor];
    for (let i = startWalkable ? 1 : 0; i < rawCells.length - 1; i++) {
      pts.push(rawCells[i]);
    }
    pts.push(finalEnd);

    // String-pulling LOS smoothing: produces taut natural turning corners with zero zigzags
    const smoothed: Vec2[] = [];
    if (!startWalkable && Math.hypot(anchor.x - sx, anchor.y - sy) > 6) {
      smoothed.push(anchor);
    }

    let rawEnteredForest = false;
    if (domain === 'vehicle') {
      for (let k = 0; k < rawCells.length; k++) {
        const cgx = this.worldToCellX(rawCells[k].x);
        const cgy = this.worldToCellY(rawCells[k].y);
        if (this.vehCostExtra[cgy * cols + cgx] >= 6) {
          rawEnteredForest = true;
          break;
        }
      }
    }
    const smoothAvoidForest = domain === 'vehicle' && !rawEnteredForest;

    let i = 0;
    while (i < pts.length - 1) {
      let furthest = i + 1;
      for (let j = pts.length - 1; j > i + 1; j--) {
        if (this.hasLineOfSight(pts[i].x, pts[i].y, pts[j].x, pts[j].y, domain, smoothAvoidForest)) {
          furthest = j;
          break;
        }
      }
      const nextPt = pts[furthest];
      const prevPt = smoothed.length > 0 ? smoothed[smoothed.length - 1] : { x: sx, y: sy };
      if (Math.hypot(nextPt.x - prevPt.x, nextPt.y - prevPt.y) > 4 || furthest === pts.length - 1) {
        smoothed.push(nextPt);
      }
      i = furthest;
    }

    if (smoothed.length === 0) {
      smoothed.push(finalEnd);
    }
    return smoothed;
  }

  public prunePassedWaypoints(ux: number, uy: number, path: Vec2[], domain: NavDomain): void {
    const reachDist = domain === 'vehicle' ? 16 : 13;
    while (path.length > 1) {
      const wp = path[0];
      const dx = wp.x - ux;
      const dy = wp.y - uy;
      if (dx * dx + dy * dy <= reachDist * reachDist) {
        path.shift();
        continue;
      }
      // If unit passed slightly lateral to wp and already has clear LOS to wp[1] while ahead of wp->wp[1]
      const next = path[1];
      const segDx = next.x - wp.x;
      const segDy = next.y - wp.y;
      const dotPast = (ux - wp.x) * segDx + (uy - wp.y) * segDy;
      if (dotPast > 0 && this.hasLineOfSight(ux, uy, next.x, next.y, domain)) {
        path.shift();
        continue;
      }
      break;
    }
  }
}
