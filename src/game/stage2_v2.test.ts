import test from 'node:test';
import assert from 'node:assert/strict';
import {
  collectEwJamFields,
  canUnitBoardTransport,
  computeAircraftFlightGoal,
  evaluateAircraftFlareDefense,
  getAircraftReloadPenaltySummary,
  getEwCombatPenalty,
  isPositionEwJammed,
  scoreAirTargetForSpec,
} from './aircraftSystems';
import {
  canBuildUnderFactionLimit,
  canSiloFireAt,
  computeFactionExtractorIncome,
  countFactionBuildings,
  resolveExtractorExplosion,
  resolveNuclearBlast,
  stepPendingNukeLaunches,
  stepProStations,
  isPointBoostedByFriendlyRadar,
} from './buildingSystems';
import { BUILDING_LIST, BUILDING_SPECS, UNIT_LIST, UNIT_SPECS } from './catalog';
import { canPlaceBuilding } from './combat';
import { GameEngine } from './engine';
import { isPointOnIsland } from './mapGen';
import { collectStealthRevealSources, isUnitStealthedFromFaction } from './proxy';
import { isPointInContestedTerritory } from './territory';
import {
  Building,
  Headquarter,
  HeatFlare,
  PendingNukeLaunch,
  Projectile,
  ProxyZone,
  ScorchMark,
  Unit,
} from './types';
import {
  computeProjectileArcElevation,
  createVehicleWreck,
  pushHeatFlares,
  shouldTriggerArmorRicochet,
  stepHeatFlares,
  stepNukeFlashes,
  stepScorchMarks,
  stepVehicleWrecks,
} from './vfxSystems';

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

function makeBuilding(
  id: string,
  type: Building['type'],
  faction: Building['faction'],
  x: number,
  y: number,
  overrides: Partial<Building> = {}
): Building {
  const spec = BUILDING_SPECS[type];
  return {
    id,
    type,
    faction,
    x,
    y,
    hp: spec.maxHp,
    maxHp: spec.maxHp,
    radius: spec.radius,
    garrisonIds: [],
    reloadTimer: 0,
    turretAngle: 0,
    hitFlash: 0,
    ...overrides,
  };
}

function makeHq(
  faction: Headquarter['faction'],
  x: number,
  y: number,
  overrides: Partial<Headquarter> = {}
): Headquarter {
  return {
    id: `hq_${faction}`,
    faction,
    name: faction,
    color: faction === 'player' ? '#2563EB' : '#DC2626',
    x,
    y,
    hp: 1600,
    maxHp: 1600,
    radius: 44,
    territoryRadius: 340,
    econLevel: 4,
    designVariant: 0,
    turretAngle: 0,
    turretReloadTimer: 0,
    destroyed: false,
    hitFlash: 0,
    ...overrides,
  };
}

test('Stage 2 catalog: 12 Air units & 12 Buildings across 2 dock pages each, plus slot hotkeys on both Build pages', () => {
  const airUnits = UNIT_LIST.filter((u) => u.category === 'air');
  const airPage0 = airUnits.filter((u) => u.page === 0);
  const airPage1 = airUnits.filter((u) => u.page === 1);
  assert.equal(airUnits.length, 12);
  assert.equal(airPage0.length, 6);
  assert.equal(airPage1.length, 6);

  const bldPage0 = BUILDING_LIST.filter((b) => b.page === 0);
  const bldPage1 = BUILDING_LIST.filter((b) => b.page === 1);
  assert.equal(BUILDING_LIST.length, 12);
  assert.equal(bldPage0.length, 6);
  assert.equal(bldPage1.length, 6);

  const engine = new GameEngine();
  engine.silentCombat = true;
  engine.setPlayerConfig({ startGold: 500, startEconLevel: 5, startingUnits: {} });
  engine.startGame();
  engine.bots = [];

  assert.equal(engine.getDockTotalPages('air'), 2);
  assert.equal(engine.getDockTotalPages('build'), 2);

  engine.handleCategoryTab('build', true);
  assert.equal(engine.dockPage, 0);
  engine.handleDockSlotHotkey(5, false); // page 0 slot 5 -> extractor
  assert.equal(engine.buildMode, 'extractor');

  engine.stepDockPage(1);
  assert.equal(engine.dockPage, 1);
  engine.handleDockSlotHotkey(5, false); // page 1 slot 5 -> nuke_silo
  assert.equal(engine.buildMode, 'nuke_silo');
});

