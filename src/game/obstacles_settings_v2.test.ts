import test from 'node:test';
import assert from 'node:assert/strict';
import { GameEngine } from './engine';
import { distance, generateIslandMap } from './mapGen';
import { GroundNavigationGrid } from './pathfinding';
import { MapObstacleSettings, MapSizeLevel, TerrainTemplate } from './types';

test('obstacle count "none" cleanly disables individual categories without affecting others', () => {
  const noRocks: MapObstacleSettings = {
    rocks: { count: 'none', size: 'normal' },
    forests: { count: 'high', size: 'normal' },
    rubble: { count: 'medium', size: 'normal' },
    rockStyle: 'mixed',
    rockStyleCustom: true,
  };
  const mapNoRocks = generateIslandMap(112233, 3, 2, undefined, 'cliffs', 'medium', noRocks);
  assert.equal(mapNoRocks.obstacles.filter((o) => o.type === 'boulder' || o.type === 'plateau').length, 0);
  assert.ok(mapNoRocks.obstacles.some((o) => o.type === 'tree'));
  assert.ok(mapNoRocks.obstacles.some((o) => o.type === 'rock'));

  const noForests: MapObstacleSettings = {
    rocks: { count: 'medium', size: 'normal' },
    forests: { count: 'none', size: 'normal' },
    rubble: { count: 'medium', size: 'normal' },
    rockStyle: 'mixed',
    rockStyleCustom: true,
  };
  const mapNoForests = generateIslandMap(112233, 3, 2, undefined, 'plains', 'medium', noForests);
  assert.equal(mapNoForests.obstacles.filter((o) => o.type === 'tree').length, 0);
  assert.ok(mapNoForests.obstacles.some((o) => o.type === 'rock'));

  const noRubble: MapObstacleSettings = {
    rocks: { count: 'medium', size: 'normal' },
    forests: { count: 'medium', size: 'normal' },
    rubble: { count: 'none', size: 'normal' },
    rockStyle: 'mixed',
    rockStyleCustom: true,
  };
  const mapNoRubble = generateIslandMap(112233, 3, 2, undefined, 'cliffs', 'medium', noRubble);
  assert.equal(mapNoRubble.obstacles.filter((o) => o.type === 'rock' || o.type === 'rough').length, 0);
  assert.ok(mapNoRubble.obstacles.some((o) => o.type === 'boulder'));
  assert.ok(mapNoRubble.obstacles.some((o) => o.type === 'tree'));
});

test('massif size & max density meaningfully scale forests, rocks, and rubble', () => {
  const smallCfg: MapObstacleSettings = {
    rocks: { count: 'medium', size: 'small' },
    forests: { count: 'medium', size: 'small' },
    rubble: { count: 'medium', size: 'small' },
    rockStyle: 'boulders',
    rockStyleCustom: true,
  };
  const giantCfg: MapObstacleSettings = {
    rocks: { count: 'max', size: 'giant' },
    forests: { count: 'max', size: 'giant' },
    rubble: { count: 'max', size: 'giant' },
    rockStyle: 'ridges',
    rockStyleCustom: true,
  };

  const smallMap = generateIslandMap(445566, 5, 4, undefined, 'ridges', 'medium', smallCfg);
  const giantMap = generateIslandMap(445566, 5, 4, undefined, 'ridges', 'medium', giantCfg);

  const avgRadius = (list: { radius: number }[]) =>
    list.reduce((acc, o) => acc + o.radius, 0) / Math.max(1, list.length);

  const smallTrees = smallMap.obstacles.filter((o) => o.type === 'tree');
  const giantTrees = giantMap.obstacles.filter((o) => o.type === 'tree');
  assert.ok(giantTrees.length > smallTrees.length * 2.2, `Expected max+giant forests (${giantTrees.length}) >> medium+small (${smallTrees.length})`);
  assert.ok(avgRadius(giantTrees) > avgRadius(smallTrees) * 1.7, 'Expected giant tree radii much larger than small');

  const smallRocks = smallMap.obstacles.filter((o) => o.type === 'rock');
  const giantRocks = giantMap.obstacles.filter((o) => o.type === 'rock');
  assert.ok(avgRadius(giantRocks) > avgRadius(smallRocks) * 1.7, 'Expected giant rubble radii larger than small');

  const smallBoulders = smallMap.obstacles.filter((o) => o.type === 'boulder');
  const giantBoulders = giantMap.obstacles.filter((o) => o.type === 'boulder');
  assert.ok(avgRadius(giantBoulders) > avgRadius(smallBoulders) * 1.7, 'Expected giant boulder radii larger than small');
});

