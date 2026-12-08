import { UNIT_SPECS } from './catalog';
import { ProductionQueueBatch, UnitId } from './types';

export const MAX_PRODUCTION_QUEUE_UNITS = 60;

export interface ProductionQueueNextEta {
  headCost: number;
  missingGold: number;
  progress: number;
  etaRealSec: number | null;
}

export function getProductionQueueTotalUnits(queue: ProductionQueueBatch[]): number {
  let total = 0;
  for (const item of queue) {
    total += item.count;
  }
  return total;
}

/**
 * Merges any consecutive batches of the same unit type (preserving order when another
 * unit type separates them) and drops empty entries.
 */
export function normalizeProductionQueue(queue: ProductionQueueBatch[]): ProductionQueueBatch[] {
  const out: ProductionQueueBatch[] = [];
  for (const item of queue) {
    if (!item || item.count <= 0) continue;
    const prev = out[out.length - 1];
    if (prev && prev.specId === item.specId) {
      prev.count += item.count;
    } else {
      out.push({ id: item.id, specId: item.specId, count: item.count });
    }
  }
  return out;
}

/**
 * Enqueues `addCount` units of `specId` at the tail of the queue.
 * Consecutive orders of the same `specId` merge into the tail batch;
 * different unit types in between prevent merging.
 */
export function enqueueProductionUnits(
  queue: ProductionQueueBatch[],
  specId: UnitId,
  addCount: number,
  allocId: () => number,
  maxTotal = MAX_PRODUCTION_QUEUE_UNITS
): { queue: ProductionQueueBatch[]; added: number } {
  const requested = Math.max(0, Math.floor(addCount));
  if (requested === 0) return { queue, added: 0 };

  const currentTotal = getProductionQueueTotalUnits(queue);
  const spaceLeft = Math.max(0, maxTotal - currentTotal);
  const added = Math.min(requested, spaceLeft);
  if (added <= 0) return { queue, added: 0 };

  const next = queue.map((b) => ({ ...b }));
  const tail = next[next.length - 1];
  if (tail && tail.specId === specId) {
    tail.count += added;
  } else {
    next.push({ id: allocId(), specId, count: added });
  }
  return { queue: next, added };
}

/**
 * Cancels either 1 unit (from the specified batch) or the whole batch (`removeWholeBatch = true`).
 * Automatically merges neighboring batches if removing an intermediate batch puts identical types adjacent.
 */
export function cancelProductionQueueBatch(
  queue: ProductionQueueBatch[],
  batchId: number,
  removeWholeBatch = false
): { queue: ProductionQueueBatch[]; removedCount: number; specId: UnitId | null } {
  const idx = queue.findIndex((b) => b.id === batchId);
  if (idx < 0) return { queue, removedCount: 0, specId: null };

  const target = queue[idx];
  const next = queue.map((b) => ({ ...b }));
  const removedCount = removeWholeBatch ? target.count : 1;

  if (removeWholeBatch || next[idx].count <= 1) {
    next.splice(idx, 1);
  } else {
    next[idx].count -= 1;
  }

  return {
    queue: normalizeProductionQueue(next),
    removedCount,
    specId: target.specId,
  };
}

/**
 * Consumes 1 unit from the head batch after spawning it.
 */
export function shiftProductionQueueHead(
  queue: ProductionQueueBatch[]
): ProductionQueueBatch[] {
  if (queue.length === 0) return queue;
  const next = queue.map((b) => ({ ...b }));
  if (next[0].count <= 1) {
    next.shift();
  } else {
    next[0].count -= 1;
  }
  return next;
}

/**
 * Computes progress (0..1) and estimated real seconds until the head unit in queue is purchased.
 */
export function computeProductionHeadEta(
  queue: ProductionQueueBatch[],
  goldExact: number,
  incomePerSec: number,
  gameSpeed: number
): ProductionQueueNextEta | null {
  if (queue.length === 0) return null;
  const headSpec = UNIT_SPECS[queue[0].specId];
  if (!headSpec) return null;
  const headCost = Math.max(1, headSpec.cost);
  const clampedGold = Math.max(0, goldExact);
  const missingGold = Math.max(0, headCost - clampedGold);
  const progress = Math.max(0, Math.min(1, clampedGold / headCost));
  const effectiveRate = incomePerSec * Math.max(0, gameSpeed);
  const etaRealSec =
    missingGold <= 0 ? 0 : effectiveRate > 0.0001 ? missingGold / effectiveRate : null;

  return {
    headCost,
    missingGold,
    progress,
    etaRealSec,
  };
}