test('Stage 2 buildings: faction limits, Relay Post expansion & placement, Extractor income & volatile friendly-fire chain detonation', () => {
  // 1) Faction limits: extractor 4, missile_silo 2, nuke_silo 1
  const existing: Building[] = [
    makeBuilding('ex1', 'extractor', 'player', 100, 100),
    makeBuilding('ex2', 'extractor', 'player', 160, 100),
    makeBuilding('ex3', 'extractor', 'player', 220, 100),
    makeBuilding('ex4', 'extractor', 'player', 280, 100),
    makeBuilding('ms1', 'missile_silo', 'player', 340, 100),
    makeBuilding('ns1', 'nuke_silo', 'player', 400, 100),
  ];
  assert.equal(countFactionBuildings(existing, 'player', 'extractor'), 4);
  assert.equal(canBuildUnderFactionLimit(existing, 'player', 'extractor').ok, false);
  assert.equal(canBuildUnderFactionLimit(existing, 'player', 'missile_silo').ok, true);
  assert.equal(canBuildUnderFactionLimit(existing, 'player', 'nuke_silo').ok, false);

  // Completed extractors add +1.5/s each (underConstruction excluded)
  existing[3].underConstruction = true;
  assert.equal(computeFactionExtractorIncome(existing, 'player'), 4.5);

  // 2) Extractor explosion hurts BOTH friendly & hostile units and chain-detonates neighboring buildings
  const friendlyUnit = makeUnit('u_fr', 'inf_specops', 'player', 135, 100);
  const enemyUnit = makeUnit('u_en', 'inf_specops', 'bot_0', 145, 100);
  const farUnit = makeUnit('u_far', 'inf_specops', 'player', 340, 100);
  const fragileNeighbor = makeBuilding('b_near', 'radar_station', 'player', 145, 100, { hp: 35 });
  const hq = makeHq('player', 800, 800);

  const expRes = resolveExtractorExplosion(
    existing[0],
    [friendlyUnit, enemyUnit, farUnit],
    [existing[0], fragileNeighbor],
    [hq]
  );
  assert.equal(expRes.triggered, true);
  assert.ok(friendlyUnit.hp < UNIT_SPECS.inf_specops.maxHp, 'Extractor blast must hurt nearby friendly units');
  assert.ok(enemyUnit.hp < UNIT_SPECS.inf_specops.maxHp, 'Extractor blast must hurt nearby enemy units');
  assert.equal(farUnit.hp, UNIT_SPECS.inf_specops.maxHp, 'Units outside blast radius stay unharmed');
  assert.equal(expRes.chainDestroyedBuildings.length, 1);

  // 3) Relay Post placement away from HQ sphere and dynamic territory expansion
  const engine = new GameEngine();
  engine.silentCombat = true;
  engine.setMapSize(4);
  engine.setPlayerConfig({ startGold: 500, startEconLevel: 4, startingUnits: {} });
  engine.startGame();
  engine.bots = [];
  engine.units = [];

  const cx = engine.map.islandCenter.x;
  const cy = engine.map.islandCenter.y;
  const isLand = (x: number, y: number) => isPointOnIsland(engine.map, x, y);
  const hostile = (a: Headquarter['faction'], b: Headquarter['faction']) => engine.isHostile(a, b);

  // Mid-island point outside player HQ sphere should allow relay_post, but reject regular pillbox
  const checkPillbox = canPlaceBuilding(
    engine.map,
    engine.playerHq,
    [],
    cx,
    cy,
    BUILDING_SPECS.pillbox.radius,
    isLand,
    engine.hqs,
    hostile,
    'pillbox'
  );
  const checkRelay = canPlaceBuilding(
    engine.map,
    engine.playerHq,
    [],
    cx,
    cy,
    BUILDING_SPECS.relay_post.radius,
    isLand,
    engine.hqs,
    hostile,
    'relay_post'
  );
  if (Math.hypot(cx - engine.playerHq.x, cy - engine.playerHq.y) > engine.playerHq.territoryRadius + 20) {
    assert.equal(checkPillbox.ok, false);
    assert.equal(checkRelay.ok, true);
  }

  const relay = makeBuilding('rel_1', 'relay_post', 'player', cx, cy);
  assert.equal(isPointInContestedTerritory(cx + 120, cy, 'player', engine.hqs, [relay], hostile), true);
  relay.hp = 0;
  assert.equal(isPointInContestedTerritory(cx + 120, cy, 'player', engine.hqs, [relay], hostile), false);
});

