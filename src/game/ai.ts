import { canUnitBoardTransport, scoreAirTargetForSpec } from './aircraftSystems';
import {
  canBuildUnderFactionLimit,
  canSiloFireAt,
  computeFactionExtractorIncome,
} from './buildingSystems';
import { BUILDING_SPECS, DAMAGE_MATRIX, ECONOMY_TIERS, UNIT_SPECS } from './catalog';
import {
  advanceEconomy,
  areFactionsHostile,
  canPlaceBuilding,
  canUnitTargetSpec,
  computeFormationPositions,
  upgradeEconomy,
} from './combat';
import {
  applyHqFinalSelection,
  canSelectHqBranch,
  canSelectHqFinal,
  getHqCombatProfile,
} from './hqTree';
import { distance, isPointOnIsland } from './mapGen';
import {
  collectStealthRevealSources,
  isUnitStealthedFromFaction,
  StealthRevealSource,
} from './proxy';
import { makeDefaultHostilityChecker } from './territory';
import {
  BattleMode,
  BotConfig,
  Building,
  BuildingType,
  Difficulty,
  EconLevel,
  EconomyState,
  FactionId,
  FormationType,
  Headquarter,
  HqBranchId,
  HqFinalId,
  HudNoticeTone,
  MapData,
  ProxyZone,
  TacticalAreaRect,
  TacticalPingKind,
  TeamId,
  Unit,
  UnitId,
  Vec2,
} from './types';

export type BotDoctrine = 'assault' | 'armor' | 'air' | 'engineer';
export type BotPosture = 'boom' | 'defend' | 'counter_attack' | 'siege' | 'opportunist' | 'rally';

export interface BotPlannedGoal {
  kind: 'econ' | 'unit' | 'building';
  unitId?: UnitId;
  buildingType?: BuildingType;
  cost: number;
  expiresAt: number;
}

export interface BotCommander {
  index: number;
  faction: FactionId;
  difficulty: Difficulty;
  doctrine: BotDoctrine;
  economy: EconomyState;
  thinkTimer: number;
  waveTimer: number;
  buildTimer: number;
  microTimer: number;
  rallyAngle: number;
  preferredTargetFaction: FactionId | null;
  posture: BotPosture;
  plannedGoal: BotPlannedGoal | null;
  targetStickinessTimer: number;
  internalTime: number;
  economySpeed?: number;
  lastHandledPingId?: number;
  activePingOrder?: {
    pingId: number;
    kind: TacticalPingKind;
    x: number;
    y: number;
    expiresAt: number;
    targetFaction?: FactionId | null;
    areaRect?: TacticalAreaRect | null;
  } | null;
  radioAttackCooldownUntil?: number;
  radioDistressCooldownUntil?: number;
}

export interface AiCallbacks {
  spawnUnit: (specId: UnitId, faction: FactionId, botIndex: number) => Unit | null;
  placeBuilding: (type: BuildingType, x: number, y: number, faction: FactionId) => Building | null;
  orderMoveSlots: (units: Unit[], slots: Map<string, Vec2>) => void;
  orderAttackMove: (units: Unit[], x: number, y: number, targetHq?: Headquarter) => void;
  orderAttackUnit: (units: Unit[], targetUnit: Unit) => void;
  orderAttackBuilding: (units: Unit[], targetBld: Building) => void;
  orderAttackHq: (units: Unit[], targetHq: Headquarter) => void;
  orderGarrison: (infantry: Unit, building: Building) => void;
  orderBoard: (infantry: Unit, transport: Unit) => void;
  orderUnload: (transport: Unit) => void;
  orderRepairUnit: (sapper: Unit, ally: Unit) => void;
  orderRepairBuilding: (sapper: Unit, bld: Building) => void;
  orderRepairHq: (sapper: Unit, hq: Headquarter) => void;
  orderDockDepot: (vehicle: Unit, depot: Building) => void;
  orderPatrol?: (units: Unit[], route: Vec2[]) => void;
  onTeamRadio?: (faction: FactionId, message: string, tone?: HudNoticeTone) => void;
  selectHqBranch?: (hq: Headquarter, branch: HqBranchId) => void;
  selectHqFinal?: (hq: Headquarter, final: HqFinalId) => void;
  deployProxy?: (unit: Unit, targetPos: Vec2) => void;
  fireOrbitalScan?: (hq: Headquarter, targetPos: Vec2) => void;
  fireTacticalMissile?: (hq: Headquarter, targetPos: Vec2) => void;
  toggleHowitzerDeploy?: (unit: Unit) => void;
  fireSiloMissile?: (silo: Building, targetPos: Vec2) => boolean;
  fireNukeSilo?: (silo: Building, targetPos: Vec2) => boolean;
}

export interface RivalProfile {
  hq: Headquarter;
  faction: FactionId;
  dist: number;
  hqHpRatio: number;
  econLevel: EconLevel;
  units: Unit[];
  armyValue: number;
  infantryValue: number;
  lightValue: number;
  heavyValue: number;
  airValue: number;
  aaValue: number;
  siegeValue: number;
  splashCount: number;
  homeDefenseValue: number;
  threatToMe: number;
  threatUnitsNearMe: Unit[];
  bunkersAndTrenches: number;
  aaTurrets: number;
  depots: number;
  recentDamageToMe: number;
  isDistracted: boolean;
}

interface DifficultyParams {
  startGold: number;
  incomeMult: number;
  thinkInterval: number;
  waveInterval: number;
  buildInterval: number;
  microInterval: number;
  maxEcon: EconLevel;
  maxBuildings: number;
  maxUnits: number;
  minWaveSize: number;
  minWaveValue: number;
  usesSavingsQueue: boolean;
  usesCounterAssessment: boolean;
  usesFormations: boolean;
  usesAttackMove: boolean;
  usesGarrisons: boolean;
  usesSappers: boolean;
  usesTransports: boolean;
  usesPlateauControl: boolean;
  usesKiting: boolean;
  usesAirRaids: boolean;
  usesPerimeterPatrol: boolean;
  focusFires: boolean;
}

const DOCTRINES: BotDoctrine[] = ['armor', 'assault', 'air', 'engineer'];

export function getDifficultyParams(diff: Difficulty): DifficultyParams {
  switch (diff) {
    case 'easy':
      return {
        startGold: 22,
        incomeMult: 0.78,
        thinkInterval: 3.6,
        waveInterval: 22.0,
        buildInterval: 18.0,
        microInterval: 4.0,
        maxEcon: 0,
        maxBuildings: 2,
        maxUnits: 8,
        minWaveSize: 2,
        minWaveValue: 20,
        usesSavingsQueue: false,
        usesCounterAssessment: false,
        usesFormations: false,
        usesAttackMove: false,
        usesGarrisons: false,
        usesSappers: false,
        usesTransports: false,
        usesPlateauControl: false,
        usesKiting: false,
        usesAirRaids: false,
        usesPerimeterPatrol: false,
        focusFires: false,
      };
    case 'medium':
      return {
        startGold: 30,
        incomeMult: 1.0,
        thinkInterval: 1.85,
        waveInterval: 13.5,
        buildInterval: 9.5,
        microInterval: 2.2,
        maxEcon: 2,
        maxBuildings: 6,
        maxUnits: 14,
        minWaveSize: 3,
        minWaveValue: 65,
        usesSavingsQueue: false,
        usesCounterAssessment: true,
        usesFormations: true,
        usesAttackMove: true,
        usesGarrisons: true,
        usesSappers: false,
        usesTransports: false,
        usesPlateauControl: false,
        usesKiting: false,
        usesAirRaids: false,
        usesPerimeterPatrol: false,
        focusFires: false,
      };
    case 'hard':
      return {
        startGold: 36,
        incomeMult: 1.05,
        thinkInterval: 1.0,
        waveInterval: 9.0,
        buildInterval: 5.8,
        microInterval: 1.15,
        maxEcon: 4,
        maxBuildings: 10,
        maxUnits: 20,
        minWaveSize: 4,
        minWaveValue: 115,
        usesSavingsQueue: true,
        usesCounterAssessment: true,
        usesFormations: true,
        usesAttackMove: true,
        usesGarrisons: true,
        usesSappers: true,
        usesTransports: true,
        usesPlateauControl: true,
        usesKiting: true,
        usesAirRaids: true,
        usesPerimeterPatrol: true,
        focusFires: true,
      };
    case 'extreme':
      return {
        startGold: 44,
        incomeMult: 1.12,
        thinkInterval: 0.65,
        waveInterval: 6.5,
        buildInterval: 4.0,
        microInterval: 0.65,
        maxEcon: 5,
        maxBuildings: 14,
        maxUnits: 26,
        minWaveSize: 5,
        minWaveValue: 165,
        usesSavingsQueue: true,
        usesCounterAssessment: true,
        usesFormations: true,
        usesAttackMove: true,
        usesGarrisons: true,
        usesSappers: true,
        usesTransports: true,
        usesPlateauControl: true,
        usesKiting: true,
        usesAirRaids: true,
        usesPerimeterPatrol: true,
        focusFires: true,
      };
  }
}

export function createBotCommanders(
  botCount: number,
  globalDifficulty: Difficulty,
  useCustomBots: boolean,
  botConfigs: BotConfig[],
  economySpeed = 1
): BotCommander[] {
  const count = Math.max(1, Math.min(12, botCount));

  const bots: BotCommander[] = [];
  for (let i = 0; i < count; i++) {
    const cfg = botConfigs[i];
    const diff: Difficulty = useCustomBots
      ? cfg?.difficulty ?? globalDifficulty
      : globalDifficulty;
    const params = getDifficultyParams(diff);
    const faction = `bot_${i}` as FactionId;
    const startEconLevel: EconLevel = cfg?.startEconLevel ?? 0;
    const tier = ECONOMY_TIERS[startEconLevel] ?? ECONOMY_TIERS[0];
    const startGold =
      cfg?.startGold !== null && cfg?.startGold !== undefined ? cfg.startGold : params.startGold;
    const botEconSpeed = cfg?.economySpeed ?? economySpeed;

    bots.push({
      index: i,
      faction,
      difficulty: diff,
      doctrine: DOCTRINES[i % DOCTRINES.length],
      economy: {
        gold: startGold,
        maxGold: tier.maxGold,
        incomePerSec: tier.income * params.incomeMult * botEconSpeed,
        econLevel: startEconLevel,
        totalEarned: 0,
        totalSpent: 0,
      },
      thinkTimer: 0.4 + i * 0.25,
      waveTimer: params.waveInterval * 0.78 + i * 1.4,
      buildTimer: 4.5 + i * 1.5,
      microTimer: 0.8 + i * 0.2,
      rallyAngle: (i - (count - 1) / 2) * 0.45,
      preferredTargetFaction: null,
      posture: diff === 'extreme' || diff === 'hard' ? 'boom' : 'rally',
      plannedGoal: null,
      targetStickinessTimer: 0,
      internalTime: 0,
      economySpeed: botEconSpeed,
    });
  }
  return bots;
}

