import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cancelProductionQueueBatch,
  computeProductionHeadEta,
  enqueueProductionUnits,
  getProductionQueueTotalUnits,
  shiftProductionQueueHead,
} from './productionQueue';
import { GameEngine } from './engine';
import { ProductionQueueBatch } from './types';

test('productionQueue helpers merge consecutive identical types, preserve separated batches, and re-merge on middle cancel', () => {
  let nextId = 1;
  const alloc = () => nextId++;

  let queue: ProductionQueueBatch[] = [];
  queue = enqueueProductionUnits(queue, 'inf_rifleman', 2, alloc).queue;
  queue = enqueueProductionUnits(queue, 'inf_rifleman', 3, alloc).queue;
  assert.equal(queue.length, 1);
  assert.equal(queue[0].count, 5);
  assert.equal(queue[0].specId, 'inf_rifleman');

  // Adding a different unit creates a separate batch
  queue = enqueueProductionUnits(queue, 'veh_light_tank', 1, alloc).queue;
  assert.equal(queue.length, 2);

  // Adding rifleman again does NOT merge with first batch while tank is in between
  queue = enqueueProductionUnits(queue, 'inf_rifleman', 2, alloc).queue;
  assert.equal(queue.length, 3);
  assert.deepEqual(
    queue.map((b) => [b.specId, b.count]),
    [
      ['inf_rifleman', 5],
      ['veh_light_tank', 1],
      ['inf_rifleman', 2],
    ]
  );
  assert.equal(getProductionQueueTotalUnits(queue), 8);

  // Decrement 1 from first batch (RMB)
  const dec1 = cancelProductionQueueBatch(queue, queue[0].id, false);
  assert.equal(dec1.removedCount, 1);
  assert.equal(dec1.queue[0].count, 4);

  // Cancel whole middle tank batch (Ctrl+RMB) -> adjacent rifleman batches should merge to 4 + 2 = 6
  const cancelMid = cancelProductionQueueBatch(dec1.queue, dec1.queue[1].id, true);
  assert.equal(cancelMid.removedCount, 1);
  assert.equal(cancelMid.specId, 'veh_light_tank');
  assert.equal(cancelMid.queue.length, 1);
  assert.equal(cancelMid.queue[0].specId, 'inf_rifleman');
  assert.equal(cancelMid.queue[0].count, 6);

  // Shift head consumes 1 unit
  const shifted = shiftProductionQueueHead(cancelMid.queue);
  assert.equal(shifted[0].count, 5);

  // Respect maxTotal cap
  const capped = enqueueProductionUnits(shifted, 'inf_sniper', 10, alloc, 8);
  assert.equal(capped.added, 3);
  assert.equal(getProductionQueueTotalUnits(capped.queue), 8);
});

test('computeProductionHeadEta calculates missing gold, progress, and dynamic real-time ETA', () => {
  // inf_rifleman costs 10 gold
  const eta = computeProductionHeadEta([{ id: 1, specId: 'inf_rifleman', count: 3 }], 4, 2, 1.5);
  assert.ok(eta);
  assert.equal(eta.headCost, 10);
  assert.equal(eta.missingGold, 6);
  assert.ok(Math.abs(eta.progress - 0.4) < 1e-6);
  // effective rate = 2 * 1.5 = 3 g/s -> 6 / 3 = 2s
  assert.ok(eta.etaRealSec !== null && Math.abs(eta.etaRealSec - 2) < 1e-6);

  const pausedEta = computeProductionHeadEta([{ id: 1, specId: 'inf_rifleman', count: 1 }], 4, 2, 0);
  assert.ok(pausedEta);
  assert.equal(pausedEta.etaRealSec, null);
});

test('engine auto-queues affordable-deficient single orders, spawns on gold income, and prevents auto-upgrade starvation', () => {
  const engine = new GameEngine();
  engine.botCount = 1;
  engine.setPlayerConfig({
    startGold: 5,
    startEconLevel: 0, // 1 g/s, upgrade costs 50g
    startingUnits: {},
  });
  engine.regenerateMap(2468);
  engine.startGame();
  engine.bots = [];
  engine.units = [];
  engine.autoUpgradeHq = false;

  // Trying to buy inf_rifleman (cost 10) with 5g enqueues 1 unit
  const immediate = engine.trySpawnPlayerUnit('inf_rifleman');
  assert.equal(immediate, null);

  let snap = engine.getHudSnapshot();
  assert.equal(snap.productionQueue.length, 1);
  assert.equal(snap.productionQueue[0].specId, 'inf_rifleman');
  assert.equal(snap.productionQueue[0].count, 1);
  assert.equal(snap.lastDockFeedback?.kind, 'no_gold');
  assert.equal(snap.lastDockFeedback?.queuedCount, 1);

  // Advance simulation ~6.5 seconds at 1 g/s (engine clamps dt to 0.05s) -> gold crosses 10 -> unit spawns
  for (let i = 0; i < 130; i++) {
    engine.update(0.05);
  }

  snap = engine.getHudSnapshot();
  assert.equal(snap.productionQueue.length, 0);
  const spawnedRifles = engine.units.filter(
    (u) => u.faction === 'player' && u.specId === 'inf_rifleman'
  );
  assert.equal(spawnedRifles.length, 1);

  // Auto-upgrade HQ must not starve a queued unit even if gold hits 50g (e.g. heavy tank costs 72g)
  engine.autoUpgradeHq = true;
  engine.economy.gold = 49.5;
  engine.trySpawnPlayerUnit('veh_heavy_tank'); // costs 72g -> queued
  assert.equal(engine.productionQueue.length, 1);
  for (let i = 0; i < 20; i++) engine.update(0.05); // gold reaches 50.5g, HQ upgrade costs 50g
  assert.ok(engine.economy.gold >= 50);
  assert.equal(engine.economy.econLevel, 0, 'HQ auto-upgrade should wait while queue is non-empty');
});

