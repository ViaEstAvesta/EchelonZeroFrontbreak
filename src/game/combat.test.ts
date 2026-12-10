import test from 'node:test';
import assert from 'node:assert/strict';
import { createBotCommanders } from './ai';
import { BUILDING_LIST, ECONOMY_TIERS, getHqTurretStats, UNIT_LIST } from './catalog';
import {
  advanceEconomy,
  areFactionsHostile,
  calculateDamage,
  canPlaceBuilding,
  canTargetDomain,
  computeFormationPositions,
  destroyFactionOnHqFall,
  getAliveTeams,
  getBuildingCoverForUnit,
  hasAtLeastTwoTeams,
  upgradeEconomy,
} from './combat';
import { GameEngine } from './engine';
import { generateIslandMap, isPointOnIsland } from './mapGen';
import { Building, EconomyState, Headquarter, Unit } from './types';

test('unit catalog strictly matches required category counts (12 infantry, 12 vehicles, 12 air, 12 buildings)', () => {
  const infantry = UNIT_LIST.filter((u) => u.category === 'infantry');
  const vehicles = UNIT_LIST.filter((u) => u.category === 'vehicle');
  const cars = vehicles.filter((u) => u.subType === 'car');
  const apcs = vehicles.filter((u) => u.subType === 'apc');
  const tanks = vehicles.filter((u) => u.subType === 'tank');

  const air = UNIT_LIST.filter((u) => u.category === 'air');
  const planes = air.filter((u) => u.subType === 'plane');
  const attackHelis = air.filter((u) => u.subType === 'attack_heli');
  const transportHelis = air.filter((u) => u.subType === 'transport_heli');
  const supportPlanes = air.filter((u) => u.subType === 'support_plane');
  const dropships = air.filter((u) => u.subType === 'dropship');
  const gunships = air.filter((u) => u.subType === 'gunship');

  assert.equal(infantry.length, 12);
  assert.equal(cars.length, 4);
  assert.equal(apcs.length, 2);
  assert.equal(tanks.length, 6);
  assert.equal(air.length, 12);
  assert.equal(planes.length, 5);
  assert.equal(attackHelis.length, 2);
  assert.equal(transportHelis.length, 1);
  assert.equal(supportPlanes.length, 2);
  assert.equal(dropships.length, 1);
  assert.equal(gunships.length, 1);
  assert.equal(BUILDING_LIST.length, 12);
});

test('damage matrix enforces rock-paper-scissors armor resistances and cover bypass', () => {
  const rifleVsHeavy = calculateDamage(20, 'kinetic', 'heavy');
  const rifleVsInf = calculateDamage(20, 'kinetic', 'infantry');
  assert.ok(rifleVsInf > rifleVsHeavy * 5);

  const aaVsAir = calculateDamage(30, 'aa', 'light', { isAirTarget: true });
  const aaVsHeavy = calculateDamage(30, 'aa', 'heavy');
  assert.ok(aaVsAir > aaVsHeavy * 6);

  const kineticInBunker = calculateDamage(40, 'kinetic', 'infantry', {
    coverBonus: 0.75,
    ignoresCover: false,
  });
  const thermalInBunker = calculateDamage(40, 'thermal', 'infantry', {
    coverBonus: 0.75,
    ignoresCover: true,
  });
  assert.ok(thermalInBunker > kineticInBunker * 3);

  assert.equal(canTargetDomain('ground', 'air'), false);
  assert.equal(canTargetDomain('air', 'heavy'), false);
  assert.equal(canTargetDomain('both', 'air'), true);
});

test('economy progresses through all 6 levels (2..12 g/s and 120..500 gold cap)', () => {
  let econ: EconomyState = {
    gold: 20,
    maxGold: ECONOMY_TIERS[0].maxGold,
    incomePerSec: ECONOMY_TIERS[0].income,
    econLevel: 0,
    totalEarned: 0,
    totalSpent: 0,
  };

  econ = advanceEconomy(econ, 150);
  assert.equal(econ.gold, 120);
  assert.equal(econ.maxGold, 120);
  assert.equal(econ.incomePerSec, 2);

  const expected = [
    { level: 1, income: 3.5, maxGold: 175 },
    { level: 2, income: 5.0, maxGold: 240 },
    { level: 3, income: 7.0, maxGold: 320 },
    { level: 4, income: 9.5, maxGold: 410 },
    { level: 5, income: 12.0, maxGold: 500 },
  ];

  for (const step of expected) {
    const up = upgradeEconomy(econ);
    assert.equal(up.upgraded, true, `Expected upgrade to level ${step.level + 1} to succeed`);
    assert.equal(up.econ.econLevel, step.level);
    assert.equal(up.econ.incomePerSec, step.income);
    assert.equal(up.econ.maxGold, step.maxGold);
    econ = advanceEconomy(up.econ, 100);
    assert.equal(econ.gold, step.maxGold);
  }

  const maxAttempt = upgradeEconomy(econ);
  assert.equal(maxAttempt.upgraded, false);
});

