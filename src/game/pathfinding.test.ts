import test from 'node:test';
import assert from 'node:assert/strict';
import { GameEngine } from './engine';
import { distance, generateIslandMap, isPointOnIsland } from './mapGen';
import { GroundNavigationGrid } from './pathfinding';
import { Building, Headquarter, MapData, Obstacle, Unit } from './types';

function createFlatTestMap(width = 1600, height = 1200, obstacles: Obstacle[] = []): MapData {
  const poly = [
    { x: 100, y: 100 },
    { x: width - 100, y: 100 },
    { x: width - 100, y: height - 100 },
    { x: 100, y: height - 100 },
  ];
  return {
    seed: 12345,
    sizeLevel: 2,
    shape: 'bastion',
    terrainTemplate: 'plains',
    resolvedTerrain: 'plains',
    coverDensity: 'low',
    width,
    height,
    islandPolygon: poly,
    shallowPolygon: poly,
    landPolygons: [poly],
    shallowPolygons: [poly],
    fordPolygons: [],
    bridgeWaypoints: [],
    islandCenter: { x: width / 2, y: height / 2 },
    islandRadiusX: width * 0.4,
    islandRadiusY: height * 0.4,
    obstacles,
    hqPositions: [
      { x: 260, y: height / 2 },
      { x: width - 260, y: height / 2 },
    ],
  };
}

function mkUnit(overrides: Partial<Unit> & Pick<Unit, 'id' | 'specId' | 'faction' | 'x' | 'y'>): Unit {
  return {
    vx: 0,
    vy: 0,
    angle: 0,
    hp: 150,
    maxHp: 150,
    reloadTimer: 0,
    order: 'idle',
    targetPos: null,
    targetEntityId: null,
    orderQueue: [],
    boardedInId: null,
    passengers: [],
    squadId: null,
    hitFlash: 0,
    walkPhase: 0,
    ...overrides,
  };
}

function mkBld(
  overrides: Partial<Building> & Pick<Building, 'id' | 'type' | 'faction' | 'x' | 'y'>
): Building {
  return {
    hp: 400,
    maxHp: 400,
    radius: overrides.type === 'bunker' ? 22 : overrides.type === 'sam_turret' ? 20 : 16,
    garrisonIds: [],
    reloadTimer: 0,
    turretAngle: 0,
    hitFlash: 0,
    ...overrides,
  };
}