function getUnitValue(u: Unit): number {
  const spec = UNIT_SPECS[u.specId];
  const hpFactor = 0.35 + 0.65 * Math.max(0, u.hp / Math.max(1, u.maxHp));
  return spec.cost * hpFactor;
}

function isArtilleryUnitId(id: UnitId): boolean {
  return (
    id === 'veh_mortar' ||
    id === 'veh_spg' ||
    id === 'veh_howitzer' ||
    id === 'veh_mlrs' ||
    id === 'veh_tos'
  );
}

function buildRivalProfiles(
  bot: BotCommander,
  myHq: Headquarter,
  rivalHqs: Headquarter[],
  units: Unit[],
  buildings: Building[],
  hostility?: Record<string, Record<string, number>>,
  battleMode: BattleMode = 'ffa',
  teamMap: Partial<Record<FactionId, TeamId>> = {},
  revealSources: StealthRevealSource[] = []
): RivalProfile[] {
  const isAllyFn = (a: FactionId, b: FactionId) =>
    !areFactionsHostile(a, b, battleMode, teamMap);
  const profiles: RivalProfile[] = [];
  for (const hq of rivalHqs) {
    const rUnits = units.filter(
      (u) =>
        u.faction === hq.faction &&
        u.hp > 0 &&
        !u.boardedInId &&
        !isUnitStealthedFromFaction(u, bot.faction, isAllyFn, revealSources)
    );
    const rBuildings = buildings.filter(
      (b) => b.faction === hq.faction && b.hp > 0 && !b.isRuin
    );

    let armyValue = 0;
    let infantryValue = 0;
    let lightValue = 0;
    let heavyValue = 0;
    let airValue = 0;
    let aaValue = 0;
    let siegeValue = 0;
    let splashCount = 0;
    let homeDefenseValue = 0;
    let threatToMe = 0;
    const threatUnitsNearMe: Unit[] = [];

    for (const u of rUnits) {
      const spec = UNIT_SPECS[u.specId];
      const val = getUnitValue(u);
      armyValue += val;

      if (spec.armorClass === 'infantry') infantryValue += val;
      else if (spec.armorClass === 'light') lightValue += val;
      else if (spec.armorClass === 'heavy') heavyValue += val;
      if (spec.category === 'air') airValue += val;
      if (spec.damageType === 'aa') aaValue += val;
      if (isArtilleryUnitId(u.specId) || u.specId === 'air_bomber') {
        siegeValue += val;
        splashCount++;
      } else if (spec.splashRadius >= 24) {
        splashCount++;
      }

      const dHome = distance(u.x, u.y, hq.x, hq.y);
      if (dHome < 460) {
        homeDefenseValue += val;
      }

      const dMyHq = distance(u.x, u.y, myHq.x, myHq.y);
      if (dMyHq < 420) {
        const proximityWeight = dMyHq < 260 ? 1.4 : 1.0;
        threatToMe += val * proximityWeight;
        threatUnitsNearMe.push(u);
      }
    }

    threatUnitsNearMe.sort(
      (a, b) => distance(a.x, a.y, myHq.x, myHq.y) - distance(b.x, b.y, myHq.x, myHq.y)
    );

    const bunkersAndTrenches = rBuildings.filter(
      (b) => b.type === 'bunker' || b.type === 'pillbox' || b.type === 'at_turret'
    ).length;
    const aaTurrets = rBuildings.filter((b) => b.type === 'sam_turret').length;
    const depots = rBuildings.filter((b) => b.type === 'repair_depot').length;

    const recentDamageToMe = hostility?.[bot.faction]?.[hq.faction] ?? 0;
    const isDistracted = armyValue >= 55 && homeDefenseValue < armyValue * 0.42;

    profiles.push({
      hq,
      faction: hq.faction,
      dist: distance(myHq.x, myHq.y, hq.x, hq.y),
      hqHpRatio: hq.hp / Math.max(1, hq.maxHp),
      econLevel: hq.econLevel,
      units: rUnits,
      armyValue,
      infantryValue,
      lightValue,
      heavyValue,
      airValue,
      aaValue,
      siegeValue,
      splashCount,
      homeDefenseValue,
      threatToMe,
      threatUnitsNearMe,
      bunkersAndTrenches,
      aaTurrets,
      depots,
      recentDamageToMe,
      isDistracted,
    });
  }

  return profiles;
}

function selectPrimaryRival(
  bot: BotCommander,
  profiles: RivalProfile[],
  mySiegeCapable: number
): RivalProfile {
  if (profiles.length === 1) return profiles[0];

  if (bot.difficulty === 'easy') {
    // Easy picks closest (or keeps current if still alive) without real strategic awareness
    if (bot.preferredTargetFaction) {
      const existing = profiles.find((p) => p.faction === bot.preferredTargetFaction);
      if (existing && bot.targetStickinessTimer > 0) return existing;
    }
    const sorted = [...profiles].sort((a, b) => a.dist - b.dist);
    bot.targetStickinessTimer = 14;
    return sorted[0];
  }

  let best = profiles[0];
  let bestScore = -Infinity;

  for (const p of profiles) {
    let score = 0;
    // Proximity matters strongly in FFA so neighbors contest each other naturally
    score += 1350 / Math.max(260, p.dist);

    // Direct threats / recent aggression force retaliation
    score += Math.min(3.5, p.threatToMe * 0.032);
    score += Math.min(2.6, p.recentDamageToMe * 0.008);

    // Finish weakened HQs
    score += (1 - p.hqHpRatio) * (bot.difficulty === 'extreme' ? 4.2 : 2.8);

    if (bot.difficulty === 'hard' || bot.difficulty === 'extreme') {
      // Backstab rivals whose army is away fighting another neighbor
      if (p.isDistracted) {
        score += bot.difficulty === 'extreme' ? 1.85 : 1.15;
      }
      // Avoid diving straight into fortified nests without siege if a softer rival exists
      if (p.bunkersAndTrenches >= 2 && mySiegeCapable === 0) {
        score -= 0.75;
      }
    }

    if (bot.difficulty === 'extreme') {
      // Pressure economic leaders before they snowball
      score += p.econLevel * 0.42;
      // Favor targets with lower home defense relative to ours
      score += p.homeDefenseValue < 50 ? 0.65 : 0;
    }

    // Player coalition attack ping priority
    if (
      bot.activePingOrder &&
      bot.internalTime < bot.activePingOrder.expiresAt &&
      bot.activePingOrder.kind === 'attack' &&
      bot.activePingOrder.targetFaction === p.faction
    ) {
      score += 4.2;
    }

    // Hysteresis prevents oscillating targets every frame
    if (p.faction === bot.preferredTargetFaction && bot.targetStickinessTimer > 0) {
      score += 0.95;
    }

    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }

  if (best.faction !== bot.preferredTargetFaction) {
    bot.targetStickinessTimer = bot.difficulty === 'extreme' ? 12 : 15;
  }

  return best;
}

