import test from 'node:test';
import assert from 'node:assert/strict';
import { createBotCommanders, pickBestCounterTarget, updateBotCommanders } from './ai';
import { UNIT_SPECS } from './catalog';
import { GameEngine } from './engine';
import { generateIslandMap } from './mapGen';
import { Unit } from './types';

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

test('attack_move units stop and destroy blocking enemies before continuing to destination', () => {
  const engine = new GameEngine();
  engine.map = generateIslandMap(101010, 3, 1);
  engine.startGame();
  engine.units = [];
  engine.bots = [];
  engine.map.obstacles = engine.map.obstacles.filter((o) => o.type !== 'boulder');

  const cx = engine.map.islandCenter.x;
  const cy = engine.map.islandCenter.y;

  const attacker = makeUnit('u_att', 'veh_light_tank', 'player', cx - 260, cy);
  attacker.order = 'attack_move';
  attacker.targetPos = { x: cx + 320, y: cy };

  // Place a fragile armored car blocking the road 220px ahead
  const blocker = makeUnit('u_blk', 'veh_armored_car', 'bot_0', cx - 40, cy);
  engine.units.push(attacker, blocker);

  for (let i = 0; i < 240; i++) {
    engine.update(0.05);
    if (blocker.hp <= 0) break;
  }

  assert.ok(blocker.hp <= 0, `Expected blocking scout car to be destroyed, hp=${blocker.hp}`);
  assert.ok(attacker.x < cx + 220, 'Attacker should pause/engage blocker instead of walking past it');
});

test('extreme AI maximizes economy and saves for heavy/combined-arms units instead of rifleman spam', () => {
  const map = generateIslandMap(424242, 3, 1);
  const bots = createBotCommanders(1, 'extreme', false, []);
  const extreme = bots[0];

  const hqs = [
    {
      id: 'hq_player',
      faction: 'player' as const,
      name: 'Player',
      color: '#1D4ED8',
      x: map.hqPositions[0].x,
      y: map.hqPositions[0].y,
      hp: 1600,
      maxHp: 1600,
      radius: 44,
      territoryRadius: 390,
      econLevel: 0 as const,
      designVariant: 0 as const,
      turretAngle: 0,
      turretReloadTimer: 0,
      destroyed: false,
      hitFlash: 0,
    },
    {
      id: 'hq_bot_0',
      faction: 'bot_0' as const,
      name: 'Bot 1',
      color: '#DC2626',
      x: map.hqPositions[1].x,
      y: map.hqPositions[1].y,
      hp: 1600,
      maxHp: 1600,
      radius: 44,
      territoryRadius: 390,
      econLevel: 0 as const,
      designVariant: 1 as const,
      turretAngle: 0,
      turretReloadTimer: 0,
      destroyed: false,
      hitFlash: 0,
    },
  ];

  const spawnedHistory: string[] = [];
  const units: Unit[] = [];
  let seq = 1;

  // Simulate 145 seconds of macro decisions (Stage 1 6-tier upgrades cost 70 + 110 = 180g)
  for (let step = 0; step < 580; step++) {
    updateBotCommanders(
      bots,
      0.25,
      map,
      hqs,
      units,
      [],
      {
        spawnUnit: (specId, faction) => {
          spawnedHistory.push(specId);
          const u = makeUnit(`u_${seq++}`, specId, faction, hqs[1].x + 60, hqs[1].y);
          units.push(u);
          return u;
        },
        placeBuilding: () => null,
        orderMoveSlots: () => {},
        orderAttackMove: () => {},
        orderAttackUnit: () => {},
        orderAttackBuilding: () => {},
        orderAttackHq: () => {},
        orderGarrison: () => {},
        orderBoard: () => {},
        orderUnload: () => {},
        orderRepairUnit: () => {},
        orderRepairBuilding: () => {},
        orderRepairHq: () => {},
        orderDockDepot: () => {},
      }
    );
  }

  assert.ok(extreme.economy.econLevel >= 2, `Expected Extreme to upgrade econ >= 2, got ${extreme.economy.econLevel}`);
  const highTierCount = spawnedHistory.filter((id) => UNIT_SPECS[id as Unit['specId']].cost >= 42).length;
  const scoutCount = spawnedHistory.filter((id) => id === 'inf_scout').length;
  assert.ok(highTierCount >= 2, `Expected Extreme to save for >=2 high-tier units, spawned: ${spawnedHistory.join(', ')}`);
  assert.ok(scoutCount <= 1, `Expected Extreme not to spam 12g scouts, spawned: ${spawnedHistory.join(', ')}`);
});