test('extreme max+giant+ridges never walls off any HQ across sizes 1, 4, and 7 (including archipelago)', () => {
  const extremeCfg: MapObstacleSettings = {
    rocks: { count: 'max', size: 'giant' },
    forests: { count: 'max', size: 'giant' },
    rubble: { count: 'max', size: 'giant' },
    rockStyle: 'ridges',
    rockStyleCustom: true,
  };

  const cases: { size: MapSizeLevel; bots: number; tpl: TerrainTemplate; seed: number }[] = [
    { size: 1, bots: 3, tpl: 'ridges', seed: 10101 },
    { size: 4, bots: 5, tpl: 'cliffs', seed: 20202 },
    { size: 4, bots: 4, tpl: 'archipelago', seed: 30303 },
    { size: 7, bots: 9, tpl: 'ridges', seed: 40404 },
  ];

  for (const c of cases) {
    const map = generateIslandMap(c.seed, c.size, c.bots, undefined, c.tpl, 'high', extremeCfg);
    const nav = new GroundNavigationGrid(map);
    const hq0 = map.hqPositions[0];

    // Confirm HQ spawn pads & fords remain clear
    for (const hq of map.hqPositions) {
      for (const obs of map.obstacles) {
        assert.ok(
          distance(obs.x, obs.y, hq.x, hq.y) >= obs.radius + 140,
          `Extreme obstacle overlapped HQ on size ${c.size} ${c.tpl}`
        );
      }
    }

    for (let k = 1; k < map.hqPositions.length; k++) {
      const targetHq = map.hqPositions[k];
      const vehPath = nav.findPath(hq0.x, hq0.y, targetHq.x, targetHq.y, 'vehicle', {
        maxExpansions: 80000,
      });
      const infPath = nav.findPath(hq0.x, hq0.y, targetHq.x, targetHq.y, 'infantry', {
        maxExpansions: 80000,
      });
      assert.ok(
        vehPath.length > 0 &&
          distance(vehPath[vehPath.length - 1].x, vehPath[vehPath.length - 1].y, targetHq.x, targetHq.y) <= 45,
        `Vehicle path blocked between HQ 0 and HQ ${k} on size ${c.size} ${c.tpl}`
      );
      assert.ok(
        infPath.length > 0 &&
          distance(infPath[infPath.length - 1].x, infPath[infPath.length - 1].y, targetHq.x, targetHq.y) <= 45,
        `Infantry path blocked between HQ 0 and HQ ${k} on size ${c.size} ${c.tpl}`
      );
    }
  }
});

test('engine syncs coverDensity, custom obstacle state, terrain default rockStyle, and resetAdvancedSettings', () => {
  const engine = new GameEngine();
  assert.equal(engine.useCustomObstacles, false);
  assert.equal(engine.coverDensity, 'medium');

  engine.setTerrainTemplate('ridges');
  assert.equal(engine.obstacleSettings.rockStyle, 'ridges');
  assert.equal(engine.obstacleSettings.rockStyleCustom, false);

  engine.setCoverDensity('high');
  assert.equal(engine.useCustomObstacles, false);
  assert.equal(engine.obstacleSettings.rocks.count, 'high');
  assert.equal(engine.obstacleSettings.forests.count, 'high');
  assert.equal(engine.obstacleSettings.rubble.count, 'high');

  engine.setObstacleCategoryCount('forests', 'max');
  assert.equal(engine.useCustomObstacles, true);
  assert.equal(engine.map.obstacles.filter((o) => o.type === 'tree').length > 0, true);

  engine.setObstacleCategorySize('forests', 'giant');
  assert.equal(engine.obstacleSettings.forests.size, 'giant');

  engine.setObstacleCategoryCount('rocks', 'low');
  engine.setObstacleCategoryCount('forests', 'low');
  engine.setObstacleCategoryCount('rubble', 'low');
  assert.equal(engine.useCustomObstacles, false);
  assert.equal(engine.coverDensity, 'low');

  // Re-clicking cover preset cleanly restores uniform count when custom
  engine.setObstacleCategoryCount('rubble', 'none');
  assert.equal(engine.useCustomObstacles, true);
  engine.setCoverDensity('low');
  assert.equal(engine.useCustomObstacles, false);
  assert.equal(engine.obstacleSettings.rubble.count, 'low');

  // Custom rock style persists across terrain template switches until reset
  engine.setRockFormationStyle('boulders');
  assert.equal(engine.obstacleSettings.rockStyleCustom, true);
  engine.setTerrainTemplate('cliffs');
  assert.equal(engine.obstacleSettings.rockStyle, 'boulders');

  const camBeforeX = engine.camera.x;
  engine.resetAdvancedSettings();
  assert.equal(engine.useCustomObstacles, false);
  assert.equal(engine.coverDensity, 'medium');
  assert.equal(engine.obstacleSettings.forests.count, 'medium');
  assert.equal(engine.obstacleSettings.forests.size, 'normal');
  assert.equal(engine.obstacleSettings.rockStyleCustom, false);
  assert.equal(engine.obstacleSettings.rockStyle, 'mixed'); // default for cliffs
  assert.equal(engine.camera.x, camBeforeX);
});