test('engine batchShortageMode handles queue, affordable, and cancel modes on Shift×5 buy', () => {
  const engine = new GameEngine();
  engine.botCount = 1;
  engine.setPlayerConfig({
    startGold: 25,
    startEconLevel: 0,
    startingUnits: {},
  });
  engine.regenerateMap(7711);
  engine.startGame();
  engine.bots = [];

  // Mode 1: queue (buy 2 for 20g, queue 3)
  engine.units = [];
  engine.economy.gold = 25;
  engine.setBatchShortageMode('queue');
  const qSpawned = engine.trySpawnPlayerUnitBatch('inf_rifleman', 5);
  assert.equal(qSpawned.length, 2);
  assert.equal(engine.economy.gold, 5);
  assert.equal(engine.productionQueue.length, 1);
  assert.equal(engine.productionQueue[0].count, 3);

  // Clear queue via cancel
  const removed = engine.cancelProductionQueueItem(engine.productionQueue[0].id, true);
  assert.equal(removed, true);
  assert.equal(engine.productionQueue.length, 0);

  // Mode 2: affordable (buy 2 for 20g, queue 0)
  engine.units = [];
  engine.economy.gold = 25;
  engine.setBatchShortageMode('affordable');
  const aSpawned = engine.trySpawnPlayerUnitBatch('inf_rifleman', 5);
  assert.equal(aSpawned.length, 2);
  assert.equal(engine.economy.gold, 5);
  assert.equal(engine.productionQueue.length, 0);

  // Mode 3: cancel (buy 0, spend 0, queue 0)
  engine.units = [];
  engine.economy.gold = 25;
  engine.setBatchShortageMode('cancel');
  const cSpawned = engine.trySpawnPlayerUnitBatch('inf_rifleman', 5);
  assert.equal(cSpawned.length, 0);
  assert.equal(engine.economy.gold, 25);
  assert.equal(engine.productionQueue.length, 0);
  assert.equal(engine.getHudSnapshot().batchShortageMode, 'cancel');
});

test('unitAutoSquad assigns squadId to immediate and queued units and auto-joins active squad patrol', () => {
  const engine = new GameEngine();
  engine.botCount = 1;
  engine.setPlayerConfig({
    startGold: 100,
    startEconLevel: 2, // 3 g/s
    startingUnits: {},
  });
  engine.regenerateMap(9922);
  engine.startGame();
  engine.bots = [];
  engine.units = [];

  engine.setUnitAutoSquad('inf_rifleman', 4);
  assert.equal(engine.getHudSnapshot().unitAutoSquad.inf_rifleman, 4);

  // Spawn first rifleman and assign a patrol route to squad 4
  const leader = engine.trySpawnPlayerUnit('inf_rifleman');
  assert.ok(leader);
  assert.equal(leader.squadId, 4);

  const route = [
    { x: engine.playerHq.x + 120, y: engine.playerHq.y },
    { x: engine.playerHq.x + 260, y: engine.playerHq.y + 80 },
  ];
  engine.assignPatrolRoute([leader], route);
  assert.equal(leader.order, 'patrol');
  assert.equal(leader.patrolRoute?.length, 2);

  // Now spawn second rifleman while squad 4 is patrolling -> must join squad 4 and inherit patrol
  const second = engine.trySpawnPlayerUnit('inf_rifleman');
  assert.ok(second);
  assert.equal(second.squadId, 4);
  assert.equal(second.order, 'patrol');
  assert.ok(second.patrolRoute && second.patrolRoute.length === 2);
  assert.ok(second.targetPos);

  // Also test queued spawn inherits squad 4 and patrol route
  engine.economy.gold = 4;
  engine.trySpawnPlayerUnit('inf_rifleman');
  assert.equal(engine.productionQueue.length, 1);
  for (let i = 0; i < 60; i++) {
    engine.update(0.05);
  }
  assert.equal(engine.productionQueue.length, 0);
  const rifles = engine.units.filter((u) => u.faction === 'player' && u.specId === 'inf_rifleman');
  assert.equal(rifles.length, 3);
  for (const r of rifles) {
    assert.equal(r.squadId, 4);
    assert.equal(r.order, 'patrol');
  }

  // Destroying player HQ clears production queue
  engine.economy.gold = 0;
  engine.trySpawnPlayerUnit('inf_rifleman');
  assert.equal(engine.productionQueue.length, 1);
  engine.playerHq.hp = 1;
  engine.projectiles.push({
    id: 'kill_hq',
    faction: 'bot_0',
    sourceUnitId: 'u_enemy',
    x: engine.playerHq.x,
    y: engine.playerHq.y,
    startX: engine.playerHq.x,
    startY: engine.playerHq.y,
    targetX: engine.playerHq.x,
    targetY: engine.playerHq.y,
    damage: 50,
    damageType: 'ap',
    targetEntityId: engine.playerHq.id,
    splashRadius: 0,
    arcing: false,
    ignoresCover: true,
    targetDomain: 'ground',
    progress: 0.9,
    duration: 0.05,
    color: '#ef4444',
    trail: [],
  });
  for (let i = 0; i < 5; i++) {
    engine.update(0.05);
  }
  assert.equal(engine.playerHq.destroyed, true);
  assert.equal(engine.productionQueue.length, 0);
});
