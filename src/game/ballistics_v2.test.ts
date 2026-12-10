import test from 'node:test';
import assert from 'node:assert/strict';
import { computeShotBallistics, isHomingProjectileKind } from './ballistics';
import { UNIT_SPECS } from './catalog';
import { GameEngine } from './engine';
import { distance, generateIslandMap } from './mapGen';
import { computeProjectileArcElevation } from './vfxSystems';
import { Unit } from './types';

function makeRng(seed = 12345): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeUnit(
  id: string,
  specId: Unit['specId'],
  faction: Unit['faction'],
  x: number,
  y: number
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
    targetPos: null,
    targetEntityId: null,
    boardedInId: null,
    passengers: [],
    squadId: null,
    hitFlash: 0,
    walkPhase: 0,
  };
}

test('mapGen clusters overlapping forest groves and elongated rocky ridge chains on ridges/cliffs', () => {
  const ridges = generateIslandMap(334455, 4, 3, undefined, 'ridges', 'high');
  const trees = ridges.obstacles.filter((o) => o.type === 'tree');
  const boulders = ridges.obstacles.filter((o) => o.type === 'boulder');

  assert.ok(trees.length >= 25, `Expected dense forest massifs on ridges/high, got ${trees.length} trees`);
  assert.ok(boulders.length >= 16, `Expected prominent rocky ridges on ridges/high, got ${boulders.length} boulders`);

  // Trees must form overlapping grove clusters (neighbor centers closer than sum of radii)
  let overlappingTreePairs = 0;
  for (let i = 0; i < trees.length; i++) {
    for (let j = i + 1; j < trees.length; j++) {
      if (distance(trees[i].x, trees[i].y, trees[j].x, trees[j].y) < trees[i].radius + trees[j].radius) {
        overlappingTreePairs++;
      }
    }
  }
  assert.ok(overlappingTreePairs >= 10, `Expected forest trees to cluster into overlapping groves, pairs=${overlappingTreePairs}`);

  // Boulders must form interlocking ridge chains
  let chainedBoulderPairs = 0;
  for (let i = 0; i < boulders.length; i++) {
    for (let j = i + 1; j < boulders.length; j++) {
      if (distance(boulders[i].x, boulders[i].y, boulders[j].x, boulders[j].y) < boulders[i].radius + boulders[j].radius) {
        chainedBoulderPairs++;
      }
    }
  }
  assert.ok(chainedBoulderPairs >= 6, `Expected boulders to interlock into elongated ridge barriers, pairs=${chainedBoulderPairs}`);
});

test('only guided missiles are homing while direct-fire, artillery, rockets, and bombs are ballistic', () => {
  assert.equal(isHomingProjectileKind('aa_missile'), true);
  assert.equal(isHomingProjectileKind('missile'), true);
  assert.equal(isHomingProjectileKind('cruise_missile'), true);
  assert.equal(isHomingProjectileKind('tactical_missile'), true);
  assert.equal(isHomingProjectileKind('nuke_missile'), true);

  assert.equal(isHomingProjectileKind('bullet'), false);
  assert.equal(isHomingProjectileKind('ap_shell'), false);
  assert.equal(isHomingProjectileKind('shell'), false);
  assert.equal(isHomingProjectileKind('rocket'), false);
  assert.equal(isHomingProjectileKind('bomb'), false);
  assert.equal(isHomingProjectileKind('flame'), false);
});

