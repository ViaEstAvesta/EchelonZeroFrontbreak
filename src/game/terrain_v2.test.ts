import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateDamage, isDirectFireBlocked } from './combat';
import { UNIT_SPECS } from './catalog';
import { GameEngine } from './engine';
import { generateIslandMap } from './mapGen';
import { GroundNavigationGrid } from './pathfinding';
import {
  burnTreesInRadius,
  canDamageBurnTrees,
  CRATER_INFANTRY_COVER_BONUS,
  evaluateUnitTerrainState,
  FOREST_INFANTRY_COVER_BONUS,
  FOREST_VEHICLE_SPEED_MULT,
  isPointInShallowWater,
  RUBBLE_INFANTRY_COVER_BONUS,
  SHALLOWS_GROUND_SPEED_MULT,
} from './terrainSystems';
import { Building, MapData, Obstacle, ScorchMark, Unit } from './types';

function makeFlatMap(width = 1600, height = 1200, obstacles: Obstacle[] = []): MapData {
  const poly = [
    { x: 100, y: 100 },
    { x: width - 100, y: 100 },
    { x: width - 100, y: height - 100 },
    { x: 100, y: height - 100 },
  ];
  return {
    seed: 998877,
    sizeLevel: 2,
    shape: 'bastion',
    terrainTemplate: 'plains',
    resolvedTerrain: 'plains',
    coverDensity: 'medium',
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

test('1. Basalt boulders block all ground movement and direct LOF while arcing artillery and air bypass them', () => {
  const boulder: Obstacle = {
    id: 'boulder_1',
    type: 'boulder',
    x: 700,
    y: 500,
    radius: 42,
    rotation: 0,
    points: [],
    heightLevel: 0,
  };
  const map = makeFlatMap(1600, 1200, [boulder]);
  const nav = new GroundNavigationGrid(map);

  assert.equal(nav.isWorldWalkable(700, 500, 'infantry'), false);
  assert.equal(nav.isWorldWalkable(700, 500, 'vehicle'), false);

  // Direct fire blocked by basalt boulder
  assert.equal(isDirectFireBlocked(500, 500, 900, 500, [boulder], [], false), true);
  // Arcing mortar/howitzer/MLRS fires over boulder
  assert.equal(isDirectFireBlocked(500, 500, 900, 500, [boulder], [], true), false);
  // Aircraft fire ignores ground boulder
  assert.equal(
    isDirectFireBlocked(500, 500, 900, 500, [boulder], [], false, { isShooterAir: true }),
    false
  );
  assert.equal(
    isDirectFireBlocked(500, 500, 900, 500, [boulder], [], false, { isTargetAir: true }),
    false
  );
});

test('2. Forests give infantry -28% cover, slow vehicles ~40%, and burn down via flamer/TOS/heavy shells', () => {
  const tree: Obstacle = {
    id: 'tree_1',
    type: 'tree',
    x: 700,
    y: 500,
    radius: 36,
    rotation: 0,
    points: [],
    heightLevel: 0,
  };
  const map = makeFlatMap(1600, 1200, [tree]);
  const inf = mkUnit({ id: 'u_inf', specId: 'inf_specops', faction: 'player', x: 705, y: 502 });
  const tank = mkUnit({ id: 'u_tank', specId: 'veh_light_tank', faction: 'player', x: 705, y: 502 });

  const infEval = evaluateUnitTerrainState(inf, UNIT_SPECS.inf_specops, map, [], []);
  assert.equal(infEval.inCover, true);
  assert.equal(infEval.coverKind, 'forest');
  assert.equal(infEval.coverBonus, FOREST_INFANTRY_COVER_BONUS);
  assert.equal(infEval.speedMult, 1.0);

  const tankEval = evaluateUnitTerrainState(tank, UNIT_SPECS.veh_light_tank, map, [], []);
  assert.equal(tankEval.inForest, true);
  assert.equal(tankEval.inCover, false);
  assert.ok(Math.abs(tankEval.speedMult - FOREST_VEHICLE_SPEED_MULT) < 0.001);

  // Forest reduces incoming kinetic damage vs open ground
  const openDmg = calculateDamage(100, 'kinetic', 'infantry', {});
  const forestDmg = calculateDamage(100, 'kinetic', 'infantry', {
    inCover: infEval.inCover,
    coverBonus: infEval.coverBonus,
  });
  assert.ok(forestDmg < openDmg, `Expected forest damage (${forestDmg}) < open (${openDmg})`);
  assert.equal(forestDmg, Math.round(openDmg * (1 - FOREST_INFANTRY_COVER_BONUS)));

  // Flamer/TOS/heavy shells burn trees -> removes cover & vehicle slowdown and bumps terrainRevision
  assert.equal(canDamageBurnTrees('kinetic', 0), false);
  assert.equal(canDamageBurnTrees('thermal', 24, 'flame'), true);
  assert.equal(canDamageBurnTrees('explosive', 76, 'shell'), true);

  const burned = burnTreesInRadius(map, 710, 505, 24);
  assert.equal(burned.length, 1);
  assert.equal(tree.burned, true);
  assert.equal(map.terrainRevision, 1);

  const postBurnInf = evaluateUnitTerrainState(inf, UNIT_SPECS.inf_specops, map, [], []);
  const postBurnTank = evaluateUnitTerrainState(tank, UNIT_SPECS.veh_light_tank, map, [], []);
  assert.equal(postBurnInf.inCover, false);
  assert.equal(postBurnInf.coverKind, null);
  assert.equal(postBurnTank.inForest, false);
  assert.equal(postBurnTank.speedMult, 1.0);
});

test('3. Shallow coastlines and Archipelago fords slow ground units ~25% and emit water ripples', () => {
  const map = generateIslandMap(909090, 4, 4, undefined, 'archipelago', 'medium');
  const fordMid = map.bridgeWaypoints[0].mid;

  assert.equal(isPointInShallowWater(map, fordMid.x, fordMid.y), true);
  assert.equal(isPointInShallowWater(map, map.hqPositions[0].x, map.hqPositions[0].y), false);

  const inf = mkUnit({
    id: 'wader',
    specId: 'inf_specops',
    faction: 'player',
    x: fordMid.x,
    y: fordMid.y,
  });
  const evalFord = evaluateUnitTerrainState(inf, UNIT_SPECS.inf_specops, map, [], []);
  assert.equal(evalFord.inShallows, true);
  assert.ok(Math.abs(evalFord.speedMult - SHALLOWS_GROUND_SPEED_MULT) < 0.001);

  // Moving through Archipelago ford inside GameEngine spawns water ripples cleanly
  const engine = new GameEngine();
  engine.botCount = 1;
  engine.startGame();
  engine.bots = [];
  engine.map = map;
  engine.buildings = [];
  const movingWader = mkUnit({
    id: 'wader_eng',
    specId: 'inf_specops',
    faction: 'player',
    x: fordMid.x,
    y: fordMid.y,
    order: 'move',
    targetPos: { x: map.bridgeWaypoints[0].b.x, y: map.bridgeWaypoints[0].b.y },
  });
  engine.units = [movingWader];
  for (let i = 0; i < 20; i++) {
    engine.update(0.05);
  }
  assert.ok(movingWader.inShallows, 'Unit crossing ford must report inShallows=true');
  assert.ok(engine.waterRipples.length > 0, 'Moving unit in shallow ford must emit water ripples');
});

test('4 & 5. Rock scatter, ruined buildings, and large craters grant -20% infantry cover without trapping vehicles', () => {
  const rock: Obstacle = {
    id: 'rock_1',
    type: 'rock',
    x: 450,
    y: 500,
    radius: 26,
    rotation: 0,
    points: [],
    heightLevel: 0,
  };
  const map = makeFlatMap(1600, 1200, [rock]);

  const ruinedBunker: Building = {
    id: 'ruin_bunker',
    type: 'bunker',
    faction: 'bot_0',
    x: 750,
    y: 500,
    hp: 300,
    maxHp: 500,
    radius: 24,
    garrisonIds: [],
    reloadTimer: 0,
    turretAngle: 0,
    hitFlash: 0,
    isRuin: true,
  };

  const largeCrater: ScorchMark = {
    x: 1050,
    y: 500,
    radius: 32,
    alpha: 0.24,
    craterRim: true,
  };

  const infRock = mkUnit({ id: 'i_rock', specId: 'inf_specops', faction: 'player', x: 455, y: 500 });
  const evalRock = evaluateUnitTerrainState(infRock, UNIT_SPECS.inf_specops, map, [], []);
  assert.equal(evalRock.inCover, true);
  assert.equal(evalRock.coverKind, 'rubble');
  assert.equal(evalRock.coverBonus, RUBBLE_INFANTRY_COVER_BONUS);

  const infRuins = mkUnit({ id: 'i_ruin', specId: 'inf_specops', faction: 'player', x: 785, y: 500 });
  const evalRuins = evaluateUnitTerrainState(
    infRuins,
    UNIT_SPECS.inf_specops,
    map,
    [ruinedBunker],
    []
  );
  assert.equal(evalRuins.inCover, true);
  assert.equal(evalRuins.coverKind, 'ruins');
  assert.equal(evalRuins.coverBonus, RUBBLE_INFANTRY_COVER_BONUS);

  const infCrater = mkUnit({ id: 'i_crater', specId: 'inf_specops', faction: 'player', x: 1056, y: 504 });
  const evalCrater = evaluateUnitTerrainState(
    infCrater,
    UNIT_SPECS.inf_specops,
    map,
    [],
    [largeCrater]
  );
  assert.equal(evalCrater.inCover, true);
  assert.equal(evalCrater.coverKind, 'crater');
  assert.equal(evalCrater.coverBonus, CRATER_INFANTRY_COVER_BONUS);

  // Vehicles inside a crater do not gain infantry foxhole cover and are not trapped by rocks
  const tankRock = mkUnit({ id: 't_rock', specId: 'veh_light_tank', faction: 'player', x: 452, y: 500 });
  const evalTankRock = evaluateUnitTerrainState(tankRock, UNIT_SPECS.veh_light_tank, map, [], [largeCrater]);
  assert.equal(evalTankRock.inCover, false);
  assert.ok(evalTankRock.speedMult > 0.7 && evalTankRock.speedMult < 1);
});