export function updateBotCommanders(
  bots: BotCommander[],
  dt: number,
  map: MapData,
  hqs: Headquarter[],
  units: Unit[],
  buildings: Building[],
  cb: AiCallbacks,
  hostility?: Record<string, Record<string, number>>,
  battleMode: BattleMode = 'ffa',
  teamMap: Partial<Record<FactionId, TeamId>> = {},
  economySpeed = 1,
  proxyZones: ProxyZone[] = []
) {
  const livingHqs = hqs.filter((h) => !h.destroyed);
  if (battleMode === 'ffa' && livingHqs.length <= 1) return;
  const isObserverMatch = !hqs.some((h) => h.faction === 'player');
  const isHostileFn = makeDefaultHostilityChecker(battleMode, teamMap);
  const revealSources = collectStealthRevealSources(units, hqs, buildings, []);

  for (const bot of bots) {
    const myHq = hqs.find((h) => h.faction === bot.faction);
    const myUnits = units.filter((u) => u.faction === bot.faction && u.hp > 0);
    const myActiveUnits = myUnits.filter((u) => !u.boardedInId);
    const rivalHqs = livingHqs.filter((h) =>
      areFactionsHostile(bot.faction, h.faction, battleMode, teamMap)
    );

    if (!myHq || myHq.destroyed) {
      continue;
    }

    const params = getDifficultyParams(bot.difficulty);
    bot.internalTime += dt;
    bot.targetStickinessTimer = Math.max(0, bot.targetStickinessTimer - dt);
    if (bot.activePingOrder && bot.internalTime >= bot.activePingOrder.expiresAt) {
      bot.activePingOrder = null;
    }

    // Fair income multiplier per difficulty and participant economy tempo + HQ Command Industry + Extractors
    const hqProfile = getHqCombatProfile(myHq);
    const extractorIncome = computeFactionExtractorIncome(buildings, bot.faction);
    const baseIncome =
      ECONOMY_TIERS[bot.economy.econLevel].income + hqProfile.incomeBonusBase + extractorIncome;
    const botEconSpeed = bot.economySpeed ?? economySpeed;
    bot.economy.incomePerSec = baseIncome * params.incomeMult * botEconSpeed;
    bot.economy = advanceEconomy(bot.economy, dt);

    bot.thinkTimer -= dt;
    bot.waveTimer -= dt;
    bot.buildTimer -= dt;
    bot.microTimer -= dt;

    if (rivalHqs.length === 0) {
      continue;
    }

    const myBuildings = buildings.filter(
      (b) => b.faction === bot.faction && b.hp > 0 && !b.isRuin
    );

    const profiles = buildRivalProfiles(
      bot,
      myHq,
      rivalHqs,
      units,
      buildings,
      hostility,
      battleMode,
      teamMap,
      revealSources
    );
    const mySiegeCapable = myActiveUnits.filter(
      (u) =>
        isArtilleryUnitId(u.specId) ||
        u.specId === 'air_bomber' ||
        u.specId === 'inf_saboteur' ||
        u.specId === 'inf_flamer'
    ).length;

    const primaryRival = selectPrimaryRival(bot, profiles, mySiegeCapable);
    const targetHq = primaryRival.hq;
    bot.preferredTargetFaction = targetHq.faction;

    // Aggregate local & global threat telemetry
    const threatsNearHq: Unit[] = [];
    let totalThreatNearHq = 0;
    let totalEnemyAir = 0;
    let totalEnemyHeavy = 0;
    let totalEnemyInfantry = 0;
    let totalEnemySplash = 0;
    let totalEnemyBunkers = 0;

    for (const p of profiles) {
      totalThreatNearHq += p.threatToMe;
      threatsNearHq.push(...p.threatUnitsNearMe);
      totalEnemyAir += p.airValue;
      totalEnemyHeavy += p.heavyValue;
      totalEnemyInfantry += p.infantryValue;
      totalEnemySplash += p.splashCount;
      totalEnemyBunkers += p.bunkersAndTrenches;
    }

    threatsNearHq.sort(
      (a, b) => distance(a.x, a.y, myHq.x, myHq.y) - distance(b.x, b.y, myHq.x, myHq.y)
    );

    const myArmyValue = myUnits.reduce((s, u) => s + getUnitValue(u), 0);
    const myHomeDefenders = myActiveUnits.filter(
      (u) => distance(u.x, u.y, myHq.x, myHq.y) < 560 && !UNIT_SPECS[u.specId].canRepair
    );
    const myDefenseBuildingsBonus = myBuildings.reduce((s, b) => {
      if (b.type === 'bunker') return s + 44 + b.garrisonIds.length * 16;
      if (b.type === 'sam_turret') return s + 36;
      if (b.type === 'at_turret') return s + 32;
      if (b.type === 'pillbox') return s + 24;
      if (b.type === 'artillery_pos') return s + 28;
      if (b.type === 'pro_station') return s + 22;
      return s + 8;
    }, 0);
    const myHomeDefensePower =
      myHomeDefenders.reduce((s, u) => s + getUnitValue(u), 0) + myDefenseBuildingsBonus;

    // Update strategic posture
    const emergencyDefense =
      totalThreatNearHq > 18 &&
      (totalThreatNearHq > myHomeDefensePower * 0.85 || myHq.hp < myHq.maxHp * 0.72);

    const canEmitBotTeamRadio =
      battleMode === 'team' &&
      Boolean(cb.onTeamRadio) &&
      (isObserverMatch || !areFactionsHostile('player', bot.faction, battleMode, teamMap));

    if (
      canEmitBotTeamRadio &&
      threatsNearHq.length > 0 &&
      (emergencyDefense || (myHq.hp < myHq.maxHp * 0.78 && totalThreatNearHq >= 32)) &&
      bot.internalTime >= (bot.radioDistressCooldownUntil ?? 0)
    ) {
      bot.radioDistressCooldownUntil = bot.internalTime + 28;
      cb.onTeamRadio?.(bot.faction, 'Нужна помощь на базе — враг прорывается к штабу!', 'critical');
    }

    if (emergencyDefense || totalThreatNearHq >= 45) {
      bot.posture = 'defend';
    } else if (
      bot.economy.econLevel < params.maxEcon &&
      params.usesSavingsQueue &&
      totalThreatNearHq < 22 &&
      (bot.economy.econLevel === 0 ||
        (bot.economy.econLevel === 1 && myArmyValue >= 24) ||
        (bot.economy.econLevel === 2 && myArmyValue >= 65) ||
        (bot.economy.econLevel === 3 && myArmyValue >= 105) ||
        (bot.economy.econLevel === 4 && myArmyValue >= 150))
    ) {
      bot.posture = 'boom';
    } else if (primaryRival.bunkersAndTrenches >= 2 && mySiegeCapable < 2) {
      bot.posture = 'siege';
    } else if (primaryRival.isDistracted || primaryRival.hqHpRatio < 0.6) {
      bot.posture = 'opportunist';
    } else if (myArmyValue >= primaryRival.homeDefenseValue * 1.15 && myActiveUnits.length >= params.minWaveSize) {
      bot.posture = 'counter_attack';
    } else {
      bot.posture = 'rally';
    }

    // 1. High-Frequency Tactical Micro (Hard & Extreme, mild on Medium)
    if (bot.microTimer <= 0) {
      bot.microTimer = params.microInterval;

      if (params.usesGarrisons) {
        runGarrisonMicro(bot, myActiveUnits, myBuildings, myHq, threatsNearHq.length > 0, cb);
      }
      if (params.usesSappers) {
        runSapperAndRepairMicro(myActiveUnits, myBuildings, myHq, totalThreatNearHq, cb);
      }
      if (params.usesTransports) {
        runTransportMicro(myActiveUnits, targetHq, map, cb);
      }
      if (params.usesKiting) {
        runRangedKitingMicro(bot, myActiveUnits, profiles, myHq, map, cb);
      }
      if (params.focusFires && threatsNearHq.length > 0) {
        runBaseDefenseFocusMicro(myActiveUnits, threatsNearHq, myHq, cb);
      }
      if (params.usesPlateauControl && threatsNearHq.length === 0) {
        runPlateauControlMicro(myActiveUnits, myHq, targetHq, map, cb);
      }
      if (params.usesPerimeterPatrol && !emergencyDefense) {
        runPerimeterPatrolMicro(bot, myActiveUnits, myHq, targetHq, map, cb);
      }
      if (params.usesAirRaids) {
        runAirStrikeMicro(bot, myActiveUnits, profiles, primaryRival, cb);
      }
      if (bot.difficulty !== 'easy') {
        runStage1SpecialtyMicro(bot, myActiveUnits, myBuildings, myHq, primaryRival, threatsNearHq, hqs, isHostileFn, proxyZones, cb);
      }
    }

    // 2. Strategic Think Cycle: Econ, Savings Planner, Construction, Recruitment
    if (bot.thinkTimer <= 0) {
      bot.thinkTimer = params.thinkInterval;

      // Clear expired savings goals so bots never deadlock
      if (bot.plannedGoal && bot.internalTime >= bot.plannedGoal.expiresAt) {
        bot.plannedGoal = null;
      }

      // Cancel non-defensive save during acute base emergency
      if (emergencyDefense && bot.plannedGoal && bot.plannedGoal.kind === 'econ') {
        bot.plannedGoal = null;
      }

      // 2a. Economy Upgrade Execution & Econ Planning
      if (bot.economy.econLevel < params.maxEcon) {
        const tier = ECONOMY_TIERS[bot.economy.econLevel];
        if (tier.upgradeCost !== null) {
          const canSafeBoom = !emergencyDefense && totalThreatNearHq < 38;
          if (bot.difficulty === 'medium') {
            // Medium upgrades naturally if it happens to have surplus gold and no immediate threat
            if (canSafeBoom && bot.economy.gold >= tier.upgradeCost + 8) {
              const res = upgradeEconomy(bot.economy);
              if (res.upgraded) {
                bot.economy = res.econ;
                myHq.econLevel = res.econ.econLevel;
              }
            }
          } else if (params.usesSavingsQueue) {
            // Hard & Extreme actively schedule econ upgrades in their savings queue!
            const gatesByLevel: Record<number, number> =
              bot.difficulty === 'extreme'
                ? { 0: 0, 1: 24, 2: 62, 3: 105, 4: 145 }
                : { 0: 0, 1: 40, 2: 85, 3: 135, 4: 185 };
            const armyGate = gatesByLevel[bot.economy.econLevel] ?? 185;

            if (canSafeBoom && myArmyValue >= armyGate) {
              if (bot.economy.gold >= tier.upgradeCost) {
                const res = upgradeEconomy(bot.economy);
                if (res.upgraded) {
                  bot.economy = res.econ;
                  myHq.econLevel = res.econ.econLevel;
                  if (bot.plannedGoal?.kind === 'econ') bot.plannedGoal = null;
                }
              } else if (!bot.plannedGoal) {
                bot.plannedGoal = {
                  kind: 'econ',
                  cost: tier.upgradeCost,
                  expiresAt: bot.internalTime + 42,
                };
              }
            }
          }
        }
      }

      // 2a-bis. HQ Roof Specialization Tree & Active HQ Strikes
      if (myHq.econLevel >= 2 && !myHq.hqBranch) {
        let chosenBranch: HqBranchId = 'bastion';
        if (totalEnemyAir >= 35 || emergencyDefense || myHq.hp < myHq.maxHp * 0.85) {
          chosenBranch = 'bastion';
        } else if (bot.doctrine === 'engineer' || bot.doctrine === 'air') {
          chosenBranch = 'command';
        } else if (
          bot.doctrine === 'assault' ||
          totalEnemyBunkers >= 2 ||
          totalEnemyInfantry >= 45
        ) {
          chosenBranch = 'barrage';
        } else {
          chosenBranch = bot.index % 3 === 0 ? 'bastion' : bot.index % 3 === 1 ? 'barrage' : 'command';
        }
        if (canSelectHqBranch(myHq, chosenBranch)) {
          if (cb.selectHqBranch) cb.selectHqBranch(myHq, chosenBranch);
          else myHq.hqBranch = chosenBranch;
        }
      }
      if (myHq.econLevel >= 4 && myHq.hqBranch && !myHq.hqFinal) {
        let chosenFinal: HqFinalId =
          myHq.hqBranch === 'bastion'
            ? totalEnemyAir >= 30 || totalEnemySplash >= 2
              ? 'bastion_aegis'
              : 'bastion_citadel'
            : myHq.hqBranch === 'barrage'
              ? bot.difficulty === 'extreme' || primaryRival.bunkersAndTrenches >= 2
                ? 'barrage_tactical'
                : 'barrage_salvo'
              : bot.difficulty === 'hard' || bot.difficulty === 'extreme'
                ? 'command_orbital'
                : 'command_industry';
        if (canSelectHqFinal(myHq, chosenFinal)) {
          if (cb.selectHqFinal) cb.selectHqFinal(myHq, chosenFinal);
          else applyHqFinalSelection(myHq, chosenFinal);
        }
      }
      if ((myHq.specialCooldown ?? 0) <= 0 && bot.difficulty !== 'easy') {
        if (myHq.hqFinal === 'barrage_tactical' && cb.fireTacticalMissile) {
          const highTarget =
            threatsNearHq[0] ??
            primaryRival.units.find((u) => UNIT_SPECS[u.specId].cost >= 80) ??
            primaryRival.hq;
          if (highTarget) {
            cb.fireTacticalMissile(myHq, { x: highTarget.x, y: highTarget.y });
          }
        } else if (myHq.hqFinal === 'command_orbital' && cb.fireOrbitalScan) {
          const scanTarget = threatsNearHq[0] ?? primaryRival.units[0] ?? primaryRival.hq;
          if (scanTarget) {
            cb.fireOrbitalScan(myHq, { x: scanTarget.x, y: scanTarget.y });
          }
        }
      }

      // 2b. Tactical Fortification Construction
      if (
        bot.buildTimer <= 0 &&
        myBuildings.length < params.maxBuildings &&
        (!bot.plannedGoal || bot.plannedGoal.kind === 'building') &&
        bot.posture !== 'boom'
      ) {
        bot.buildTimer = params.buildInterval;
        const bType = pickDesiredBuilding(
          bot,
          myBuildings,
          myUnits,
          totalEnemyAir,
          totalEnemyHeavy,
          threatsNearHq.length
        );
        if (bType) {
          const bSpec = BUILDING_SPECS[bType];
          if (bot.economy.gold >= bSpec.cost) {
            const spot = findBestBuildingSpot(
              bType,
              myHq,
              targetHq,
              map,
              buildings,
              hqs,
              isHostileFn
            );
            if (spot) {
              const placed = cb.placeBuilding(bType, spot.x, spot.y, bot.faction);
              if (placed) {
                bot.economy.gold -= bSpec.cost;
                bot.economy.totalSpent += bSpec.cost;
                if (bot.plannedGoal?.kind === 'building') bot.plannedGoal = null;
              }
            }
          } else if (
            params.usesSavingsQueue &&
            !emergencyDefense &&
            (bType === 'bunker' ||
              bType === 'repair_depot' ||
              bType === 'extractor' ||
              bType === 'missile_silo' ||
              bType === 'nuke_silo' ||
              (bType === 'sam_turret' && totalEnemyAir >= 36))
          ) {
            bot.plannedGoal = {
              kind: 'building',
              buildingType: bType,
              cost: bSpec.cost,
              expiresAt: bot.internalTime + 15,
            };
          }
        }
      }

      // 2c. Unit Recruitment with Savings Discipline & Matrix Counter-Assessment
      if (myActiveUnits.length < params.maxUnits) {
        const holdingForEcon = bot.plannedGoal?.kind === 'econ' && !emergencyDefense;
        const holdingForBuilding = bot.plannedGoal?.kind === 'building' && !emergencyDefense;

        if (!holdingForEcon && !holdingForBuilding) {
          let desiredId: UnitId;
          if (bot.plannedGoal?.kind === 'unit' && bot.plannedGoal.unitId && !emergencyDefense) {
            desiredId = bot.plannedGoal.unitId;
          } else {
            desiredId = pickDesiredUnit(
              bot,
              myHq,
              myUnits,
              primaryRival,
              totalEnemyAir,
              totalEnemyHeavy,
              totalEnemyInfantry,
              totalEnemyBunkers,
              threatsNearHq,
              emergencyDefense
            );
            if (
              params.usesSavingsQueue &&
              !emergencyDefense &&
              UNIT_SPECS[desiredId].cost > bot.economy.gold &&
              UNIT_SPECS[desiredId].cost <= bot.economy.maxGold
            ) {
              bot.plannedGoal = {
                kind: 'unit',
                unitId: desiredId,
                cost: UNIT_SPECS[desiredId].cost,
                expiresAt: bot.internalTime + 22,
              };
            }
          }

          const spec = UNIT_SPECS[desiredId];
          if (bot.economy.gold >= spec.cost) {
            const spawned = cb.spawnUnit(desiredId, bot.faction, bot.index);
            if (spawned) {
              bot.economy.gold -= spec.cost;
              bot.economy.totalSpent += spec.cost;
              bot.plannedGoal = null;

              assignInitialUnitRole(spawned);

              // Immediate garrison if base has open fort & defensive need
              if (params.usesGarrisons && spec.category === 'infantry' && !spec.canRepair) {
                const openFort = myBuildings.find(
                  (b) =>
                    b.hp > 0 &&
                    b.type === 'bunker' &&
                    BUILDING_SPECS[b.type].garrisonCapacity > b.garrisonIds.length
                );
                const garrisonChance =
                  threatsNearHq.length > 0
                    ? 0.9
                    : bot.difficulty === 'extreme'
                      ? 0.65
                      : 0.45;
                if (openFort && Math.random() < garrisonChance) {
                  cb.orderGarrison(spawned, openFort);
                }
              }
            }
          } else if (emergencyDefense) {
            // Immediate emergency spawn with whatever gold we have right now!
            const emergencyUnit = pickImmediateEmergencyCounter(
              bot.economy.gold,
              bot.economy.econLevel,
              threatsNearHq
            );
            if (emergencyUnit) {
              const eSpec = UNIT_SPECS[emergencyUnit];
              const spawned = cb.spawnUnit(emergencyUnit, bot.faction, bot.index);
              if (spawned) {
                bot.economy.gold -= eSpec.cost;
                bot.economy.totalSpent += eSpec.cost;
                bot.plannedGoal = null;
              }
            }
          }
        }
      }

      // 2d. Immediate Base Defense fallback for Easy/Medium
      if (threatsNearHq.length > 0) {
        const idleDefenders = myActiveUnits.filter(
          (u) => u.order === 'idle' && !UNIT_SPECS[u.specId].canRepair
        );
        if (idleDefenders.length > 0) {
          const threat = params.focusFires
            ? pickBestCounterTarget(idleDefenders[0], threatsNearHq)
            : threatsNearHq[0];
          cb.orderAttackUnit(idleDefenders, threat);
        }
      }
    }

    // 3. Coordinated Offensive Wave Execution (Attack-Move + Formations + Combined Arms)
    if (bot.waveTimer <= 0) {
      bot.waveTimer = params.waveInterval;

      const strikeForce = myActiveUnits.filter((u) => {
        const spec = UNIT_SPECS[u.specId];
        if (spec.canRepair) return false;
        if (u.order !== 'idle' && u.order !== 'move') return false;
        // Keep a dedicated AA/sniper picket if air/threats exist
        if (spec.category === 'air' && params.usesAirRaids) return false;
        return true;
      });

      const strikeValue = strikeForce.reduce((s, u) => s + getUnitValue(u), 0);
      const readyByStrength =
        strikeForce.length >= params.minWaveSize &&
        (strikeValue >= params.minWaveValue ||
          primaryRival.isDistracted ||
          primaryRival.hqHpRatio < 0.55);

      if (readyByStrength && !emergencyDefense) {
        const activePing =
          bot.activePingOrder && bot.internalTime < bot.activePingOrder.expiresAt
            ? bot.activePingOrder
            : null;
        const isAlliedToPlayer =
          battleMode === 'team' && !areFactionsHostile('player', bot.faction, battleMode, teamMap);

        if (isAlliedToPlayer && activePing && activePing.kind === 'rally') {
          const rallyDir = Math.atan2(activePing.y - myHq.y, activePing.x - myHq.x);
          const angleOff = (bot.index % 6) * ((Math.PI * 2) / 6);
          const rallyCenter = {
            x: Math.max(70, Math.min(map.width - 70, activePing.x + Math.cos(angleOff) * 44)),
            y: Math.max(70, Math.min(map.height - 70, activePing.y + Math.sin(angleOff) * 44)),
          };
          const slots = computeFormationPositions(rallyCenter, rallyDir, strikeForce, 'line', 34);
          for (const u of strikeForce) {
            const slot = slots.get(u.id) ?? rallyCenter;
            cb.orderAttackMove([u], slot.x, slot.y);
          }
        } else if (
          isAlliedToPlayer &&
          activePing &&
          activePing.kind === 'attack' &&
          activePing.areaRect
        ) {
          const rect = activePing.areaRect;
          const isHostileFn = (otherFaction: FactionId) =>
            areFactionsHostile(bot.faction, otherFaction, battleMode, teamMap);
          const areaUnit = units
            .filter(
              (u) =>
                u.hp > 0 &&
                !u.boardedInId &&
                isHostileFn(u.faction) &&
                u.x >= rect.x1 &&
                u.x <= rect.x2 &&
                u.y >= rect.y1 &&
                u.y <= rect.y2
            )
            .sort(
              (a, b) =>
                distance(a.x, a.y, activePing.x, activePing.y) -
                distance(b.x, b.y, activePing.x, activePing.y)
            )[0];
          const areaBld = !areaUnit
            ? buildings.find(
                (b) =>
                  b.hp > 0 &&
                  !b.isRuin &&
                  isHostileFn(b.faction) &&
                  b.x >= rect.x1 &&
                  b.x <= rect.x2 &&
                  b.y >= rect.y1 &&
                  b.y <= rect.y2
              )
            : undefined;
          const areaHq =
            !areaUnit && !areaBld
              ? hqs.find(
                  (h) =>
                    !h.destroyed &&
                    isHostileFn(h.faction) &&
                    h.x >= rect.x1 &&
                    h.x <= rect.x2 &&
                    h.y >= rect.y1 &&
                    h.y <= rect.y2
                )
              : undefined;
          if (areaUnit) {
            cb.orderAttackUnit(strikeForce, areaUnit);
          } else if (areaBld) {
            cb.orderAttackBuilding(strikeForce, areaBld);
          } else if (areaHq) {
            cb.orderAttackHq(strikeForce, areaHq);
          } else {
            const waveDir = Math.atan2(activePing.y - myHq.y, activePing.x - myHq.x);
            const slots = computeFormationPositions(
              { x: activePing.x, y: activePing.y },
              waveDir,
              strikeForce,
              'line',
              34
            );
            for (const u of strikeForce) {
              const slot = slots.get(u.id) ?? { x: activePing.x, y: activePing.y };
              cb.orderAttackMove([u], slot.x, slot.y);
            }
          }
        } else {
          executeOffensiveWave(
            bot,
            params,
            myHq,
            primaryRival,
            strikeForce,
            totalEnemySplash,
            map,
            cb
          );
          const fullPushThreshold =
            bot.difficulty === 'extreme' ? 6 : bot.difficulty === 'hard' ? 6 : 5;
          if (
            canEmitBotTeamRadio &&
            (strikeForce.length >= fullPushThreshold || primaryRival.hqHpRatio < 0.55) &&
            bot.internalTime >= (bot.radioAttackCooldownUntil ?? 0)
          ) {
            bot.radioAttackCooldownUntil = bot.internalTime + 34;
            cb.onTeamRadio?.(
              bot.faction,
              `Начинаю штурм базы ${targetHq.name}, поддержите!`,
              'milestone'
            );
          }
        }
      }
    }
  }
}

