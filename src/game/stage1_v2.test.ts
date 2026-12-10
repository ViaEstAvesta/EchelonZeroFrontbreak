import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILDING_SPECS, ECONOMY_TIERS, GOLD_CAP, UNIT_SPECS } from './catalog';
import {
  calculateDamage,
  canTargetDomain,
  isDirectFireBlocked,
  upgradeEconomy,
} from './combat';
import { GameEngine } from './engine';
import {
  applyHqFinalSelection,
  canSelectHqBranch,
  canSelectHqFinal,
  getHqCombatProfile,
  repairNearbyBuildingsFromCitadel,
} from './hqTree';
import { generateIslandMap } from './mapGen';
import {
  collectStealthRevealSources,
  findProxyTargetForArtillery,
  isUnitStealthedFromFaction,
} from './proxy';
import {
  computeBuildingConstructionSpeedMult,
  pickReadyWeaponForTarget,
} from './stage1Runtime';
import {
  computeContestedTerritoryPolygon,
  getEffectiveHqTerritoryRadius,
  isPointInContestedTerritory,
} from './territory';
import { Building, EconomyState, Headquarter, Obstacle, Unit } from './types';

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
    econLevel: 0,
    designVariant: 0,
    turretAngle: 0,
    turretReloadTimer: 0,
    destroyed: false,
    hitFlash: 0,
    ...overrides,
  };
}

test('Stage 1 economy: GOLD_CAP is 500 and units/buildings enforce requiredEconLevel gates', () => {
  assert.equal(GOLD_CAP, 500);
  assert.equal(ECONOMY_TIERS[5].maxGold, 500);
  assert.equal(ECONOMY_TIERS[5].income, 12.0);

  let econ: EconomyState = {
    gold: 900,
    maxGold: ECONOMY_TIERS[0].maxGold,
    incomePerSec: ECONOMY_TIERS[0].income,
    econLevel: 0,
    totalEarned: 0,
    totalSpent: 0,
  };
  for (let i = 0; i < 5; i++) {
    const res = upgradeEconomy(econ);
    assert.equal(res.upgraded, true);
    econ = res.econ;
  }
  assert.equal(econ.econLevel, 5);
  assert.equal(econ.maxGold, 500);

  const engine = new GameEngine();
  engine.silentCombat = true;
  engine.setPlayerConfig({ startGold: 500, startEconLevel: 0, startingUnits: {} });
  engine.startGame();
  engine.bots = [];
  engine.units = [];

  // Level 1 HQ blocks level 2+ at_turret & level 6 veh_tos
  assert.equal(engine.trySpawnPlayerUnit('veh_tos'), null);
  engine.setBuildMode('at_turret');
  assert.equal(engine.buildMode, null);

  // Unlock econLevel 5 -> both at_turret and veh_tos succeed
  engine.economy.econLevel = 5;
  engine.playerHq.econLevel = 5;
  engine.economy.gold = 500;
  const tos = engine.trySpawnPlayerUnit('veh_tos');
  assert.ok(tos);
  engine.setBuildMode('at_turret');
  assert.equal(engine.buildMode, 'at_turret');
});

