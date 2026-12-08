import test from 'node:test';
import assert from 'node:assert/strict';
import { UNIT_SPECS } from './catalog';
import { GameEngine } from './engine';
import { distance, generateIslandMap } from './mapGen';
import { MAX_PATROL_WAYPOINTS, collectAlliedAlertCluster, propagateThreatAlert } from './tactics';
import { Unit } from './types';

function makeUnit(
  id: string,
  specId: Unit['specId'],
  faction: Unit['faction'],
  x: number,
  y: number,
  overrides: Partial<Unit> = {}
): Unit {
  const spec = UNIT_SPECS[specId];
  return {
    id,
    specId,
    faction,
    x,
    y,
    vx: 0,
    vy: 0,
    angle: 0,
    hp: spec.maxHp,
    maxHp: spec.maxHp,
    reloadTimer: 0,
    order: 'idle',
    stance: 'defensive',
    targetPos: null,
    targetEntityId: null,
    boardedInId: null,
    passengers: [],
    squadId: null,
    anchorPos: { x, y },
    anchorAngle: 0,
    hitFlash: 0,
    walkPhase: 0,
    ...overrides,
  };
}

function setupCleanEngine(): GameEngine {
  const engine = new GameEngine();
  engine.silentCombat = true;
  engine.map = generateIslandMap(515151, 3, 1);
  engine.startGame();
  engine.units = [];
  engine.buildings = [];
  engine.projectiles = [];
  engine.bots = [];
  engine.map.obstacles = engine.map.obstacles.filter((o) => o.type !== 'boulder' && o.type !== 'rock');
  for (const hq of engine.hqs) {
    hq.turretReloadTimer = 9999;
  }
  return engine;
}

test('threat alert propagates across numbered squad or nearby unnumbered allied cluster only', () => {
  const s1 = makeUnit('s1', 'inf_rifleman', 'player', 400, 400, { squadId: 2 });
  const s2 = makeUnit('s2', 'inf_rifleman', 'player', 900, 400, { squadId: 2 });
  const outsider = makeUnit('out', 'inf_rifleman', 'player', 430, 400, { squadId: null });
  const enemy = makeUnit('e1', 'veh_siege_tank', 'bot_0', 1100, 400);

  const units = [s1, s2, outsider, enemy];
  const alerted = propagateThreatAlert(s1, units, enemy.id, { x: enemy.x, y: enemy.y }, 'damage', 5);

  assert.equal(alerted.length, 2);
  assert.equal(s1.alertEntityId, enemy.id);
  assert.equal(s2.alertEntityId, enemy.id);
  assert.equal(outsider.alertEntityId ?? null, null, 'Unnumbered bystander should not join numbered squad #2 alert');

  // Unnumbered cluster propagation via chained proximity hops
  const c1 = makeUnit('c1', 'inf_rifleman', 'player', 400, 600, { squadId: null });
  const c2 = makeUnit('c2', 'inf_rifleman', 'player', 500, 600, { squadId: null });
  const c3 = makeUnit('c3', 'inf_rifleman', 'player', 600, 600, { squadId: null });
  const farUnnumbered = makeUnit('far', 'inf_rifleman', 'player', 980, 600, { squadId: null });
  const diffSquad = makeUnit('sq3', 'inf_rifleman', 'player', 430, 600, { squadId: 3 });

  const clusterUnits = [c1, c2, c3, farUnnumbered, diffSquad];
  const cluster = collectAlliedAlertCluster(c1, clusterUnits);
  const clusterIds = new Set(cluster.map((u) => u.id));
  assert.deepEqual([...clusterIds].sort(), ['c1', 'c2', 'c3']);
});