test('GroundNavigationGrid builds smoothed zigzag-free paths avoiding boulders, trees/rocks for vehicles, and intact/ruined buildings', () => {
  const boulderWall: Obstacle[] = [
    { id: 'b1', type: 'boulder', x: 700, y: 450, radius: 44, rotation: 0, points: [], heightLevel: 0 },
    { id: 'b2', type: 'boulder', x: 700, y: 540, radius: 44, rotation: 0, points: [], heightLevel: 0 },
    { id: 'b3', type: 'boulder', x: 700, y: 630, radius: 44, rotation: 0, points: [], heightLevel: 0 },
  ];
  const map = createFlatTestMap(1600, 1200, boulderWall);
  const grid = new GroundNavigationGrid(map);

  // Open corridor -> single straight smoothed segment (no grid staircase)
  const direct = grid.findPath(250, 250, 1100, 250, 'vehicle');
  assert.equal(direct.length, 1, 'Unobstructed ground path should smooth down to 1 final waypoint');

  // Blocked by boulder wall -> detours cleanly around boulders without touching any boulder
  const detour = grid.findPath(450, 540, 950, 540, 'vehicle');
  assert.ok(detour.length >= 2, 'Detour around boulder wall must contain turning waypoints');
  let prev = { x: 450, y: 540 };
  for (const pt of detour) {
    const steps = Math.max(4, Math.ceil(distance(prev.x, prev.y, pt.x, pt.y) / 10));
    for (let s = 0; s <= steps; s++) {
      const sx = prev.x + (pt.x - prev.x) * (s / steps);
      const sy = prev.y + (pt.y - prev.y) * (s / steps);
      for (const obs of boulderWall) {
        assert.ok(
          distance(sx, sy, obs.x, obs.y) >= obs.radius + 4,
          `Vehicle path clipped boulder ${obs.id}`
        );
      }
    }
    prev = pt;
  }

  // Vehicles can traverse trees & rocks (trees add traversal cost, cleared once burned), while boulders remain impassable
  const treeMap = createFlatTestMap(1600, 1200, [
    { id: 't1', type: 'tree', x: 700, y: 565, radius: 34, rotation: 0, points: [], heightLevel: 0 },
    { id: 'r1', type: 'rock', x: 700, y: 495, radius: 28, rotation: 0, points: [], heightLevel: 0 },
  ]);
  const treeGrid = new GroundNavigationGrid(treeMap);
  assert.equal(
    treeGrid.findPath(500, 565, 900, 565, 'infantry').length,
    1,
    'Infantry should march straight through trees & rocks'
  );
  assert.equal(
    treeGrid.isWorldWalkable(700, 565, 'vehicle'),
    true,
    'Vehicles must be able to drive into/through forests with slowdown'
  );
  assert.equal(
    treeGrid.isWorldWalkable(700, 495, 'vehicle'),
    true,
    'Vehicles must be able to push past/across rock scatters without hard lock'
  );
  const vehForestPath = treeGrid.findPath(500, 565, 900, 565, 'vehicle');
  assert.ok(vehForestPath.length >= 1, 'Vehicle path across forest area must resolve cleanly');

  // Ruined colorless bunker (hp > 0, isRuin: true) still blocks ground paths until destroyed (hp = 0)
  const ruinedBunker = mkBld({
    id: 'ruin_1',
    type: 'bunker',
    faction: 'bot_0',
    x: 700,
    y: 250,
    isRuin: true,
    hp: 300,
  });
  grid.syncDynamic([ruinedBunker], []);
  assert.ok(
    grid.findPath(550, 250, 850, 250, 'infantry').length >= 2,
    'Intact/ruined bunker must block infantry pathfinding'
  );

  ruinedBunker.hp = 0;
  grid.syncDynamic([ruinedBunker], []);
  assert.equal(
    grid.findPath(550, 250, 850, 250, 'infantry').length,
    1,
    'Destroyed bunker (hp=0) must free the route immediately'
  );
});

test('Archipelago fords act as walkable bridges for ground units while air flies directly', () => {
  const map = generateIslandMap(909090, 4, 4, undefined, 'archipelago', 'medium');
  const grid = new GroundNavigationGrid(map);
  const start = map.hqPositions[0];
  const end = map.hqPositions[1];

  const hqs: Headquarter[] = map.hqPositions.map((pos, idx) => ({
    id: `hq_${idx}`,
    faction: idx === 0 ? 'player' : (`bot_${idx - 1}` as Headquarter['faction']),
    name: `HQ ${idx}`,
    color: '#1D4ED8',
    x: pos.x,
    y: pos.y,
    hp: 1600,
    maxHp: 1600,
    radius: 44,
    territoryRadius: 360,
    econLevel: 0,
    designVariant: 0,
    turretAngle: 0,
    turretReloadTimer: 0,
    destroyed: false,
    hitFlash: 0,
  }));
  grid.syncDynamic([], hqs);

  const startClear = grid.findClosestPassablePoint(start.x, start.y + 68, 'vehicle');
  const endClear = grid.findClosestPassablePoint(end.x, end.y + 68, 'vehicle');
  const path = grid.findPath(startClear.x, startClear.y, endClear.x, endClear.y, 'vehicle');

  assert.ok(path.length >= 1);
  const final = path[path.length - 1];
  assert.ok(distance(final.x, final.y, endClear.x, endClear.y) < 45, 'Vehicle should reach target island across archipelago fords');

  let prev = startClear;
  for (const pt of path) {
    const steps = Math.max(4, Math.ceil(distance(prev.x, prev.y, pt.x, pt.y) / 14));
    for (let s = 0; s <= steps; s++) {
      const sx = prev.x + (pt.x - prev.x) * (s / steps);
      const sy = prev.y + (pt.y - prev.y) * (s / steps);
      assert.equal(
        isPointOnIsland(map, sx, sy),
        true,
        `Archipelago ground path stepped into deep water at (${sx.toFixed(1)}, ${sy.toFixed(1)})`
      );
    }
    prev = pt;
  }

  // Air unit ignores ground pathfinding and flies directly
  const engine = new GameEngine();
  engine.map = map;
  engine.hqs = hqs;
  engine.units = [];
  const plane = mkUnit({
    id: 'air_1',
    specId: 'air_fighter',
    faction: 'player',
    x: startClear.x,
    y: startClear.y,
    order: 'move',
    targetPos: { x: endClear.x, y: endClear.y },
  });
  engine.units.push(plane);
  const airRender = engine.getUnitActiveRenderPath(plane);
  assert.equal(airRender.points.length, 1);
});