test('Stage 1 HQ Roof Tree: two-stage selection, branch compatibility, Citadel repair, and Command Industry/Orbital', () => {
  const hq = makeHq('player', 400, 400, { econLevel: 1 });
  assert.equal(canSelectHqBranch(hq, 'bastion'), false, 'Branch locked below econLevel 2');

  hq.econLevel = 2;
  assert.equal(canSelectHqBranch(hq, 'bastion'), true);
  hq.hqBranch = 'bastion';
  assert.equal(canSelectHqBranch(hq, 'barrage'), false, 'Cannot pick second branch');

  // Stage 2 final locked until econLevel >= 4 and must match branch
  assert.equal(canSelectHqFinal(hq, 'bastion_citadel'), false);
  hq.econLevel = 4;
  assert.equal(canSelectHqFinal(hq, 'barrage_tactical'), false, 'Incompatible branch must be rejected');
  assert.equal(canSelectHqFinal(hq, 'bastion_citadel'), true);

  assert.equal(applyHqFinalSelection(hq, 'bastion_citadel'), true);
  assert.equal(hq.maxHp, 2200);
  assert.equal(hq.hp, 2200);
  assert.equal(getHqCombatProfile(hq).armorDamageMult, 0.62);

  // Citadel repairs damaged completed buildings in range
  const damagedBunker: Building = {
    id: 'b_cit',
    type: 'bunker',
    faction: 'player',
    x: 520,
    y: 400,
    hp: 300,
    maxHp: 620,
    radius: 22,
    garrisonIds: [],
    reloadTimer: 0,
    turretAngle: 0,
    hitFlash: 0,
  };
  const repaired = repairNearbyBuildingsFromCitadel(hq, [damagedBunker], 2.0);
  assert.equal(repaired.length, 1);
  assert.equal(damagedBunker.hp, 316);

  // Command Industry increases income & build speed in engine
  const eng = new GameEngine();
  eng.silentCombat = true;
  eng.setPlayerConfig({ startGold: 400, startEconLevel: 4, startingUnits: {} });
  eng.startGame();
  eng.bots = [];
  const baseIncome = eng.economy.incomePerSec;
  assert.equal(eng.selectPlayerHqBranch('command'), true);
  assert.ok(getEffectiveHqTerritoryRadius(eng.playerHq) > eng.playerHq.territoryRadius);
  assert.equal(eng.selectPlayerHqFinal('command_industry'), true);
  assert.equal(eng.economy.incomePerSec, baseIncome + 1.5);

  const underConstBld: Building = {
    id: 'b_ind',
    type: 'pillbox',
    faction: 'player',
    x: eng.playerHq.x + 110,
    y: eng.playerHq.y,
    hp: 80,
    maxHp: BUILDING_SPECS.pillbox.maxHp,
    radius: 19,
    garrisonIds: [],
    reloadTimer: 0,
    turretAngle: 0,
    hitFlash: 0,
    underConstruction: true,
  };
  const mult = computeBuildingConstructionSpeedMult(
    underConstBld,
    [underConstBld],
    eng.hqs,
    [],
    (a, b) => eng.isHostile(a, b)
  );
  assert.equal(mult, 1.65);

  // Adding nearby engineer stacks construction speed boost
  const engineer = makeUnit('eng_1', 'inf_engineer', 'player', underConstBld.x + 25, underConstBld.y);
  const multWithEng = computeBuildingConstructionSpeedMult(
    underConstBld,
    [underConstBld],
    eng.hqs,
    [engineer],
    (a, b) => eng.isHostile(a, b)
  );
  assert.ok(multWithEng > 2.1);
});

