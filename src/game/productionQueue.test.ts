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
  queue = enqueueProductionUnits(queue, 'inf_specops', 2, alloc).queue;
  queue = enqueueProductionUnits(queue, 'inf_specops', 3, alloc).queue;
  assert.equal(queue.length, 1);
  assert.equal(queue[0].count, 5);
  assert.equal(queue[0].specId, 'inf_specops');

  // Adding a different unit creates a separate batch
  queue = enqueueProductionUnits(queue, 'veh_light_tank', 1, alloc).queue;
  assert.equal(queue.length, 2);

  // Adding specops again does NOT merge with first batch while tank is in between
  queue = enqueueProductionUnits(queue, 'inf_specops', 2, alloc).queue;
  assert.equal(queue.length, 3);
  assert.deepEqual(
    queue.map((b) => [b.specId, b.count]),
    [
      ['inf_specops', 5],
      ['veh_light_tank', 1],
      ['inf_specops', 2],
    ]
  );
  assert.equal(getProductionQueueTotalUnits(queue), 8);

  // Decrement 1 from first batch (RMB)
  const dec1 = cancelProductionQueueBatch(queue, queue[0].id, false);
  assert.equal(dec1.removedCount, 1);
  assert.equal(dec1.queue[0].count, 4);

  // Cancel whole middle tank batch (Ctrl+RMB) -> adjacent specops batches should merge to 4 + 2 = 6
  const cancelMid = cancelProductionQueueBatch(dec1.queue, dec1.queue[1].id, true);
  assert.equal(cancelMid.removedCount, 1);
  assert.equal(cancelMid.specId, 'veh_light_tank');
  assert.equal(cancelMid.queue.length, 1);
  assert.equal(cancelMid.queue[0].specId, 'inf_specops');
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
  // inf_specops costs 18 gold
  const eta = computeProductionHeadEta([{ id: 1, specId: 'inf_specops', count: 3 }], 9, 2, 1.5);
  assert.ok(eta);
  assert.equal(eta.headCost, 18);
  assert.equal(eta.missingGold, 9);
  assert.ok(Math.abs(eta.progress - 0.5) < 1e-6);
  // effective rate = 2 * 1.5 = 3 g/s -> 9 / 3 = 3s
  assert.ok(eta.etaRealSec !== null && Math.abs(eta.etaRealSec - 3) < 1e-6);

  const pausedEta = computeProductionHeadEta([{ id: 1, specId: 'inf_specops', count: 1 }], 9, 2, 0);
  assert.ok(pausedEta);
  assert.equal(pausedEta.etaRealSec, null);
});

test('engine auto-queues affordable-deficient single orders, spawns on gold income, and prevents auto-upgrade starvation', () => {
  const engine = new GameEngine();
  engine.botCount = 1;
  engine.setPlayerConfig({
    startGold: 5,
    startEconLevel: 0, // 2 g/s, upgrade costs 70g
    startingUnits: {},
  });
  engine.regenerateMap(2468);
  engine.startGame();
  engine.bots = [];
  engine.units = [];
  engine.autoUpgradeHq = false;

  // Trying to buy inf_specops (cost 18) with 5g enqueues 1 unit
  const immediate = engine.trySpawnPlayerUnit('inf_specops');
  assert.equal(immediate, null);

  let snap = engine.getHudSnapshot();
  assert.equal(snap.productionQueue.length, 1);
  assert.equal(snap.productionQueue[0].specId, 'inf_specops');
  assert.equal(snap.productionQueue[0].count, 1);
  assert.equal(snap.lastDockFeedback?.kind, 'no_gold');
  assert.equal(snap.lastDockFeedback?.queuedCount, 1);

  // Advance simulation ~7 seconds at 2 g/s (engine clamps dt to 0.05s) -> gold crosses 18 -> unit spawns
  for (let i = 0; i < 140; i++) {
    engine.update(0.05);
  }

  snap = engine.getHudSnapshot();
  assert.equal(snap.productionQueue.length, 0);
  const spawnedSpecops = engine.units.filter(
    (u) => u.faction === 'player' && u.specId === 'inf_specops'
  );
  assert.equal(spawnedSpecops.length, 1);

  // Auto-upgrade HQ must prioritize queued units before upgrading HQ
  engine.autoUpgradeHq = true;
  engine.economy.gold = 10;
  engine.trySpawnPlayerUnit('veh_armored_car'); // costs 28g -> queued
  assert.equal(engine.productionQueue.length, 1);
  engine.economy.gold = 72; // enough for upgrade (70g) AND armored car (28g)
  engine.update(0.05);
  assert.equal(engine.productionQueue.length, 0);
  assert.equal(engine.units.filter((u) => u.specId === 'veh_armored_car').length, 1);
  assert.equal(engine.economy.econLevel, 0, 'Queued unit must spawn first without starving on HQ auto-upgrade');
});