test('Stage 2 Radar, Repair Depot, EW Jamming, and PRO Station interception work together', () => {
  const engine = new GameEngine();
  engine.silentCombat = true;
  engine.setPlayerConfig({ startGold: 500, startEconLevel: 5, startingUnits: {} });
  engine.startGame();
  engine.bots = [];
  engine.map.obstacles = [];

  const cx = engine.map.islandCenter.x;
  const cy = engine.map.islandCenter.y;

  // 1) Radar station reveals Saboteur within 425px & boosts nearby artillery reload
  const radar = makeBuilding('rad_1', 'radar_station', 'player', cx, cy);
  const artyPos = makeBuilding('art_1', 'artillery_pos', 'player', cx + 150, cy);
  const saboteur = makeUnit('sab_1', 'inf_saboteur', 'bot_0', cx + 360, cy);
  engine.buildings = [radar, artyPos];
  engine.units = [saboteur];

  const sources = collectStealthRevealSources(engine.units, engine.hqs, engine.buildings, []);
  assert.equal(
    isUnitStealthedFromFaction(saboteur, 'player', (a, b) => !engine.isHostile(a, b), sources),
    false,
    'Radar station should reveal Saboteur up to 425px'
  );
  assert.equal(
    isPointBoostedByFriendlyRadar(artyPos.x, artyPos.y, 'player', engine.buildings, (a, b) => !engine.isHostile(a, b)),
    true
  );

  // Hostile EW plane jams radar & SAM turret
  const ewPlane = makeUnit('ew_1', 'air_ew', 'bot_0', cx + 40, cy);
  const ewFields = collectEwJamFields([ewPlane]);
  assert.equal(isPositionEwJammed(radar.x, radar.y, 'player', ewFields, (a, b) => engine.isHostile(a, b)), true);
  const jammedIds = getAircraftReloadPenaltySummary(engine.buildings, ewFields, (a, b) => engine.isHostile(a, b));
  assert.equal(jammedIds.has(radar.id), true);
  assert.equal(
    isPointBoostedByFriendlyRadar(
      artyPos.x,
      artyPos.y,
      'player',
      engine.buildings,
      (a, b) => !engine.isHostile(a, b),
      jammedIds
    ),
    false,
    'EW-jammed radar must not provide reload boost'
  );
  const penalty = getEwCombatPenalty(true);
  assert.ok(penalty.rangeMult < 0.8 && penalty.reloadMult < 0.7);

  // 2) Repair depot heals both damaged infantry & vehicles
  const depot = makeBuilding('dep_1', 'repair_depot', 'player', cx - 180, cy);
  const woundedInf = makeUnit('w_inf', 'inf_specops', 'player', depot.x + 30, depot.y, { hp: 20 });
  const damagedTank = makeUnit('w_tank', 'veh_heavy_tank', 'player', depot.x - 30, depot.y, { hp: 100 });
  engine.buildings = [depot];
  engine.units = [woundedInf, damagedTank];
  for (let i = 0; i < 20; i++) engine.update(0.05);
  assert.ok(woundedInf.hp > 20, 'Repair depot should heal infantry');
  assert.ok(damagedTank.hp > 100, 'Repair depot should repair vehicles');

  // 3) PRO Station intercepts cruise missile & MLRS rockets, respects 3.2s cooldown, skips nuke
  const pro = makeBuilding('pro_1', 'pro_station', 'player', cx, cy);
  const cruise: Projectile = {
    id: 'p_cruise',
    faction: 'bot_0',
    sourceUnitId: 'silo_b',
    damage: 290,
    damageType: 'explosive',
    x: cx + 100,
    y: cy,
    startX: cx + 500,
    startY: cy,
    targetX: cx,
    targetY: cy,
    progress: 0.5,
    duration: 2.0,
    splashRadius: 112,
    arcing: true,
    ignoresCover: true,
    targetDomain: 'ground',
    targetEntityId: null,
    color: '#EF4444',
    trail: [],
    isInterceptableMissile: true,
    projectileKind: 'cruise_missile',
  };
  const mlrsRocket: Projectile = {
    ...cruise,
    id: 'p_mlrs',
    projectileKind: 'rocket',
  };
  const nukeProj: Projectile = {
    ...cruise,
    id: 'p_nuke',
    isNuke: true,
    projectileKind: 'nuke_missile',
  };

  const hit1 = stepProStations([pro], [nukeProj, cruise, mlrsRocket], 0.05, (a, b) => a !== b);
  assert.equal(hit1.length, 1);
  assert.equal(hit1[0].intercepted.id, 'p_cruise');
  assert.equal(nukeProj.intercepted, undefined, 'PRO must not intercept nuke marker');
  assert.equal(mlrsRocket.intercepted, undefined, 'PRO goes on 3.2s cooldown after 1 intercept');

  const hitDuringCd = stepProStations([pro], [mlrsRocket], 1.0, (a, b) => a !== b);
  assert.equal(hitDuringCd.length, 0);
  const hitAfterCd = stepProStations([pro], [mlrsRocket], 2.5, (a, b) => a !== b);
  assert.equal(hitAfterCd.length, 1);
});