test('defensive stance pushes entire squad forward under out-of-range siege fire, kills threat, and returns to anchor', () => {
  const engine = setupCleanEngine();
  const cx = engine.map.islandCenter.x;
  const cy = engine.map.islandCenter.y;

  // Squad of 3 light tanks holding defensive stance; enemy siege tank shoots from outside tank range (165)
  const t1 = makeUnit('t1', 'veh_light_tank', 'player', cx - 140, cy - 25, { squadId: 1, stance: 'defensive' });
  const t2 = makeUnit('t2', 'veh_light_tank', 'player', cx - 165, cy, { squadId: 1, stance: 'defensive' });
  const t3 = makeUnit('t3', 'veh_light_tank', 'player', cx - 140, cy + 25, { squadId: 1, stance: 'defensive' });
  const origAnchors = new Map<string, { x: number; y: number }>([
    [t1.id, { x: t1.x, y: t1.y }],
    [t2.id, { x: t2.x, y: t2.y }],
    [t3.id, { x: t3.x, y: t3.y }],
  ]);

  // Siege tank range = 310, light tank range = 165. Distance = 250 -> siege hits t1 while t1/t2/t3 are out of range.
  const siege = makeUnit('siege', 'veh_siege_tank', 'bot_0', cx + 110, cy, { stance: 'hold' });
  engine.units.push(t1, t2, t3, siege);

  let allAdvancedTogether = false;
  for (let i = 0; i < 420; i++) {
    engine.update(0.05);
    if (
      t1.x > cx - 110 &&
      t2.x > cx - 135 &&
      t3.x > cx - 110
    ) {
      allAdvancedTogether = true;
    }
    if (siege.hp <= 0 && i > 180) break;
  }

  assert.equal(allAdvancedTogether, true, 'All 3 squad tanks should push forward coherently when edge tank takes siege fire');
  assert.ok(siege.hp <= 0, `Expected defending squad to destroy enemy siege tank, hp=${siege.hp}`);

  // Run additional simulation ticks to let defensive units return to their anchor positions
  for (let i = 0; i < 240; i++) {
    engine.update(0.05);
  }

  for (const unit of [t1, t2, t3]) {
    if (unit.hp <= 0) continue;
    const orig = origAnchors.get(unit.id)!;
    const err = distance(unit.x, unit.y, orig.x, orig.y);
    assert.ok(err <= 32, `Expected defensive unit ${unit.id} to return near original anchor (${orig.x},${orig.y}), got dist=${err.toFixed(1)}`);
  }
});

test('aggressive stance pursues distant attacker and hold stance stays stationary under shellfire', () => {
  // 1. Aggressive stance chases
  const aggEngine = setupCleanEngine();
  const cx = aggEngine.map.islandCenter.x;
  const cy = aggEngine.map.islandCenter.y;

  const chaser = makeUnit('chaser', 'veh_light_tank', 'player', cx - 160, cy, { stance: 'aggressive' });
  const sniper = makeUnit('sniper', 'veh_siege_tank', 'bot_0', cx + 205, cy, { stance: 'hold' });
  aggEngine.units.push(chaser, sniper);

  for (let i = 0; i < 300; i++) {
    aggEngine.update(0.05);
    if (sniper.hp <= 0) break;
  }
  assert.ok(chaser.x > cx, `Expected aggressive unit to pursue attacker past center, x=${chaser.x}, cx=${cx}`);
  assert.ok(sniper.hp <= 0, `Expected aggressive unit to eliminate attacker, hp=${sniper.hp}`);

  // 2. Hold stance never moves even under siege fire, but still shoots enemies entering weapon range
  const holdEngine = setupCleanEngine();
  const hcx = holdEngine.map.islandCenter.x;
  const hcy = holdEngine.map.islandCenter.y;
  const startX = hcx - 160;
  const startY = hcy;
  const holder = makeUnit('holder', 'veh_heavy_tank', 'player', startX, startY, { stance: 'hold' });
  const distantSiege = makeUnit('d_siege', 'veh_siege_tank', 'bot_0', hcx + 120, hcy, { stance: 'hold' });
  holdEngine.units.push(holder, distantSiege);

  for (let i = 0; i < 90; i++) {
    holdEngine.update(0.05);
  }
  assert.ok(
    distance(holder.x, holder.y, startX, startY) < 4,
    `Hold-stance unit must not leave position under out-of-range fire (moved ${distance(holder.x, holder.y, startX, startY).toFixed(1)}px)`
  );

  // Move an enemy right into weapon range and verify holder shoots without moving
  const closeEnemy = makeUnit('close', 'veh_scout_car', 'bot_0', startX + 110, startY, { stance: 'hold' });
  holdEngine.units.push(closeEnemy);
  for (let i = 0; i < 120; i++) {
    holdEngine.update(0.05);
    if (closeEnemy.hp <= 0) break;
  }
  assert.ok(closeEnemy.hp <= 0, 'Hold-stance unit should still fire on enemies inside weapon range');
  assert.ok(distance(holder.x, holder.y, startX, startY) < 4, 'Hold-stance unit remains rooted after shooting');
});