function assignInitialUnitRole(u: Unit) {
  const spec = UNIT_SPECS[u.specId];
  if (spec.canRepair || u.specId === 'inf_medic') {
    u.aiRole = 'repair';
  } else if (spec.category === 'air' && spec.subType !== 'transport_heli') {
    u.aiRole = 'air_raid';
  } else if (spec.armorClass === 'heavy' || spec.subType === 'apc') {
    u.aiRole = 'vanguard';
  } else if (
    u.specId === 'veh_armored_car' ||
    u.specId === 'veh_light_tank' ||
    u.specId === 'inf_saboteur' ||
    u.specId === 'inf_scout'
  ) {
    u.aiRole = 'flank';
  } else {
    u.aiRole = 'support';
  }
}

function executeOffensiveWave(
  bot: BotCommander,
  params: DifficultyParams,
  myHq: Headquarter,
  primaryRival: RivalProfile,
  strikeForce: Unit[],
  totalEnemySplash: number,
  map: MapData,
  cb: AiCallbacks
) {
  const targetHq = primaryRival.hq;
  const dirToTarget = Math.atan2(targetHq.y - myHq.y, targetHq.x - myHq.x);

  if (!params.usesAttackMove) {
    // Easy AI: uncoordinated small pushes directly toward HQ or random midpoint
    if (Math.random() < 0.55) {
      cb.orderAttackHq(strikeForce, targetHq);
    } else {
      cb.orderAttackMove(
        strikeForce,
        (myHq.x + targetHq.x) * 0.5 + (Math.random() - 0.5) * 200,
        (myHq.y + targetHq.y) * 0.5 + (Math.random() - 0.5) * 200
      );
    }
    return;
  }

  // Medium / Hard / Extreme: Pick smart formation and issue true attack_move!
  let formation: FormationType = 'line';
  if (totalEnemySplash >= 2 && (bot.difficulty === 'hard' || bot.difficulty === 'extreme')) {
    formation = 'dispersed';
  } else if (
    strikeForce.some((u) => UNIT_SPECS[u.specId].armorClass === 'heavy') &&
    (bot.difficulty === 'hard' || bot.difficulty === 'extreme')
  ) {
    formation = 'wedge';
  } else if (bot.difficulty === 'medium') {
    formation = Math.random() > 0.45 ? 'line' : 'column';
  }

  const distToTarget = distance(myHq.x, myHq.y, targetHq.x, targetHq.y);
  const fullPushThreshold =
    bot.difficulty === 'extreme' ? 6 : bot.difficulty === 'hard' ? 6 : 5;

  if (
    strikeForce.length >= fullPushThreshold ||
    primaryRival.isDistracted ||
    primaryRival.hqHpRatio < 0.55
  ) {
    // Full combined-arms attack-move directly through rival perimeter onto rival HQ!
    // Every unit will fight blockers, turrets, and defenders along the way before assaulting the HQ.
    const approachDist = Math.max(85, targetHq.radius + 45);
    const destX = targetHq.x - Math.cos(dirToTarget) * approachDist;
    const destY = targetHq.y - Math.sin(dirToTarget) * approachDist;
    const clamped = isPointOnIsland(map, destX, destY)
      ? { x: destX, y: destY }
      : { x: targetHq.x, y: targetHq.y };

    const slots = computeFormationPositions(
      clamped,
      dirToTarget,
      strikeForce,
      formation,
      bot.difficulty === 'extreme' ? 38 : 34
    );

    // Issue formation-offset attack_move per unit with targetHq fallback!
    for (const u of strikeForce) {
      const slot = slots.get(u.id) ?? clamped;
      cb.orderAttackMove([u], slot.x, slot.y, targetHq);
    }
  } else {
    // Forward staging / plateau pressure with attack_move so wave clears mid-map en route
    const stagingRatio =
      bot.difficulty === 'extreme' ? 0.68 : bot.difficulty === 'hard' ? 0.62 : 0.54;
    const lateralOffset =
      bot.rallyAngle * Math.min(180, distToTarget * 0.22);
    const stageX =
      myHq.x +
      (targetHq.x - myHq.x) * stagingRatio +
      Math.cos(dirToTarget + Math.PI / 2) * lateralOffset;
    const stageY =
      myHq.y +
      (targetHq.y - myHq.y) * stagingRatio +
      Math.sin(dirToTarget + Math.PI / 2) * lateralOffset;

    const clampedStage = isPointOnIsland(map, stageX, stageY)
      ? { x: stageX, y: stageY }
      : { x: (myHq.x + targetHq.x) * 0.5, y: (myHq.y + targetHq.y) * 0.5 };

    const slots = computeFormationPositions(
      clampedStage,
      dirToTarget,
      strikeForce,
      formation,
      36
    );
    for (const u of strikeForce) {
      const slot = slots.get(u.id) ?? clampedStage;
      cb.orderAttackMove([u], slot.x, slot.y);
    }
  }
}