test('Stage 1 HQ Finals: Купол ПРО intercepts missiles and Barrage Tactical / Command Orbital fire abilities', () => {
  // 1) Aegis PRO dome interception
  const eng = new GameEngine();
  eng.silentCombat = true;
  eng.setPlayerConfig({ startGold: 400, startEconLevel: 4, startingUnits: {} });
  eng.startGame();
  eng.bots = [];
  eng.units = [];
  assert.equal(eng.selectPlayerHqBranch('bastion'), true);
  assert.equal(eng.selectPlayerHqFinal('bastion_aegis'), true);

  eng.projectiles.push({
    id: 'incoming_mlrs',
    faction: 'bot_0',
    sourceUnitId: 'bot_mlrs',
    damage: 120,
    damageType: 'explosive',
    x: eng.playerHq.x + 150,
    y: eng.playerHq.y,
    startX: eng.playerHq.x + 600,
    startY: eng.playerHq.y,
    targetX: eng.playerHq.x,
    targetY: eng.playerHq.y,
    progress: 0.75,
    duration: 2.0,
    splashRadius: 50,
    arcing: true,
    ignoresCover: true,
    targetDomain: 'ground',
    targetEntityId: eng.playerHq.id,
    color: '#EF4444',
    trail: [],
    isInterceptableMissile: true,
    projectileKind: 'rocket',
  });
  const startHp = eng.playerHq.hp;
  for (let i = 0; i < 15; i++) eng.update(0.05);
  assert.equal(eng.playerHq.hp, startHp, 'Aegis PRO dome must intercept hostile missile before impact');
  assert.equal(
    eng.projectiles.some((p) => p.id === 'incoming_mlrs'),
    false,
    'Intercepted missile projectile must be removed'
  );

  // 2) Barrage Tactical spawns heavy missile & boosts splash inside friendly Proxy zone
  const tacEng = new GameEngine();
  tacEng.silentCombat = true;
  tacEng.setPlayerConfig({ startGold: 400, startEconLevel: 4, startingUnits: {} });
  tacEng.startGame();
  tacEng.bots = [];
  tacEng.units = [];
  assert.equal(tacEng.selectPlayerHqBranch('barrage'), true);
  assert.equal(tacEng.selectPlayerHqFinal('barrage_tactical'), true);
  tacEng.selectedHqFaction = 'player';
  tacEng.proxyZones.push({
    id: 'pz_boost',
    faction: 'player',
    sourceUnitId: null,
    sourceKind: 'radio',
    x: tacEng.playerHq.x + 420,
    y: tacEng.playerHq.y,
    radius: 150,
    ttl: 12,
    maxTtl: 12,
    revealsStealth: false,
  });

  const launched = tacEng.triggerSelectedAbility({ x: tacEng.playerHq.x + 420, y: tacEng.playerHq.y });
  assert.equal(launched, true);
  const missileProj = tacEng.projectiles.find((p) => p.projectileKind === 'tactical_missile');
  assert.ok(missileProj);
  assert.equal(missileProj.damage, 240);
  assert.ok(missileProj.splashRadius > 95, 'Tactical missile fired into Proxy zone gets +18% splash');
  assert.ok((tacEng.playerHq.specialCooldown ?? 0) > 20);
});

test('Stage 1 Contested Territory splits overlapping hostile spheres dynamically and restores on HQ fall', () => {
  const hqP = makeHq('player', 500, 500, { territoryRadius: 360 });
  const hqB = makeHq('bot_0', 950, 500, { territoryRadius: 360 });
  const hqs = [hqP, hqB];
  const isHostile = (a: Headquarter['faction'], b: Headquarter['faction']) => a !== b;

  // Midpoint 725 is tied; 700 belongs to player, 750 belongs to bot
  assert.equal(isPointInContestedTerritory(700, 500, 'player', hqs, [], isHostile), true);
  assert.equal(isPointInContestedTerritory(750, 500, 'player', hqs, [], isHostile), false);

  // Command branch pushes player frontier past midpoint 725
  hqP.hqBranch = 'command'; // effective 360 * 1.35 = 486 vs 360 -> weighted boundary ~788
  assert.equal(isPointInContestedTerritory(760, 500, 'player', hqs, [], isHostile), true);

  const poly = computeContestedTerritoryPolygon(hqP, hqs, isHostile, 36);
  assert.equal(poly.length, 36);
  const eastVertex = poly[0]; // angle 0 -> east toward bot HQ
  assert.ok(eastVertex.x < 500 + getEffectiveHqTerritoryRadius(hqP), 'East frontier must clip against rival HQ');

  // Destroying rival HQ restores full sphere immediately
  hqB.destroyed = true;
  assert.equal(isPointInContestedTerritory(920, 500, 'player', hqs, [], isHostile), true);
});