test('Stage 2 Missile Silo & Tactical Nuke Silo: Proxy lock-on, Signaler-kill abort, and Nuclear devastation', () => {
  const engine = new GameEngine();
  engine.silentCombat = true;
  engine.setPlayerConfig({ startGold: 500, startEconLevel: 5, startingUnits: {} });
  engine.startGame();
  engine.bots = [];
  engine.units = [];

  const enemyHq = engine.getHq('bot_0')!;
  const missileSilo = makeBuilding('ms_p', 'missile_silo', 'player', engine.playerHq.x + 80, engine.playerHq.y);
  const nukeSilo = makeBuilding('ns_p', 'nuke_silo', 'player', engine.playerHq.x - 80, engine.playerHq.y);
  engine.buildings = [missileSilo, nukeSilo];

  // Nuke cannot fire outside friendly Proxy zone
  const noProxyCheck = canSiloFireAt(nukeSilo, { x: enemyHq.x, y: enemyHq.y }, [], (a, b) => a === b, 500);
  assert.equal(noProxyCheck.ok, false);

  // Missile silo CAN fire at 700px without Proxy, or anywhere with Proxy
  const directMissileCheck = canSiloFireAt(
    missileSilo,
    { x: missileSilo.x + 700, y: missileSilo.y },
    [],
    (a, b) => a === b,
    500
  );
  assert.equal(directMissileCheck.ok, true);
  assert.equal(engine.fireBuildingSilo(missileSilo, { x: missileSilo.x + 700, y: missileSilo.y }), true);
  assert.equal(engine.economy.gold, 460);
  assert.ok(engine.projectiles.some((p) => p.projectileKind === 'cruise_missile'));

  // Place AWACS Signaler + active Proxy covering enemy HQ -> Nuke lock-on starts (4.5s)
  const awacs = makeUnit('u_awacs', 'air_awacs', 'player', enemyHq.x - 120, enemyHq.y);
  const enemyTank = makeUnit('e_tank', 'veh_heavy_tank', 'bot_0', enemyHq.x + 40, enemyHq.y);
  engine.units.push(awacs, enemyTank);
  const proxy: ProxyZone = {
    id: 'pz_nuke',
    faction: 'player',
    sourceUnitId: awacs.id,
    sourceKind: 'radio',
    x: enemyHq.x,
    y: enemyHq.y,
    radius: 210,
    ttl: 12,
    maxTtl: 12,
    revealsStealth: true,
  };
  engine.proxyZones.push(proxy);

  assert.equal(engine.fireBuildingSilo(nukeSilo, { x: enemyHq.x, y: enemyHq.y }), true);
  assert.equal(engine.economy.gold, 340);
  assert.equal(engine.pendingNukes.length, 1);

  // Advance 2s -> lock still counting down (~2.5s left), expose in HudSnapshot
  for (let i = 0; i < 40; i++) engine.update(0.05);
  const midSnap = engine.getHudSnapshot();
  assert.equal(midSnap.activeNukes?.length, 1);
  assert.ok((midSnap.activeNukes?.[0].countdown ?? 0) > 2.0);

  // Abort test via pure stepPendingNukeLaunches when Proxy expires / Signaler dies
  const abortLock: PendingNukeLaunch = {
    id: 'lk_abort',
    siloId: nukeSilo.id,
    faction: 'player',
    sourceUnitId: awacs.id,
    sourceProxyId: proxy.id,
    x: enemyHq.x,
    y: enemyHq.y,
    timer: 2.0,
    maxTimer: 4.5,
    color: '#2563EB',
  };
  const abortRes = stepPendingNukeLaunches(
    [abortLock],
    0.1,
    [], // proxy gone!
    [],
    engine.hqs,
    engine.buildings,
    (a, b) => a === b
  );
  assert.equal(abortRes.newlyAborted.length, 1);
  assert.equal(abortLock.aborted, true);

  // Let real engine lock complete (remaining ~2.5s) -> detonates!
  const startEnemyHqHp = enemyHq.hp;
  for (let i = 0; i < 65; i++) engine.update(0.05);
  assert.equal(enemyTank.hp <= 0, true, 'Nuclear blast must annihilate enemy heavy tank at ground zero');
  assert.ok(enemyHq.hp < startEnemyHqHp, 'Nuclear blast must heavily damage enemy HQ');
  assert.ok(engine.nukeFlashes.length > 0, 'Nuclear flash event should trigger');
  assert.ok(engine.scorchMarks.some((m) => m.isNuclear), 'Nuclear blast must leave radioactive crater');

  // Also test resolveNuclearBlast standalone damage telemetry
  const blastUnits = [makeUnit('b_u', 'inf_specops', 'bot_0', 100, 100)];
  const blastRes = resolveNuclearBlast(100, 100, 'player', 290, 1150, blastUnits, [], [], (a, b) => a !== b);
  assert.equal(blastRes.killedUnits.length, 1);
  assert.ok(blastRes.totalDamageDealt > 0);
});