function pickImmediateEmergencyCounter(
  gold: number,
  econLevel: EconLevel,
  threats: Unit[]
): UnitId | null {
  const hasHeavy = threats.some((t) => UNIT_SPECS[t.specId].armorClass === 'heavy');
  const hasLight = threats.some((t) => UNIT_SPECS[t.specId].armorClass === 'light');
  const hasAir = threats.some((t) => UNIT_SPECS[t.specId].category === 'air');

  const canBuy = (id: UnitId) =>
    (UNIT_SPECS[id].requiredEconLevel ?? 0) <= econLevel && gold >= UNIT_SPECS[id].cost;

  if (hasAir && canBuy('veh_sam')) return 'veh_sam';
  if (hasAir && canBuy('inf_manpads')) return 'inf_manpads';
  if ((hasHeavy || hasLight) && canBuy('veh_light_tank')) return 'veh_light_tank';
  if ((hasHeavy || hasLight) && canBuy('inf_atgm')) return 'inf_atgm';
  if ((hasHeavy || hasLight) && canBuy('inf_rpg')) return 'inf_rpg';
  if (threats.length >= 3 && canBuy('inf_mg')) return 'inf_mg';
  if (canBuy('inf_specops')) return 'inf_specops';
  if (canBuy('inf_scout')) return 'inf_scout';
  return null;
}

function pickDesiredUnit(
  bot: BotCommander,
  myHq: Headquarter,
  myUnits: Unit[],
  primaryRival: RivalProfile,
  totalEnemyAir: number,
  totalEnemyHeavy: number,
  totalEnemyInfantry: number,
  totalEnemyBunkers: number,
  threatsNearHq: Unit[],
  emergencyDefense: boolean
): UnitId {
  const diff = bot.difficulty;
  const econLvl = bot.economy.econLevel;

  // Easy AI: purely naive Tier-0/1 recruitment without matrix counters or saving
  if (diff === 'easy') {
    const easyRaw: UnitId[] =
      bot.doctrine === 'armor'
        ? ['inf_scout', 'inf_specops', 'veh_armored_car']
        : bot.doctrine === 'air' && econLvl >= 1
          ? ['inf_specops', 'inf_mg', 'air_light_heli']
          : ['inf_scout', 'inf_specops', 'inf_mg'];
    const easyPool = easyRaw.filter((id) => (UNIT_SPECS[id].requiredEconLevel ?? 0) <= econLvl);
    const affordable = easyPool.filter((id) => bot.economy.gold >= UNIT_SPECS[id].cost);
    if (affordable.length > 0) {
      return affordable[Math.floor(Math.random() * affordable.length)];
    }
    return 'inf_specops';
  }

  // Active emergency defense: prioritize best affordable counter right away
  if (emergencyDefense) {
    const immediate = pickImmediateEmergencyCounter(bot.economy.gold, econLvl, threatsNearHq);
    if (immediate) return immediate;
  }

  // Score every unlocked unit pragmatically using DAMAGE_MATRIX + battlefield telemetry
  const myCounts: Partial<Record<UnitId, number>> = {};
  let myHeavyCount = 0;
  let myAaCount = 0;
  let mySiegeCount = 0;
  let mySapperCount = 0;
  let myMedicCount = 0;
  let mySignalerCount = 0;
  let myVehicleCount = 0;
  let myAirCount = 0;

  for (const u of myUnits) {
    myCounts[u.specId] = (myCounts[u.specId] ?? 0) + 1;
    const spec = UNIT_SPECS[u.specId];
    if (spec.armorClass === 'heavy') myHeavyCount++;
    if (spec.damageType === 'aa') myAaCount++;
    if (isArtilleryUnitId(u.specId) || u.specId === 'air_bomber') mySiegeCount++;
    if (spec.canRepair) mySapperCount++;
    if (u.specId === 'inf_medic') myMedicCount++;
    if (spec.isSignaler) mySignalerCount++;
    if (spec.category === 'vehicle') myVehicleCount++;
    if (spec.category === 'air') myAirCount++;
  }

  const rivalAaThreat = primaryRival.aaTurrets * 35 + primaryRival.aaValue;
  const rivalTotalArmy = Math.max(40, primaryRival.armyValue);
  const infShare = primaryRival.infantryValue / rivalTotalArmy;
  const lightShare = primaryRival.lightValue / rivalTotalArmy;
  const heavyShare = primaryRival.heavyValue / rivalTotalArmy;
  const airShare = primaryRival.airValue / rivalTotalArmy;

  const rawPool: UnitId[] =
    diff === 'medium'
      ? [
          'inf_scout',
          'inf_specops',
          'inf_mg',
          'inf_rpg',
          'inf_sniper',
          'inf_medic',
          'inf_manpads',
          'veh_armored_car',
          'veh_apc',
          'veh_ifv',
          'veh_light_tank',
          'veh_mortar',
          'air_light_heli',
          'air_attack_heli',
          'air_fighter',
          'air_awacs',
        ]
      : [
          'inf_scout',
          'inf_specops',
          'inf_mg',
          'inf_rpg',
          'inf_sniper',
          'inf_flamer',
          'inf_medic',
          'inf_engineer',
          'inf_manpads',
          'inf_radio',
          'inf_atgm',
          'inf_saboteur',
          'veh_armored_car',
          'veh_apc',
          'veh_ifv',
          'veh_light_tank',
          'veh_sam',
          'veh_heavy_tank',
          'veh_mortar',
          'veh_command',
          'veh_spg',
          'veh_howitzer',
          'veh_mlrs',
          'veh_tos',
          'air_transport_heli',
          'air_light_heli',
          'air_attack_heli',
          'air_fighter',
          'air_attacker',
          'air_bomber',
          'air_awacs',
          'air_ew',
          'air_dropship',
          'air_interceptor',
          'air_gunship',
          'air_strat_bomber',
        ];

  const candidatePool = rawPool.filter(
    (id) => (UNIT_SPECS[id].requiredEconLevel ?? 0) <= econLvl
  );
  if (candidatePool.length === 0) candidatePool.push('inf_specops');

  let bestUnit: UnitId = candidatePool[0];
  let bestScore = -Infinity;

  for (const id of candidatePool) {
    const spec = UNIT_SPECS[id];
    // Medium doesn't save for units far above current gold
    if (diff === 'medium' && spec.cost > bot.economy.gold + 14) continue;

    let score = 0;
    const dps = spec.damage / Math.max(0.25, spec.reloadTime);
    const mat = DAMAGE_MATRIX[spec.damageType];

    // Expected combat value vs primary rival's real armor distribution
    const weightedMult =
      mat.infantry * (0.28 + infShare * 0.85) +
      mat.light * (0.22 + lightShare * 0.85) +
      mat.heavy * (0.22 + heavyShare * 1.05) +
      mat.fortification * (primaryRival.bunkersAndTrenches * 0.25) +
      (spec.targetDomain === 'air' || spec.targetDomain === 'both' ? airShare * 1.05 : 0);

    score += (dps * weightedMult * Math.sqrt(spec.maxHp / 100) * 1.6) / Math.max(10, spec.cost);

    // Diminishing returns so Hard/Extreme build true combined-arms armies
    const existingCount = myCounts[id] ?? 0;
    score -= existingCount * (diff === 'extreme' ? 3.4 : 2.5);

    // Never sit empty-handed saving for ultra-expensive tier-5/6 units before fielding initial core units
    if (myUnits.length < 2 && spec.cost > bot.economy.gold + 40) {
      score -= 22;
    }

    // Explicit Hard-Counter Adjustments
    if (totalEnemyAir >= 35 && myAaCount < Math.ceil(totalEnemyAir / 42)) {
      if (spec.damageType === 'aa') {
        score +=
          id === 'air_interceptor'
            ? 19
            : id === 'air_fighter'
              ? 18
              : id === 'veh_sam'
                ? 17
                : 13;
      }
    } else if (spec.targetDomain === 'air') {
      score -= 14;
    }

    if (totalEnemyHeavy >= 50 || primaryRival.heavyValue >= 45) {
      if (spec.damageType === 'ap') {
        score +=
          id === 'veh_heavy_tank'
            ? 11
            : id === 'air_attack_heli' || id === 'air_attacker' || id === 'inf_atgm'
              ? 12
              : id === 'veh_light_tank' || id === 'veh_ifv'
                ? 9
                : 8;
      }
      if (spec.damageType === 'kinetic') score -= 4;
    }

    if (totalEnemyInfantry >= 40) {
      if (
        spec.damageType === 'thermal' ||
        spec.damageType === 'explosive' ||
        id === 'inf_mg' ||
        id === 'inf_sniper' ||
        id === 'veh_mortar' ||
        id === 'air_gunship'
      ) {
        score += 7;
      }
    }

    if (totalEnemyBunkers >= 2 || primaryRival.bunkersAndTrenches >= 2) {
      if (isArtilleryUnitId(id)) score += mySiegeCount < 2 ? 18 : 6;
      if (id === 'air_bomber' || id === 'air_strat_bomber') {
        score += rivalAaThreat < 55 ? 16 : 3;
      }
      if (id === 'inf_flamer' || id === 'inf_saboteur') score += 9;
    }

    // Combined-Arms Army Synergy (Hard & Extreme)
    if (diff === 'hard' || diff === 'extreme') {
      if (id === 'inf_engineer') {
        if (myVehicleCount >= 2 && mySapperCount < (diff === 'extreme' ? 2 : 1)) {
          score += 11;
        } else if (mySapperCount >= 1) {
          score -= 10;
        }
      }
      if (id === 'inf_medic') {
        if (myUnits.length >= 4 && myMedicCount < 1) score += 9;
        else if (myMedicCount >= 1) score -= 9;
      }
      if (spec.isSignaler) {
        if ((mySiegeCount >= 1 || myHq.hqFinal === 'barrage_salvo' || econLvl >= 4) && mySignalerCount < 2) {
          score += id === 'air_awacs' ? 12 : 10;
        } else if (mySignalerCount >= 2) {
          score -= 12;
        }
      }
      if (id === 'air_ew') {
        if (rivalAaThreat >= 30 && (myCounts.air_ew ?? 0) === 0) score += 11;
        else score -= 10;
      }
      if (id === 'air_gunship' && rivalAaThreat < 65 && (myCounts.air_gunship ?? 0) === 0) {
        score += 10;
      }
      if (id === 'air_strat_bomber' && (myCounts.air_strat_bomber ?? 0) === 0 && econLvl >= 5) {
        score += 11;
      }
      if (
        (id === 'veh_heavy_tank' || id === 'veh_light_tank' || id === 'veh_ifv') &&
        econLvl >= 2 &&
        myHeavyCount < 3
      ) {
        score += id === 'veh_heavy_tank' && econLvl >= 4 ? 11 : 8;
      }
      if ((isArtilleryUnitId(id) || id === 'inf_sniper') && myHeavyCount >= 1 && mySiegeCount < 2) {
        score += 7;
      }
      if (spec.category === 'air' && spec.damageType !== 'aa' && !spec.isSignaler && id !== 'air_ew') {
        if (rivalAaThreat >= 65 && id !== 'air_strat_bomber') score -= 11;
        else if (rivalAaThreat <= 20 && econLvl >= 2 && myAirCount < 3) score += 7;
      }
      if (id === 'air_transport_heli' || id === 'air_dropship') {
        score +=
          myUnits.length >= 6 &&
          (myCounts[id] ?? 0) === 0 &&
          (bot.doctrine === 'engineer' || bot.doctrine === 'air')
            ? 5
            : -14;
      }
    }

    if (bot.doctrine === 'armor' && spec.subType === 'tank') score += 2.5;
    if (bot.doctrine === 'air' && spec.category === 'air') score += 3.0;
    if (
      bot.doctrine === 'assault' &&
      (spec.subType === 'apc' || id === 'inf_sniper' || id === 'inf_mg' || id === 'inf_flamer')
    ) {
      score += 2.2;
    }
    if (
      bot.doctrine === 'engineer' &&
      (isArtilleryUnitId(id) || id === 'inf_engineer' || id === 'veh_command' || id === 'air_awacs')
    ) {
      score += 2.2;
    }

    score += Math.random() * (diff === 'extreme' ? 1.4 : 2.6);

    if (score > bestScore) {
      bestScore = score;
      bestUnit = id;
    }
  }

  return bestUnit;
}

