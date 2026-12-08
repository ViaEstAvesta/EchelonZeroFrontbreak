import test from 'node:test';
import assert from 'node:assert/strict';
import { GameEngine } from './engine';
import {
  clearHqRallyPointsForMode,
  createEmptyHqRallyPoints,
  MAX_HQ_RALLY_POINTS,
  pickHqRallyPointForUnit,
  setOrAppendHqRallyPoint,
} from './tacticalCommands';

test('setOrAppendHqRallyPoint replaces single point, caps Ctrl-append at 10, and keeps categories independent', () => {
  let pts = createEmptyHqRallyPoints();

  pts = setOrAppendHqRallyPoint(pts, 'infantry', { x: 100, y: 100 }, false).points;
  pts = setOrAppendHqRallyPoint(pts, 'infantry', { x: 200, y: 200 }, true).points;
  assert.equal(pts.infantry.length, 2);

  // Setting 'all' does NOT erase existing 'infantry' points
  pts = setOrAppendHqRallyPoint(pts, 'all', { x: 500, y: 500 }, false).points;
  assert.equal(pts.infantry.length, 2);
  assert.equal(pts.all.length, 1);

  // Appending up to 10 works, 11th is capped
  let cappedFlag = false;
  for (let i = 0; i < 12; i++) {
    const res = setOrAppendHqRallyPoint(pts, 'vehicle', { x: 300 + i * 10, y: 400 }, true);
    pts = res.points;
    if (res.capped) cappedFlag = true;
  }
  assert.equal(pts.vehicle.length, MAX_HQ_RALLY_POINTS);
  assert.equal(cappedFlag, true);

  // Single RMB (append=false) replaces points only in target mode
  pts = setOrAppendHqRallyPoint(pts, 'vehicle', { x: 600, y: 600 }, false).points;
  assert.equal(pts.vehicle.length, 1);
  assert.equal(pts.infantry.length, 2);
  assert.equal(pts.all.length, 1);

  pts = clearHqRallyPointsForMode(pts, 'all');
  assert.equal(pts.all.length, 0);
  assert.equal(pts.infantry.length, 2);
});

test('pickHqRallyPointForUnit distributes equally across category + all points sequentially', () => {
  let pts = createEmptyHqRallyPoints();
  pts = setOrAppendHqRallyPoint(pts, 'infantry', { x: 100, y: 100 }, true).points;
  pts = setOrAppendHqRallyPoint(pts, 'infantry', { x: 200, y: 100 }, true).points;
  pts = setOrAppendHqRallyPoint(pts, 'all', { x: 300, y: 100 }, true).points;

  const cursors = { infantry: 0, vehicle: 0, air: 0 };
  const seq = [
    pickHqRallyPointForUnit(pts, 'infantry', cursors),
    pickHqRallyPointForUnit(pts, 'infantry', cursors),
    pickHqRallyPointForUnit(pts, 'infantry', cursors),
    pickHqRallyPointForUnit(pts, 'infantry', cursors),
  ];
  assert.deepEqual(seq, [
    { x: 100, y: 100 },
    { x: 200, y: 100 },
    { x: 300, y: 100 },
    { x: 100, y: 100 },
  ]);

  // Vehicle has no category-specific points -> falls back cleanly to 'all'
  assert.deepEqual(pickHqRallyPointForUnit(pts, 'vehicle', cursors), { x: 300, y: 100 });
});