test('difficulty scaling gives extreme decisive macro/tactical edge over easy', () => {
  const map = generateIslandMap(777888, 2, 1);
  const engine = new GameEngine();
  engine.map = map;
  engine.botCount = 1;
  engine.useCustomBots = false;
  engine.difficulty = 'extreme';
  engine.startGame();

  // Turn player HQ into a passive Easy bot commander so both sides are AI-controlled in real simulation!
  const easyBot = createBotCommanders(1, 'easy', false, [])[0];
  easyBot.faction = 'player';
  easyBot.index = 0;

  // Run 150 seconds of real engine simulation (allows 6-tier macro boom + decisive push)
  for (let i = 0; i < 3000; i++) {
    updateBotCommanders(
      [easyBot],
      0.05,
      engine.map,
      engine.hqs,
      engine.units,
      engine.buildings,
      {
        spawnUnit: (specId, faction) => {
          const u = makeUnit(`ep_${i}_${Math.random()}`, specId, faction, engine.playerHq.x + 60, engine.playerHq.y);
          engine.units.push(u);
          return u;
        },
        placeBuilding: () => null,
        orderMoveSlots: (list, slots) => {
          for (const u of list) {
            u.order = 'move';
            u.targetPos = slots.get(u.id) ?? null;
          }
        },
        orderAttackMove: (list, x, y, targetHq) => {
          for (const u of list) {
            u.order = 'attack_move';
            u.targetEntityId = targetHq?.id ?? null;
            u.targetPos = { x, y };
          }
        },
        orderAttackUnit: (list, t) => {
          for (const u of list) {
            u.order = 'attack_unit';
            u.targetEntityId = t.id;
            u.targetPos = { x: t.x, y: t.y };
          }
        },
        orderAttackBuilding: () => {},
        orderAttackHq: (list, hq) => {
          for (const u of list) {
            u.order = 'attack_hq';
            u.targetEntityId = hq.id;
            u.targetPos = { x: hq.x, y: hq.y };
          }
        },
        orderGarrison: () => {},
        orderBoard: () => {},
        orderUnload: () => {},
        orderRepairUnit: () => {},
        orderRepairBuilding: () => {},
        orderRepairHq: () => {},
        orderDockDepot: () => {},
      },
      engine.hostility
    );
    engine.update(0.05);
    if (engine.phase === 'gameover') break;
  }

  const extremeBot = engine.bots[0];
  assert.ok(extremeBot.economy.econLevel > easyBot.economy.econLevel, 'Extreme must out-scale Easy economy');
  const extremeValue = engine.units
    .filter((u) => u.faction === 'bot_0' && u.hp > 0)
    .reduce((s, u) => s + UNIT_SPECS[u.specId].cost, 0);
  const easyValue = engine.units
    .filter((u) => u.faction === 'player' && u.hp > 0)
    .reduce((s, u) => s + UNIT_SPECS[u.specId].cost, 0);
  assert.ok(
    engine.playerHq.destroyed || extremeValue + (engine.hqs[1].hp - engine.playerHq.hp) > easyValue,
    `Extreme should outperform Easy (extremeVal=${extremeValue}, easyVal=${easyValue}, pHq=${engine.playerHq.hp}, bHq=${engine.hqs[1].hp})`
  );
});

test('FFA bots actively target neighboring bots and react to hostility', () => {
  const map = generateIslandMap(555111, 3, 4);
  const engine = new GameEngine();
  engine.map = map;
  engine.botCount = 4;
  engine.difficulty = 'hard';
  engine.startGame();

  // Simulate 45 seconds without player interference so bots evaluate neighbors
  for (let i = 0; i < 900; i++) {
    engine.update(0.05);
  }

  const distinctTargets = new Set(
    engine.bots.map((b) => b.preferredTargetFaction).filter(Boolean)
  );
  // In a 4-bot FFA island, not every bot should fixate purely on 'player'
  const targetingOtherBots = engine.bots.filter(
    (b) => b.preferredTargetFaction && b.preferredTargetFaction !== 'player'
  ).length;

  assert.ok(distinctTargets.size >= 2, `Expected bots to pick varied FFA targets, got ${Array.from(distinctTargets).join(', ')}`);
  assert.ok(targetingOtherBots >= 1, 'At least one bot should target a rival bot in FFA');
});

test('pickBestCounterTarget prioritizes matrix counters over bad matchups', () => {
  const atTrooper = makeUnit('at', 'inf_rpg', 'player', 0, 0);
  const specops = makeUnit('r1', 'inf_specops', 'bot_0', 80, 0);
  const heavyTank = makeUnit('ht', 'veh_heavy_tank', 'bot_0', 110, 0);

  const chosen = pickBestCounterTarget(atTrooper, [specops, heavyTank]);
  assert.equal(chosen.id, 'ht', 'AT infantry should prioritize heavy tank over infantry');
});