function pickDesiredBuilding(
  bot: BotCommander,
  myBuildings: Building[],
  myUnits: Unit[],
  totalEnemyAir: number,
  totalEnemyHeavy: number,
  threatsNearHqCount: number
): BuildingType | null {
  const econLvl = bot.economy.econLevel;
  const isUnlocked = (b: BuildingType) =>
    (BUILDING_SPECS[b].requiredEconLevel ?? 0) <= econLvl &&
    canBuildUnderFactionLimit(myBuildings, bot.faction, b).ok;

  if (bot.difficulty === 'easy') {
    return myBuildings.length < 2 ? 'pillbox' : null;
  }

  const samCount = myBuildings.filter((b) => b.type === 'sam_turret').length;
  const depotCount = myBuildings.filter((b) => b.type === 'repair_depot').length;
  const bunkerCount = myBuildings.filter((b) => b.type === 'bunker').length;
  const pillboxCount = myBuildings.filter((b) => b.type === 'pillbox').length;
  const atCount = myBuildings.filter((b) => b.type === 'at_turret').length;
  const extractorCount = myBuildings.filter((b) => b.type === 'extractor').length;
  const relayCount = myBuildings.filter((b) => b.type === 'relay_post').length;
  const radarCount = myBuildings.filter((b) => b.type === 'radar_station').length;
  const proCount = myBuildings.filter((b) => b.type === 'pro_station').length;
  const artPosCount = myBuildings.filter((b) => b.type === 'artillery_pos').length;

  const myVehicleCount = myUnits.filter((u) => UNIT_SPECS[u.specId].category === 'vehicle').length;

  // 1. Economic Extractors early/mid when safe and guarded by an initial force
  const desiredExtractors = bot.difficulty === 'extreme' ? 4 : bot.difficulty === 'hard' ? 3 : 2;
  if (
    threatsNearHqCount === 0 &&
    extractorCount < desiredExtractors &&
    myUnits.length >= Math.max(2, extractorCount * 2) &&
    isUnlocked('extractor')
  ) {
    return 'extractor';
  }

  // 2. AA / SAM defense
  if (totalEnemyAir >= 32 && samCount < 1 && isUnlocked('sam_turret')) {
    return 'sam_turret';
  }

  // 3. Core perimeter bunker & pillbox
  if (bunkerCount < 1 && isUnlocked('bunker') && (threatsNearHqCount > 0 || myBuildings.length < 3)) {
    return 'bunker';
  }
  if (pillboxCount < 2 && isUnlocked('pillbox') && threatsNearHqCount > 0) {
    return 'pillbox';
  }

  // 4. Repair depot
  if (
    (bot.difficulty === 'hard' || bot.difficulty === 'extreme') &&
    depotCount < 1 &&
    isUnlocked('repair_depot') &&
    (myVehicleCount >= 2 || bot.doctrine === 'armor')
  ) {
    return 'repair_depot';
  }

  // 5. Anti-tank turret against armor pushes
  if (totalEnemyHeavy >= 50 && atCount < (bot.difficulty === 'extreme' ? 2 : 1) && isUnlocked('at_turret')) {
    return 'at_turret';
  }

  // 6. Second SAM battery in late/air threat matches
  if (
    (totalEnemyAir >= 55 || (bot.difficulty === 'extreme' && bot.internalTime > 55)) &&
    samCount < (bot.difficulty === 'extreme' ? 2 : 1) &&
    isUnlocked('sam_turret')
  ) {
    return 'sam_turret';
  }

  // 7. Territory relay post, radar, PRO, artillery position
  if (bot.difficulty !== 'medium' && relayCount < 1 && isUnlocked('relay_post') && econLvl >= 2) {
    return 'relay_post';
  }
  if (bot.difficulty !== 'medium' && radarCount < 1 && isUnlocked('radar_station')) {
    return 'radar_station';
  }
  if (bot.difficulty !== 'medium' && proCount < 1 && isUnlocked('pro_station')) {
    return 'pro_station';
  }
  if (bot.difficulty !== 'medium' && artPosCount < 1 && isUnlocked('artillery_pos')) {
    return 'artillery_pos';
  }

  // 8. Strategic Silos (Hard/Extreme)
  if (bot.difficulty === 'extreme' && isUnlocked('nuke_silo') && myUnits.some((u) => UNIT_SPECS[u.specId].isSignaler)) {
    return 'nuke_silo';
  }
  if ((bot.difficulty === 'hard' || bot.difficulty === 'extreme') && isUnlocked('missile_silo')) {
    return 'missile_silo';
  }

  if (bunkerCount < (bot.difficulty === 'extreme' ? 2 : 1) && isUnlocked('bunker')) {
    return 'bunker';
  }
  if (pillboxCount < 3 && isUnlocked('pillbox')) return 'pillbox';
  return null;
}

function findBestBuildingSpot(
  bType: BuildingType,
  myHq: Headquarter,
  targetHq: Headquarter,
  map: MapData,
  buildings: Building[],
  allHqs: Headquarter[],
  isHostile: (a: FactionId, b: FactionId) => boolean
): Vec2 | null {
  const bSpec = BUILDING_SPECS[bType];
  const baseDir = Math.atan2(targetHq.y - myHq.y, targetHq.x - myHq.x);

  const isBackline =
    bType === 'repair_depot' ||
    bType === 'radar_station' ||
    bType === 'artillery_pos' ||
    bType === 'missile_silo' ||
    bType === 'nuke_silo' ||
    bType === 'extractor' ||
    bType === 'pro_station';
  const isRelay = bType === 'relay_post';
  const candidateOffsets = isBackline
    ? [0.4, -0.4, 0.9, -0.9, 1.4, -1.4, 0, 2.2, -2.2]
    : [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4];

  const effRadius = getHqCombatProfile(myHq).territoryMult * myHq.territoryRadius;
  const maxBuildableDist = isRelay ? effRadius * 1.35 : Math.max(95, effRadius - bSpec.radius - 14);
  const rawFactors = isRelay
    ? [0.85, 1.05, 1.22]
    : isBackline
      ? [0.3, 0.42, 0.54]
      : [0.45, 0.6, 0.76];
  const distRanges = rawFactors.map((f) =>
    Math.min(
      maxBuildableDist,
      Math.max(myHq.radius + bSpec.radius + 26, Math.round(effRadius * f))
    )
  );

  for (const dist of distRanges) {
    for (const off of candidateOffsets) {
      const a = baseDir + off + (Math.random() - 0.5) * 0.14;
      const bx = myHq.x + Math.cos(a) * dist;
      const by = myHq.y + Math.sin(a) * dist;
      const check = canPlaceBuilding(
        map,
        myHq,
        buildings,
        bx,
        by,
        bSpec.radius,
        (x, y) => isPointOnIsland(map, x, y),
        allHqs,
        isHostile,
        bType
      );
      if (check.ok) {
        return { x: bx, y: by };
      }
    }
  }
  return null;
}

