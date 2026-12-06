import test from 'node:test';
import assert from 'node:assert/strict';
import { FACTION_COLORS, getMaxBotsForMapSize, MAP_SIZE_CONFIGS } from './catalog';
import {
  distance,
  findGroundNavigationTarget,
  generateIslandMap,
  isPointOnIsland,
  reshuffleBotPositionsOnMap,
} from './mapGen';
import { CoverDensity, IslandShape, MapSizeLevel, TerrainTemplate } from './types';

test('generateIslandMap creates deterministic island surrounded by ocean across all 7 sizes', () => {
  for (const size of [1, 2, 3, 4, 5, 6, 7] as MapSizeLevel[]) {
    const mapA = generateIslandMap(424242, size, 2, undefined, 'plains', 'medium');
    const mapB = generateIslandMap(424242, size, 2, undefined, 'plains', 'medium');

    assert.equal(mapA.seed, 424242);
    assert.equal(mapA.sizeLevel, size);
    assert.equal(mapA.width, MAP_SIZE_CONFIGS[size].width);
    assert.equal(mapA.height, MAP_SIZE_CONFIGS[size].height);
    assert.deepEqual(mapA.hqPositions, mapB.hqPositions);
    assert.equal(mapA.obstacles.length, mapB.obstacles.length);

    // Outer corners must be ocean, center must be island land
    assert.equal(isPointOnIsland(mapA, 40, 40), false);
    assert.equal(isPointOnIsland(mapA, mapA.width - 40, mapA.height - 40), false);
    assert.equal(isPointOnIsland(mapA, mapA.islandCenter.x, mapA.islandCenter.y), true);
  }
  assert.ok(MAP_SIZE_CONFIGS[5].width >= 5500, 'Size 5 map must be huge');
  assert.ok(MAP_SIZE_CONFIGS[6].width >= 6800, 'Size 6 map must be larger than size 5');
  assert.ok(MAP_SIZE_CONFIGS[7].width >= 8200, 'Size 7 map must be giant arena');
  assert.ok(MAP_SIZE_CONFIGS[7].width >= MAP_SIZE_CONFIGS[1].width * 3.4);
});

test('all 5 island shapes generate valid coastlines and place 2-7 separated inland HQs', () => {
  const shapes: IslandShape[] = ['crescent', 'hourglass', 'fjord', 'bastion', 'ridge'];
  for (let i = 0; i < shapes.length; i++) {
    const shape = shapes[i];
    const botCount = i === 4 ? 6 : (i % 4) + 1;
    const size: MapSizeLevel = botCount > 4 ? 5 : 3;
    const map = generateIslandMap(100000 + i * 777, size, botCount, shape, 'cliffs', 'medium');
    assert.equal(map.shape, shape);
    assert.equal(map.hqPositions.length, 1 + botCount);

    for (const hq of map.hqPositions) {
      assert.equal(
        isPointOnIsland(map, hq.x, hq.y),
        true,
        `HQ outside island for shape ${shape}`
      );
      for (const obs of map.obstacles) {
        assert.ok(
          distance(obs.x, obs.y, hq.x, hq.y) >= obs.radius + 140,
          `Obstacle overlaps HQ spawn zone in shape ${shape}`
        );
      }
    }

    // Check pairwise separation for all HQs
    for (let a = 0; a < map.hqPositions.length; a++) {
      for (let b = a + 1; b < map.hqPositions.length; b++) {
        const d = distance(
          map.hqPositions[a].x,
          map.hqPositions[a].y,
          map.hqPositions[b].x,
          map.hqPositions[b].y
        );
        assert.ok(d >= 420, `Pairwise HQ distance too small (${d}) for ${botCount} bots`);
      }
    }
  }
});

test('cover density scales obstacle counts monotonically across low, medium, and high', () => {
  const counts: Record<CoverDensity, number> = { low: 0, medium: 0, high: 0 };
  for (const density of ['low', 'medium', 'high'] as CoverDensity[]) {
    const map = generateIslandMap(515151, 3, 2, undefined, 'cliffs', density);
    counts[density] = map.obstacles.length;
  }
  assert.ok(counts.low < counts.medium, `Expected low (${counts.low}) < medium (${counts.medium})`);
  assert.ok(counts.medium < counts.high, `Expected medium (${counts.medium}) < high (${counts.high})`);
});

test('plains has fewer rocks/boulders than cliffs, and all 5 terrain templates generate cleanly', () => {
  const plains = generateIslandMap(888111, 3, 2, undefined, 'plains', 'medium');
  const cliffs = generateIslandMap(888111, 3, 2, undefined, 'cliffs', 'medium');
  const plainsStone = plains.obstacles.filter((o) => o.type === 'boulder' || o.type === 'rock').length;
  const cliffsStone = cliffs.obstacles.filter((o) => o.type === 'boulder' || o.type === 'rock').length;
  assert.ok(
    plainsStone < cliffsStone,
    `Expected plains stone obstacles (${plainsStone}) < cliffs (${cliffsStone})`
  );

  for (const tpl of ['random', 'plains', 'ridges', 'cliffs', 'archipelago'] as TerrainTemplate[]) {
    const map = generateIslandMap(246810, 4, 5, undefined, tpl, 'medium');
    assert.equal(map.hqPositions.length, 6);
    for (const hq of map.hqPositions) {
      assert.equal(isPointOnIsland(map, hq.x, hq.y), true, `HQ off-land in template ${tpl}`);
    }
  }
});