test('Stage 1 Proxy Targeting & Saboteur Stealth Reveal work across Signalers, Orbital Scan, Scouts, and Firing', () => {
  const eng = new GameEngine();
  eng.silentCombat = true;
  eng.setPlayerConfig({ startGold: 500, startEconLevel: 4, startingUnits: {} });
  eng.startGame();
  eng.bots = [];
  eng.units = [];

  const cx = eng.map.islandCenter.x;
  const cy = eng.map.islandCenter.y;
  const radio = makeUnit('u_radio', 'inf_radio', 'player', cx - 120, cy);
  const spg = makeUnit('u_spg', 'veh_spg', 'player', cx - 420, cy); // base range 410, proxy range 512.5
  const saboteur = makeUnit('u_sab', 'inf_saboteur', 'bot_0', cx + 40, cy);
  eng.units.push(radio, spg, saboteur);

  // Saboteur is cloaked from player initially (dist 160 > radio detect 56, no scout/radar)
  assert.equal(eng.isUnitStealthedFromViewer(saboteur), true);

  // Deploy Orbital Proxy on saboteur -> Command Orbital reveals stealth + Proxy zone exists
  assert.equal(eng.selectPlayerHqBranch('command'), true);
  assert.equal(eng.selectPlayerHqFinal('command_orbital'), true);
  eng.selectedHqFaction = 'player';
  assert.equal(eng.triggerSelectedAbility({ x: saboteur.x, y: saboteur.y }), true);
  eng.update(0.05);
  assert.equal(eng.isUnitStealthedFromViewer(saboteur), false, 'Orbital Proxy must reveal Saboteur');

  // Also check pure Proxy artillery targeting helper beyond base range (dist = 460 between spg and saboteur)
  const sources = collectStealthRevealSources(eng.units, eng.hqs, eng.buildings, eng.proxyZones);
  const proxyTarget = findProxyTargetForArtillery(
    { x: spg.x, y: spg.y },
    'player',
    UNIT_SPECS.veh_spg.range,
    eng.proxyZones,
    eng.units,
    eng.buildings,
    eng.hqs,
    (a, b) => !eng.isHostile(a, b),
    (a, b) => eng.isHostile(a, b),
    sources
  );
  assert.ok(proxyTarget);
  assert.equal(proxyTarget.targetEntityId, saboteur.id);

  // Clear orbital proxy -> saboteur cloaks again, then Scout within 165px reveals it
  eng.proxyZones = [];
  eng.update(0.05);
  assert.equal(eng.isUnitStealthedFromViewer(saboteur), true);
  const scout = makeUnit('u_scout', 'inf_scout', 'player', saboteur.x - 140, saboteur.y);
  eng.units.push(scout);
  eng.update(0.05);
  assert.equal(eng.isUnitStealthedFromViewer(saboteur), false, 'Scout must detect Saboteur inside 165px');

  // Remove scout -> trigger stealthRevealedTimer when Saboteur fires
  eng.units = [radio, saboteur];
  saboteur.stealthRevealedTimer = 2.0;
  const freshSources = collectStealthRevealSources(eng.units, [], [], []);
  assert.equal(
    isUnitStealthedFromFaction(saboteur, 'player', (a, b) => a === b, freshSources),
    false,
    'Firing Saboteur must stay revealed during stealthRevealedTimer'
  );
});