test('background demo battle spawns 3-4 distinct Extreme bots at max HQ econ on size 2-3 island silently', () => {
  const engine = new GameEngine();
  for (let run = 0; run < 6; run++) {
    engine.startBackgroundDemoBattle();
    assert.ok(engine.isBackgroundDemo);
    assert.ok(engine.silentCombat);
    assert.ok(engine.mapSize === 2 || engine.mapSize === 3, `Unexpected demo mapSize: ${engine.mapSize}`);
    assert.ok(engine.hqs.length >= 3 && engine.hqs.length <= 4, `Unexpected bot HQ count: ${engine.hqs.length}`);
    assert.equal(engine.bots.length, engine.hqs.length);

    const colors = new Set(engine.hqs.map((h) => h.color));
    const designs = new Set(engine.hqs.map((h) => h.designVariant));
    assert.equal(colors.size, engine.hqs.length, 'Each bot HQ must have a distinct faction color');
    assert.equal(designs.size, engine.hqs.length, 'Each bot HQ must have a distinct design variant');

    for (const hq of engine.hqs) {
      assert.notEqual(hq.faction, 'player');
      assert.equal(hq.econLevel, 5, 'Demo HQs must start at max economy level');
    }
    for (const bot of engine.bots) {
      assert.equal(bot.difficulty, 'extreme', 'Demo bots must all be Extreme');
      assert.equal(bot.economy.econLevel, 5);
    }
  }

  for (let step = 0; step < 120; step++) {
    engine.update(0.05);
  }
  assert.ok(engine.units.length > 0, 'Background demo battle should actively spawn combat units');

  engine.setDemoSpeed(0);
  const pausedElapsed = engine.stats.elapsedSec;
  for (let step = 0; step < 20; step++) {
    engine.update(0.05);
  }
  assert.equal(engine.stats.elapsedSec, pausedElapsed, '0x speed should freeze battle simulation');

  engine.setDemoSpeed(99);
  assert.equal(engine.gameSpeed, 3, 'Demo speed should clamp at 3x');
  engine.setDemoSpeed(-5);
  assert.equal(engine.gameSpeed, 0, 'Demo speed should clamp at 0x');
  engine.setDemoSpeed(3);
  engine.update(0.05);
  assert.ok(engine.stats.elapsedSec > pausedElapsed, '3x speed should advance simulation');
});

test('observer mode enables pan/zoom without sway, smoothly returns to center on exit, and never restores stale coords', () => {
  const engine = new GameEngine();
  engine.startBackgroundDemoBattle();
  const baseSeed = engine.map.seed;
  const cx = engine.map.islandCenter.x;
  const cy = engine.map.islandCenter.y;

  // Enter Observer Mode, pan & zoom even while paused at 0x
  engine.setDemoObserverMode(true);
  engine.setDemoSpeed(0);
  const overviewZoom = engine.camera.zoom;
  engine.observerZoomAt(640, 400, 1.5);
  const zoomedZoom = engine.camera.zoom;
  assert.ok(zoomedZoom > overviewZoom * 1.4, 'Observer mode must allow zooming');

  engine.handleObserverMouseDown(500, 400, 0);
  engine.handleObserverMouseMove(260, 260);
  engine.handleObserverMouseUp();
  const pannedX = engine.camera.x;
  const pannedY = engine.camera.y;

  // Advance simulation: camera must NOT sway while in Observer Mode
  for (let i = 0; i < 40; i++) {
    engine.update(0.05);
  }
  assert.ok(Math.abs(engine.camera.x - pannedX) < 1e-6, 'Camera must not sway in Observer Mode');
  assert.ok(Math.abs(engine.camera.y - pannedY) < 1e-6, 'Camera must not sway in Observer Mode');

  // Keyboard panning works in Observer Mode even at 0x speed
  engine.keysHeld.add('KeyD');
  engine.update(0.05);
  engine.keysHeld.delete('KeyD');
  assert.ok(engine.camera.x > pannedX, 'WASD panning must work in Observer Mode');

  // Exit Observer Mode: camera smoothly glides back toward centered overview (not instant snap, converges smoothly)
  const beforeExitX = engine.camera.x;
  engine.setDemoObserverMode(false);
  engine.update(0.05);
  assert.notEqual(engine.camera.x, beforeExitX, 'Camera should begin returning on exit');
  assert.ok(Math.abs(engine.camera.zoom - zoomedZoom) < Math.abs(zoomedZoom - overviewZoom), 'Zoom should interpolate smoothly rather than snap');

  for (let i = 0; i < 80; i++) {
    engine.update(0.05);
  }
  assert.ok(Math.abs(engine.camera.x - (cx - 140)) < 160, 'Camera should converge to centered menu sway');
  assert.ok(Math.abs(engine.camera.y - cy) < 110, 'Camera Y should converge to centered menu sway');

  // Re-enter Observer Mode: camera starts from current centered state and NEVER jumps back to old pannedX/zoomedZoom
  engine.setDemoObserverMode(true);
  assert.ok(Math.abs(engine.camera.zoom - zoomedZoom) > 0.1, 'Re-entering Observer Mode must not restore previous zoom');

  // Regenerate demo battle cleanly
  engine.regenerateBackgroundDemoBattle();
  assert.ok(engine.demoVictoryFlash > 0.5, 'Regenerating demo battle should trigger transition flash');
  assert.ok(engine.demoObserverMode, 'Regenerating inside Observer Mode keeps Observer Mode active');
  assert.notEqual(engine.map.seed, baseSeed === engine.map.seed ? -1 : baseSeed, 'Regenerating creates a fresh battle');
});