test('ballistic spread differentiates sniper, MG fan, stationary vs moving vehicle, bomber stick, MLRS, and skyward TOS', () => {
  const rng = makeRng(998877);

  // 1. Sniper precision vs MG wide suppression cone
  let sniperErrSum = 0;
  let mgErrSum = 0;
  for (let i = 0; i < 40; i++) {
    const sRes = computeShotBallistics({
      attackerSpec: UNIT_SPECS.inf_sniper,
      attackerX: 200,
      attackerY: 400,
      attackerVx: 0,
      attackerVy: 0,
      attackerAngle: 0,
      weapon: {
        projectileKind: 'bullet',
        damageType: 'kinetic',
        splashRadius: 0,
        arcing: false,
        projectileSpeed: 900,
      },
      rawTargetX: 500,
      rawTargetY: 400,
      mapWidth: 2400,
      mapHeight: 1600,
      rng,
    });
    sniperErrSum += distance(sRes.targetX, sRes.targetY, 500, 400);

    const mRes = computeShotBallistics({
      attackerSpec: UNIT_SPECS.inf_mg,
      attackerX: 200,
      attackerY: 400,
      attackerVx: 0,
      attackerVy: 0,
      attackerAngle: 0,
      weapon: {
        projectileKind: 'bullet',
        damageType: 'kinetic',
        splashRadius: 0,
        arcing: false,
        projectileSpeed: 640,
      },
      rawTargetX: 500,
      rawTargetY: 400,
      mapWidth: 2400,
      mapHeight: 1600,
      rng,
    });
    mgErrSum += distance(mRes.targetX, mRes.targetY, 500, 400);
  }
  assert.ok(sniperErrSum / 40 < 6, 'Sniper spread must stay ultra-tight');
  assert.ok(mgErrSum / 40 > (sniperErrSum / 40) * 4, 'MG must produce a noticeably wider suppression cone than sniper');

  // 2. Vehicle moving spread > stationary spread
  let statTankErr = 0;
  let movingTankErr = 0;
  for (let i = 0; i < 40; i++) {
    const st = computeShotBallistics({
      attackerSpec: UNIT_SPECS.veh_heavy_tank,
      attackerX: 200,
      attackerY: 400,
      attackerVx: 0,
      attackerVy: 0,
      attackerAngle: 0,
      weapon: {
        projectileKind: 'ap_shell',
        damageType: 'ap',
        splashRadius: 0,
        arcing: false,
        projectileSpeed: 760,
      },
      rawTargetX: 460,
      rawTargetY: 400,
      mapWidth: 2400,
      mapHeight: 1600,
      rng,
    });
    statTankErr += distance(st.targetX, st.targetY, 460, 400);

    const mv = computeShotBallistics({
      attackerSpec: UNIT_SPECS.veh_heavy_tank,
      attackerX: 200,
      attackerY: 400,
      attackerVx: 32,
      attackerVy: 18,
      attackerAngle: 0.4,
      weapon: {
        projectileKind: 'ap_shell',
        damageType: 'ap',
        splashRadius: 0,
        arcing: false,
        projectileSpeed: 760,
      },
      rawTargetX: 460,
      rawTargetY: 400,
      mapWidth: 2400,
      mapHeight: 1600,
      rng,
    });
    movingTankErr += distance(mv.targetX, mv.targetY, 460, 400);
  }
  assert.ok(movingTankErr > statTankErr * 1.8, 'Moving vehicle fire must scatter noticeably wider than stationary');

  // 3. Bomber drops carpet line along its flight heading
  const bombPts = [0, 1, 2, 3, 4].map((idx) =>
    computeShotBallistics({
      attackerSpec: UNIT_SPECS.air_strat_bomber,
      attackerX: 700,
      attackerY: 600,
      attackerVx: 110,
      attackerVy: 0,
      attackerAngle: 0,
      weapon: {
        projectileKind: 'bomb',
        damageType: 'explosive',
        splashRadius: 86,
        arcing: true,
        projectileSpeed: 370,
      },
      rawTargetX: 800,
      rawTargetY: 600,
      shotIndex: idx,
      salvoTotal: 5,
      salvoHeading: 0,
      mapWidth: 2400,
      mapHeight: 1600,
      rng,
    })
  );
  assert.ok(bombPts[4].targetX - bombPts[0].targetX >= 100, 'Bomber 5-bomb carpet stick must stretch along flight heading');

  // 4. TOS-1 shoots steeply into the sky & scatters over wide area
  const tosShots = [0, 1, 2, 3, 4, 5, 6].map((idx) =>
    computeShotBallistics({
      attackerSpec: UNIT_SPECS.veh_tos,
      attackerX: 500,
      attackerY: 500,
      attackerVx: 0,
      attackerVy: 0,
      attackerAngle: 0,
      weapon: {
        projectileKind: 'rocket',
        damageType: 'thermal',
        splashRadius: 58,
        arcing: true,
        projectileSpeed: 330,
      },
      rawTargetX: 740,
      rawTargetY: 500,
      shotIndex: idx,
      salvoTotal: 7,
      mapWidth: 2400,
      mapHeight: 1600,
      rng,
    })
  );
  for (const s of tosShots) {
    assert.ok((s.maxArcHeight ?? 0) >= 135, 'TOS rockets must receive steep sky-high arc height');
  }
  const tosMaxDist = Math.max(...tosShots.map((s) => distance(s.targetX, s.targetY, 740, 500)));
  assert.ok(tosMaxDist >= 32, 'TOS salvo must spread across a wide area rather than stacking on 1 pixel');

  const tosArcEarly = computeProjectileArcElevation({
    id: 'p_tos',
    faction: 'player',
    sourceUnitId: 'u_tos',
    x: 500,
    y: 500,
    startX: 500,
    startY: 500,
    targetX: 740,
    targetY: 500,
    targetEntityId: null,
    progress: 0.2,
    duration: 1,
    damage: 44,
    damageType: 'thermal',
    targetDomain: 'ground',
    splashRadius: 58,
    arcing: true,
    ignoresCover: true,
    projectileKind: 'rocket',
    maxArcHeight: 150,
    color: '#F59E0B',
    trail: [],
  });
  assert.ok(tosArcEarly > 105, `Expected steep early upward TOS ascent at progress 0.2, got ${tosArcEarly}`);
});

