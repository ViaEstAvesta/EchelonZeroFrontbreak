import test from 'node:test';
import assert from 'node:assert/strict';
import { UNIT_SPECS } from './catalog';
import { GameEngine } from './engine';
import { classifyContextPingAt } from './teamComms';
import { Headquarter, Unit } from './types';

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

function setupTeamEngine(botTeams: (1 | 2)[] = [1, 2, 2]): GameEngine {
  const engine = new GameEngine();
  engine.silentCombat = true;
  engine.setSettings('medium', botTeams.length);
  engine.setBattleMode('team');
  engine.setPlayerTeam(1);
  botTeams.forEach((t, idx) => {
    engine.setBotConfig(idx, { team: t });
  });
  engine.startGame();
  engine.units = [];
  engine.buildings = [];
  engine.projectiles = [];
  engine.notices = [];
  return engine;
}

test('classifyContextPingAt resolves attack, defend, and rally contextually', () => {
  const hqs: Headquarter[] = [
    {
      id: 'hq_p',
      faction: 'player',
      name: 'Штаб Игрока',
      color: '#1D4ED8',
      x: 300,
      y: 300,
      hp: 3000,
      maxHp: 3000,
      radius: 38,
      territoryRadius: 240,
      econLevel: 0,
      turretAngle: 0,
      turretReloadTimer: 0,
      hitFlash: 0,
      destroyed: false,
      designVariant: 0,
    },
    {
      id: 'hq_e',
      faction: 'bot_1',
      name: 'Враг',
      color: '#DC2626',
      x: 1100,
      y: 600,
      hp: 3000,
      maxHp: 3000,
      radius: 38,
      territoryRadius: 240,
      econLevel: 0,
      turretAngle: 0,
      turretReloadTimer: 0,
      hitFlash: 0,
      destroyed: false,
      designVariant: 0,
    },
  ];
  const allyUnit = makeUnit('u_ally', 'veh_light_tank', 'bot_0', 500, 320);
  const enemyUnit = makeUnit('u_enemy', 'veh_heavy_tank', 'bot_1', 900, 500);
  const isHostile = (a: Unit['faction'], b: Unit['faction']) =>
    (a === 'player' || a === 'bot_0') !== (b === 'player' || b === 'bot_0');

  const onEnemyUnit = classifyContextPingAt(905, 504, hqs, [], [allyUnit, enemyUnit], isHostile);
  assert.equal(onEnemyUnit.kind, 'attack');
  assert.equal(onEnemyUnit.targetEntityId, 'u_enemy');
  assert.equal(onEnemyUnit.targetKind, 'unit');

  const onEnemyHq = classifyContextPingAt(1108, 605, hqs, [], [allyUnit, enemyUnit], isHostile);
  assert.equal(onEnemyHq.kind, 'attack');
  assert.equal(onEnemyHq.targetEntityId, 'hq_e');
  assert.equal(onEnemyHq.targetKind, 'hq');

  const onAllyUnit = classifyContextPingAt(505, 320, hqs, [], [allyUnit, enemyUnit], isHostile);
  assert.equal(onAllyUnit.kind, 'defend');
  assert.equal(onAllyUnit.targetEntityId, 'u_ally');

  const onPlayerHq = classifyContextPingAt(304, 295, hqs, [], [allyUnit, enemyUnit], isHostile);
  assert.equal(onPlayerHq.kind, 'defend');
  assert.equal(onPlayerHq.targetEntityId, 'hq_p');

  const onFreeGround = classifyContextPingAt(700, 440, hqs, [], [allyUnit, enemyUnit], isHostile);
  assert.equal(onFreeGround.kind, 'rally');
  assert.equal(onFreeGround.targetEntityId, null);
});

test('tactical pings are available only in team mode with at least one living allied bot', () => {
  const teamEng = setupTeamEngine([1, 2]);
  assert.equal(teamEng.getHudSnapshot().canPingAllies, true);

  // Destroy allied HQ -> ping availability turns false immediately
  const allyHq = teamEng.hqs.find((h) => h.faction === 'bot_0')!;
  allyHq.destroyed = true;
  allyHq.hp = 0;
  assert.equal(teamEng.getHudSnapshot().canPingAllies, false);

  // FFA mode -> false
  const ffaEng = new GameEngine();
  ffaEng.silentCombat = true;
  ffaEng.setBattleMode('ffa');
  ffaEng.setSettings('medium', 2);
  ffaEng.startGame();
  assert.equal(ffaEng.getHudSnapshot().canPingAllies, false);

  // Observer mode -> false
  const obsEng = new GameEngine();
  obsEng.silentCombat = true;
  obsEng.setBattleMode('observer');
  obsEng.setObserverFormat('team');
  obsEng.setSettings('medium', 2);
  obsEng.startGame();
  assert.equal(obsEng.getHudSnapshot().canPingAllies, false);
});