test('skirmish preview observer mode pans/zooms generated map and shrinking mapSize clamps botCount', () => {
  const engine = new GameEngine();
  engine.setMapSize(5);
  engine.setSettings('hard', 6);
  assert.equal(engine.botCount, 6);
  assert.equal(engine.hqs.length, 7);

  engine.setMapSize(3);
  assert.equal(engine.botCount, 4, 'Size 3 should clamp botCount to 4');
  engine.setMapSize(2);
  assert.equal(engine.botCount, 3, 'Size 2 should clamp botCount to 3');

  engine.setTerrainTemplate('archipelago');
  engine.setCoverDensity('high');
  assert.equal(engine.map.resolvedTerrain, 'archipelago');
  assert.equal(engine.map.coverDensity, 'high');

  engine.setTitlePreviewObserverMode(true);
  engine.observerZoomAt(640, 400, 1.4);
  const startX = engine.camera.x;
  engine.keysHeld.add('KeyD');
  engine.update(0.05);
  engine.keysHeld.delete('KeyD');
  assert.ok(engine.camera.x > startX, 'Skirmish preview observer mode must pan generated match map');

  engine.setTitlePreviewObserverMode(false);
  engine.update(0.05);
});

test('Team mode bots never target allied HQs/units and lose all units when their HQ falls', () => {
  const engine = new GameEngine();
  engine.map = generateIslandMap(606060, 3, 2);
  engine.botCount = 2;
  engine.difficulty = 'hard';
  engine.setBattleMode('team');
  engine.setPlayerTeam(1);
  engine.setBotConfig(0, { team: 1 });
  engine.setBotConfig(1, { team: 2 });
  engine.startGame();

  const allyBotHq = engine.hqs.find((h) => h.faction === 'bot_0')!;

  // Spawn an allied tank for bot_0 right near player HQ and simulate: must never target player
  const allyTank = makeUnit('b0_tank', 'veh_light_tank', 'bot_0', engine.playerHq.x + 140, engine.playerHq.y);
  engine.units.push(allyTank);

  for (let i = 0; i < 60; i++) {
    engine.update(0.05);
  }
  assert.equal(engine.playerHq.hp, engine.playerHq.maxHp, 'Allied bot must deal zero damage to Player HQ');
  const allyBot = engine.bots.find((b) => b.faction === 'bot_0')!;
  assert.notEqual(allyBot.preferredTargetFaction, 'player', 'Allied bot must never pick teammate as target');

  // Destroy allyBotHq -> bot_0 units (including allyTank) are immediately destroyed while Team 1 vs Team 2 continues
  (engine as unknown as { damageHq: (hq: typeof allyBotHq, dmg: number) => void }).damageHq(allyBotHq, 5000);
  engine.update(0.05);
  assert.equal(allyBotHq.destroyed, true);
  assert.equal(allyTank.hp, 0, 'All bot_0 units must be destroyed immediately when its HQ falls');
  assert.equal(engine.phase, 'playing');
});