export function pickBestCounterTarget(attacker: Unit, candidates: Unit[]): Unit {
  const aSpec = UNIT_SPECS[attacker.specId];
  let best = candidates[0];
  let bestScore = -Infinity;

  for (const target of candidates) {
    const tSpec = UNIT_SPECS[target.specId];
    if (!canUnitTargetSpec(aSpec, tSpec)) continue;

    const matrixMult = DAMAGE_MATRIX[aSpec.damageType][tSpec.armorClass];
    const targetDps = tSpec.damage / Math.max(0.25, tSpec.reloadTime);
    const dist = distance(attacker.x, attacker.y, target.x, target.y);

    const score =
      matrixMult * 95 +
      targetDps * 1.4 +
      (tSpec.splashRadius >= 24 ? 45 : 0) +
      (1 - target.hp / Math.max(1, target.maxHp)) * 55 -
      dist * 0.14;

    if (score > bestScore) {
      bestScore = score;
      best = target;
    }
  }
  return best;
}

function runGarrisonMicro(
  bot: BotCommander,
  myActiveUnits: Unit[],
  myBuildings: Building[],
  myHq: Headquarter,
  underThreat: boolean,
  cb: AiCallbacks
) {
  const openForts = myBuildings.filter(
    (b) =>
      b.hp > 0 &&
      b.type === 'bunker' &&
      BUILDING_SPECS[b.type].garrisonCapacity > b.garrisonIds.length
  );
  if (openForts.length === 0) return;

  const candidates = myActiveUnits.filter(
    (u) =>
      u.order === 'idle' &&
      UNIT_SPECS[u.specId].category === 'infantry' &&
      !UNIT_SPECS[u.specId].canRepair &&
      distance(u.x, u.y, myHq.x, myHq.y) < 420
  );

  for (const fort of openForts) {
    if (candidates.length === 0) break;
    if (!underThreat && bot.difficulty === 'medium' && Math.random() > 0.5) continue;
    // Prefer snipers, MG, AT inside bunkers for +20% range and -65% cover!
    candidates.sort((a, b) => {
      const rank = (id: UnitId) =>
        id === 'inf_mg' || id === 'inf_sniper' || id === 'inf_rpg' || id === 'inf_atgm' ? 0 : 1;
      return rank(a.specId) - rank(b.specId);
    });
    const inf = candidates.shift();
    if (inf) cb.orderGarrison(inf, fort);
  }
}

function runBaseDefenseFocusMicro(
  myActiveUnits: Unit[],
  threatsNearHq: Unit[],
  myHq: Headquarter,
  cb: AiCallbacks
) {
  const defenders = myActiveUnits.filter(
    (u) =>
      (u.order === 'idle' || u.order === 'move') &&
      !UNIT_SPECS[u.specId].canRepair &&
      distance(u.x, u.y, myHq.x, myHq.y) < 580
  );
  for (const def of defenders) {
    const target = pickBestCounterTarget(def, threatsNearHq);
    if (canUnitTargetSpec(UNIT_SPECS[def.specId], UNIT_SPECS[target.specId])) {
      cb.orderAttackUnit([def], target);
    }
  }
}

function runRangedKitingMicro(
  bot: BotCommander,
  myActiveUnits: Unit[],
  profiles: RivalProfile[],
  myHq: Headquarter,
  map: MapData,
  cb: AiCallbacks
) {
  const allEnemies = profiles.flatMap((p) => p.units);
  if (allEnemies.length === 0) return;

  for (const u of myActiveUnits) {
    const spec = UNIT_SPECS[u.specId];
    // Kiting applies to fragile long-range specialists
    const isKiter =
      u.specId === 'inf_sniper' ||
      u.specId === 'veh_spg' ||
      u.specId === 'veh_mlrs' ||
      u.specId === 'inf_atgm' ||
      u.specId === 'air_attack_heli';
    if (!isKiter) continue;
    if (u.reloadTimer <= 0.25) continue; // Only reposition between shots!

    const nearestThreat = allEnemies
      .filter(
        (e) =>
          UNIT_SPECS[e.specId].targetDomain !== 'air' &&
          distance(u.x, u.y, e.x, e.y) < spec.range * 0.52
      )
      .sort((a, b) => distance(u.x, u.y, a.x, a.y) - distance(u.x, u.y, b.x, b.y))[0];

    if (nearestThreat) {
      const awayX = u.x - nearestThreat.x;
      const awayY = u.y - nearestThreat.y;
      const len = Math.hypot(awayX, awayY) || 1;
      const stepDist = bot.difficulty === 'extreme' ? 75 : 55;
      const rx =
        u.x +
        (awayX / len) * stepDist * 0.7 +
        ((myHq.x - u.x) / Math.max(100, distance(u.x, u.y, myHq.x, myHq.y))) * stepDist * 0.3;
      const ry =
        u.y +
        (awayY / len) * stepDist * 0.7 +
        ((myHq.y - u.y) / Math.max(100, distance(u.x, u.y, myHq.x, myHq.y))) * stepDist * 0.3;
      if (spec.category === 'air' || isPointOnIsland(map, rx, ry)) {
        const slots = new Map<string, Vec2>([[u.id, { x: rx, y: ry }]]);
        cb.orderMoveSlots([u], slots);
      }
    }
  }
}

function runPlateauControlMicro(
  myActiveUnits: Unit[],
  myHq: Headquarter,
  targetHq: Headquarter,
  map: MapData,
  cb: AiCallbacks
) {
  const plateaus = map.obstacles.filter((o) => o.type === 'plateau');
  if (plateaus.length === 0) return;

  const hqDist = distance(myHq.x, myHq.y, targetHq.x, targetHq.y);
  // Find best forward plateau between myHq and targetHq
  const strategicPlateau = plateaus
    .filter((p) => {
      const dMine = distance(p.x, p.y, myHq.x, myHq.y);
      const dEnemy = distance(p.x, p.y, targetHq.x, targetHq.y);
      return dMine > 150 && dMine < hqDist * 0.75 && dEnemy < hqDist * 0.9;
    })
    .sort((a, b) => distance(a.x, a.y, myHq.x, myHq.y) - distance(b.x, b.y, myHq.x, myHq.y))[0];

  if (!strategicPlateau) return;

  const longRangeIdle = myActiveUnits.filter(
    (u) =>
      u.order === 'idle' &&
      (u.specId === 'inf_sniper' || u.specId === 'veh_spg' || u.specId === 'inf_atgm') &&
      distance(u.x, u.y, strategicPlateau.x, strategicPlateau.y) > strategicPlateau.radius * 0.9
  );
  if (longRangeIdle.length > 0) {
    cb.orderAttackMove(
      longRangeIdle.slice(0, 2),
      strategicPlateau.x,
      strategicPlateau.y
    );
  }
}

function runAirStrikeMicro(
  bot: BotCommander,
  myActiveUnits: Unit[],
  profiles: RivalProfile[],
  primaryRival: RivalProfile,
  cb: AiCallbacks
) {
  const idleAir = myActiveUnits.filter(
    (u) =>
      UNIT_SPECS[u.specId].category === 'air' &&
      UNIT_SPECS[u.specId].subType !== 'transport_heli' &&
      UNIT_SPECS[u.specId].subType !== 'dropship' &&
      u.order === 'idle'
  );
  if (idleAir.length === 0) return;

  const allEnemyAir = profiles.flatMap((p) =>
    p.units.filter((u) => UNIT_SPECS[u.specId].category === 'air')
  );

  // 1. Fighters & Interceptors prioritize enemy air targets (strat bombers/AWACS/gunships first for Interceptors)
  const interceptors = idleAir.filter(
    (u) => u.specId === 'air_fighter' || u.specId === 'air_interceptor'
  );
  if (interceptors.length > 0 && allEnemyAir.length > 0) {
    for (const jet of interceptors) {
      const jetSpec = UNIT_SPECS[jet.specId];
      const ranked = [...allEnemyAir].sort(
        (a, b) =>
          scoreAirTargetForSpec(jetSpec, b) -
          scoreAirTargetForSpec(jetSpec, a)
      );
      if (ranked[0]) {
        cb.orderAttackUnit([jet], ranked[0]);
      }
    }
  }

  // 2. AWACS & EW support aircraft fly toward the forward edge of primary rival without diving HQ
  const supportAir = idleAir.filter((u) => u.specId === 'air_awacs' || u.specId === 'air_ew');
  if (supportAir.length > 0 && primaryRival.units.length > 0) {
    const anchor = primaryRival.units[0];
    const dir = Math.atan2(anchor.y - primaryRival.hq.y, anchor.x - primaryRival.hq.x);
    const orbitPt = {
      x: anchor.x + Math.cos(dir) * 140,
      y: anchor.y + Math.sin(dir) * 140,
    };
    const slots = new Map<string, Vec2>(supportAir.map((u) => [u.id, orbitPt]));
    cb.orderMoveSlots(supportAir, slots);
  }

  // 3. Strike aircraft hunt high-value ground targets or exposed HQ
  const strikers = idleAir.filter(
    (u) =>
      UNIT_SPECS[u.specId].targetDomain !== 'air' &&
      u.specId !== 'air_awacs' &&
      u.specId !== 'air_ew'
  );
  if (strikers.length >= (bot.difficulty === 'extreme' ? 2 : 1)) {
    const targetHq = primaryRival.hq;
    const highValueGround = primaryRival.units.filter(
      (u) =>
        UNIT_SPECS[u.specId].category !== 'air' &&
        (UNIT_SPECS[u.specId].armorClass === 'heavy' || isArtilleryUnitId(u.specId))
    );

    if (highValueGround.length > 0) {
      const best = pickBestCounterTarget(strikers[0], highValueGround);
      cb.orderAttackUnit(strikers, best);
    } else if (primaryRival.aaTurrets <= 1 || strikers.length >= 3) {
      cb.orderAttackMove(strikers, targetHq.x, targetHq.y, targetHq);
    }
  }
}