test('GameEngine renders shrinking waypoint polylines and Ctrl-queued obstacle detours, and pursues moving attack targets dynamically', () => {
  const boulderWall: Obstacle[] = [
    { id: 'obs_1', type: 'boulder', x: 600, y: 460, radius: 42, rotation: 0, points: [], heightLevel: 0 },
    { id: 'obs_2', type: 'boulder', x: 600, y: 540, radius: 42, rotation: 0, points: [], heightLevel: 0 },
    { id: 'obs_3', type: 'boulder', x: 600, y: 620, radius: 42, rotation: 0, points: [], heightLevel: 0 },
  ];

  const engine = new GameEngine();
  engine.botCount = 1;
  engine.startGame();
  engine.bots = [];
  engine.buildings = [];
  engine.map = createFlatTestMap(1600, 1200, boulderWall);
  engine.hqs = [
    {
      id: 'hq_p',
      faction: 'player',
      name: 'Player',
      color: '#1D4ED8',
      x: 200,
      y: 200,
      hp: 1600,
      maxHp: 1600,
      radius: 44,
      territoryRadius: 360,
      econLevel: 0,
      designVariant: 0,
      turretAngle: 0,
      turretReloadTimer: 0,
      destroyed: false,
      hitFlash: 0,
    },
    {
      id: 'hq_b',
      faction: 'bot_0',
      name: 'Bot',
      color: '#DC2626',
      x: 1400,
      y: 200,
      hp: 1600,
      maxHp: 1600,
      radius: 44,
      territoryRadius: 360,
      econLevel: 0,
      designVariant: 0,
      turretAngle: 0,
      turretReloadTimer: 0,
      destroyed: false,
      hitFlash: 0,
    },
  ];

  const tank = mkUnit({
    id: 'p_tank',
    specId: 'veh_light_tank',
    faction: 'player',
    x: 420,
    y: 540,
  });
  engine.units = [tank];
  engine.selectedUnitIds.clear();
  engine.selectedUnitIds.add(tank.id);

  // Issue move order across boulder wall + queued Ctrl move order
  engine.issueContextOrder(820, 540, null, false);
  engine.issueContextOrder(420, 540, null, true);

  const initialRender = engine.getUnitActiveRenderPath(tank);
  assert.ok(initialRender.points.length >= 2, 'Active render path must curve around boulders');
  const initialWaypoints = initialRender.points.length;

  const queuedLeg = engine.getQueuedLegRenderPath(
    initialRender.endpoint!.x,
    initialRender.endpoint!.y,
    tank.orderQueue![0],
    tank.specId
  );
  assert.ok(queuedLeg.points.length >= 2, 'Queued Ctrl leg must also route around obstacles');

  // Step forward until tank rounds first corner -> passed waypoint disappears
  for (let i = 0; i < 65; i++) {
    engine.update(0.05);
  }
  const midRender = engine.getUnitActiveRenderPath(tank);
  if (tank.order === 'move' && tank.orderQueue && tank.orderQueue.length > 0) {
    assert.ok(
      midRender.points.length <= initialWaypoints,
      'Passed polyline segments should disappear as unit progresses'
    );
  }

  // Test moving enemy pursuit: enemy car drives away around boulders while tank attacks it
  const enemy = mkUnit({
    id: 'e_car',
    specId: 'veh_armored_car',
    faction: 'bot_0',
    x: 780,
    y: 540,
    hp: 400,
    maxHp: 400,
  });
  tank.x = 420;
  tank.y = 540;
  tank.order = 'idle';
  tank.orderQueue = [];
  engine.units = [tank, enemy];

  engine.issueContextOrder(enemy.x, enemy.y, null, false);
  assert.equal(tank.order, 'attack_unit');
  assert.equal(tank.targetEntityId, enemy.id);

  // Move enemy far away -> red attack targetPos & render endpoint must follow live enemy position!
  enemy.order = 'move';
  enemy.targetPos = { x: 1120, y: 760 };
  for (let i = 0; i < 40; i++) {
    engine.update(0.05);
  }
  assert.ok(
    distance(tank.targetPos!.x, tank.targetPos!.y, enemy.x, enemy.y) < 1,
    'attack_unit targetPos must track live moving enemy position'
  );
  const attackRender = engine.getUnitActiveRenderPath(tank);
  assert.ok(
    distance(attackRender.endpoint!.x, attackRender.endpoint!.y, enemy.x, enemy.y) < 1,
    'Red attack polyline endpoint must follow moving enemy'
  );
  assert.ok(
    tank.x > 460,
    `Pursuing tank should navigate around boulders toward fleeing enemy, got x=${tank.x}`
  );
});