test('Stage 2 Aircraft & VFX systems: Dropship capacity, Strafe/Orbit steering, Interceptor target priority, Flares, Arc elevation & Ricochets', () => {
  // 1) Dropship boards up to 10 infantry OR 1 light vehicle, rejects mixing and heavy tanks
  const dropship = makeUnit('drop_1', 'air_dropship', 'player', 200, 200);
  const apc = makeUnit('apc_1', 'veh_apc', 'player', 200, 200);
  const lightTank = makeUnit('lt_1', 'veh_light_tank', 'player', 200, 200);
  const heavyTank = makeUnit('ht_1', 'veh_heavy_tank', 'player', 200, 200);
  const inf = makeUnit('inf_1', 'inf_specops', 'player', 200, 200);
  const all = [dropship, apc, lightTank, heavyTank, inf];

  assert.equal(canUnitBoardTransport(apc, dropship, all), true);
  assert.equal(canUnitBoardTransport(lightTank, dropship, all), true);
  assert.equal(canUnitBoardTransport(heavyTank, dropship, all), false, 'Dropship must reject heavy tank');
  assert.equal(canUnitBoardTransport(inf, dropship, all), true);

  dropship.passengers = [apc.id];
  apc.boardedInId = dropship.id;
  assert.equal(canUnitBoardTransport(inf, dropship, all), false, 'Dropship carrying a vehicle cannot also board infantry');

  dropship.passengers = [];
  apc.boardedInId = null;
  dropship.passengers = [inf.id];
  inf.boardedInId = dropship.id;
  assert.equal(canUnitBoardTransport(apc, dropship, all), false, 'Dropship carrying infantry cannot board a vehicle');

  // 2) Interceptor prioritizes Strategic Bomber & AWACS over light helis
  const interceptorSpec = UNIT_SPECS.air_interceptor;
  const stratBomber = makeUnit('sb', 'air_strat_bomber', 'bot_0', 500, 500);
  const lightHeli = makeUnit('lh', 'air_light_heli', 'bot_0', 500, 500);
  assert.ok(scoreAirTargetForSpec(interceptorSpec, stratBomber) > scoreAirTargetForSpec(interceptorSpec, lightHeli));

  // 3) Fixed-wing strafe overshoot + Gunship orbit flight steering
  const fighter = makeUnit('f_1', 'air_fighter', 'player', 400, 400);
  const strafeStep = computeAircraftFlightGoal(fighter, UNIT_SPECS.air_fighter, { x: 460, y: 400 }, 265, 0.05, 1600, 1200);
  assert.ok(strafeStep);
  assert.equal(fighter.airPassPhase, 'overshoot');
  assert.ok(strafeStep.goal.x > 550, 'Strafing fighter near target should overshoot past it');

  const gunship = makeUnit('ac_1', 'air_gunship', 'player', 500, 500);
  const orbitStep1 = computeAircraftFlightGoal(gunship, UNIT_SPECS.air_gunship, { x: 400, y: 400 }, 275, 0.25, 1600, 1200);
  const orbitStep2 = computeAircraftFlightGoal(gunship, UNIT_SPECS.air_gunship, { x: 400, y: 400 }, 275, 0.25, 1600, 1200);
  assert.ok(orbitStep1 && orbitStep2);
  assert.notEqual(orbitStep1.goal.x, orbitStep2.goal.x);

  // 4) Flare defense pops cooldown & creates heat flares
  const incomingAa: Projectile = {
    id: 'aa_1',
    faction: 'bot_0',
    sourceUnitId: 'sam',
    damage: 48,
    damageType: 'aa',
    x: 450,
    y: 400,
    startX: 700,
    startY: 400,
    targetX: 400,
    targetY: 400,
    progress: 0.6,
    duration: 1.0,
    splashRadius: 0,
    arcing: true,
    ignoresCover: true,
    targetDomain: 'air',
    targetEntityId: fighter.id,
    color: '#EF4444',
    trail: [],
    projectileKind: 'aa_missile',
  };
  const flareRes = evaluateAircraftFlareDefense(fighter, [incomingAa], (a, b) => a !== b);
  assert.equal(flareRes.popped, true);
  assert.ok((fighter.flareCooldown ?? 0) > 4);

  const flares: HeatFlare[] = [];
  pushHeatFlares(flares, fighter.x, fighter.y, 0, 4);
  assert.equal(flares.length, 4);
  assert.equal(stepHeatFlares(flares, 0.2).length, 4);
  assert.equal(stepHeatFlares(flares, 2.0).length, 0);

  // 5) VFX elevation, armor ricochet, wrecks, nuke flashes & scorch aging
  assert.ok(
    computeProjectileArcElevation({ ...incomingAa, projectileKind: 'shell', progress: 0.5, arcing: true }) > 40
  );
  assert.ok(
    computeProjectileArcElevation({ ...incomingAa, projectileKind: 'bomb', progress: 0, arcing: true }) >
      computeProjectileArcElevation({ ...incomingAa, projectileKind: 'bomb', progress: 0.9, arcing: true })
  );
  assert.equal(shouldTriggerArmorRicochet('kinetic', 'heavy'), true);
  assert.equal(shouldTriggerArmorRicochet('ap', 'heavy'), false);

  const wreck = createVehicleWreck(heavyTank, '#2563EB');
  assert.ok(wreck);
  let smokeCalls = 0;
  const activeWrecks = stepVehicleWrecks([wreck], 0.2, () => {
    smokeCalls++;
  });
  assert.equal(activeWrecks.length, 1);
  assert.equal(smokeCalls, 1);

  const flashes = stepNukeFlashes([{ x: 100, y: 100, radius: 290, timer: 1.0, maxTimer: 3.4 }], 0.5);
  assert.equal(flashes.length, 1);
  assert.equal(stepNukeFlashes(flashes, 0.6).length, 0);

  const marks: ScorchMark[] = [{ x: 100, y: 100, radius: 120, alpha: 1, isNuclear: true, age: 0 }];
  stepScorchMarks(marks, 1.5);
  assert.equal(marks[0].age, 1.5);
});