test('HQ selection RMB/Ctrl+RMB configures rally points and routes spawned player units sequentially', () => {
  const engine = new GameEngine();
  engine.startGame();
  engine.economy.gold = 9999;

  // Select player HQ
  engine.handleHqHotkey();
  assert.equal(engine.selectedHqFaction, 'player');
  assert.equal(engine.hqRallyMode, 'all');

  const center = engine.map.islandCenter;
  const nav = engine.getNavigationGrid();
  const pInf1 = nav.findClosestPassablePoint(center.x - 140, center.y, 'infantry', center.x, center.y);
  const pInf2 = nav.findClosestPassablePoint(center.x + 140, center.y, 'infantry', center.x, center.y);
  const pAll = nav.findClosestPassablePoint(center.x, center.y - 120, 'infantry', center.x, center.y);

  // Set 2 infantry rally points via RMB + Ctrl+RMB
  engine.setHqRallyMode('infantry');
  const s1 = engine.worldToScreen(pInf1.x, pInf1.y);
  const s2 = engine.worldToScreen(pInf2.x, pInf2.y);
  engine.handleMouseDown(s1.x, s1.y, 2, false, false, false);
  engine.handleMouseDown(s2.x, s2.y, 2, false, true, false);
  assert.equal(engine.playerRallyPoints.infantry.length, 2);

  // Switch to 'all' and set 1 point -> must NOT erase infantry points!
  engine.setHqRallyMode('all');
  const sAll = engine.worldToScreen(pAll.x, pAll.y);
  engine.handleMouseDown(sAll.x, sAll.y, 2, false, false, false);
  assert.equal(engine.playerRallyPoints.all.length, 1);
  assert.equal(engine.playerRallyPoints.infantry.length, 2);

  // Spawn 3 riflemen -> distributed sequentially across inf1, inf2, all
  const batch = engine.trySpawnPlayerUnitBatch('inf_rifleman', 3);
  assert.equal(batch.length, 3);
  assert.equal(batch[0].order, 'move');
  assert.equal(batch[1].order, 'move');
  assert.equal(batch[2].order, 'move');

  // Vehicle without vehicle-specific points routes to 'all'
  const tank = engine.trySpawnPlayerUnit('veh_medium_tank');
  assert.ok(tank);
  assert.equal(tank.order, 'move');
  assert.ok(Math.hypot((tank.targetPos?.x ?? 0) - pAll.x, (tank.targetPos?.y ?? 0) - pAll.y) < 30);

  // Snapshot reflects rally state
  const snap = engine.getHudSnapshot();
  assert.equal(snap.playerRallyPoints.infantry.length, 2);
  assert.equal(snap.playerRallyPoints.all.length, 1);
});

test('Alt+RMB drag with selected units never starts formation drag and chains targets nearest-to-farthest', () => {
  const engine = new GameEngine();
  engine.startGame();

  const playerUnit = engine.units.find((u) => u.faction === 'player' && u.hp > 0);
  assert.ok(playerUnit);
  playerUnit.specId = 'veh_heavy_tank';
  playerUnit.x = 600;
  playerUnit.y = 600;

  const enemyHq = engine.hqs.find((h) => h.faction !== 'player' && !h.destroyed)!;
  enemyHq.x = 920;
  enemyHq.y = 600;

  const enemyUnits = engine.units.filter((u) => engine.isHostile('player', u.faction) && u.hp > 0);
  assert.ok(enemyUnits.length >= 2);
  const nearEnemy = enemyUnits[0];
  const farEnemy = enemyUnits[1];
  nearEnemy.specId = 'inf_rifleman';
  nearEnemy.x = 720;
  nearEnemy.y = 600;
  farEnemy.specId = 'veh_medium_tank';
  farEnemy.x = 830;
  farEnemy.y = 600;

  // Put an enemy air unit inside the box — veh_heavy_tank (ground-only) must ignore it
  let airEnemyId: string | null = null;
  if (enemyUnits[2]) {
    enemyUnits[2].specId = 'air_fighter';
    enemyUnits[2].x = 760;
    enemyUnits[2].y = 620;
    airEnemyId = enemyUnits[2].id;
  }

  engine.selectedUnitIds.clear();
  engine.selectedUnitIds.add(playerUnit.id);

  const pStart = engine.worldToScreen(680, 520);
  const pEnd = engine.worldToScreen(970, 680);

  engine.handleMouseDown(pStart.x, pStart.y, 2, false, false, true);
  assert.equal(engine.formationDragStart, null);
  assert.ok(engine.altAttackDrag);

  engine.handleMouseMove(pEnd.x, pEnd.y);
  engine.handleMouseUp(pEnd.x, pEnd.y, 2, false, false);
  assert.equal(engine.altAttackDrag, null);

  assert.equal(playerUnit.order, 'attack_unit');
  assert.equal(playerUnit.targetEntityId, nearEnemy.id);
  const queuedIds = (playerUnit.orderQueue ?? []).map((q) => q.targetEntityId);
  assert.ok(queuedIds.includes(farEnemy.id));
  assert.ok(queuedIds.includes(enemyHq.id));
  if (airEnemyId) {
    assert.ok(!queuedIds.includes(airEnemyId));
  }
  assert.ok(queuedIds.indexOf(farEnemy.id) < queuedIds.indexOf(enemyHq.id));

  // Verify attack_hq does not skip queue when another target is queued behind an HQ
  playerUnit.order = 'attack_hq';
  playerUnit.targetEntityId = 'nonexistent_hq_id';
  playerUnit.orderQueue = [
    {
      order: 'attack_unit',
      targetPos: { x: farEnemy.x, y: farEnemy.y },
      targetEntityId: farEnemy.id,
    },
  ];
  engine.update(0.05);
  assert.equal(playerUnit.order, 'attack_unit');
  assert.equal(playerUnit.targetEntityId, farEnemy.id);
});