test('attack ping dispatches allied strike units, boosts target priority, and emits faction radio; besieged ally refuses', () => {
  const eng = setupTeamEngine([1, 1, 2]);
  const ally0Hq = eng.hqs.find((h) => h.faction === 'bot_0')!;
  const ally1Hq = eng.hqs.find((h) => h.faction === 'bot_1')!;
  const enemyHq = eng.hqs.find((h) => h.faction === 'bot_2')!;

  // Ally 0 has 4 combat units free
  for (let i = 0; i < 4; i++) {
    eng.units.push(
      makeUnit(`a0_${i}`, 'veh_light_tank', 'bot_0', ally0Hq.x + 40 + i * 18, ally0Hq.y)
    );
  }
  // Ally 1 is under direct heavy siege near its HQ
  eng.units.push(makeUnit('a1_0', 'veh_light_tank', 'bot_1', ally1Hq.x + 25, ally1Hq.y));
  eng.units.push(makeUnit('siege_e1', 'veh_heavy_tank', 'bot_2', ally1Hq.x + 80, ally1Hq.y));
  eng.units.push(makeUnit('siege_e2', 'veh_heavy_tank', 'bot_2', ally1Hq.x + 95, ally1Hq.y));

  const ping = eng.issueTacticalPingAt(enemyHq.x, enemyHq.y);
  assert.ok(ping);
  assert.equal(ping.kind, 'attack');
  assert.equal(ping.targetFaction, 'bot_2');

  const bot0 = eng.bots.find((b) => b.faction === 'bot_0')!;
  assert.equal(bot0.preferredTargetFaction, 'bot_2');
  const a0Attacking = eng.units.filter(
    (u) => u.faction === 'bot_0' && u.order === 'attack_hq' && u.targetEntityId === enemyHq.id
  );
  // 4 units -> keeps 1 base guard, dispatches 3
  assert.equal(a0Attacking.length, 3);

  const a1Attacking = eng.units.filter((u) => u.faction === 'bot_1' && u.order === 'attack_hq');
  assert.equal(a1Attacking.length, 0, 'Besieged ally should not abandon its HQ');

  const radioNotices = eng.notices.filter((n) => Boolean(n.senderName));
  assert.ok(radioNotices.some((n) => n.senderName === ally0Hq.name && n.accentColor === ally0Hq.color));
  assert.ok(
    radioNotices.some((n) => n.senderName === ally1Hq.name && n.tone === 'warning'),
    'Besieged ally should radio warning refusal'
  );
});

test('defend ping commits partial reserve from nearby ally without stripping base or pulling across huge distance', () => {
  const eng = setupTeamEngine([1, 1, 2]);
  eng.map.width = 4200;
  eng.map.height = 3000;
  const playerHq = eng.hqs.find((h) => h.faction === 'player')!;
  const nearAllyHq = eng.hqs.find((h) => h.faction === 'bot_0')!;
  const farAllyHq = eng.hqs.find((h) => h.faction === 'bot_1')!;

  playerHq.x = 500;
  playerHq.y = 500;
  nearAllyHq.x = 1200;
  nearAllyHq.y = 600;
  farAllyHq.x = 3900;
  farAllyHq.y = 2600;

  for (let i = 0; i < 4; i++) {
    eng.units.push(
      makeUnit(`na_${i}`, 'veh_light_tank', 'bot_0', nearAllyHq.x + i * 20, nearAllyHq.y)
    );
    eng.units.push(
      makeUnit(`fa_${i}`, 'veh_light_tank', 'bot_1', farAllyHq.x - i * 20, farAllyHq.y)
    );
  }

  const ping = eng.issueTacticalPingAt(playerHq.x, playerHq.y, 'defend');
  assert.ok(ping);
  assert.equal(ping.kind, 'defend');

  const nearSent = eng.units.filter((u) => u.faction === 'bot_0' && u.order === 'attack_move');
  const nearIdle = eng.units.filter((u) => u.faction === 'bot_0' && u.order === 'idle');
  assert.equal(nearSent.length, 3);
  assert.equal(nearIdle.length, 1, 'Near ally should retain at least 1 base guard');

  const farSent = eng.units.filter((u) => u.faction === 'bot_1' && u.order !== 'idle');
  assert.equal(farSent.length, 0, 'Ally across giant map should not march needlessly');
});

test('active tactical ping tracks moving target unit and clears when target dies', () => {
  const eng = setupTeamEngine([1, 2]);
  const enemy = makeUnit('tracked_e', 'veh_heavy_tank', 'bot_1', 900, 700, {
    order: 'move',
    targetPos: { x: 1050, y: 700 },
  });
  eng.units.push(enemy);

  const ping = eng.issueTacticalPingAt(900, 700);
  assert.ok(ping);
  assert.equal(ping.targetEntityId, 'tracked_e');

  eng.update(0.05);
  assert.ok(eng.activePing);
  assert.ok(Math.abs(eng.activePing.x - enemy.x) < 1e-6);

  // Target dies
  enemy.hp = 0;
  eng.update(0.05);
  assert.equal(eng.activePing, null, 'Ping locked onto unit clears once target dies');
});