test('archipelago builds connected multi-island geometry with wide obstacle-free fords for 6 bots', () => {
  const map = generateIslandMap(909090, 5, 6, undefined, 'archipelago', 'high');
  assert.equal(map.resolvedTerrain, 'archipelago');
  assert.ok(map.landPolygons.length >= 4, 'Archipelago must generate multiple islands');
  assert.ok(map.fordPolygons.length >= 3, 'Archipelago must generate connecting fords');
  assert.equal(map.hqPositions.length, 7);

  // Every ford midpoint must be walkable land
  for (const bw of map.bridgeWaypoints) {
    assert.equal(isPointOnIsland(map, bw.mid.x, bw.mid.y), true, 'Ford midpoint must be walkable');
    for (const obs of map.obstacles) {
      assert.ok(
        distance(obs.x, obs.y, bw.mid.x, bw.mid.y) >= obs.radius + 70,
        'Obstacle too close to ford crossing'
      );
    }
  }

  // Navigation helper must return valid on-land waypoint when crossing sea between HQs
  const hq0 = map.hqPositions[0];
  const hq1 = map.hqPositions[1];
  const wp = findGroundNavigationTarget(map, hq0.x, hq0.y, hq1.x, hq1.y);
  if (wp) {
    assert.equal(isPointOnIsland(map, wp.x, wp.y), true, 'Navigation waypoint must be on walkable land/ford');
  }

  // Check dynamic bot limits per map size
  assert.equal(getMaxBotsForMapSize(1), 3);
  assert.equal(getMaxBotsForMapSize(2), 3);
  assert.equal(getMaxBotsForMapSize(3), 4);
  assert.equal(getMaxBotsForMapSize(4), 6);
  assert.equal(getMaxBotsForMapSize(5), 7);
  assert.equal(getMaxBotsForMapSize(6), 9);
  assert.equal(getMaxBotsForMapSize(7), 11);
});

test('size 6 and 7 maps place up to 12 HQs cleanly without overlap across all terrain templates and reshuffle', () => {
  for (const tpl of ['plains', 'ridges', 'cliffs', 'archipelago'] as TerrainTemplate[]) {
    const map = generateIslandMap(771122, 7, 11, undefined, tpl, 'medium');
    assert.equal(map.hqPositions.length, 12, `Expected 12 HQs on size 7 (${tpl})`);
    for (const hq of map.hqPositions) {
      assert.equal(isPointOnIsland(map, hq.x, hq.y), true, `HQ off-land in size 7 ${tpl}`);
      for (const obs of map.obstacles) {
        assert.ok(
          distance(obs.x, obs.y, hq.x, hq.y) >= obs.radius + 140,
          `Obstacle overlaps HQ in size 7 ${tpl}`
        );
      }
    }
    for (let a = 0; a < map.hqPositions.length; a++) {
      for (let b = a + 1; b < map.hqPositions.length; b++) {
        const d = distance(
          map.hqPositions[a].x,
          map.hqPositions[a].y,
          map.hqPositions[b].x,
          map.hqPositions[b].y
        );
        assert.ok(d >= 420, `Pairwise HQ distance too small (${d}) for 12 HQs in ${tpl}`);
      }
    }
    const reshuffled = reshuffleBotPositionsOnMap(map, 11, 2, true);
    assert.equal(reshuffled.length, 12);
    for (const hq of reshuffled) {
      assert.equal(isPointOnIsland(map, hq.x, hq.y), true, `Reshuffled HQ off-land in ${tpl}`);
    }
  }
});

test('faction palette has 16 vibrant distinct colors with no gray, black, or white shades', () => {
  assert.equal(FACTION_COLORS.length, 16);
  assert.equal(new Set(FACTION_COLORS.map((c) => c.hex.toUpperCase())).size, 16);
  for (const c of FACTION_COLORS) {
    const r = parseInt(c.hex.slice(1, 3), 16);
    const g = parseInt(c.hex.slice(3, 5), 16);
    const b = parseInt(c.hex.slice(5, 7), 16);
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    assert.ok(max - min >= 60, `Color ${c.name} (${c.hex}) is too unsaturated/gray`);
    assert.ok(max >= 140 && min <= 220, `Color ${c.name} (${c.hex}) is too dark or too white`);
  }
});

test('island includes all 5 terrain and obstacle types', () => {
  const map = generateIslandMap(777777, 3, 2, undefined, 'cliffs', 'medium');
  const types = new Set(map.obstacles.map((o) => o.type));
  assert.equal(types.has('plateau'), true);
  assert.equal(types.has('boulder'), true);
  assert.equal(types.has('rough'), true);
  assert.equal(types.has('tree'), true);
  assert.equal(types.has('rock'), true);
});