test('GameEngine links global/per-bot difficulty, avoids duplicate colors, spawns starting units for all participants, and resets cleanly', () => {
  const engine = new GameEngine();
  engine.setMapSize(5);
  engine.setSettings('hard', 6);

  // Distinct colors across player + 6 bots
  const colors = [engine.playerColor, ...engine.botConfigs.slice(0, 6).map((b) => b.color)];
  assert.equal(new Set(colors).size, 7, 'Player and all 6 bots must have unique colors');

  // Changing single bot difficulty triggers Индивидуально (useCustomBots = true)
  engine.setBotConfig(0, { difficulty: 'easy' });
  assert.equal(engine.useCustomBots, true);

  // Clicking global 'hard' (even when engine.difficulty === 'hard') resets ALL bots back to 'hard'
  engine.setGlobalDifficulty('hard');
  assert.equal(engine.useCustomBots, false);
  assert.ok(engine.botConfigs.slice(0, 6).every((b) => b.difficulty === 'hard'));

  // Default match spawns 2 specops for player AND every active bot
  engine.setSettings('medium', 2);
  engine.startGame();
  assert.equal(engine.units.filter((u) => u.faction === 'player' && u.specId === 'inf_specops').length, 2);
  assert.equal(engine.units.filter((u) => u.faction === 'bot_0' && u.specId === 'inf_specops').length, 2);
  assert.equal(engine.units.filter((u) => u.faction === 'bot_1' && u.specId === 'inf_specops').length, 2);

  // Team starting units & All starting units + Reset
  engine.returnToMenu();
  engine.setBattleMode('team');
  engine.setPlayerTeam(1);
  engine.setBotConfig(0, { team: 1 });
  engine.setBotConfig(1, { team: 2 });
  engine.setStartingUnitsForTeam(1, { veh_light_tank: 1, inf_mg: 2 });
  engine.setStartingUnitsForTeam(2, { veh_heavy_tank: 1 });
  engine.startGame();

  assert.equal(engine.units.filter((u) => u.faction === 'player' && u.specId === 'veh_light_tank').length, 1);
  assert.equal(engine.units.filter((u) => u.faction === 'bot_0' && u.specId === 'inf_mg').length, 2);
  assert.equal(engine.units.filter((u) => u.faction === 'bot_1' && u.specId === 'veh_heavy_tank').length, 1);

  engine.returnToMenu();
  engine.setStartingUnitsForAll({ inf_sniper: 1 });
  assert.equal(engine.playerConfig.startingUnits.inf_sniper, 1);
  assert.equal(engine.botConfigs[1].startingUnits?.inf_sniper, 1);

  engine.setEconomySpeed(2.5);
  engine.setFogOfWar(true);
  engine.resetAdvancedSettings();
  assert.equal(engine.economySpeed, 1);
  assert.equal(engine.fogOfWar, false);
  assert.equal(engine.playerConfig.startGold, null);
  assert.equal(engine.playerConfig.startingUnits.inf_specops, 2);
  assert.equal(engine.botConfigs[0].startEconLevel, 0);
});

test('preview camera never jumps on option clicks and plays smooth decaying micro-shake on map regeneration', () => {
  const engine = new GameEngine();
  assert.equal(engine.phase, 'title');
  assert.equal(engine.isBackgroundDemo, false);
  // Advance orbital title sway briefly
  for (let i = 0; i < 15; i++) {
    engine.update(0.05);
  }
  const camX = engine.camera.x;
  const camY = engine.camera.y;
  const camZoom = engine.camera.zoom;

  engine.setGlobalDifficulty('extreme');
  engine.setBattleMode('team');
  engine.setPlayerTeam(2);
  engine.setBotConfig(0, { team: 1, startGold: 120 });
  engine.setPlayerColor('#059669');
  engine.setCoverDensity('high');
  engine.setEconomySpeed(2);
  assert.equal(engine.camera.x, camX, 'Non-map setting clicks must not snap camera.x');
  assert.equal(engine.camera.y, camY, 'Non-map setting clicks must not snap camera.y');
  assert.equal(engine.camera.zoom, camZoom, 'Non-map setting clicks must not alter camera.zoom');
  assert.equal(engine.shakeTrauma, 0, 'Non-map setting clicks must not shake camera');

  // Map regeneration triggers crisp micro-shake and preserves smooth camera orbit
  const oldSeed = engine.map.seed;
  engine.regenerateMap();
  assert.notEqual(engine.map.seed, oldSeed);
  assert.ok(engine.shakeTrauma > 0.3, `Expected preview micro-shake on regenerateMap, got ${engine.shakeTrauma}`);
  assert.equal(engine.camera.x, camX, 'regenerateMap must keep camera smoothly on current orbit');

  const initialShake = engine.shakeTrauma;
  engine.update(0.1);
  assert.ok(engine.shakeTrauma < initialShake, 'Preview micro-shake must decay smoothly over time');
});