test('rally ping gathers allied combat units and AI emits cooldown-gated distress radio when HQ is under siege', () => {
  const eng = setupTeamEngine([1, 2]);
  const allyHq = eng.hqs.find((h) => h.faction === 'bot_0')!;
  const enemyHq = eng.hqs.find((h) => h.faction === 'bot_1')!;

  const rallyX = eng.map.islandCenter.x;
  const rallyY = eng.map.islandCenter.y;
  for (let i = 0; i < 3; i++) {
    eng.units.push(
      makeUnit(`rl_${i}`, 'veh_light_tank', 'bot_0', allyHq.x + i * 20, allyHq.y)
    );
  }
  const rallyPing = eng.issueTacticalPingAt(rallyX, rallyY, 'rally');
  assert.ok(rallyPing);
  assert.equal(rallyPing.kind, 'rally');
  const rallied = eng.units.filter((u) => u.faction === 'bot_0' && u.order === 'attack_move');
  assert.equal(rallied.length, 2, 'Should retain 1 home guard and send 2 units to rally point');

  // Now simulate heavy siege near ally HQ; verify distress radio triggers once and respects cooldown
  eng.notices = [];
  eng.units.push(makeUnit('siege_1', 'veh_heavy_tank', 'bot_1', allyHq.x + 70, allyHq.y));
  eng.units.push(makeUnit('siege_2', 'veh_heavy_tank', 'bot_1', allyHq.x + 95, allyHq.y));
  eng.units.push(makeUnit('siege_3', 'veh_heavy_tank', 'bot_1', allyHq.x + 120, allyHq.y));
  const allyBot = eng.bots.find((b) => b.faction === 'bot_0')!;
  allyBot.thinkTimer = 0;
  allyBot.internalTime = 10;

  const seenDistressIds = new Set<number>();
  // Advance 8 seconds (well past thinkInterval & global radio throttle, within 28s bot distress cooldown)
  for (let i = 0; i < 160; i++) {
    eng.update(0.05);
    for (const n of eng.notices) {
      if (n.senderName === allyHq.name && n.tone === 'critical') {
        seenDistressIds.add(n.id);
      }
    }
  }
  assert.equal(
    seenDistressIds.size,
    1,
    'Distress radio should fire once and stay cooldown-gated during siege'
  );
  assert.ok((allyBot.radioDistressCooldownUntil ?? 0) > allyBot.internalTime);
  assert.ok(enemyHq);
});

test('observer team mode emits and logs radio reports from all teams with senderTeam into chatHistory', () => {
  const eng = new GameEngine();
  eng.silentCombat = true;
  eng.setBattleMode('observer');
  eng.setObserverFormat('team');
  eng.setSettings('medium', 2);
  eng.setBotConfig(0, { team: 1 });
  eng.setBotConfig(1, { team: 2 });
  eng.startGame();
  eng.units = [];
  eng.buildings = [];
  eng.notices = [];
  eng.chatHistory = [];

  const hq1 = eng.hqs.find((h) => h.faction === 'bot_0')!;
  const hq2 = eng.hqs.find((h) => h.faction === 'bot_1')!;
  // Put both HQs under siege by the opposing team's units
  eng.units.push(
    makeUnit('t2_s1', 'veh_heavy_tank', 'bot_1', hq1.x + 70, hq1.y),
    makeUnit('t2_s2', 'veh_heavy_tank', 'bot_1', hq1.x + 95, hq1.y),
    makeUnit('t2_s3', 'veh_heavy_tank', 'bot_1', hq1.x + 120, hq1.y),
    makeUnit('t1_s1', 'veh_heavy_tank', 'bot_0', hq2.x + 70, hq2.y),
    makeUnit('t1_s2', 'veh_heavy_tank', 'bot_0', hq2.x + 95, hq2.y),
    makeUnit('t1_s3', 'veh_heavy_tank', 'bot_0', hq2.x + 120, hq2.y)
  );

  for (const b of eng.bots) {
    b.thinkTimer = 0;
    b.internalTime = 12;
  }

  for (let i = 0; i < 160; i++) {
    eng.update(0.05);
  }

  const snap = eng.getHudSnapshot();
  const team1Radio = snap.chatHistory.filter((c) => c.category === 'radio' && c.senderTeam === 1);
  const team2Radio = snap.chatHistory.filter((c) => c.category === 'radio' && c.senderTeam === 2);
  assert.ok(team1Radio.length >= 1, 'Expected Team 1 radio entries in Observer Team chatHistory');
  assert.ok(team2Radio.length >= 1, 'Expected Team 2 radio entries in Observer Team chatHistory');
});