test('engine batchShortageMode handles queue, affordable, and cancel modes on Shift×5 buy', () => {
  const engine = new GameEngine();
  engine.botCount = 1;
  engine.setPlayerConfig({
    startGold: 42,
    startEconLevel: 0,
    startingUnits: {},
  });
  engine.regenerateMap(7711);
  engine.startGame();
  engine.bots = [];

  // Mode 1: queue (buy 2 specops for 36g, queue 3)
  engine.units = [];
  engine.economy.gold = 42;
  engine.setBatchShortageMode('queue');
  const qSpawned = engine.trySpawnPlayerUnitBatch('inf_specops', 5);
  assert.equal(qSpawned.length, 2);
  assert.equal(engine.economy.gold, 6);
  assert.equal(engine.productionQueue.length, 1);
  assert.equal(engine.productionQueue[0].count, 3);

  // Clear queue via cancel
  const removed = engine.cancelProductionQueueItem(engine.productionQueue[0].id, true);
  assert.equal(removed, true);
  assert.equal(engine.productionQueue.length, 0);

  // Mode 2: affordable (buy 2 for 36g, queue 0)
  engine.units = [];
  engine.economy.gold = 42;
  engine.setBatchShortageMode('affordable');
  const aSpawned = engine.trySpawnPlayerUnitBatch('inf_specops', 5);
  assert.equal(aSpawned.length, 2);
  assert.equal(engine.economy.gold, 6);
  assert.equal(engine.productionQueue.length, 0);

  // Mode 3: cancel (buy 0, spend 0, queue 0)
  engine.units = [];
  engine.economy.gold = 42;
  engine.setBatchShortageMode('cancel');
  const cSpawned = engine.trySpawnPlayerUnitBatch('inf_specops', 5);
  assert.equal(cSpawned.length, 0);
  assert.equal(engine.economy.gold, 42);
  assert.equal(engine.productionQueue.length, 0);
  assert.equal(engine.getHudSnapshot().batchShortageMode, 'cancel');
});

test('unitAutoSquad assigns squadId to immediate and queued units and auto-joins active squad patrol', () => {
  const engine = new GameEngine();
  engine.botCount = 1;
  engine.setPlayerConfig({
    startGold: 100,
    startEconLevel: 2, // 5 g/s
    startingUnits: {},
  });
  engine.regenerateMap(9922);
  engine.startGame();
  engine.bots = [];
  engine.units = [];

  engine.setUnitAutoSquad('inf_specops', 4);
  assert.equal(engine.getHudSnapshot().unitAutoSquad.inf_specops, 4);

  // Spawn first specops and assign a patrol route to squad 4
  const leader = engine.trySpawnPlayerUnit('inf_specops');
  assert.ok(leader);
  assert.equal(leader.squadId, 4);

  const route = [
    { x: engine.playerHq.x + 120, y: engine.playerHq.y },
    { x: engine.playerHq.x + 260, y: engine.playerHq.y + 80 },
  ];
  engine.assignPatrolRoute([leader], route);
  assert.equal(leader.order, 'patrol');
  assert.equal(leader.patrolRoute?.length, 2);

  // Now spawn second specops while squad 4 is patrolling -> must join squad 4 and inherit patrol
  const second = engine.trySpawnPlayerUnit('inf_specops');
  assert.ok(second);
  assert.equal(second.squadId, 4);
  assert.equal(second.order, 'patrol');
  assert.ok(second.patrolRoute && second.patrolRoute.length === 2);
  assert.ok(second.targetPos);

  // Also test queued spawn inherits squad 4 and patrol route
  engine.economy.gold = 4;
  engine.trySpawnPlayerUnit('inf_specops');
  assert.equal(engine.productionQueue.length, 1);
  for (let i = 0; i < 70; i++) {
    engine.update(0.05);
  }
  assert.equal(engine.productionQueue.length, 0);
  const specops = engine.units.filter((u) => u.faction === 'player' && u.specId === 'inf_specops');
  assert.equal(specops.length, 3);
  for (const r of specops) {
    assert.equal(r.squadId, 4);
    assert.equal(r.order, 'patrol');
  }

  // Destroying player HQ clears production queue
  engine.economy.gold = 0;
  engine.trySpawnPlayerUnit('inf_specops');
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