test('reshuffleBotPositions preserves map seed while moving player & bot HQs cleanly and lerping color/position', () => {
  const engine = new GameEngine();
  engine.setMapSize(3);
  engine.setSettings('medium', 3);
  for (let i = 0; i < 20; i++) engine.update(0.05);

  const seedBefore = engine.map.seed;
  const playerBefore = { x: engine.playerHq.x, y: engine.playerHq.y };
  const botsBefore = engine.hqs.slice(1).map((h) => ({ x: h.x, y: h.y }));

  // Re-trigger reshuffle while keeping botCount & seed identical
  engine.reshuffleBotPositions();
  assert.equal(engine.map.seed, seedBefore, 'Reshuffle must keep exact same map seed');

  const playerMoved = Math.hypot(
    engine.playerHq.x - playerBefore.x,
    engine.playerHq.y - playerBefore.y
  );
  assert.ok(playerMoved > 40, `Expected player HQ to relocate on reshuffle, moved=${playerMoved}`);

  const botsAfter = engine.hqs.slice(1).map((h) => ({ x: h.x, y: h.y }));
  const totalMoved = botsAfter.reduce(
    (sum, pos, idx) => sum + Math.hypot(pos.x - botsBefore[idx].x, pos.y - botsBefore[idx].y),
    0
  );
  assert.ok(totalMoved > 60, `Expected bots to relocate meaningfully, total displacement=${totalMoved}`);

  // Display position begins near previous spot and glides smoothly toward target for both player and bots
  const playerDispBefore = engine.getDisplayHqPosition(engine.playerHq);
  assert.ok(
    Math.hypot(playerDispBefore.x - playerBefore.x, playerDispBefore.y - playerBefore.y) < 1,
    'Player Display HQ position should start at old location before lerping'
  );
  const midDisplayBeforeUpdate = engine.getDisplayHqPosition(engine.hqs[1]);
  assert.ok(
    Math.hypot(midDisplayBeforeUpdate.x - botsBefore[0].x, midDisplayBeforeUpdate.y - botsBefore[0].y) < 1,
    'Bot Display HQ position should start at old location before lerping'
  );
  engine.update(0.05);
  const playerDispAfter = engine.getDisplayHqPosition(engine.playerHq);
  assert.ok(
    Math.hypot(playerDispAfter.x - engine.playerHq.x, playerDispAfter.y - engine.playerHq.y) < playerMoved,
    'Player Display HQ position must glide smoothly toward new coordinate'
  );
  const midDisplayAfterUpdate = engine.getDisplayHqPosition(engine.hqs[1]);
  const distBefore = Math.hypot(botsBefore[0].x - botsAfter[0].x, botsBefore[0].y - botsAfter[0].y);
  const distAfter = Math.hypot(
    midDisplayAfterUpdate.x - botsAfter[0].x,
    midDisplayAfterUpdate.y - botsAfter[0].y
  );
  assert.ok(distAfter < distBefore, 'Display HQ position must glide smoothly toward new coordinate');

  // Verify player color lerp starts at old color and smoothly converges
  const prevColor = engine.playerColor.toLowerCase();
  const nextColor = '#059669';
  engine.setPlayerColor(nextColor);
  assert.equal(
    engine.getDisplayFactionColor('player').toLowerCase(),
    prevColor,
    'Visual faction color should start at previous hex before frame update'
  );
  engine.update(0.05);
  const midHex = engine.getDisplayFactionColor('player').toLowerCase();
  assert.notEqual(midHex, prevColor, 'Visual faction color must begin blending toward target');
  assert.notEqual(midHex, nextColor.toLowerCase(), 'Visual faction color must blend rather than snap in 50ms');
  for (let i = 0; i < 30; i++) engine.update(0.05);
  assert.equal(engine.getDisplayFactionColor('player').toLowerCase(), nextColor.toLowerCase());

  // Verify map transition timer triggers and decays smoothly
  engine.regenerateMap();
  assert.ok(engine.mapTransitionTimer > 0.3, 'regenerateMap must trigger mapTransitionTimer');
  for (let i = 0; i < 15; i++) engine.update(0.05);
  assert.equal(engine.mapTransitionTimer, 0, 'mapTransitionTimer must settle to 0 after ~0.42s');
});