test('patrol mode supports 2-point auto start, Ctrl up to 48 points, enemy intercept & resume, and cancellation', () => {
  const engine = setupCleanEngine();
  const cx = engine.map.islandCenter.x;
  const cy = engine.map.islandCenter.y;

  const tank = makeUnit('pat_tank', 'veh_medium_tank', 'player', cx - 180, cy, { stance: 'defensive' });
  const jet = makeUnit('pat_jet', 'air_fighter', 'player', cx - 180, cy - 120, { stance: 'defensive' });
  engine.units.push(tank, jet);
  engine.selectedUnitIds = new Set([tank.id]);

  // 1. Two-point patrol starts immediately on 2nd click without Ctrl
  engine.togglePatrolMode();
  assert.equal(engine.patrolMode, true);
  engine.addPatrolDraftPoint(cx - 120, cy, false);
  assert.equal(engine.patrolMode, true);
  assert.equal(engine.patrolDraftPoints.length, 1);

  engine.addPatrolDraftPoint(cx + 120, cy, false);
  assert.equal(engine.patrolMode, false, '2nd click without Ctrl should launch patrol immediately');
  assert.equal(tank.order, 'patrol');
  assert.equal(tank.patrolRoute?.length, 2);

  // Intercept enemy close to patrol route, kill it, and verify patrol resumes ping-ponging
  const raider = makeUnit('raider', 'veh_scout_car', 'bot_0', cx, cy + 75, { stance: 'hold' });
  engine.units.push(raider);
  for (let i = 0; i < 240; i++) {
    engine.update(0.05);
    if (raider.hp <= 0) break;
  }
  assert.ok(raider.hp <= 0, 'Patrolling unit should intercept enemy along route');
  assert.equal(tank.order, 'patrol', 'Patrolling unit must keep patrol order after clearing threat');

  // Step more to verify ping-pong loop continues smoothly
  const visitedIndices = new Set<number>();
  for (let i = 0; i < 220; i++) {
    engine.update(0.05);
    if (tank.patrolIndex !== undefined) visitedIndices.add(tank.patrolIndex);
  }
  assert.ok(visitedIndices.has(0) && visitedIndices.has(1), '2-point patrol must ping-pong between waypoint 0 and 1');

  // 2. Issuing another order cancels active patrol cleanly
  engine.issueContextOrder(cx - 200, cy, null, false);
  assert.equal(tank.order, 'move', 'New order must replace active patrol');
  assert.equal(tank.patrolRoute, undefined);

  // 3. Multi-point Ctrl patrol up to 48 waypoints for air unit
  engine.selectedUnitIds = new Set([jet.id]);
  engine.togglePatrolMode();
  for (let i = 0; i < 47; i++) {
    const a = (i / 47) * Math.PI * 2;
    engine.addPatrolDraftPoint(cx + Math.cos(a) * 180, cy + Math.sin(a) * 140, true);
  }
  assert.equal(engine.patrolMode, true);
  assert.equal(engine.patrolDraftPoints.length, 47);

  // 48th click auto-commits because MAX_PATROL_WAYPOINTS === 48
  engine.addPatrolDraftPoint(cx + 180, cy, true);
  assert.equal(engine.patrolMode, false);
  assert.equal(jet.order, 'patrol');
  assert.equal(jet.patrolRoute?.length, MAX_PATROL_WAYPOINTS);

  // 4. Cancel patrolMode via cancelPatrolMode / Esc / RMB
  engine.togglePatrolMode();
  assert.equal(engine.patrolMode, true);
  engine.cancelPatrolMode();
  assert.equal(engine.patrolMode, false);
  assert.equal(engine.patrolDraftPoints.length, 0);
});