test('HQ rooftop turret scales range and fire rate across levels while remaining light, and HQs receive design variants', () => {
  for (let lvl = 0; lvl < 5; lvl++) {
    const cur = getHqTurretStats(lvl as 0 | 1 | 2 | 3 | 4);
    const next = getHqTurretStats((lvl + 1) as 1 | 2 | 3 | 4 | 5);
    assert.ok(next.range > cur.range, `Expected range to increase from level ${lvl + 1} to ${lvl + 2}`);
    assert.ok(next.reload < cur.reload, `Expected reload to speed up from level ${lvl + 1} to ${lvl + 2}`);
    assert.ok(cur.damage <= 15 && next.damage <= 15, 'HQ base turret damage should remain light');
  }

  const engine = new GameEngine();
  engine.botCount = 4;
  engine.regenerateMap(13579);
  engine.startGame();
  assert.equal(engine.hqs.length, 5);
  const variants = new Set(engine.hqs.map((h) => h.designVariant));
  for (const h of engine.hqs) {
    assert.ok(h.designVariant >= 0 && h.designVariant <= 4);
  }
  assert.ok(variants.size >= 2, 'Multiple HQs should receive varied pseudo-random design variants');

  // Verify HQ turret fires against an enemy unit in range
  engine.bots = [];
  engine.units = [];
  const enemy: Unit = {
    id: 'test_raider',
    specId: 'inf_specops',
    faction: 'bot_0',
    x: engine.playerHq.x + 120,
    y: engine.playerHq.y,
    vx: 0,
    vy: 0,
    angle: 0,
    hp: 75,
    maxHp: 75,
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
  engine.units.push(enemy);
  for (let i = 0; i < 40; i++) {
    engine.update(0.05);
  }
  assert.ok(enemy.hp < 75, `Expected HQ rooftop turret to damage nearby enemy, hp=${enemy.hp}`);
});

test('building placement requires own territory and frees up ground when destroyed', () => {
  const map = generateIslandMap(101010, 3, 2);
  const hq: Headquarter = {
    id: 'hq_p',
    faction: 'player',
    name: 'Ваш штаб',
    color: '#1D4ED8',
    x: map.hqPositions[0].x,
    y: map.hqPositions[0].y,
    hp: 1500,
    maxHp: 1500,
    radius: 42,
    territoryRadius: 380,
    econLevel: 0,
    designVariant: 0,
    turretAngle: 0,
    turretReloadTimer: 0,
    destroyed: false,
    hitFlash: 0,
  };

  const buildX = hq.x + 110;
  const buildY = hq.y;
  const checkLand = (x: number, y: number) => isPointOnIsland(map, x, y);

  const ok1 = canPlaceBuilding(map, hq, [], buildX, buildY, 20, checkLand);
  assert.equal(ok1.ok, true);

  const existing: Building = {
    id: 'b1',
    type: 'bunker',
    faction: 'player',
    x: buildX,
    y: buildY,
    hp: 640,
    maxHp: 640,
    radius: 22,
    garrisonIds: [],
    reloadTimer: 0,
    turretAngle: 0,
    hitFlash: 0,
  };
  const blocked = canPlaceBuilding(map, hq, [existing], buildX, buildY, 20, checkLand);
  assert.equal(blocked.ok, false);

  existing.hp = 0;
  const okAgain = canPlaceBuilding(map, hq, [existing], buildX, buildY, 20, checkLand);
  assert.equal(okAgain.ok, true);

  const far = canPlaceBuilding(map, hq, [], map.hqPositions[1].x, map.hqPositions[1].y, 20, checkLand);
  assert.equal(far.ok, false);
});

test('FFA HQ destruction eliminates only the fallen bot faction while leaving player and rival bots intact', () => {
  const units: Unit[] = [
    {
      id: 'u_b0',
      specId: 'inf_specops',
      faction: 'bot_0',
      x: 100,
      y: 100,
      vx: 0,
      vy: 0,
      angle: 0,
      hp: 75,
      maxHp: 75,
      reloadTimer: 0,
      order: 'idle',
      targetPos: null,
      targetEntityId: null,
      boardedInId: null,
      passengers: [],
      squadId: null,
      hitFlash: 0,
      walkPhase: 0,
    },
    {
      id: 'u_b1',
      specId: 'veh_light_tank',
      faction: 'bot_1',
      x: 300,
      y: 300,
      vx: 0,
      vy: 0,
      angle: 0,
      hp: 420,
      maxHp: 420,
      reloadTimer: 0,
      order: 'idle',
      targetPos: null,
      targetEntityId: null,
      boardedInId: null,
      passengers: [],
      squadId: null,
      hitFlash: 0,
      walkPhase: 0,
    },
    {
      id: 'u_p',
      specId: 'veh_light_tank',
      faction: 'player',
      x: 200,
      y: 200,
      vx: 0,
      vy: 0,
      angle: 0,
      hp: 280,
      maxHp: 280,
      reloadTimer: 0,
      order: 'idle',
      targetPos: null,
      targetEntityId: null,
      boardedInId: null,
      passengers: [],
      squadId: null,
      hitFlash: 0,
      walkPhase: 0,
    },
  ];
  const buildings: Building[] = [
    {
      id: 'b1',
      type: 'bunker',
      faction: 'bot_0',
      x: 120,
      y: 120,
      hp: 500,
      maxHp: 520,
      radius: 22,
      garrisonIds: ['u_b0'],
      reloadTimer: 0,
      turretAngle: 0,
      hitFlash: 0,
    },
  ];

  const res = destroyFactionOnHqFall('bot_0', units, buildings);
  assert.deepEqual(res.killedUnitIds, ['u_b0']);
  assert.deepEqual(res.ruinedBuildingIds, ['b1']);
  assert.equal(units[0].hp, 0);
  assert.equal(units[1].hp, 420);
  assert.equal(units[2].hp, 280);
  assert.equal(buildings[0].isRuin, true);
  assert.equal(buildings[0].hp, 500, 'Intact buildings turn into destructible neutral ruins with HP kept');
  assert.deepEqual(buildings[0].garrisonIds, []);

  const activeBunker: Building = {
    id: 'b_active',
    type: 'bunker',
    faction: 'player',
    x: 215,
    y: 200,
    hp: 640,
    maxHp: 640,
    radius: 22,
    garrisonIds: [units[2].id],
    reloadTimer: 0,
    turretAngle: 0,
    hitFlash: 0,
  };
  const rifle: Unit = {
    ...units[2],
    specId: 'inf_specops',
    x: 215,
    y: 200,
    boardedInId: 'b_active',
  };
  assert.equal(
    getBuildingCoverForUnit(rifle, [activeBunker]).coverBonus,
    0.65,
    'Active garrisoned bunker must grant infantry cover'
  );
  rifle.boardedInId = buildings[0].id;
  assert.equal(
    getBuildingCoverForUnit(rifle, buildings).coverBonus,
    0,
    'Ruined bunkers must not grant garrison cover'
  );
});

test('createBotCommanders supports 4 difficulties and per-bot individual overrides', () => {
  const custom = createBotCommanders(3, 'easy', true, [
    { color: '#DC2626', difficulty: 'easy' },
    { color: '#059669', difficulty: 'hard' },
    { color: '#D97706', difficulty: 'extreme' },
    { color: '#7C3AED', difficulty: 'medium' },
  ]);
  assert.equal(custom.length, 3);
  assert.equal(custom[0].faction, 'bot_0');
  assert.equal(custom[0].difficulty, 'easy');
  assert.equal(custom[1].difficulty, 'hard');
  assert.equal(custom[2].difficulty, 'extreme');
  assert.ok(custom[2].economy.gold > custom[0].economy.gold);
  assert.ok(custom[2].economy.incomePerSec > custom[0].economy.incomePerSec);
});

test('formation computation produces distinct coordinates for every unit', () => {
  const sampleUnits: Unit[] = ['inf_specops', 'inf_mg', 'veh_heavy_tank', 'veh_armored_car'].map(
    (specId, idx) => ({
      id: `u_${idx}`,
      specId: specId as Unit['specId'],
      faction: 'player',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      angle: 0,
      hp: 100,
      maxHp: 100,
      reloadTimer: 0,
      order: 'idle',
      targetPos: null,
      targetEntityId: null,
      boardedInId: null,
      passengers: [],
      squadId: 1,
      hitFlash: 0,
      walkPhase: 0,
    })
  );

  sampleUnits[0].x = -40;
  sampleUnits[0].y = -25;
  sampleUnits[1].x = 40;
  sampleUnits[1].y = -25;
  sampleUnits[2].x = -40;
  sampleUnits[2].y = 25;
  sampleUnits[3].x = 40;
  sampleUnits[3].y = 25;

  for (const formation of ['line', 'column', 'wedge', 'dispersed', 'current'] as const) {
    const positions = computeFormationPositions({ x: 500, y: 500 }, 0, sampleUnits, formation, 36);
    assert.equal(positions.size, sampleUnits.length);
    const coords = Array.from(positions.values());
    for (let i = 0; i < coords.length; i++) {
      for (let j = i + 1; j < coords.length; j++) {
        const d = Math.hypot(coords[i].x - coords[j].x, coords[i].y - coords[j].y);
        assert.ok(d >= 20, `Formation ${formation} overlapped units`);
      }
    }
  }

  const rigid = computeFormationPositions({ x: 500, y: 500 }, null, sampleUnits, 'current', 36);
  assert.ok(Math.abs(rigid.get('u_0')!.x - 460) < 0.01 && Math.abs(rigid.get('u_0')!.y - 475) < 0.01);
  assert.ok(Math.abs(rigid.get('u_3')!.x - 540) < 0.01 && Math.abs(rigid.get('u_3')!.y - 525) < 0.01);

  const rotated = computeFormationPositions(
    { x: 500, y: 500 },
    Math.PI / 2,
    sampleUnits,
    'current',
    36,
    0
  );
  assert.ok(Math.abs(rotated.get('u_0')!.x - 525) < 0.01 && Math.abs(rotated.get('u_0')!.y - 460) < 0.01);
});

test('team helpers enforce hostility, minimum 2-team guard, and post-HQ unit survival check', () => {
  const teamMap = { player: 1 as const, bot_0: 1 as const, bot_1: 2 as const };
  assert.equal(areFactionsHostile('player', 'bot_0', 'team', teamMap), false);
  assert.equal(areFactionsHostile('player', 'bot_1', 'team', teamMap), true);
  assert.equal(areFactionsHostile('player', 'bot_0', 'ffa', teamMap), true);

  assert.equal(
    hasAtLeastTwoTeams('team', 2, 1, [
      { color: '#DC2626', difficulty: 'medium', team: 1 },
      { color: '#059669', difficulty: 'medium', team: 1 },
    ]),
    false
  );
  assert.equal(
    hasAtLeastTwoTeams('team', 2, 1, [
      { color: '#DC2626', difficulty: 'medium', team: 1 },
      { color: '#059669', difficulty: 'medium', team: 2 },
    ]),
    true
  );

  const mkHq = (faction: Headquarter['faction'], team: 1 | 2, destroyed: boolean): Headquarter => ({
    id: `hq_${faction}`,
    faction,
    name: faction,
    color: '#1D4ED8',
    team,
    x: 200,
    y: 200,
    hp: destroyed ? 0 : 1600,
    maxHp: 1600,
    radius: 44,
    territoryRadius: 360,
    econLevel: 0,
    designVariant: 0,
    turretAngle: 0,
    turretReloadTimer: 0,
    destroyed,
    hitFlash: 0,
  });

  const survivor: Unit = {
    id: 'surv_1',
    specId: 'veh_light_tank',
    faction: 'player',
    x: 250,
    y: 250,
    vx: 0,
    vy: 0,
    angle: 0,
    hp: 400,
    maxHp: 420,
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

  assert.deepEqual(
    getAliveTeams(
      [mkHq('player', 1, true), mkHq('bot_1', 2, false)],
      [survivor],
      'team',
      { player: 1, bot_1: 2 }
    ),
    [2],
    'Team survival strictly depends on living HQs'
  );
});

test('GameEngine Team mode blocks single-team start, prevents allied targeting/splash damage, and preserves surviving units after HQ fall', () => {
  const engine = new GameEngine();
  engine.botCount = 2;
  engine.setBattleMode('team');
  engine.setPlayerTeam(1);
  engine.setBotConfig(0, { team: 1 });
  engine.setBotConfig(1, { team: 1 });

  assert.equal(engine.canStartMatch(), false);
  engine.startGame();
  assert.equal(engine.phase, 'title', 'Single-team match must not start');

  engine.setBotConfig(1, { team: 2 });
  assert.equal(engine.canStartMatch(), true);
  engine.startGame();
  assert.equal(engine.phase, 'playing');

  // Clear AI & units for deterministic splash/targeting test
  engine.bots = [];
  engine.units = [];

  const playerArty: Unit = {
    id: 'u_arty',
    specId: 'veh_spg',
    faction: 'player',
    x: engine.playerHq.x + 120,
    y: engine.playerHq.y,
    vx: 0,
    vy: 0,
    angle: 0,
    hp: 330,
    maxHp: 330,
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
  const allyRifle: Unit = {
    id: 'u_ally',
    specId: 'inf_specops',
    faction: 'bot_0',
    x: engine.playerHq.x + 280,
    y: engine.playerHq.y,
    vx: 0,
    vy: 0,
    angle: 0,
    hp: 75,
    maxHp: 75,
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
  const enemyRifle: Unit = {
    id: 'u_enemy',
    specId: 'inf_manpads',
    faction: 'bot_1',
    x: engine.playerHq.x + 295,
    y: engine.playerHq.y,
    vx: 0,
    vy: 0,
    angle: 0,
    hp: 75,
    maxHp: 75,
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
  engine.units.push(playerArty, allyRifle, enemyRifle);

  // Run combat updates: playerArty must shoot enemyRifle, splash must NOT hurt allyRifle
  for (let i = 0; i < 60; i++) {
    engine.update(0.05);
  }
  assert.equal(allyRifle.hp, 75, 'Allied unit inside artillery splash radius must take zero friendly fire');
  assert.ok(enemyRifle.hp < 75, 'Enemy unit must take full damage');

  // Verify player RMB attack order on allied unit does NOT assign attack_unit against ally
  engine.selectedUnitIds.clear();
  engine.selectedUnitIds.add(playerArty.id);
  const allyScreen = engine.worldToScreen(allyRifle.x, allyRifle.y);
  engine.handleMouseDown(allyScreen.x, allyScreen.y, 2, false);
  engine.handleMouseUp(allyScreen.x, allyScreen.y, 2, false);
  assert.notEqual(playerArty.targetEntityId, allyRifle.id, 'Player must not be able to target allied unit');

  // Destroy player HQ: wipes playerArty immediately and prompts defeat/spectate while bot_0 (Team 1) vs bot_1 (Team 2) continue
  const playerHq = engine.hqs.find((h) => h.faction === 'player')!;
  const allyHq = engine.hqs.find((h) => h.faction === 'bot_0')!;
  const enemyHq = engine.hqs.find((h) => h.faction === 'bot_1')!;
  playerHq.hp = 1;
  engine.projectiles.push({
    id: 'p_kill_hq',
    faction: 'bot_1',
    sourceUnitId: 'u_enemy',
    damage: 50,
    damageType: 'ap',
    x: playerHq.x,
    y: playerHq.y,
    startX: playerHq.x,
    startY: playerHq.y,
    targetX: playerHq.x,
    targetY: playerHq.y,
    progress: 0.9,
    duration: 0.05,
    splashRadius: 0,
    arcing: false,
    ignoresCover: false,
    targetDomain: 'ground',
    targetEntityId: playerHq.id,
    color: '#DC2626',
    trail: [],
  });
  for (let i = 0; i < 20; i++) {
    engine.update(0.05);
  }
  assert.equal(playerHq.destroyed, true);
  assert.equal(playerArty.hp, 0, 'Player HQ destruction must immediately eliminate all player units');
  assert.equal(engine.phase, 'gameover', 'Defeated player enters gameover modal with matchOngoing=true');
  assert.equal(engine.stats.matchOngoing, true);

  engine.enterPostDefeatObserver();
  assert.equal(engine.spectatingAfterDefeat, true);
  assert.equal(engine.phase, 'playing');

  enemyRifle.hp = 0;
  enemyHq.hp = 1;
  engine.projectiles.push({
    id: 'p_kill_enemy_hq',
    faction: 'bot_0',
    sourceUnitId: 'u_ally',
    damage: 50,
    damageType: 'ap',
    x: enemyHq.x,
    y: enemyHq.y,
    startX: enemyHq.x,
    startY: enemyHq.y,
    targetX: enemyHq.x,
    targetY: enemyHq.y,
    progress: 0.9,
    duration: 0.05,
    splashRadius: 0,
    arcing: false,
    ignoresCover: false,
    targetDomain: 'ground',
    targetEntityId: enemyHq.id,
    color: '#DC2626',
    trail: [],
  });
  for (let i = 0; i < 20; i++) {
    engine.update(0.05);
  }
  assert.equal(allyHq.destroyed, false);
  assert.equal(engine.phase, 'gameover');
  assert.equal(engine.stats.matchOngoing, false);
  assert.equal(engine.spectatingAfterDefeat, false);
  assert.equal(engine.stats.winningTeam, 1);
});

test('advanceEconomy preserves custom starting gold above maxGold and GameEngine applies economySpeed, startGold, startEconLevel, and influenceScale', () => {
  const highCap = advanceEconomy(
    {
      gold: 350,
      maxGold: 100,
      incomePerSec: 2,
      econLevel: 0,
      totalEarned: 0,
      totalSpent: 0,
    },
    10
  );
  assert.equal(highCap.gold, 350, 'Starting gold above maxGold must never be clamped down');

  const engine = new GameEngine();
  engine.setMapSize(5);
  engine.setEconomySpeed(2);
  engine.setPlayerConfig({
    influenceScale: 1.5,
    startGold: 240,
    startEconLevel: 3, // UI level 4 -> income 7 * 2 = 14/sec, maxGold 320
    startingUnits: { inf_specops: 1 },
  });
  engine.setBotConfig(0, {
    influenceScale: 0.65,
    startGold: 190,
    startEconLevel: 4, // UI level 5 -> maxGold 410
  });
  engine.startGame();

  assert.equal(engine.economy.gold, 240);
  assert.equal(engine.economy.econLevel, 3);
  assert.equal(engine.economy.maxGold, 320);
  assert.equal(engine.economy.incomePerSec, 14);
  assert.ok(engine.playerHq.territoryRadius > 550, 'Player influenceScale 1.5 should expand buildable territory');

  const botHq = engine.getHq('bot_0')!;
  const bot = engine.bots[0];
  assert.equal(botHq.econLevel, 4);
  assert.equal(bot.economy.gold, 190);
  assert.equal(bot.economy.econLevel, 4);
  assert.equal(bot.economy.maxGold, 410);
  assert.ok(botHq.territoryRadius < 280, 'Bot influenceScale 0.65 should shrink buildable territory');

  // Verify economySpeed persists across HQ upgrade (econLevel 3 -> 4 => base income 9.5 * 2 = 19/s)
  const upgraded = engine.tryUpgradeEconomy();
  assert.equal(upgraded, true);
  assert.equal(engine.economy.econLevel, 4);
  assert.equal(engine.economy.incomePerSec, 19);

  // Check build placement honors custom expanded player territory (at an obstacle-free land spot near edge)
  const checkLand = (x: number, y: number) => isPointOnIsland(engine.map, x, y);
  const testRadius = engine.playerHq.territoryRadius - 45;
  let testedClearSpot = false;
  for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
    const cx = engine.playerHq.x + Math.cos(a) * testRadius;
    const cy = engine.playerHq.y + Math.sin(a) * testRadius;
    if (!checkLand(cx, cy)) continue;
    const blockedByObs = engine.map.obstacles.some(
      (o) => Math.hypot(o.x - cx, o.y - cy) < o.radius + 18
    );
    if (blockedByObs) continue;
    const res = canPlaceBuilding(engine.map, engine.playerHq, [], cx, cy, 16, checkLand);
    assert.equal(res.ok, true, 'Building near expanded territory edge should succeed');
    testedClearSpot = true;
    break;
  }
  assert.equal(testedClearSpot, true, 'Expected at least one clear land spot near expanded territory');
});

test('Ctrl waypoint queueing chains move orders and advances through queued points sequentially', () => {
  const engine = new GameEngine();
  engine.botCount = 1;
  engine.regenerateMap(7777);
  engine.startGame();
  engine.bots = [];
  engine.units = [];

  const scout: Unit = {
    id: 'u_scout',
    specId: 'veh_armored_car',
    faction: 'player',
    x: engine.playerHq.x,
    y: engine.playerHq.y,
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
  };
  engine.units.push(scout);
  engine.selectedUnitIds.add(scout.id);

  const wp1 = { x: scout.x + 120, y: scout.y };
  const wp2 = { x: scout.x + 120, y: scout.y + 120 };

  // First order without Ctrl sets active waypoint
  engine.issueContextOrder(wp1.x, wp1.y, null, false);
  assert.equal(scout.order, 'move');
  assert.ok(scout.targetPos);
  assert.equal(scout.orderQueue?.length ?? 0, 0);

  // Ctrl + RMB appends second waypoint relative to first
  const wp2Screen = engine.worldToScreen(wp2.x, wp2.y);
  engine.handleMouseDown(wp2Screen.x, wp2Screen.y, 2, false, true);
  engine.handleMouseUp(wp2Screen.x, wp2Screen.y, 2, false, true);
  assert.equal(scout.order, 'move');
  assert.equal(scout.orderQueue?.length, 1);
  assert.ok(Math.hypot((scout.targetPos?.x ?? 0) - wp1.x, (scout.targetPos?.y ?? 0) - wp1.y) < 5);

  // Advance simulation until scout completes both waypoints
  for (let i = 0; i < 160; i++) {
    engine.update(0.05);
  }
  assert.equal(scout.order, 'idle');
  assert.equal(scout.orderQueue?.length ?? 0, 0);
  assert.ok(
    Math.hypot(scout.x - wp2.x, scout.y - wp2.y) < 30,
    `Expected scout to arrive near final waypoint (${wp2.x}, ${wp2.y}), got (${scout.x}, ${scout.y})`
  );
});

test('StarCraft II 1-9 squad controls: single selects only, Ctrl overwrites, Shift appends, double-tap smoothly glides camera, and 0 is removed', () => {
  const engine = new GameEngine();
  engine.botCount = 1;
  engine.regenerateMap(8888);
  engine.startGame();
  engine.bots = [];
  engine.units = [];

  const mkUnit = (id: string, offsetX: number, offsetY = 0): Unit => ({
    id,
    specId: 'inf_specops',
    faction: 'player',
    x: engine.playerHq.x + offsetX,
    y: engine.playerHq.y + offsetY,
    vx: 0,
    vy: 0,
    angle: 0,
    hp: 75,
    maxHp: 75,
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
  });

  const u1 = mkUnit('u1', 40);
  const u2 = mkUnit('u2', 80);
  const u3 = mkUnit('u3', 320, 220);
  engine.units.push(u1, u2, u3);

  // Squad 0 is removed
  assert.equal(engine.getHudSnapshot().squadCounts[0], undefined);
  engine.selectedUnitIds.add(u1.id);
  engine.overwriteSquad(0);
  assert.equal(u1.squadId, null);

  // Empty squad select with NO selected units -> 'empty' feedback
  engine.selectedUnitIds.clear();
  engine.selectSquad(4);
  assert.equal(engine.getHudSnapshot().lastSquadFeedback?.kind, 'empty');
  assert.equal(engine.getHudSnapshot().lastSquadFeedback?.squadNum, 4);

  // Empty squad select WITH u1 selected -> forms squad 4 automatically!
  engine.selectedUnitIds.add(u1.id);
  engine.selectSquad(4);
  assert.equal(u1.squadId, 4);
  assert.equal(engine.getHudSnapshot().lastSquadFeedback?.kind, 'formed');
  assert.equal(engine.getHudSnapshot().squadCounts[4], 1);

  // Ctrl+4 -> overwrite squad 4 with u1
  engine.overwriteSquad(4);
  assert.equal(u1.squadId, 4);
  assert.equal(engine.getHudSnapshot().lastSquadFeedback?.kind, 'formed');

  // Shift+4 -> add u2 to squad 4 without dropping u1
  engine.selectedUnitIds.clear();
  engine.selectedUnitIds.add(u2.id);
  engine.addToSquad(4);
  assert.equal(u1.squadId, 4);
  assert.equal(u2.squadId, 4);
  assert.equal(engine.getHudSnapshot().squadCounts[4], 2);

  // Ctrl+4 with ONLY u3 selected overwrites squad 4 (drops u1 and u2 from squad 4)
  engine.selectedUnitIds.clear();
  engine.selectedUnitIds.add(u3.id);
  engine.overwriteSquad(4);
  assert.equal(u1.squadId, null);
  assert.equal(u2.squadId, null);
  assert.equal(u3.squadId, 4);
  assert.equal(engine.getHudSnapshot().squadCounts[4], 1);

  // Selecting squad 4 while u1 is selected MUST ONLY switch selection to u3 (never overwrite/join!)
  engine.selectedUnitIds.clear();
  engine.selectedUnitIds.add(u1.id);
  engine.selectSquad(4);
  assert.equal(u1.squadId, null);
  assert.equal(u3.squadId, 4);
  assert.equal(engine.selectedUnitIds.has(u3.id), true);
  assert.equal(engine.selectedUnitIds.has(u1.id), false);
  assert.equal(engine.getHudSnapshot().lastSquadFeedback?.kind, 'existing');

  // Second tap on squad 4 glides camera smoothly toward u3 (does not teleport in 1 frame)
  const startCamX = engine.camera.x;
  engine.selectSquad(4);
  engine.update(0.03);
  const midCamX = engine.camera.x;
  assert.ok(
    Math.abs(midCamX - startCamX) > 2 && Math.abs(u3.x - midCamX) > 5,
    `Expected smooth glide toward u3 (${u3.x}), got midCamX=${midCamX}`
  );
  for (let i = 0; i < 40; i++) engine.update(0.05);
  assert.ok(Math.abs(engine.camera.x - u3.x) < 2, 'Camera glide should settle cleanly at squad centroid');
});

test('LMB double-click selects type, triple-click & tilde select entire army, and Ctrl+LMB adds to selection', () => {
  const engine = new GameEngine();
  engine.botCount = 1;
  engine.regenerateMap(9999);
  engine.startGame();
  engine.bots = [];
  engine.units = [];

  const mkUnit = (id: string, specId: Unit['specId'], x: number, y: number, boardedInId: string | null = null): Unit => ({
    id,
    specId,
    faction: 'player',
    x,
    y,
    vx: 0,
    vy: 0,
    angle: 0,
    hp: 75,
    maxHp: 75,
    reloadTimer: 0,
    order: 'idle',
    targetPos: null,
    targetEntityId: null,
    orderQueue: [],
    boardedInId,
    passengers: [],
    squadId: null,
    hitFlash: 0,
    walkPhase: 0,
  });

  const r1 = mkUnit('r1', 'inf_specops', engine.playerHq.x, engine.playerHq.y);
  const r2 = mkUnit('r2', 'inf_specops', engine.playerHq.x + 260, engine.playerHq.y + 150);
  const rBoarded = mkUnit('r_boarded', 'inf_specops', engine.playerHq.x + 100, engine.playerHq.y, 'apc_1');
  const tank = mkUnit('t1', 'veh_light_tank', engine.playerHq.x + 90, engine.playerHq.y);
  engine.units.push(r1, r2, rBoarded, tank);

  const scr = engine.worldToScreen(r1.x, r1.y);
  // 1st click: single unit
  engine.handleMouseDown(scr.x, scr.y, 0, false, false);
  engine.handleMouseUp(scr.x, scr.y, 0, false, false);
  assert.deepEqual(Array.from(engine.selectedUnitIds), ['r1']);

  // 2nd click: double click -> all living non-boarded riflemen
  engine.handleMouseDown(scr.x, scr.y, 0, false, false);
  engine.handleMouseUp(scr.x, scr.y, 0, false, false);
  assert.equal(engine.selectedUnitIds.has('r1'), true);
  assert.equal(engine.selectedUnitIds.has('r2'), true);
  assert.equal(engine.selectedUnitIds.has('r_boarded'), false);
  assert.equal(engine.selectedUnitIds.has('t1'), false);

  // 3rd click: triple click -> entire combat army (riflemen + tank, excluding boarded)
  engine.handleMouseDown(scr.x, scr.y, 0, false, false);
  engine.handleMouseUp(scr.x, scr.y, 0, false, false);
  assert.equal(engine.selectedUnitIds.has('r1'), true);
  assert.equal(engine.selectedUnitIds.has('r2'), true);
  assert.equal(engine.selectedUnitIds.has('t1'), true);
  assert.equal(engine.selectedUnitIds.has('r_boarded'), false);

  // Ctrl+LMB single click adds tank onto single rifleman without deselecting r1
  engine.selectedUnitIds.clear();
  engine.selectedUnitIds.add('r1');
  const tankScr = engine.worldToScreen(tank.x, tank.y);
  engine.handleMouseDown(tankScr.x, tankScr.y, 0, false, true);
  engine.handleMouseUp(tankScr.x, tankScr.y, 0, false, true);
  assert.equal(engine.selectedUnitIds.has('r1'), true);
  assert.equal(engine.selectedUnitIds.has('t1'), true);

  // Ctrl+LMB box select adds r2 without clearing r1/t1
  const r2Scr = engine.worldToScreen(r2.x, r2.y);
  engine.handleMouseDown(r2Scr.x - 25, r2Scr.y - 25, 0, false, true);
  engine.handleMouseUp(r2Scr.x + 25, r2Scr.y + 25, 0, false, true);
  assert.equal(engine.selectedUnitIds.has('r1'), true);
  assert.equal(engine.selectedUnitIds.has('t1'), true);
  assert.equal(engine.selectedUnitIds.has('r2'), true);

  // Tilde (~) selectAllPlayerArmy
  engine.selectedUnitIds.clear();
  engine.selectAllPlayerArmy();
  assert.equal(engine.selectedUnitIds.size, 3);
});

test('G hotkey selects HQ then smoothly glides camera on double tap; Space/Tab manage speed & pause; F1-F5 re-press reforms in place', () => {
  const engine = new GameEngine();
  engine.botCount = 1;
  engine.regenerateMap(5555);
  engine.startGame();
  engine.bots = [];

  // Move camera away from player HQ
  engine.camera.x = engine.map.islandCenter.x + 250;
  engine.camera.y = engine.map.islandCenter.y + 180;
  const awayX = engine.camera.x;

  // Single G selects HQ without moving camera
  engine.handleHqHotkey();
  assert.equal(engine.selectedHqFaction, 'player');
  assert.equal(engine.selectedUnitIds.size, 0);
  engine.update(0.05);
  assert.equal(engine.camera.x, awayX);

  // Second G glides camera smoothly toward player HQ
  engine.handleHqHotkey();
  engine.update(0.04);
  assert.notEqual(engine.camera.x, awayX);
  for (let i = 0; i < 45; i++) engine.update(0.05);
  assert.ok(Math.abs(engine.camera.x - engine.playerHq.x) < 3);

  // Tab cycles speed; Space pauses and resumes at last chosen speed
  assert.equal(engine.gameSpeed, 1);
  engine.cycleGameSpeed();
  assert.equal(engine.gameSpeed, 1.5);
  engine.toggleSpeedPause();
  assert.equal(engine.gameSpeed, 0);
  engine.toggleSpeedPause();
  assert.equal(engine.gameSpeed, 1.5);

  // F1..F5 formation hotkey selects formation, re-pressing reforms selected units in place
  engine.selectAllPlayerArmy();
  assert.ok(engine.selectedUnitIds.size > 0);
  engine.handleFormationHotkey('wedge');
  assert.equal(engine.activeFormation, 'wedge');
  const firstSelected = engine.units.find((u) => engine.selectedUnitIds.has(u.id))!;
  assert.equal(firstSelected.order, 'idle', 'Selecting a new formation must wait for next order');

  // Re-press 'wedge' -> immediate reform order in place
  engine.handleFormationHotkey('wedge');
  assert.equal(firstSelected.order, 'move', 'Re-pressing active formation must reform selected units immediately');
});

test('dock category hotkeys reset to page 0 on switch, cycle forward on repeat, stepDockPage turns pages, Z-N spawns 1 or Shift x5, and showHotkeyHints toggles', () => {
  const engine = new GameEngine();
  engine.botCount = 1;
  engine.setPlayerConfig({
    influenceScale: 1,
    startGold: 220,
    startEconLevel: 2,
    startingUnits: {},
  });
  engine.regenerateMap(2468);
  engine.startGame();
  engine.bots = [];
  engine.units = [];

  assert.equal(engine.dockTab, 'infantry');
  assert.equal(engine.dockPage, 0);
  assert.equal(engine.getDockTotalPages('infantry'), 2);
  assert.equal(engine.getDockTotalPages('vehicle'), 2);
  assert.equal(engine.getDockTotalPages('air'), 2);
  assert.equal(engine.getDockTotalPages('build'), 2);

  // Two-page 'build' tab toggles between page 0 and page 1 on repeat & stepDockPage
  engine.handleCategoryTab('build', true);
  assert.equal(engine.dockPage, 0);
  engine.stepDockPage(1);
  assert.equal(engine.dockPage, 1);
  engine.handleCategoryTab('build', true);
  assert.equal(engine.dockPage, 0);

  // Opening 'vehicle' starts at page 0; repeating 'vehicle' cycles to page 1 and back to 0
  engine.handleCategoryTab('vehicle', true);
  assert.equal(engine.dockTab, 'vehicle');
  assert.equal(engine.dockPage, 0);
  engine.handleCategoryTab('vehicle', true);
  assert.equal(engine.dockPage, 1);
  engine.handleCategoryTab('vehicle', true);
  assert.equal(engine.dockPage, 0);

  // stepDockPage (-1 / +1) wraps cleanly on multi-page tabs (Mouse4 / Mouse5 behavior)
  engine.stepDockPage(-1);
  assert.equal(engine.dockPage, 1);
  engine.stepDockPage(1);
  assert.equal(engine.dockPage, 0);

  // Switching to another tab always resets dockPage back to 0
  engine.stepDockPage(1);
  assert.equal(engine.dockPage, 1);
  engine.handleCategoryTab('air', true);
  assert.equal(engine.dockTab, 'air');
  assert.equal(engine.dockPage, 0);

  // Quick spawn slot 0 on infantry (Z -> inf_scout, cost 12)
  engine.handleCategoryTab('infantry', false);
  engine.handleDockSlotHotkey(0, false);
  assert.equal(engine.units.length, 1);
  assert.equal(engine.units[0].specId, 'inf_scout');
  assert.equal(engine.economy.gold, 208);

  // Shift+Z spawns 5 scouts at once
  engine.handleDockSlotHotkey(0, true);
  assert.equal(engine.units.length, 6);
  assert.equal(engine.economy.gold, 148);

  // Vehicles page 2 (slot 0: veh_mortar [60]), Shift+Z buys 2 mortars from 148 gold -> 28 left
  engine.handleCategoryTab('vehicle', true);
  engine.handleCategoryTab('vehicle', true); // page 1 (2/2)
  assert.equal(engine.dockPage, 1);
  engine.handleDockSlotHotkey(0, true);
  const mortars = engine.units.filter((u) => u.specId === 'veh_mortar');
  assert.equal(mortars.length, 2);
  assert.equal(engine.economy.gold, 28);

  // Locked high-tier slot 5 on air page 2 (air_strat_bomber requires level 6 & 210g) does not spend gold
  engine.handleCategoryTab('air', true);
  engine.handleCategoryTab('air', true);
  engine.handleDockSlotHotkey(5, false);
  assert.equal(engine.economy.gold, 28);

  // Build tab + slot hotkey toggles buildMode
  engine.handleCategoryTab('build', true);
  assert.equal(engine.dockTab, 'build');
  assert.equal(engine.dockPage, 0);
  engine.handleDockSlotHotkey(2, false); // relay_post (unlocked at econLevel 1+)
  assert.equal(engine.buildMode, 'relay_post');
  engine.handleDockSlotHotkey(2, false);
  assert.equal(engine.buildMode, null);

  // Hotkey hints toggle reflects on HudSnapshot
  assert.equal(engine.getHudSnapshot().showHotkeyHints, true);
  engine.toggleHotkeyHints();
  assert.equal(engine.getHudSnapshot().showHotkeyHints, false);
  engine.toggleHotkeyHints();
  assert.equal(engine.getHudSnapshot().showHotkeyHints, true);
});

test('notice ladder queues max 4 items with tones and expires at 0x speed; group inspector & filterSelectionBySpec; dock feedback emits buy/no_gold', () => {
  const engine = new GameEngine();
  engine.botCount = 1;
  engine.setPlayerConfig({
    influenceScale: 1,
    startGold: 25,
    startEconLevel: 0,
    startingUnits: {},
  });
  engine.regenerateMap(3579);
  engine.startGame();
  engine.bots = [];
  engine.units = [];

  // Notice ladder caps at 4 and auto-infers tones
  engine.showNotice('Событие 1', 'info', 2.0);
  engine.showNotice('Штаб ур. 2 (+2 з/с)', undefined, 2.0);
  engine.showNotice('Бот 1 разрушен!', undefined, 2.0);
  engine.showNotice('Недостаточно золота (50 з)', undefined, 2.0);
  engine.showNotice('Событие 5', 'info', 2.0);

  let snap = engine.getHudSnapshot();
  assert.equal(snap.notices.length, 4);
  assert.equal(snap.notices[0].text, 'Штаб ур. 2 (+2 з/с)');
  assert.equal(snap.notices[0].tone, 'milestone');
  assert.equal(snap.notices[1].tone, 'critical');
  assert.equal(snap.notices[2].tone, 'warning');
  assert.equal(snap.notices[3].tone, 'info');

  // Notices still expire cleanly even when simulation is paused at 0x speed
  engine.gameSpeed = 0;
  for (let i = 0; i < 45; i++) engine.update(0.05);
  assert.equal(engine.getHudSnapshot().notices.length, 0);
  engine.gameSpeed = 1;

  // Dock feedback: buy vs no_gold
  engine.handleCategoryTab('infantry', false);
  engine.handleDockSlotHotkey(0, false); // inf_scout 12 gold -> 13 left
  snap = engine.getHudSnapshot();
  assert.equal(snap.lastDockFeedback?.kind, 'buy');
  assert.equal(snap.lastDockFeedback?.slotIdx, 0);

  // Try veh_armored_car (28 gold, econLevel 0) on vehicle p0 with 13 gold left -> no_gold
  engine.handleCategoryTab('vehicle', true);
  engine.handleDockSlotHotkey(0, false);
  snap = engine.getHudSnapshot();
  assert.equal(snap.lastDockFeedback?.kind, 'no_gold');

  // Mixed group inspector & filterSelectionBySpec
  const mkUnit = (id: string, specId: Unit['specId'], squadId: number | null = null): Unit => ({
    id,
    specId,
    faction: 'player',
    x: engine.playerHq.x + 50,
    y: engine.playerHq.y + 50,
    vx: 0,
    vy: 0,
    angle: 0,
    hp: 60,
    maxHp: 75,
    reloadTimer: 0,
    order: 'idle',
    targetPos: null,
    targetEntityId: null,
    orderQueue: [],
    boardedInId: null,
    passengers: [],
    squadId,
    hitFlash: 0,
    walkPhase: 0,
  });

  engine.units = [
    mkUnit('r1', 'inf_specops', 2),
    mkUnit('r2', 'inf_specops', 2),
    mkUnit('t1', 'veh_light_tank', 2),
  ];
  engine.selectAllPlayerArmy();
  snap = engine.getHudSnapshot();
  assert.equal(snap.selectedSummary?.kind, 'group');
  assert.ok(snap.selectedSummary?.title.includes('Отряд #2'));
  assert.equal(snap.selectedSummary?.unitGroups?.length, 2);

  engine.filterSelectionBySpec('inf_specops');
  snap = engine.getHudSnapshot();
  assert.equal(engine.selectedUnitIds.size, 2);
  assert.equal(snap.selectedSummary?.unitGroups?.length, 1);
  assert.equal(snap.selectedSummary?.unitGroups?.[0].specId, 'inf_specops');

  // HQ feedback distinguishes single select tap vs rapid second focus tap
  engine.handleHqHotkey();
  assert.equal(engine.getHudSnapshot().lastHqFeedback?.kind, 'select');
  engine.handleHqHotkey();
  assert.equal(engine.getHudSnapshot().lastHqFeedback?.kind, 'focus');

  // Batch dock purchase reports isBatch: true and actual spawned count
  engine.economy.gold = 36;
  engine.handleCategoryTab('infantry', false);
  engine.handleDockSlotHotkey(0, false); // 1 scout (cost 12, 24 gold left)
  snap = engine.getHudSnapshot();
  assert.equal(snap.lastDockFeedback?.kind, 'buy');
  assert.equal(snap.lastDockFeedback?.isBatch, false);
  assert.equal(snap.lastDockFeedback?.count, 1);

  engine.handleDockSlotHotkey(0, true); // Shift buy spawns 2 scouts from remaining 24 gold
  snap = engine.getHudSnapshot();
  assert.equal(snap.lastDockFeedback?.kind, 'buy');
  assert.equal(snap.lastDockFeedback?.isBatch, true);
  assert.equal(snap.lastDockFeedback?.count, 2);
});

test('match telemetry records damageDealt, goldEarned, peakEconLevel, primaryCategory, topSpecId, per-faction stats, and gameover camera inspection panning', () => {
  const engine = new GameEngine();
  engine.botCount = 1;
  engine.setBattleMode('ffa');
  engine.setPlayerConfig({
    influenceScale: 1,
    startGold: 320,
    startEconLevel: 2,
    startingUnits: {},
  });
  engine.regenerateMap(4242);
  engine.startGame();
  engine.bots = [];
  engine.units = [];

  // Spawn 2 player light tanks & upgrade econ once -> peakEconLevel = 3, primaryCategory = 'vehicle'
  engine.trySpawnPlayerUnit('veh_light_tank');
  engine.trySpawnPlayerUnit('veh_light_tank');
  engine.trySpawnPlayerUnit('inf_specops');
  assert.equal(engine.tryUpgradeEconomy(), true);

  // Place bot_0 specops and deal damage + destroy bot_0 HQ
  const enemyHq = engine.getHq('bot_0')!;
  const botUnit: Unit = {
    id: 'bot_u1',
    specId: 'inf_specops',
    faction: 'bot_0',
    x: enemyHq.x - 40,
    y: enemyHq.y,
    vx: 0,
    vy: 0,
    angle: 0,
    hp: 30,
    maxHp: 75,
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
  engine.units.push(botUnit);

  engine.projectiles.push({
    id: 'p_kill_bot_unit',
    faction: 'player',
    sourceUnitId: 'test',
    damage: 100,
    damageType: 'kinetic',
    x: botUnit.x,
    y: botUnit.y,
    startX: botUnit.x,
    startY: botUnit.y,
    targetX: botUnit.x,
    targetY: botUnit.y,
    progress: 0.9,
    duration: 0.05,
    splashRadius: 0,
    arcing: false,
    ignoresCover: true,
    targetDomain: 'ground',
    targetEntityId: botUnit.id,
    color: '#1D4ED8',
    trail: [],
  });
  for (let i = 0; i < 30; i++) {
    engine.update(0.05);
  }

  enemyHq.hp = 20;
  engine.projectiles.push({
    id: 'p_kill_bot_hq',
    faction: 'player',
    sourceUnitId: 'test',
    damage: 50,
    damageType: 'ap',
    x: enemyHq.x,
    y: enemyHq.y,
    startX: enemyHq.x,
    startY: enemyHq.y,
    targetX: enemyHq.x,
    targetY: enemyHq.y,
    progress: 0.9,
    duration: 0.05,
    splashRadius: 0,
    arcing: false,
    ignoresCover: true,
    targetDomain: 'ground',
    targetEntityId: enemyHq.id,
    color: '#1D4ED8',
    trail: [],
  });

  // Advance until gameover triggers
  for (let i = 0; i < 20; i++) {
    engine.update(0.05);
  }
  assert.equal(engine.phase, 'gameover');

  const snap = engine.getHudSnapshot();
  assert.equal(snap.stats.winner, 'player');
  assert.equal(snap.stats.peakEconLevel, 3);
  assert.equal(snap.stats.primaryCategory, 'vehicle');
  assert.equal(snap.stats.topSpecId, 'veh_light_tank');
  assert.equal(snap.stats.topSpecCount, 2);
  assert.ok(snap.stats.damageDealt >= 45, `Expected clamped damageDealt >= 45, got ${snap.stats.damageDealt}`);
  assert.ok(snap.stats.goldEarned > 0, 'Expected positive goldEarned telemetry');
  assert.equal(snap.stats.factions.length, 2);

  const playerRow = snap.stats.factions.find((f) => f.isPlayer)!;
  const botRow = snap.stats.factions.find((f) => f.faction === 'bot_0')!;
  assert.equal(playerRow.survived, true);
  assert.equal(playerRow.unitsDestroyed, 1);
  assert.equal(playerRow.peakEconLevel, 3);
  assert.equal(botRow.survived, false);
  assert.equal(botRow.unitsLost, 1);
  assert.ok(botRow.eliminatedAtSec !== null);

  // Verify camera inspection panning via drag AND WASD works in gameover
  const camStartX = engine.camera.x;
  engine.handleMouseDown(200, 200, 0, false, false);
  engine.handleMouseMove(120, 200);
  engine.handleMouseUp(120, 200, 0, false, false);
  assert.notEqual(engine.camera.x, camStartX, 'Mouse drag should pan camera in gameover');

  const afterDragX = engine.camera.x;
  engine.keysHeld.add('KeyD');
  engine.update(0.2);
  engine.keysHeld.delete('KeyD');
  assert.ok(engine.camera.x > afterDragX, 'WASD should pan camera in gameover');
});

test('Mass HQ starting EconLevel works for all participants and per team', () => {
  const engine = new GameEngine();
  engine.setMapSize(4);
  engine.regenerateMap(777);
  engine.setSettings('medium', 4);
  engine.setBattleMode('team');
  engine.setPlayerTeam(1);
  engine.setBotConfig(0, { team: 1 });
  engine.setBotConfig(1, { team: 2 });
  engine.setBotConfig(2, { team: 2 });
  engine.setBotConfig(3, { team: 3 });

  // Team-scoped assignment updates player + Team 1 bots only
  engine.setStartEconLevelForTeam(1, 3);
  assert.equal(engine.playerConfig.startEconLevel, 3);
  assert.equal(engine.botConfigs[0].startEconLevel, 3);
  assert.equal(engine.botConfigs[1].startEconLevel, 0);
  assert.equal(engine.botConfigs[2].startEconLevel, 0);

  // Team-scoped assignment for Team 2
  engine.setStartEconLevelForTeam(2, 4);
  assert.equal(engine.botConfigs[1].startEconLevel, 4);
  assert.equal(engine.botConfigs[2].startEconLevel, 4);
  assert.equal(engine.playerConfig.startEconLevel, 3);

  // Global assignment updates all participants
  engine.setStartEconLevelForAll(5);
  assert.equal(engine.playerConfig.startEconLevel, 5);
  for (const bot of engine.botConfigs) {
    assert.equal(bot.startEconLevel, 5);
  }

  // Starting match spawns HQs at configured EconLevel (max level 6 -> econLevel 5)
  engine.startGame();
  const snap = engine.getHudSnapshot();
  assert.equal(snap.econLevel, 5);
});

test('Switching battle modes preserves participant configs and HQ positions without castling, and observer adds +1 bot slot up to 12', () => {
  const engine = new GameEngine();
  engine.setMapSize(7);
  engine.regenerateMap(5050);
  // Base FFA max is 11, Observer max is 12
  assert.equal(engine.getHudSnapshot().maxBots, 11);
  engine.setSettings('medium', 5);

  engine.setPlayerTeam(2);
  engine.setBotConfig(0, { difficulty: 'hard', startEconLevel: 2, team: 1 });
  engine.setBotConfig(1, { difficulty: 'easy', startEconLevel: 4, team: 3 });

  const initialBotCoords = engine.hqs
    .filter((h) => h.faction !== 'player')
    .map((h) => ({ faction: h.faction, x: h.x, y: h.y }));

  // Switch FFA -> Team -> Observer -> FFA
  engine.setBattleMode('team');
  assert.equal(engine.playerTeam, 2);
  assert.equal(engine.botConfigs[0].difficulty, 'hard');
  assert.equal(engine.botConfigs[0].startEconLevel, 2);
  assert.equal(engine.botConfigs[1].startEconLevel, 4);
  const teamBotCoords = engine.hqs
    .filter((h) => h.faction !== 'player')
    .map((h) => ({ faction: h.faction, x: h.x, y: h.y }));
  assert.deepEqual(teamBotCoords, initialBotCoords);

  engine.setBattleMode('observer');
  assert.equal(engine.getHudSnapshot().maxBots, 12);
  assert.equal(engine.botCount, 5);
  const observerBotCoords = engine.hqs
    .filter((h) => h.faction !== 'player')
    .map((h) => ({ faction: h.faction, x: h.x, y: h.y }));
  assert.deepEqual(observerBotCoords, initialBotCoords);

  // Fill all 12 bot slots on size 7 observer map and verify game starts with 12 distinct HQs
  engine.setSettings('medium', 12);
  assert.equal(engine.botCount, 12);
  assert.equal(engine.hqs.length, 12);
  engine.startGame();
  assert.equal(engine.phase, 'playing');
  assert.equal(engine.hqs.length, 12);

  // Switching back to FFA preserves configs and clamps botCount to FFA max (11)
  engine.returnToMenu();
  engine.setBattleMode('ffa');
  assert.equal(engine.getHudSnapshot().maxBots, 11);
  assert.equal(engine.botCount, 11);
  assert.equal(engine.botConfigs[0].difficulty, 'hard');
  assert.equal(engine.botConfigs[0].startEconLevel, 2);
  assert.equal(engine.botConfigs[1].startEconLevel, 4);
});

test('Hotkey hints toggle emits synced feedback nonce and ignores observer mode during combat', () => {
  const engine = new GameEngine();
  engine.regenerateMap(314);
  engine.startGame();

  const s0 = engine.getHudSnapshot();
  assert.equal(s0.showHotkeyHints, true);
  assert.equal(s0.lastHotkeyHintsFeedback, null);

  engine.toggleHotkeyHints();
  const s1 = engine.getHudSnapshot();
  assert.equal(s1.showHotkeyHints, false);
  assert.deepEqual(s1.lastHotkeyHintsFeedback, { enabled: false, nonce: 1 });

  engine.toggleHotkeyHints();
  const s2 = engine.getHudSnapshot();
  assert.equal(s2.showHotkeyHints, true);
  assert.deepEqual(s2.lastHotkeyHintsFeedback, { enabled: true, nonce: 2 });

  // Observer match ignores toggleHotkeyHints
  const obs = new GameEngine();
  obs.regenerateMap(314);
  obs.setBattleMode('observer');
  obs.setSettings('medium', 2);
  obs.startGame();
  obs.toggleHotkeyHints();
  assert.equal(obs.getHudSnapshot().lastHotkeyHintsFeedback, null);
});

test('HQ auto-upgrade toggles, levels up automatically when gold is sufficient, turns off at level 6, and respects default setting', () => {
  const engine = new GameEngine();
  engine.regenerateMap(909);
  engine.setDefaultAutoUpgradeHq(true);
  assert.equal(engine.getHudSnapshot().defaultAutoUpgradeHq, true);

  engine.startGame();
  assert.equal(engine.getHudSnapshot().autoUpgradeHq, true);
  assert.equal(engine.getHudSnapshot().econLevel, 0);

  // Give plenty of gold and advance one frame -> upgrades automatically once when affordable
  engine.economy.gold = 100;
  engine.update(0.05);
  assert.equal(engine.getHudSnapshot().econLevel, 1);
  assert.equal(engine.getHudSnapshot().autoUpgradeHq, true);

  // Max out HQ via auto-upgrade -> autoUpgradeHq must turn OFF at level 6 (econLevel === 5)
  engine.economy.econLevel = 4;
  engine.economy.gold = 999;
  engine.update(0.05);
  const maxed = engine.getHudSnapshot();
  assert.equal(maxed.econLevel, 5);
  assert.equal(maxed.autoUpgradeHq, false);
  assert.equal(maxed.lastAutoUpgradeFeedback?.reason, 'maxed');
  assert.equal(maxed.lastAutoUpgradeFeedback?.enabled, false);

  // Cannot re-enable once at level 6
  engine.toggleAutoUpgradeHq();
  assert.equal(engine.getHudSnapshot().autoUpgradeHq, false);

  // New match respects defaultAutoUpgradeHq = false
  engine.returnToMenu();
  engine.setDefaultAutoUpgradeHq(false);
  engine.startGame();
  assert.equal(engine.getHudSnapshot().autoUpgradeHq, false);

  engine.toggleAutoUpgradeHq();
  assert.equal(engine.getHudSnapshot().autoUpgradeHq, true);
  assert.equal(engine.getHudSnapshot().lastAutoUpgradeFeedback?.reason, 'toggle');
});

test('offscreen player HQ damage triggers double-flash nonce and critical chat/notice alert while onscreen only marks HQ under attack', () => {
  const engine = new GameEngine();
  engine.silentCombat = true;
  engine.regenerateMap(404);
  engine.setSettings('medium', 1);
  engine.startGame();
  engine.units = [];
  engine.buildings = [];
  engine.notices = [];
  engine.chatHistory = [];

  const playerHq = engine.hqs.find((h) => h.faction === 'player')!;
  const enemyHq = engine.hqs.find((h) => h.faction === 'bot_0')!;
  engine.viewport = { width: 800, height: 600 };
  engine.camera.zoom = 1.0;

  // Place an enemy tank in attack range of player HQ
  engine.units.push({
    id: 'hq_siege_tank',
    specId: 'veh_heavy_tank',
    faction: 'bot_0',
    x: playerHq.x + 120,
    y: playerHq.y,
    vx: 0,
    vy: 0,
    angle: Math.PI,
    hp: 999,
    maxHp: 999,
    reloadTimer: 0,
    order: 'attack_hq',
    stance: 'hold',
    targetPos: { x: playerHq.x, y: playerHq.y },
    targetEntityId: playerHq.id,
    boardedInId: null,
    passengers: [],
    squadId: null,
    hitFlash: 0,
    walkPhase: 0,
  });

  // 1) Camera centered directly on player HQ -> onscreen damage does NOT fire offscreen alert nonce
  engine.jumpCameraTo(playerHq.x, playerHq.y);
  const startHp = playerHq.hp;
  for (let i = 0; i < 20 && playerHq.hp === startHp; i++) {
    engine.update(0.05);
  }
  assert.ok(playerHq.hp < startHp, 'Enemy tank should damage player HQ');
  let snap = engine.getHudSnapshot();
  assert.equal(snap.playerHqUnderAttack, true);
  assert.equal(snap.playerHqOffscreenAlertNonce, 0);

  // 2) Move camera far away to enemy HQ -> next HQ hit fires offscreen alert nonce + critical alert
  engine.jumpCameraTo(enemyHq.x, enemyHq.y);
  const hpBeforeOffscreen = playerHq.hp;
  for (let i = 0; i < 60 && playerHq.hp === hpBeforeOffscreen; i++) {
    engine.update(0.05);
  }
  assert.ok(playerHq.hp < hpBeforeOffscreen, 'Enemy tank should hit HQ again while camera is away');
  snap = engine.getHudSnapshot();
  assert.equal(snap.playerHqUnderAttack, true);
  assert.equal(snap.playerHqOffscreenAlertNonce, 1);
  assert.ok(
    snap.chatHistory.some((c) => c.category === 'alert' && c.tone === 'critical'),
    'Expected offscreen HQ damage to log critical alert in chatHistory'
  );
});

test('smooth observer camera glides position and zoom across update frames and yields to manual pan', () => {
  const engine = new GameEngine();
  engine.silentCombat = true;
  engine.setBattleMode('observer');
  engine.setSettings('medium', 2);
  engine.startGame();

  const bot1Hq = engine.hqs.find((h) => h.faction === 'bot_1')!;
  engine.jumpCameraTo(engine.map.islandCenter.x, engine.map.islandCenter.y);
  engine.camera.zoom = 0.5;
  const startX = engine.camera.x;
  const startZoom = engine.camera.zoom;

  engine.focusHq('bot_1', true);
  // Does not teleport immediately
  assert.equal(engine.camera.x, startX);
  assert.equal(engine.camera.zoom, startZoom);

  // Mid-glide after a few frames: partially moved toward target
  for (let i = 0; i < 4; i++) {
    engine.update(0.016);
  }
  const midZoom = engine.camera.zoom;
  const expectedZoom = engine.mapSize >= 4 ? 0.72 : 0.85;
  assert.ok(midZoom > startZoom && midZoom < expectedZoom, `Expected mid-glide zoom between ${startZoom} and ${expectedZoom}, got ${midZoom}`);

  // Finishes gliding smoothly toward bot1Hq and expectedZoom
  for (let i = 0; i < 60; i++) {
    engine.update(0.016);
  }
  assert.ok(Math.hypot(engine.camera.x - bot1Hq.x, engine.camera.y - bot1Hq.y) < 12);
  assert.ok(Math.abs(engine.camera.zoom - expectedZoom) < 0.05);

  // Manual pan cancels active smooth glide toward island center
  engine.centerOnHq(true);
  engine.keysHeld.add('KeyD');
  engine.update(0.1);
  engine.keysHeld.delete('KeyD');
  const afterPanX = engine.camera.x;
  engine.update(0.2);
  assert.equal(engine.camera.x, afterPanX, 'Camera should stay put once manual pan cancels glide');
});

test('pausing via togglePause or tactical Space zeros shake offset and preserves remaining shakeTrauma until resume', () => {
  const engine = new GameEngine();
  engine.silentCombat = true;
  engine.startGame();

  engine.shakeTrauma = 0.85;
  const activeOffset = engine.getCameraShakeOffset();
  assert.ok(Math.abs(activeOffset.x) > 0 || Math.abs(activeOffset.y) > 0 || engine.shakeTrauma > 0);

  // Tactical speed pause (Space -> gameSpeed === 0)
  engine.toggleSpeedPause();
  assert.equal(engine.gameSpeed, 0);
  assert.deepEqual(engine.getCameraShakeOffset(), { x: 0, y: 0 });
  engine.update(0.5);
  assert.equal(engine.shakeTrauma, 0.85);

  // Unpause tactical speed -> shake resumes and decays
  engine.toggleSpeedPause();
  assert.ok(engine.gameSpeed > 0);

  // Full modal pause (Esc / P)
  engine.togglePause();
  assert.equal(engine.phase, 'paused');
  assert.deepEqual(engine.getCameraShakeOffset(), { x: 0, y: 0 });
  const traumaAtPause = engine.shakeTrauma;
  engine.update(0.5);
  assert.equal(engine.shakeTrauma, traumaAtPause);

  // Resume -> decays to 0 over time
  engine.togglePause();
  for (let i = 0; i < 60; i++) {
    engine.update(0.05);
  }
  assert.equal(engine.shakeTrauma, 0);
});

test('per-participant and per-team economySpeed scale player and AI income independently', () => {
  const engine = new GameEngine();
  engine.silentCombat = true;
  engine.setSettings('medium', 2);
  engine.setBattleMode('team');
  engine.setPlayerTeam(1);
  engine.setBotConfig(0, { team: 1 });
  engine.setBotConfig(1, { team: 2 });

  // Team 1 (player + bot_0) at 2.0x, Team 2 (bot_1) at 0.5x
  engine.setEconomySpeedForTeam(1, 2);
  engine.setEconomySpeedForTeam(2, 0.5);
  // Override player individually to 2.5x while bot_0 remains 2.0x
  engine.setPlayerConfig({ economySpeed: 2.5 });
  engine.startGame();

  const snap = engine.getHudSnapshot();
  assert.equal(snap.playerEconomySpeed, 2.5);
  // Base tier 0 income is 2 -> 2 * 2.5 = 5.0
  assert.equal(snap.incomePerSec, 5);

  const bot0 = engine.bots.find((b) => b.faction === 'bot_0')!;
  const bot1 = engine.bots.find((b) => b.faction === 'bot_1')!;
  assert.equal(bot0.economySpeed, 2);
  assert.equal(bot1.economySpeed, 0.5);

  // Confirm gold accumulation rate scales by each participant's speed over 1s without bot spending
  bot0.thinkTimer = 99;
  bot0.buildTimer = 99;
  bot1.thinkTimer = 99;
  bot1.buildTimer = 99;
  const pGold0 = engine.economy.gold;
  const b0Gold0 = bot0.economy.gold;
  const b1Gold0 = bot1.economy.gold;
  for (let i = 0; i < 20; i++) {
    engine.update(0.05);
  }
  const pDelta = engine.economy.gold - pGold0;
  const b0Delta = bot0.economy.gold - b0Gold0;
  const b1Delta = bot1.economy.gold - b1Gold0;
  assert.ok(pDelta > b0Delta && b0Delta > b1Delta, `Expected p(${pDelta}) > b0(${b0Delta}) > b1(${b1Delta})`);
});