function runStage1SpecialtyMicro(
  bot: BotCommander,
  myActiveUnits: Unit[],
  myBuildings: Building[],
  myHq: Headquarter,
  primaryRival: RivalProfile,
  threatsNearHq: Unit[],
  allHqs: Headquarter[],
  isHostile: (a: FactionId, b: FactionId) => boolean,
  proxyZones: ProxyZone[],
  cb: AiCallbacks
) {
  void allHqs;
  // 1. Deploy Proxy zone when Signalers (inf_radio / veh_command / air_awacs) are available
  if (cb.deployProxy) {
    const hasArtilleryOrSilo =
      myHq.hqFinal === 'barrage_salvo' ||
      myHq.hqFinal === 'barrage_tactical' ||
      myActiveUnits.some((u) => UNIT_SPECS[u.specId].proxyBoosted) ||
      myBuildings.some((b) => b.type === 'missile_silo' || b.type === 'nuke_silo' || b.type === 'artillery_pos');
    if (hasArtilleryOrSilo) {
      const signalers = myActiveUnits.filter(
        (u) => UNIT_SPECS[u.specId].isSignaler && (u.proxyCooldown ?? 0) <= 0
      );
      const priorityEnemy = threatsNearHq[0] ?? primaryRival.units[0] ?? primaryRival.hq;
      for (const sig of signalers) {
        if (priorityEnemy && distance(sig.x, sig.y, priorityEnemy.x, priorityEnemy.y) < 480) {
          cb.deployProxy(sig, { x: priorityEnemy.x, y: priorityEnemy.y });
          break;
        }
      }
    }
  }

  // 2. Howitzer Deploy / Pack management
  if (cb.toggleHowitzerDeploy) {
    for (const u of myActiveUnits) {
      if (u.specId !== 'veh_howitzer') continue;
      const dEnemy = threatsNearHq[0]
        ? distance(u.x, u.y, threatsNearHq[0].x, threatsNearHq[0].y)
        : distance(u.x, u.y, primaryRival.hq.x, primaryRival.hq.y);
      const state = u.deployState ?? 'packed';
      if (state === 'packed' && u.order !== 'move' && dEnemy <= UNIT_SPECS.veh_howitzer.range * 1.1) {
        cb.toggleHowitzerDeploy(u);
      } else if (state === 'deployed' && u.order === 'move' && dEnemy > UNIT_SPECS.veh_howitzer.range * 1.25) {
        cb.toggleHowitzerDeploy(u);
      }
    }
  }

  // 3. Missile Silos & Nuke Silos (Stage 2)
  const strikeTarget = threatsNearHq[0] ?? primaryRival.units[0] ?? primaryRival.hq;
  if (strikeTarget) {
    const isFriendly = (a: FactionId, b: FactionId) => !isHostile(a, b);
    for (const b of myBuildings) {
      if (b.underConstruction || b.isRuin || b.hp <= 0) continue;
      if (b.type === 'missile_silo' && cb.fireSiloMissile) {
        const chk = canSiloFireAt(b, { x: strikeTarget.x, y: strikeTarget.y }, proxyZones, isFriendly, bot.economy.gold);
        if (chk.ok && cb.fireSiloMissile(b, { x: strikeTarget.x, y: strikeTarget.y })) {
          bot.economy.gold -= BUILDING_SPECS.missile_silo.launchCost ?? 40;
          break;
        }
      } else if (b.type === 'nuke_silo' && cb.fireNukeSilo) {
        const nukeTarget = primaryRival.units.length >= 2 ? primaryRival.units[0] : primaryRival.hq;
        const chk = canSiloFireAt(b, { x: nukeTarget.x, y: nukeTarget.y }, proxyZones, isFriendly, bot.economy.gold);
        if (chk.ok && cb.fireNukeSilo(b, { x: nukeTarget.x, y: nukeTarget.y })) {
          bot.economy.gold -= BUILDING_SPECS.nuke_silo.launchCost ?? 120;
          break;
        }
      }
    }
  }
}

function runSapperAndRepairMicro(
  myUnits: Unit[],
  myBuildings: Building[],
  myHq: Headquarter,
  totalThreatNearHq: number,
  cb: AiCallbacks
) {
  const sappers = myUnits.filter((u) => UNIT_SPECS[u.specId].canRepair && u.order === 'idle');
  for (const s of sappers) {
    if (myHq.hp < myHq.maxHp * 0.9) {
      cb.orderRepairHq(s, myHq);
      continue;
    }
    const damagedVeh = myUnits
      .filter(
        (u) =>
          u.id !== s.id &&
          UNIT_SPECS[u.specId].category === 'vehicle' &&
          u.hp < u.maxHp * 0.85 &&
          distance(s.x, s.y, u.x, u.y) < 480
      )
      .sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];

    if (damagedVeh) {
      cb.orderRepairUnit(s, damagedVeh);
      continue;
    }
    const damagedBld = myBuildings.find(
      (b) => b.hp < b.maxHp * 0.85 && distance(s.x, s.y, b.x, b.y) < 420
    );
    if (damagedBld) {
      cb.orderRepairBuilding(s, damagedBld);
    }
  }

  // Send battered armor back to repair depot to heal instead of throwing it away
  const depot = myBuildings.find((b) => BUILDING_SPECS[b.type].repairsVehicles);
  if (depot && totalThreatNearHq < 50) {
    for (const u of myUnits) {
      if (
        (u.order === 'idle' || u.order === 'move') &&
        UNIT_SPECS[u.specId].category === 'vehicle' &&
        u.hp < u.maxHp * 0.44 &&
        distance(u.x, u.y, depot.x, depot.y) > depot.radius + 54
      ) {
        cb.orderDockDepot(u, depot);
      }
    }
  }
}

function runTransportMicro(
  myUnits: Unit[],
  targetHq: Headquarter,
  map: MapData,
  cb: AiCallbacks
) {
  for (const trans of myUnits) {
    const spec = UNIT_SPECS[trans.specId];
    if (!spec.transportCapacity || spec.transportCapacity <= 0) continue;

    if (
      trans.passengers.length < spec.transportCapacity &&
      distance(trans.x, trans.y, targetHq.x, targetHq.y) > 420
    ) {
      const candidatePassenger = myUnits.find((u) => {
        if (u.id === trans.id || u.order !== 'idle') return false;
        if (UNIT_SPECS[u.specId].canRepair) return false;
        if (distance(u.x, u.y, trans.x, trans.y) >= 240) return false;
        return canUnitBoardTransport(u, trans, myUnits);
      });
      if (candidatePassenger) {
        cb.orderBoard(candidatePassenger, trans);
      }
    }

    if (
      trans.passengers.length > 0 &&
      distance(trans.x, trans.y, targetHq.x, targetHq.y) <= 320 &&
      isPointOnIsland(map, trans.x, trans.y)
    ) {
      cb.orderUnload(trans);
    }
  }
}

function buildPerimeterArcRoute(
  myHq: Headquarter,
  targetHq: Headquarter,
  map: MapData,
  radius: number,
  angleOffsets: number[],
  requirePassableGround: boolean
): Vec2[] {
  const baseDir = Math.atan2(targetHq.y - myHq.y, targetHq.x - myHq.x);
  const route: Vec2[] = [];

  for (const offset of angleOffsets) {
    const a = baseDir + offset;
    const rawX = Math.max(70, Math.min(map.width - 70, myHq.x + Math.cos(a) * radius));
    const rawY = Math.max(70, Math.min(map.height - 70, myHq.y + Math.sin(a) * radius));
    if (!requirePassableGround) {
      route.push({ x: rawX, y: rawY });
      continue;
    }
    if (!isPointOnIsland(map, rawX, rawY)) continue;
    const blocked = map.obstacles.some(
      (o) =>
        o.type !== 'plateau' &&
        Math.hypot(rawX - o.x, rawY - o.y) <= o.radius + 22
    );
    if (!blocked) {
      route.push({ x: rawX, y: rawY });
    }
  }

  return route;
}

function runPerimeterPatrolMicro(
  bot: BotCommander,
  myActiveUnits: Unit[],
  myHq: Headquarter,
  targetHq: Headquarter,
  map: MapData,
  cb: AiCallbacks
) {
  if (!cb.orderPatrol) return;

  const isGroundAa = (u: Unit) => u.specId === 'veh_sam' || u.specId === 'inf_manpads';
  const isPatrolCapableAir = (u: Unit) =>
    u.specId === 'air_fighter' ||
    u.specId === 'air_interceptor' ||
    u.specId === 'air_awacs' ||
    u.specId === 'air_ew' ||
    u.specId === 'air_light_heli';

  const desiredAa = bot.difficulty === 'extreme' ? 2 : 1;
  const currentAaPatrol = myActiveUnits.filter((u) => u.order === 'patrol' && isGroundAa(u)).length;
  if (currentAaPatrol < desiredAa) {
    const idleAa = myActiveUnits
      .filter(
        (u) =>
          u.order === 'idle' &&
          isGroundAa(u) &&
          distance(u.x, u.y, myHq.x, myHq.y) < 520
      )
      .slice(0, desiredAa - currentAaPatrol);

    if (idleAa.length > 0) {
      const groundRadius = Math.min(245, Math.max(150, myHq.territoryRadius * 0.62));
      idleAa.forEach((unit, idx) => {
        const slotIndex = currentAaPatrol + idx;
        const angles =
          slotIndex % 2 === 0 ? [-0.95, 0, 0.95] : [1.05, 0.15, -0.85];
        const route = buildPerimeterArcRoute(myHq, targetHq, map, groundRadius, angles, true);
        if (route.length >= 2) {
          cb.orderPatrol!([unit], route);
        }
      });
    }
  }

  const desiredAir = bot.difficulty === 'extreme' ? 2 : 1;
  const currentAirPatrol = myActiveUnits.filter(
    (u) => u.order === 'patrol' && UNIT_SPECS[u.specId].category === 'air'
  ).length;
  if (currentAirPatrol < desiredAir) {
    const idleAirPatrol = myActiveUnits
      .filter((u) => u.order === 'idle' && isPatrolCapableAir(u))
      .sort((a, b) => {
        const rank = (id: UnitId) =>
          id === 'air_interceptor' ? 0 : id === 'air_fighter' ? 1 : id === 'air_awacs' ? 2 : 3;
        return rank(a.specId) - rank(b.specId);
      })
      .slice(0, desiredAir - currentAirPatrol);

    if (idleAirPatrol.length > 0) {
      const airRadius = Math.min(340, Math.max(220, myHq.territoryRadius * 0.85));
      idleAirPatrol.forEach((unit, idx) => {
        const slotIndex = currentAirPatrol + idx;
        const angles =
          slotIndex % 2 === 0 ? [-1.15, 0, 1.15] : [1.25, -0.1, -1.25];
        const route = buildPerimeterArcRoute(myHq, targetHq, map, airRadius, angles, false);
        if (route.length >= 2) {
          cb.orderPatrol!([unit], route);
        }
      });
    }
  }
}