test('Idle units displaced by passing traffic smoothly return to formation anchor, and lock cleanly if spot becomes permanently occupied', () => {
  const map = createFlatTestMap(1400, 1000, []);
  const engine = new GameEngine();
  engine.botCount = 1;
  engine.startGame();
  engine.bots = [];
  engine.buildings = [];
  engine.map = map;
  engine.hqs = [
    {
      id: 'hq_p',
      faction: 'player',
      name: 'Player',
      color: '#1D4ED8',
      x: 200,
      y: 200,
      hp: 1600,
      maxHp: 1600,
      radius: 44,
      territoryRadius: 360,
      econLevel: 0,
      designVariant: 0,
      turretAngle: 0,
      turretReloadTimer: 0,
      destroyed: false,
      hitFlash: 0,
    },
    {
      id: 'hq_b',
      faction: 'bot_0',
      name: 'Bot',
      color: '#DC2626',
      x: 1200,
      y: 200,
      hp: 1600,
      maxHp: 1600,
      radius: 44,
      territoryRadius: 360,
      econLevel: 0,
      designVariant: 0,
      turretAngle: 0,
      turretReloadTimer: 0,
      destroyed: false,
      hitFlash: 0,
    },
  ];

  // Case 1: Idle rifleman gets bumped by passing friendly heavy tank, then returns to (600, 500)
  const sentry = mkUnit({
    id: 'sentry',
    specId: 'inf_specops',
    faction: 'player',
    x: 600,
    y: 500,
    anchorPos: { x: 600, y: 500 },
    anchorAngle: 0,
  });
  const passer = mkUnit({
    id: 'passer',
    specId: 'veh_heavy_tank',
    faction: 'player',
    x: 560,
    y: 500,
    order: 'move',
    targetPos: { x: 820, y: 500 },
  });
  engine.units = [sentry, passer];

  let maxDisplacement = 0;
  for (let i = 0; i < 60; i++) {
    engine.update(0.05);
    maxDisplacement = Math.max(maxDisplacement, distance(sentry.x, sentry.y, 600, 500));
  }
  assert.ok(maxDisplacement > 3, `Expected passing tank to displace idle sentry, maxDisp=${maxDisplacement}`);

  // Let heavy tank finish driving past and sentry return after passage clears
  for (let i = 0; i < 120; i++) {
    engine.update(0.05);
  }
  assert.ok(
    distance(sentry.x, sentry.y, 600, 500) < 3.5,
    `Expected sentry to smoothly return to anchor (600, 500), got (${sentry.x.toFixed(1)}, ${sentry.y.toFixed(1)})`
  );

  // Case 2: Another stationary unit permanently occupies (600, 500) -> displaced unit must lock nearby without jittering
  const squatter = mkUnit({
    id: 'squatter',
    specId: 'veh_light_tank',
    faction: 'player',
    x: 600,
    y: 500,
    order: 'idle',
    anchorPos: { x: 600, y: 500 },
  });
  sentry.x = 626;
  sentry.y = 500;
  sentry.anchorPos = { x: 600, y: 500 };
  sentry.anchorHoldDelay = 0;
  sentry.anchorStuckTime = 0;
  sentry.anchorTotalWait = 0;
  engine.units = [sentry, squatter];

  for (let i = 0; i < 40; i++) {
    engine.update(0.05);
  }
  const snapX = sentry.x;
  const snapY = sentry.y;
  for (let i = 0; i < 20; i++) {
    engine.update(0.05);
  }
  assert.ok(
    distance(sentry.x, sentry.y, snapX, snapY) < 0.5,
    'Displaced unit whose anchor is occupied by another stationary unit must lock stably with zero oscillation'
  );
  assert.equal(sentry.vx, 0);
  assert.equal(sentry.vy, 0);

  // Case 3: Newly constructed bunker covers anchor spot -> displaced unit locks nearby without pushing into bunker
  engine.buildings = [
    {
      id: 'b_lock',
      type: 'bunker',
      faction: 'player',
      x: 600,
      y: 500,
      hp: 500,
      maxHp: 500,
      radius: 24,
      garrisonIds: [],
      reloadTimer: 0,
      turretAngle: 0,
      hitFlash: 0,
    },
  ];
  sentry.x = 640;
  sentry.y = 500;
  sentry.anchorPos = { x: 600, y: 500 };
  sentry.anchorHoldDelay = 0;
  sentry.anchorStuckTime = 0;
  sentry.anchorTotalWait = 0;
  engine.units = [sentry];

  for (let i = 0; i < 20; i++) {
    engine.update(0.05);
  }
  assert.ok(
    distance(sentry.x, sentry.y, 600, 500) >= 24 + 7 - 0.5,
    'Unit must stay outside newly placed bunker occupying its anchor'
  );
  assert.equal(sentry.vx, 0);
  assert.equal(sentry.vy, 0);
  assert.ok(
    distance(sentry.anchorPos.x, sentry.anchorPos.y, sentry.x, sentry.y) < 1,
    'Unit anchorPos must relock cleanly to settled position outside the bunker'
  );
});