test('unguided projectiles do not auto-home on dodged targets and can intercept adjacent enemies mid-flight', () => {
  const engine = new GameEngine();
  engine.silentCombat = true;
  engine.startGame();
  engine.bots = [];
  engine.map.obstacles = [];
  const cx = engine.map.islandCenter.x;
  const cy = engine.map.islandCenter.y;

  // Dodged target far from impact point -> zero damage on miss
  const dodger = makeUnit('dodger', 'inf_scout', 'bot_0', cx + 180, cy - 60);
  engine.units = [dodger];
  const origHp = dodger.hp;

  engine.projectiles.push({
    id: 'p_miss',
    faction: 'player',
    sourceUnitId: 'u_src',
    x: cx,
    y: cy,
    startX: cx,
    startY: cy,
    targetX: cx + 180,
    targetY: cy + 40,
    targetEntityId: dodger.id,
    progress: 0.5,
    duration: 0.2,
    damage: 40,
    damageType: 'kinetic',
    targetDomain: 'ground',
    splashRadius: 0,
    arcing: false,
    ignoresCover: false,
    projectileKind: 'bullet',
    isHoming: false,
    color: '#64748B',
    trail: [{ x: cx, y: cy }],
  });

  for (let i = 0; i < 6; i++) engine.update(0.05);
  assert.equal(dodger.hp, origHp, 'Unguided missed bullet must NOT magically home onto moved unit');

  // Stray bullet passing through an adjacent hostile enemy intercepts that neighbor mid-flight
  const originalTarget = makeUnit('orig_tgt', 'inf_scout', 'bot_0', cx + 220, cy + 50);
  const bystander = makeUnit('bystander', 'inf_scout', 'bot_0', cx + 110, cy);
  engine.units = [originalTarget, bystander];
  const bystanderOrigHp = bystander.hp;

  engine.projectiles.push({
    id: 'p_stray',
    faction: 'player',
    sourceUnitId: 'u_mg',
    x: cx + 25,
    y: cy,
    startX: cx,
    startY: cy,
    targetX: cx + 220,
    targetY: cy,
    targetEntityId: originalTarget.id,
    progress: 0.12,
    duration: 0.25,
    damage: 25,
    damageType: 'kinetic',
    targetDomain: 'ground',
    splashRadius: 0,
    arcing: false,
    ignoresCover: false,
    projectileKind: 'bullet',
    isHoming: false,
    color: '#64748B',
    trail: [{ x: cx, y: cy }],
  });

  for (let i = 0; i < 4; i++) engine.update(0.05);
  assert.ok(bystander.hp < bystanderOrigHp, 'Stray unguided bullet crossing neighbor hitbox must strike that unit');
  assert.equal(originalTarget.hp, originalTarget.maxHp, 'Original target must be spared when stray shot hits neighbor in front');
});