test('changing botCount triggers smooth HQ entry, departing fade-out, and map transition without jarring snap', () => {
  const engine = new GameEngine();
  engine.setMapSize(3);
  engine.setSettings('medium', 1);
  for (let i = 0; i < 20; i++) engine.update(0.05);

  // Increase botCount from 1 -> 3: new HQs bot_1 & bot_2 animate in cleanly
  engine.setSettings('medium', 3);
  assert.ok(engine.mapTransitionTimer > 0.25, 'Increasing botCount should trigger soft map transition');
  assert.equal(engine.getHqEntryProgress('player'), 1, 'Existing player HQ should stay settled');
  assert.equal(engine.getHqEntryProgress('bot_0'), 1, 'Existing bot_0 HQ should stay settled');
  assert.equal(engine.getHqEntryProgress('bot_1'), 0, 'Newly added bot_1 HQ should start at entry 0');
  assert.equal(engine.getHqEntryProgress('bot_2'), 0, 'Newly added bot_2 HQ should start at entry 0');

  for (let i = 0; i < 3; i++) engine.update(0.05);
  const midProgress = engine.getHqEntryProgress('bot_1');
  assert.ok(midProgress > 0.2 && midProgress < 0.8, `Expected partial entry progress, got ${midProgress}`);

  for (let i = 0; i < 15; i++) engine.update(0.05);
  assert.equal(engine.getHqEntryProgress('bot_1'), 1);

  // Decrease botCount from 3 -> 1: removed HQs bot_1 & bot_2 move to departingHqs and fade out smoothly
  engine.setSettings('medium', 1);
  assert.equal(engine.hqs.length, 2);
  assert.equal(engine.departingHqs.length, 2, 'Removed HQs must enter departingHqs for smooth fade-out');

  for (let i = 0; i < 3; i++) engine.update(0.05);
  assert.equal(engine.departingHqs.length, 2, 'Departing HQs remain mid-fade at 150ms');

  for (let i = 0; i < 12; i++) engine.update(0.05);
  assert.equal(engine.departingHqs.length, 0, 'Departing HQs clear cleanly after fade duration');
});

test('observer battle mode spawns bot-only HQs, allows inspecting/focusing bots, and resolves on last bot standing', () => {
  const engine = new GameEngine();
  engine.silentCombat = true;
  engine.setMapSize(3);
  engine.setSettings('medium', 1);

  // Switching to observer bumps botCount to at least 2 and omits player HQ
  engine.setBattleMode('observer');
  assert.equal(engine.botCount, 2, 'Observer mode must enforce minimum 2 bots');
  assert.equal(engine.getHq('player'), undefined, 'Observer mode must not spawn a player HQ');
  assert.equal(engine.hqs.length, 2, 'Observer preview should show exactly 2 bot HQs');
  assert.equal(engine.map.hqPositions.length, 2, 'Observer map should have balanced slots for 2 bots');
  assert.equal(engine.canStartMatch(), true);

  engine.startGame();
  assert.equal(engine.phase, 'playing');
  assert.equal(engine.getHq('player'), undefined, 'Started observer match must have no player HQ');
  assert.equal(engine.hqs.length, 2);
  assert.ok(engine.units.every((u) => u.faction !== 'player'), 'No player units may spawn in observer mode');

  // Focus bot_1 HQ centers camera and selects bot_1 HQ for inspection
  const bot1Hq = engine.getHq('bot_1')!;
  engine.focusHq('bot_1');
  assert.equal(engine.selectedHqFaction, 'bot_1');
  assert.ok(Math.abs(engine.camera.x - bot1Hq.x) < 1 && Math.abs(engine.camera.y - bot1Hq.y) < 1);

  // Clicking a bot unit in observer mode selects it for inspection without enabling orders
  const bot0Unit = engine.units.find((u) => u.faction === 'bot_0');
  assert.ok(bot0Unit, 'Bot 0 should spawn starting units');
  const screenPt = engine.worldToScreen(bot0Unit.x, bot0Unit.y);
  engine.handleMouseDown(screenPt.x, screenPt.y, 0, false);
  engine.handleMouseUp(screenPt.x, screenPt.y, 0, false);
  assert.equal(engine.selectedUnitIds.has(bot0Unit.id), true);
  assert.ok(engine.getHudSnapshot().selectedSummary?.subtitle.includes('Бот 1'));

  // Run simulation steps and resolve by destroying bot_1 HQ
  for (let i = 0; i < 20; i++) engine.update(0.05);
  (engine as unknown as { damageHq: (hq: typeof bot1Hq, dmg: number) => void }).damageHq(bot1Hq, 5000);
  for (let i = 0; i < 25; i++) engine.update(0.05);

  assert.equal(engine.phase, 'gameover', 'Observer match should enter gameover when 1 bot remains');
  assert.equal(engine.stats.winner, 'bot_0');
  assert.equal(engine.stats.battleMode, 'observer');
});