test('GroundNavigationGrid maintains fast performance on giant Size 7 map with 12 factions', () => {
  const map = generateIslandMap(771122, 7, 11, undefined, 'cliffs', 'high');
  const t0 = performance.now();
  const grid = new GroundNavigationGrid(map);
  const hqs: Headquarter[] = map.hqPositions.map((pos, idx) => ({
    id: `hq_${idx}`,
    faction: idx === 0 ? 'player' : (`bot_${idx - 1}` as Headquarter['faction']),
    name: `HQ ${idx}`,
    color: '#1D4ED8',
    x: pos.x,
    y: pos.y,
    hp: 1600,
    maxHp: 1600,
    radius: 44,
    territoryRadius: 360,
    econLevel: 0,
    designVariant: 0,
    turretAngle: 0,
    turretReloadTimer: 0,
    destroyed: false,
    hitFlash: 0,
  }));
  grid.syncDynamic([], hqs);
  for (let i = 0; i < 60; i++) {
    const a = map.hqPositions[i % map.hqPositions.length];
    const b = map.hqPositions[(i + 5) % map.hqPositions.length];
    const path = grid.findPath(a.x + 70, a.y, b.x - 70, b.y, 'vehicle');
    assert.ok(path.length >= 1);
  }
  const elapsed = performance.now() - t0;
  assert.ok(elapsed < 1200, `Expected Size 7 bake + 60 cross-map A* queries < 1200ms, got ${elapsed.toFixed(1)}ms`);
});