test('Stage 1 Combat: 3 air altitudes, Line of Fire, multi-weapon cooldowns, under-construction 1.45x, and Howitzer deploy', () => {
  // 1) Air altitudes
  assert.equal(canTargetDomain('both', true, UNIT_SPECS.inf_mg.targetAltitudes, 'low'), true);
  assert.equal(canTargetDomain('both', true, UNIT_SPECS.inf_mg.targetAltitudes, 'medium'), false);
  assert.equal(canTargetDomain('both', true, UNIT_SPECS.inf_mg.targetAltitudes, 'high'), false);
  assert.equal(canTargetDomain('air', true, UNIT_SPECS.inf_manpads.targetAltitudes, 'medium'), true);
  assert.equal(canTargetDomain('air', true, UNIT_SPECS.inf_manpads.targetAltitudes, 'high'), false);
  assert.equal(canTargetDomain('air', true, UNIT_SPECS.veh_sam.targetAltitudes, 'high'), true);

  // Under-construction vulnerability (+45%)
  const completedDmg = calculateDamage(40, 'ap', 'fortification', { underConstruction: false });
  const buildingDmg = calculateDamage(40, 'ap', 'fortification', { underConstruction: true });
  assert.ok(buildingDmg > completedDmg * 1.35);

  // 2) Line of Fire: bunker blocks direct fire, arcing shells fly over
  const midBunker: Building = {
    id: 'blk_bunk',
    type: 'bunker',
    faction: 'bot_0',
    x: 500,
    y: 400,
    hp: 620,
    maxHp: 620,
    radius: 22,
    garrisonIds: [],
    reloadTimer: 0,
    turretAngle: 0,
    hitFlash: 0,
  };
  const boulder: Obstacle = {
    id: 'obs_b',
    type: 'boulder',
    x: 500,
    y: 600,
    radius: 36,
    rotation: 0,
    points: [],
    heightLevel: 0,
  };
  assert.equal(isDirectFireBlocked(350, 400, 650, 400, [], [midBunker], false), true);
  assert.equal(isDirectFireBlocked(350, 400, 650, 400, [], [midBunker], true), false);
  assert.equal(isDirectFireBlocked(350, 600, 650, 600, [boulder], [], false), true);

  // 3) Multi-weapon: IFV picks autocannon against medium-altitude air and ATGM against far ground tank
  const ifv = makeUnit('u_ifv', 'veh_ifv', 'player', 200, 200);
  const pickAir = pickReadyWeaponForTarget(
    ifv,
    UNIT_SPECS.veh_ifv,
    360,
    200,
    15,
    true,
    'medium',
    0,
    [],
    []
  );
  assert.equal(pickAir?.weapon.id, 'autocannon_30');

  ifv.weaponReloadTimers = [0.5, 0]; // autocannon reloading, ATGM ready at 255 range
  const pickTank = pickReadyWeaponForTarget(
    ifv,
    UNIT_SPECS.veh_ifv,
    430,
    200,
    18,
    false,
    undefined,
    0,
    [],
    []
  );
  assert.equal(pickTank?.weapon.id, 'ifv_atgm');

  // 4) Howitzer requires deploy (1.8s) before firing
  const eng = new GameEngine();
  eng.silentCombat = true;
  eng.setPlayerConfig({ startGold: 500, startEconLevel: 4, startingUnits: {} });
  eng.startGame();
  eng.bots = [];
  eng.map.obstacles = [];
  const hcx = eng.map.islandCenter.x;
  const hcy = eng.map.islandCenter.y;

  const howitzer = makeUnit('u_how', 'veh_howitzer', 'player', hcx - 180, hcy, { deployState: 'packed' });
  const targetBunker: Building = {
    id: 'tgt_bunk',
    type: 'bunker',
    faction: 'bot_0',
    x: hcx + 180,
    y: hcy,
    hp: 620,
    maxHp: 620,
    radius: 22,
    garrisonIds: [],
    reloadTimer: 0,
    turretAngle: 0,
    hitFlash: 0,
  };
  eng.units = [howitzer];
  eng.buildings = [targetBunker];

  // Deploy via triggerSelectedAbility (same as [K] key) before auto-deploy runs
  eng.selectedUnitIds = new Set([howitzer.id]);
  assert.equal(eng.triggerSelectedAbility(), true);
  assert.equal(howitzer.deployState, 'deploying');

  // While deploying (1.0s < 1.8s), howitzer cannot fire yet
  for (let i = 0; i < 20; i++) eng.update(0.05);
  assert.equal(targetBunker.hp, 620, 'Deploying howitzer must not fire before 1.8s setup finishes');

  for (let i = 0; i < 25; i++) eng.update(0.05);
  assert.equal(howitzer.deployState, 'deployed');

  for (let i = 0; i < 40; i++) eng.update(0.05);
  assert.ok(targetBunker.hp < 620, 'Deployed howitzer must shell hostile bunker in 520px range');
});