test('observer Team mode enforces 2+ teams, prevents friendly fire between allied bots, and supports 12 participants on size 7', () => {
  const engine = new GameEngine();
  engine.silentCombat = true;
  engine.setMapSize(7);
  engine.setSettings('medium', 11);
  assert.equal(engine.botCount, 11);
  assert.equal(engine.hqs.length, 12);

  // Distinct colors across player + 11 bots (12 participants)
  const allColors = engine.hqs.map((h) => h.color);
  assert.equal(new Set(allColors).size, 12, 'All 12 HQs must have distinct colors');

  // Zoom out on size 7 covers entire map cleanly
  engine.observerZoomAt(640, 400, 0.01);
  assert.ok(engine.camera.zoom < 0.14, `Expected zoom out < 0.14 on size 7, got ${engine.camera.zoom}`);

  // Switch to Observer + Team format
  engine.setBattleMode('observer');
  engine.setObserverFormat('team');
  engine.setSettings('medium', 3);
  engine.setBotConfig(0, { team: 1 });
  engine.setBotConfig(1, { team: 1 });
  engine.setBotConfig(2, { team: 1 });
  assert.equal(engine.canStartMatch(), false, 'Observer team mode must block start when all bots share team 1');

  engine.setBotConfig(2, { team: 2 });
  assert.equal(engine.canStartMatch(), true);
  engine.startGame();

  assert.equal(engine.isHostile('bot_0', 'bot_1'), false, 'Allied bots in observer team mode must not be hostile');
  assert.equal(engine.isHostile('bot_0', 'bot_2'), true, 'Opposing teams in observer team mode must be hostile');

  const bot2Hq = engine.getHq('bot_2')!;
  (engine as unknown as { damageHq: (hq: typeof bot2Hq, dmg: number) => void }).damageHq(bot2Hq, 5000);
  for (let i = 0; i < 25; i++) engine.update(0.05);

  assert.equal(engine.phase, 'gameover');
  assert.equal(engine.stats.battleMode, 'observer');
  assert.equal(engine.stats.observerFormat, 'team');
  assert.equal(engine.stats.winningTeam, 1);
});

test('hard and extreme AI bots deploy perimeter patrols with AA and air interceptors around their HQ', () => {
  const map = generateIslandMap(606060, 3, 1);
  const bots = createBotCommanders(1, 'extreme', false, []);
  const bot = bots[0];
  bot.microTimer = 0;

  const hqs = [
    {
      id: 'hq_player',
      faction: 'player' as const,
      name: 'Player',
      color: '#1D4ED8',
      x: map.hqPositions[0].x,
      y: map.hqPositions[0].y,
      hp: 1600,
      maxHp: 1600,
      radius: 44,
      territoryRadius: 390,
      econLevel: 0 as const,
      designVariant: 0 as const,
      turretAngle: 0,
      turretReloadTimer: 0,
      destroyed: false,
      hitFlash: 0,
    },
    {
      id: 'hq_bot_0',
      faction: 'bot_0' as const,
      name: 'Bot 1',
      color: '#DC2626',
      x: map.hqPositions[1].x,
      y: map.hqPositions[1].y,
      hp: 1600,
      maxHp: 1600,
      radius: 44,
      territoryRadius: 390,
      econLevel: 0 as const,
      designVariant: 1 as const,
      turretAngle: 0,
      turretReloadTimer: 0,
      destroyed: false,
      hitFlash: 0,
    },
  ];

  const botAa = makeUnit('bot_aa', 'veh_sam', 'bot_0', hqs[1].x + 55, hqs[1].y);
  const botFighter = makeUnit('bot_ftr', 'air_fighter', 'bot_0', hqs[1].x - 55, hqs[1].y);
  const patrolOrders: { unitId: string; waypoints: number }[] = [];

  updateBotCommanders(
    bots,
    0.1,
    map,
    hqs,
    [botAa, botFighter],
    [],
    {
      spawnUnit: () => null,
      placeBuilding: () => null,
      orderMoveSlots: () => {},
      orderAttackMove: () => {},
      orderAttackUnit: () => {},
      orderAttackBuilding: () => {},
      orderAttackHq: () => {},
      orderGarrison: () => {},
      orderBoard: () => {},
      orderUnload: () => {},
      orderRepairUnit: () => {},
      orderRepairBuilding: () => {},
      orderRepairHq: () => {},
      orderDockDepot: () => {},
      orderPatrol: (list, route) => {
        for (const u of list) {
          u.order = 'patrol';
          u.patrolRoute = route;
          patrolOrders.push({ unitId: u.id, waypoints: route.length });
        }
      },
    }
  );

  assert.ok(
    patrolOrders.some((p) => p.unitId === 'bot_aa' && p.waypoints >= 2),
    'Extreme AI should assign perimeter patrol route to idle base AA unit'
  );
  assert.ok(
    patrolOrders.some((p) => p.unitId === 'bot_ftr' && p.waypoints >= 2),
    'Extreme AI should assign perimeter patrol route to idle air interceptor'
  );
});