test('Alt+RMB drag without selected units in Team mode designates allied attack zone ping', () => {
  const engine = new GameEngine();
  engine.setSettings('medium', 2);
  engine.setBattleMode('team');
  engine.setBotConfig(0, { team: 1 }); // ally
  engine.setBotConfig(1, { team: 2 }); // enemy
  engine.startGame();

  engine.selectedUnitIds.clear();
  const enemyHq = engine.hqs.find((h) => engine.isHostile('player', h.faction) && !h.destroyed)!;
  const pStart = engine.worldToScreen(enemyHq.x - 90, enemyHq.y - 90);
  const pEnd = engine.worldToScreen(enemyHq.x + 90, enemyHq.y + 90);

  engine.handleMouseDown(pStart.x, pStart.y, 2, false, false, true);
  assert.ok(engine.altAttackDrag);
  assert.equal(engine.altAttackDrag.hasSelectedUnits, false);

  engine.handleMouseMove(pEnd.x, pEnd.y);
  engine.handleMouseUp(pEnd.x, pEnd.y, 2, false, false);

  assert.equal(engine.altAttackDrag, null);
  assert.ok(engine.activePing);
  assert.equal(engine.activePing.kind, 'attack');
  assert.ok(engine.activePing.areaRect);
  assert.equal(engine.activePing.targetFaction, enemyHq.faction);
});

test('Alt+RMB single click without selected units creates rally on open land, defend on ally, attack on enemy, stamped with senderColor', () => {
  const engine = new GameEngine();
  engine.setSettings('medium', 2);
  engine.setBattleMode('team');
  engine.setPlayerColor('#10B981');
  engine.setBotConfig(0, { team: 1 });
  engine.setBotConfig(1, { team: 2 });
  engine.startGame();
  engine.selectedUnitIds.clear();
  engine.units = [];

  const allyHq = engine.hqs.find((h) => h.faction === 'bot_0')!;
  const enemyHq = engine.hqs.find((h) => h.faction === 'bot_1')!;
  const openPos = { x: engine.map.islandCenter.x, y: engine.map.islandCenter.y };

  // 1) Open ground -> rally ('Точка сбора')
  const sOpen = engine.worldToScreen(openPos.x, openPos.y);
  engine.handleMouseDown(sOpen.x, sOpen.y, 2, false, false, true);
  engine.handleMouseUp(sOpen.x, sOpen.y, 2, false, false);
  assert.ok(engine.activePing);
  assert.equal(engine.activePing.kind, 'rally');
  assert.equal(engine.activePing.areaRect, undefined);
  assert.equal(engine.activePing.senderColor, '#10B981');

  // 2) Friendly HQ -> defend ('Защита')
  const sAlly = engine.worldToScreen(allyHq.x, allyHq.y);
  engine.handleMouseDown(sAlly.x, sAlly.y, 2, false, false, true);
  engine.handleMouseUp(sAlly.x, sAlly.y, 2, false, false);
  assert.ok(engine.activePing);
  assert.equal(engine.activePing.kind, 'defend');
  assert.equal(engine.activePing.targetEntityId, allyHq.id);
  assert.equal(engine.activePing.senderColor, '#10B981');

  // 3) Hostile HQ -> attack ('Атака')
  const sEnemy = engine.worldToScreen(enemyHq.x, enemyHq.y);
  engine.handleMouseDown(sEnemy.x, sEnemy.y, 2, false, false, true);
  engine.handleMouseUp(sEnemy.x, sEnemy.y, 2, false, false);
  assert.ok(engine.activePing);
  assert.equal(engine.activePing.kind, 'attack');
  assert.equal(engine.activePing.targetEntityId, enemyHq.id);
  assert.equal(engine.activePing.senderColor, '#10B981');
});

