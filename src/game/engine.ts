import {
  AiCallbacks,
  BotCommander,
  createBotCommanders,
  pickBestCounterTarget,
  updateBotCommanders,
} from './ai';
import {
  TACTICAL_PING_COLORS,
  TACTICAL_PING_LABELS,
  TACTICAL_PING_TTL_SEC,
  classifyContextPingAt,
  coordinateAlliedBotsOnPing,
} from './teamComms';
import { soundEngine } from './audio';
import {
  ARMOR_CLASS_LABELS,
  BUILDING_LIST,
  BUILDING_SPECS,
  DAMAGE_TYPE_LABELS,
  DEFAULT_STARTING_UNITS,
  ECONOMY_SPEED_OPTIONS,
  ECONOMY_TIERS,
  FACTION_COLORS,
  FORMATION_LABELS,
  getHqTurretStats,
  getMaxBotsForMapSize,
  GOLD_CAP,
  HQ_DESIGN_LABELS,
  UNIT_LIST,
  UNIT_SPECS,
} from './catalog';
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
  getCurrentFormationBaseAngle,
  hasAtLeastTwoTeams,
  isLineBlockedByObstacle,
  upgradeEconomy,
} from './combat';
import {
  distance,
  extendHqPositionsOnMap,
  generateIslandMap,
  isPointOnIsland,
  reshuffleBotPositionsOnMap,
} from './mapGen';
import { getNavDomainForSpec, GroundNavigationGrid } from './pathfinding';
import {
  advancePatrolWaypoint,
  COMBAT_STANCE_LABELS,
  distanceToPatrolRoute,
  getPatrolInterceptRadius,
  getUnitStance,
  MAX_PATROL_WAYPOINTS,
  propagateThreatAlert,
  ResolvedThreatTarget,
  shouldIdleUnitRespondToThreat,
} from './tactics';
import {
  cancelProductionQueueBatch,
  enqueueProductionUnits,
  shiftProductionQueueHead,
} from './productionQueue';
import {
  buildStructuredAttackChain,
  clearHqRallyPointsForMode,
  cloneHqRallyPoints,
  collectHostileTargetsInArea,
  createEmptyHqRallyPoints,
  findDominantHostileFaction,
  HQ_RALLY_MODE_BY_ID,
  MAX_HQ_RALLY_POINTS,
  normalizeAttackAreaRect,
  pickHqRallyPointForUnit,
  setOrAppendHqRallyPoint,
} from './tacticalCommands';
import {
  AutoUpgradeFeedback,
  BatchShortageMode,
  BattleMode,
  BotConfig,
  Building,
  BuildingType,
  ChatEntryCategory,
  ChatHistoryEntry,
  CombatStance,
  CoverDensity,
  Difficulty,
  DockFeedback,
  DockTab,
  EconLevel,
  EconomySpeedMultiplier,
  EconomyState,
  FactionId,
  FactionMatchStats,
  FormationType,
  GamePhase,
  GameSettings,
  GameStats,
  Headquarter,
  HotkeyHintsFeedback,
  HqDesignVariant,
  HqFeedback,
  HqHudInfo,
  HqRallyMode,
  HqRallyPoints,
  HudNoticeItem,
  HudNoticeTone,
  HudSnapshot,
  MapData,
  MapSizeLevel,
  ObserverBattleFormat,
  Particle,
  PatrolFeedback,
  PingFeedback,
  PlayerConfig,
  ProductionQueueBatch,
  Projectile,
  QueuedOrder,
  ScorchMark,
  SelectedUnitGroup,
  SquadFeedback,
  SquadFeedbackKind,
  StartingUnitsMap,
  TacticalPing,
  TacticalPingKind,
  TeamId,
  TerrainTemplate,
  UiTheme,
  Unit,
  UnitCategory,
  UnitId,
  Vec2,
} from './types';

const PARTICLE_POOL_SIZE = 420;
const MAX_SCORCH_MARKS = 80;
const SETTINGS_STORAGE_KEY = 'ostrov_placdarm_settings_v1';

const cloneStartingUnits = (units?: StartingUnitsMap): StartingUnitsMap => {
  const out: StartingUnitsMap = {};
  const src = units ?? DEFAULT_STARTING_UNITS;
  for (const [k, v] of Object.entries(src)) {
    if (typeof v === 'number' && v > 0) {
      out[k as UnitId] = Math.min(12, Math.floor(v));
    }
  }
  return out;
};

const createDefaultPlayerConfig = (): PlayerConfig => ({
  influenceScale: 1,
  startGold: null,
  startEconLevel: 0,
  startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS),
  economySpeed: 1,
});

const DEFAULT_BOT_CONFIGS: BotConfig[] = [
  { color: FACTION_COLORS[1].hex, difficulty: 'medium', team: 2, influenceScale: 1, startGold: null, startEconLevel: 0, startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS), economySpeed: 1 },
  { color: FACTION_COLORS[2].hex, difficulty: 'medium', team: 1, influenceScale: 1, startGold: null, startEconLevel: 0, startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS), economySpeed: 1 },
  { color: FACTION_COLORS[3].hex, difficulty: 'medium', team: 2, influenceScale: 1, startGold: null, startEconLevel: 0, startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS), economySpeed: 1 },
  { color: FACTION_COLORS[4].hex, difficulty: 'medium', team: 1, influenceScale: 1, startGold: null, startEconLevel: 0, startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS), economySpeed: 1 },
  { color: FACTION_COLORS[5].hex, difficulty: 'medium', team: 2, influenceScale: 1, startGold: null, startEconLevel: 0, startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS), economySpeed: 1 },
  { color: FACTION_COLORS[6].hex, difficulty: 'medium', team: 1, influenceScale: 1, startGold: null, startEconLevel: 0, startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS), economySpeed: 1 },
  { color: FACTION_COLORS[7].hex, difficulty: 'medium', team: 2, influenceScale: 1, startGold: null, startEconLevel: 0, startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS), economySpeed: 1 },
  { color: FACTION_COLORS[8].hex, difficulty: 'medium', team: 1, influenceScale: 1, startGold: null, startEconLevel: 0, startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS), economySpeed: 1 },
  { color: FACTION_COLORS[9].hex, difficulty: 'medium', team: 2, influenceScale: 1, startGold: null, startEconLevel: 0, startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS), economySpeed: 1 },
  { color: FACTION_COLORS[10].hex, difficulty: 'medium', team: 1, influenceScale: 1, startGold: null, startEconLevel: 0, startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS), economySpeed: 1 },
  { color: FACTION_COLORS[11].hex, difficulty: 'medium', team: 2, influenceScale: 1, startGold: null, startEconLevel: 0, startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS), economySpeed: 1 },
  { color: FACTION_COLORS[12].hex, difficulty: 'medium', team: 1, influenceScale: 1, startGold: null, startEconLevel: 0, startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS), economySpeed: 1 },
];

function loadSavedSettings(): GameSettings {
  try {
    if (typeof localStorage === 'undefined') {
      return {
        volume: 70,
        theme: 'light',
        showHotkeyHints: true,
        defaultAutoUpgradeHq: false,
        batchShortageMode: 'queue',
      };
    }
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return {
        volume: 70,
        theme: 'light',
        showHotkeyHints: true,
        defaultAutoUpgradeHq: false,
        batchShortageMode: 'queue',
      };
    }
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const vol =
      typeof parsed.volume === 'number'
        ? Math.max(0, Math.min(100, Math.round(parsed.volume)))
        : 70;
    const validThemes: UiTheme[] = ['light', 'dark', 'night', 'ocean'];
    const theme: UiTheme = validThemes.includes(parsed.theme as UiTheme)
      ? (parsed.theme as UiTheme)
      : 'light';
    const showHotkeyHints =
      typeof parsed.showHotkeyHints === 'boolean' ? parsed.showHotkeyHints : true;
    const defaultAutoUpgradeHq =
      typeof parsed.defaultAutoUpgradeHq === 'boolean' ? parsed.defaultAutoUpgradeHq : false;
    const validShortage: BatchShortageMode[] = ['queue', 'affordable', 'cancel'];
    const batchShortageMode: BatchShortageMode = validShortage.includes(
      parsed.batchShortageMode as BatchShortageMode
    )
      ? (parsed.batchShortageMode as BatchShortageMode)
      : 'queue';
    return { volume: vol, theme, showHotkeyHints, defaultAutoUpgradeHq, batchShortageMode };
  } catch {
    return {
      volume: 70,
      theme: 'light',
      showHotkeyHints: true,
      defaultAutoUpgradeHq: false,
      batchShortageMode: 'queue',
    };
  }
}

function saveSettings(settings: GameSettings) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return [isNaN(r) ? 29 : r, isNaN(g) ? 78 : g, isNaN(b) ? 216 : b];
  }
  const full = clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return [isNaN(r) ? 29 : r, isNaN(g) ? 78 : g, isNaN(b) ? 216 : b];
}

function lerpHexColor(fromHex: string, toHex: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const [r1, g1, b1] = parseHexRgb(fromHex);
  const [r2, g2, b2] = parseHexRgb(toHex);
  const r = Math.round(r1 + (r2 - r1) * clamped);
  const g = Math.round(g1 + (g2 - g1) * clamped);
  const b = Math.round(b1 + (b2 - b1) * clamped);
  const toHexByte = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}

export class GameEngine {
  public phase: GamePhase = 'title';
  public battleMode: BattleMode = 'ffa';
  public observerFormat: ObserverBattleFormat = 'ffa';
  public playerTeam: TeamId = 1;
  public difficulty: Difficulty = 'medium';
  public useCustomBots = false;
  public economySpeed: EconomySpeedMultiplier = 1;
  public fogOfWar = false;
  public botCount = 1;
  public mapSize: MapSizeLevel = 3;
  public terrainTemplate: TerrainTemplate = 'random';
  public coverDensity: CoverDensity = 'medium';
  public playerColor = FACTION_COLORS[0].hex;
  public playerConfig: PlayerConfig = createDefaultPlayerConfig();
  public botConfigs: BotConfig[] = DEFAULT_BOT_CONFIGS.map((b) => ({
    ...b,
    startingUnits: cloneStartingUnits(b.startingUnits),
  }));
  public theme: UiTheme = 'light';
  public map: MapData;

  public hqs: Headquarter[] = [];
  public economy!: EconomyState;
  public bots: BotCommander[] = [];

  public units: Unit[] = [];
  public buildings: Building[] = [];
  public projectiles: Projectile[] = [];
  public particles: Particle[] = [];
  public scorchMarks: ScorchMark[] = [];
  private particleCursor = 0;

  public selectedUnitIds = new Set<string>();
  public selectedBuildingId: string | null = null;
  public selectedHqFaction: FactionId | null = null;
  public hqRallyMode: HqRallyMode = 'all';
  public playerRallyPoints: HqRallyPoints = createEmptyHqRallyPoints();
  private rallyRoundRobin: Record<UnitCategory, number> = {
    infantry: 0,
    vehicle: 0,
    air: 0,
  };

  public activeFormation: FormationType = 'line';
  public formationSpacing = 36;
  public buildMode: BuildingType | null = null;
  public patrolMode = false;
  public patrolDraftPoints: Vec2[] = [];
  public pingMode: TacticalPingKind | null = null;
  public activePing: TacticalPing | null = null;
  public dockTab: DockTab = 'infantry';
  public dockPage = 0;
  public showHotkeyHints = true;
  public defaultAutoUpgradeHq = false;
  public autoUpgradeHq = false;
  public batchShortageMode: BatchShortageMode = 'queue';
  public productionQueue: ProductionQueueBatch[] = [];
  private productionQueueSeq = 1;
  public unitAutoSquad: Partial<Record<UnitId, number>> = {};
  public gameSpeed = 1;
  private lastNonZeroSpeed = 1;

  public camera = { x: 1300, y: 875, zoom: 0.72 };
  private cameraGlideTarget: Vec2 | null = null;
  private cameraZoomTarget: number | null = null;
  public viewport = { width: 1280, height: 800 };
  public shakeTrauma = 0;
  public hitstopTimer = 0;
  public isBackgroundDemo = false;
  public silentCombat = false;
  public demoVictoryFlash = 0;
  public demoObserverMode = false;
  public previewObserverMode = false;
  public spectatingAfterDefeat = false;
  public mapTransitionTimer = 0;
  public mapTransitionDuration = 0.42;
  private demoCameraOffset = -140;
  private observerSettling = false;
  private botLayoutSalt = 0;
  private displayFactionColors: Record<string, string> = {};
  private colorFlashTimers: Record<string, number> = {};
  private colorFlashDurations: Record<string, number> = {};
  private displayHqPositions: Record<string, Vec2> = {};
  private hqEntryTimers: Record<string, number> = {};
  private hqEntryDurations: Record<string, number> = {};
  public departingHqs: {
    hq: Headquarter;
    pos: Vec2;
    color: string;
    timer: number;
    duration: number;
  }[] = [];

  // Input state
  public keysHeld = new Set<string>();
  public mouseScreen: Vec2 = { x: 640, y: 400 };
  public mouseWorld: Vec2 = { x: 1300, y: 875 };
  public boxSelectStart: Vec2 | null = null;
  public boxSelectCurrent: Vec2 | null = null;
  public formationDragStart: Vec2 | null = null;
  public formationDragCurrent: Vec2 | null = null;
  public formationDragQueue = false;
  public altAttackDrag: {
    startWorld: Vec2;
    currentWorld: Vec2;
    hasSelectedUnits: boolean;
    queue: boolean;
  } | null = null;
  public isPanning = false;
  public panLastScreen: Vec2 | null = null;

  public stats: GameStats = {
    elapsedSec: 0,
    playerUnitsSpawned: 0,
    playerUnitsLost: 0,
    enemyUnitsDestroyed: 0,
    buildingsBuilt: 0,
    goldEarned: 0,
    goldSpent: 0,
    damageDealt: 0,
    peakEconLevel: 0,
    categorySpawnCounts: { infantry: 0, vehicle: 0, air: 0 },
    primaryCategory: null,
    topSpecId: null,
    topSpecCount: 0,
    factions: [],
    winner: null,
  };

  private factionKills: Partial<Record<FactionId, number>> = {};
  private factionLosses: Partial<Record<FactionId, number>> = {};
  private factionDamage: Partial<Record<FactionId, number>> = {};
  private factionEliminatedAt: Partial<Record<FactionId, number>> = {};
  private factionBranchCounts: Partial<Record<FactionId, Record<UnitCategory, number>>> = {};
  private factionSpecCounts: Partial<Record<FactionId, Partial<Record<UnitId, number>>>> = {};

  private nextId = 1;
  private noticeText: string | null = null;
  private noticeTimer = 0;
  private noticeSeq = 1;
  public notices: HudNoticeItem[] = [];
  private gameOverDelay = 0;
  private titleAnimTime = 0;
  private lastSquadTap: { id: number; at: number } | null = null;
  private lastHqKeyTapAt = -1000;
  private lastUnitClick: {
    unitId: string;
    specId: UnitId;
    at: number;
    clicks: 1 | 2 | 3;
  } | null = null;
  private squadFeedbackSeq = 1;
  private lastSquadFeedback: SquadFeedback | null = null;
  private dockFeedbackSeq = 1;
  private lastDockFeedback: DockFeedback | null = null;
  private hqFeedbackSeq = 1;
  private lastHqFeedback: HqFeedback | null = null;
  private hotkeyHintsFeedbackSeq = 1;
  private lastHotkeyHintsFeedback: HotkeyHintsFeedback | null = null;
  private autoUpgradeFeedbackSeq = 1;
  private lastAutoUpgradeFeedback: AutoUpgradeFeedback | null = null;
  private patrolFeedbackSeq = 1;
  private lastPatrolFeedback: PatrolFeedback | null = null;
  private pingSeq = 1;
  private pingFeedbackSeq = 1;
  private lastPingFeedback: PingFeedback | null = null;
  private lastTeamRadioAt = -100;
  private lastTeamRadioByFaction: Partial<Record<FactionId, number>> = {};
  public chatHistory: ChatHistoryEntry[] = [];
  private chatHistorySeq = 1;
  public playerHqUnderAttackTimer = 0;
  private playerHqOffscreenAlertSeq = 0;
  private lastPlayerHqAlertTriggerAt = -100;
  private lastPlayerHqAlertNoticeAt = -100;
  private onHudChange?: (snapshot: HudSnapshot) => void;
  private hudThrottle = 0;
  private observerDownScreen: Vec2 | null = null;
  private observerDidDrag = false;
  public hostility: Record<string, Record<string, number>> = {};
  private navGrid: GroundNavigationGrid | null = null;
  private queuedFromCache = new WeakMap<QueuedOrder, Vec2>();

  constructor(onHudChange?: (snapshot: HudSnapshot) => void) {
    this.onHudChange = onHudChange;
    const saved = loadSavedSettings();
    this.theme = saved.theme;
    this.showHotkeyHints = saved.showHotkeyHints ?? true;
    this.defaultAutoUpgradeHq = saved.defaultAutoUpgradeHq ?? false;
    this.batchShortageMode = saved.batchShortageMode ?? 'queue';
    this.autoUpgradeHq = this.defaultAutoUpgradeHq && this.playerConfig.startEconLevel < 5;
    soundEngine.setVolume(saved.volume);

    this.particles = Array.from({ length: PARTICLE_POOL_SIZE }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 2,
      color: '#f59e0b',
      alpha: 1,
      life: 0,
      maxLife: 1,
      kind: 'spark',
    }));
    this.map = generateIslandMap(undefined, this.mapSize, this.botCount);
    this.resetWorldState(false, true);
  }

  private getMinBotCount(): number {
    return this.battleMode === 'observer' ? 2 : 1;
  }

  private getEffectiveMapBotParam(): number {
    return this.battleMode === 'observer' ? Math.max(1, this.botCount - 1) : this.botCount;
  }

  public get playerHq(): Headquarter {
    return this.hqs.find((h) => h.faction === 'player') ?? this.hqs[0];
  }

  public getHq(faction: FactionId): Headquarter | undefined {
    return this.hqs.find((h) => h.faction === faction);
  }

  public getFactionColor(faction: FactionId): string {
    const hq = this.getHq(faction);
    if (hq) return hq.color;
    if (faction === 'player') return this.playerColor;
    const idx = Number(faction.replace('bot_', ''));
    return this.botConfigs[idx]?.color ?? '#DC2626';
  }

  public getDisplayFactionColor(faction: FactionId): string {
    const target = this.getFactionColor(faction);
    if (this.phase !== 'title' || this.isBackgroundDemo) {
      return target;
    }
    return this.displayFactionColors[faction] ?? target;
  }

  public getDisplayHqPosition(hq: Headquarter): Vec2 {
    if (this.phase !== 'title' || this.isBackgroundDemo) {
      return { x: hq.x, y: hq.y };
    }
    return this.displayHqPositions[hq.faction] ?? { x: hq.x, y: hq.y };
  }

  public getColorFlashProgress(faction: FactionId): number {
    const rem = this.colorFlashTimers[faction] ?? 0;
    const dur = this.colorFlashDurations[faction] ?? 0.5;
    if (rem <= 0 || dur <= 0) return 0;
    return Math.max(0, Math.min(1, 1 - rem / dur));
  }

  public getHqEntryProgress(faction: FactionId): number {
    if (this.phase !== 'title' || this.isBackgroundDemo) return 1;
    const rem = this.hqEntryTimers[faction] ?? 0;
    const dur = this.hqEntryDurations[faction] ?? 0.44;
    if (rem <= 0 || dur <= 0) return 1;
    return Math.max(0, Math.min(1, 1 - rem / dur));
  }

  private captureVisualColorsForLerp() {
    for (const hq of this.hqs) {
      if (!this.displayFactionColors[hq.faction]) {
        this.displayFactionColors[hq.faction] = hq.color;
      }
    }
    if (!this.displayFactionColors.player) {
      this.displayFactionColors.player = this.playerColor;
    }
  }

  private triggerColorFlashesForChangedFactions(prevByFaction: Record<string, string>) {
    for (const hq of this.hqs) {
      const prev = prevByFaction[hq.faction];
      if (prev && prev !== hq.color) {
        this.colorFlashTimers[hq.faction] = 0.52;
        this.colorFlashDurations[hq.faction] = 0.52;
      }
    }
  }

  private triggerMapTransition(duration = 0.42) {
    if (this.phase === 'title' && !this.isBackgroundDemo) {
      this.mapTransitionDuration = duration;
      this.mapTransitionTimer = duration;
    }
  }

  public getFactionTeam(faction: FactionId): TeamId {
    const hq = this.getHq(faction);
    if (hq?.team) return hq.team;
    if (faction === 'player') return this.playerTeam;
    const idx = Number(faction.replace('bot_', ''));
    return this.botConfigs[idx]?.team ?? (idx % 2 === 0 ? 2 : 1);
  }

  public getActiveTeamMap(): Partial<Record<FactionId, TeamId>> {
    const map: Partial<Record<FactionId, TeamId>> = {
      player: this.playerTeam,
    };
    for (let i = 0; i < this.botConfigs.length; i++) {
      const f = `bot_${i}` as FactionId;
      map[f] = this.botConfigs[i]?.team ?? (i % 2 === 0 ? 2 : 1);
    }
    for (const hq of this.hqs) {
      if (hq.team) map[hq.faction] = hq.team;
    }
    return map;
  }

  public isTeamBattle(): boolean {
    return (
      this.battleMode === 'team' ||
      (this.battleMode === 'observer' && this.observerFormat === 'team')
    );
  }

  public getEffectiveBattleMode(): 'ffa' | 'team' {
    return this.isTeamBattle() ? 'team' : 'ffa';
  }

  public isHostile(a: FactionId, b: FactionId): boolean {
    if (a === b) return false;
    if (!this.isTeamBattle()) return true;
    return this.getFactionTeam(a) !== this.getFactionTeam(b);
  }

  public isSpectatingMatch(): boolean {
    return this.battleMode === 'observer' || this.spectatingAfterDefeat;
  }

  public canStartMatch(): boolean {
    return hasAtLeastTwoTeams(
      this.battleMode,
      this.botCount,
      this.playerTeam,
      this.botConfigs,
      this.observerFormat
    );
  }

  public setHudListener(cb: (snapshot: HudSnapshot) => void) {
    this.onHudChange = cb;
    this.emitHud();
  }

  public regenerateMap(seed?: number) {
    const maxBots = getMaxBotsForMapSize(this.mapSize);
    this.botCount = Math.max(this.getMinBotCount(), Math.min(maxBots, this.botCount));
    this.botLayoutSalt = 0;
    this.displayHqPositions = {};
    this.hqEntryTimers = {};
    this.departingHqs = [];
    this.triggerMapTransition(0.42);
    this.map = generateIslandMap(
      seed,
      this.mapSize,
      this.getEffectiveMapBotParam(),
      undefined,
      this.terrainTemplate,
      this.coverDensity
    );
    this.resetWorldState(false);
    if (this.phase === 'title' && !this.isBackgroundDemo) {
      this.shakeTrauma = 0.36;
    }
    this.emitHud();
  }

  public setMapSeed(rawSeed: number) {
    if (!Number.isFinite(rawSeed)) return;
    const cleanSeed = Math.max(1, Math.min(999999999, Math.floor(Math.abs(rawSeed))));
    if (cleanSeed === this.map.seed) return;
    this.regenerateMap(cleanSeed);
  }

  public setTerrainTemplate(template: TerrainTemplate) {
    if (this.terrainTemplate === template && template !== 'random') return;
    this.terrainTemplate = template;
    if (this.phase === 'title') {
      this.botLayoutSalt = 0;
      this.displayHqPositions = {};
      this.hqEntryTimers = {};
      this.departingHqs = [];
      this.triggerMapTransition(0.42);
      const seedToUse = template === 'random' ? undefined : this.map.seed;
      this.map = generateIslandMap(
        seedToUse,
        this.mapSize,
        this.getEffectiveMapBotParam(),
        undefined,
        this.terrainTemplate,
        this.coverDensity
      );
      this.resetWorldState(false);
      if (!this.isBackgroundDemo) {
        this.shakeTrauma = 0.32;
      }
    }
    this.emitHud();
  }

  public setCoverDensity(density: CoverDensity) {
    if (this.coverDensity === density) return;
    this.coverDensity = density;
    if (this.phase === 'title') {
      this.displayHqPositions = {};
      this.hqEntryTimers = {};
      this.departingHqs = [];
      this.triggerMapTransition(0.28);
      this.map = generateIslandMap(
        this.map.seed,
        this.mapSize,
        this.getEffectiveMapBotParam(),
        undefined,
        this.terrainTemplate,
        this.coverDensity
      );
      this.resetWorldState(false);
    }
    this.emitHud();
  }

  private ensureDistinctBotColors() {
    const used = new Set<string>(this.battleMode === 'observer' ? [] : [this.playerColor]);
    for (let i = 0; i < this.botConfigs.length; i++) {
      let color = this.botConfigs[i].color;
      if (!color || used.has(color)) {
        const free = FACTION_COLORS.find((c) => !used.has(c.hex));
        if (free) {
          color = free.hex;
          this.botConfigs[i].color = color;
        }
      }
      if (color) used.add(color);
    }
  }

  private syncBotDifficultyMode() {
    const activeDiffs = Array.from({ length: this.botCount }, (_, i) =>
      this.botConfigs[i]?.difficulty ?? this.difficulty
    );
    const unique = new Set(activeDiffs);
    if (unique.size <= 1) {
      this.useCustomBots = false;
      if (activeDiffs[0]) {
        this.difficulty = activeDiffs[0];
      }
    } else {
      this.useCustomBots = true;
    }
  }

  public reshuffleBotPositions() {
    if (this.phase !== 'title') return;
    for (const hq of this.hqs) {
      const cur = this.displayHqPositions[hq.faction];
      this.displayHqPositions[hq.faction] = cur ? { ...cur } : { x: hq.x, y: hq.y };
    }
    this.botLayoutSalt += 1;
    const nextPositions = reshuffleBotPositionsOnMap(
      this.map,
      this.getEffectiveMapBotParam(),
      this.botLayoutSalt,
      true
    );
    // Keep same MapData reference & seed so static terrain cache doesn't flicker
    this.map.hqPositions = nextPositions;
    this.resetWorldState(false);
    if (this.hqs.some((h) => h.faction === 'player')) {
      this.colorFlashTimers.player = 0.56;
      this.colorFlashDurations.player = 0.56;
    }
    for (let i = 0; i < this.botCount; i++) {
      const f = `bot_${i}`;
      this.colorFlashTimers[f] = 0.56;
      this.colorFlashDurations[f] = 0.56;
    }
    if (!this.isBackgroundDemo) {
      this.shakeTrauma = 0.22;
    }
    this.emitHud();
  }

  public setSettings(difficulty: Difficulty, botCount: number) {
    const prevCount = this.botCount;
    const prevDiff = this.difficulty;
    const maxBots = getMaxBotsForMapSize(this.mapSize, this.battleMode);
    this.difficulty = difficulty;
    this.botCount = Math.max(this.getMinBotCount(), Math.min(maxBots, botCount));

    if (prevDiff !== difficulty) {
      for (const b of this.botConfigs) {
        b.difficulty = difficulty;
      }
      this.useCustomBots = false;
    } else if (!this.useCustomBots) {
      for (let i = prevCount; i < this.botCount; i++) {
        if (this.botConfigs[i]) {
          this.botConfigs[i].difficulty = difficulty;
        }
      }
    }

    this.ensureDistinctBotColors();

    const prevHqsByFaction: Record<string, { hq: Headquarter; pos: Vec2; color: string }> = {};
    if (prevCount !== this.botCount && this.phase === 'title') {
      this.captureVisualColorsForLerp();
      for (const hq of this.hqs) {
        const curPos = this.displayHqPositions[hq.faction];
        const pos = curPos ? { ...curPos } : { x: hq.x, y: hq.y };
        prevHqsByFaction[hq.faction] = {
          hq: { ...hq },
          pos,
          color: this.getDisplayFactionColor(hq.faction),
        };
        if (hq.faction.startsWith('bot_')) {
          const botIdx = Number(hq.faction.replace('bot_', ''));
          if (botIdx >= this.botCount) {
            this.departingHqs.push({
              hq: { ...hq },
              pos,
              color: this.getDisplayFactionColor(hq.faction),
              timer: 0.38,
              duration: 0.38,
            });
          } else {
            this.displayHqPositions[hq.faction] = pos;
          }
        } else {
          this.displayHqPositions[hq.faction] = pos;
        }
      }
      this.triggerMapTransition(0.36);
      const mapBotParam = this.getEffectiveMapBotParam();
      if (this.map.resolvedTerrain === 'archipelago') {
        this.map = generateIslandMap(
          this.map.seed,
          this.mapSize,
          mapBotParam,
          undefined,
          this.terrainTemplate,
          this.coverDensity
        );
        if (this.botLayoutSalt > 0) {
          this.map.hqPositions = reshuffleBotPositionsOnMap(
            this.map,
            mapBotParam,
            this.botLayoutSalt,
            this.battleMode === 'observer'
          );
        }
      } else {
        this.map.hqPositions = reshuffleBotPositionsOnMap(
          this.map,
          mapBotParam,
          this.botLayoutSalt,
          this.battleMode === 'observer'
        );
      }
    }
    this.syncBotDifficultyMode();
    this.resetWorldState(false);
    if (prevCount !== this.botCount && this.phase === 'title' && !this.isBackgroundDemo) {
      for (const hq of this.hqs) {
        const prev = prevHqsByFaction[hq.faction];
        if (!prev) {
          this.hqEntryTimers[hq.faction] = 0.44;
          this.hqEntryDurations[hq.faction] = 0.44;
          this.colorFlashTimers[hq.faction] = 0.54;
          this.colorFlashDurations[hq.faction] = 0.54;
          delete this.displayHqPositions[hq.faction];
        } else {
          const movedSq = (hq.x - prev.pos.x) ** 2 + (hq.y - prev.pos.y) ** 2;
          if (movedSq > 64) {
            this.colorFlashTimers[hq.faction] = 0.46;
            this.colorFlashDurations[hq.faction] = 0.46;
          }
        }
      }
      this.shakeTrauma = Math.max(this.shakeTrauma, 0.16);
    }
    this.emitHud();
  }

  public setGlobalDifficulty(difficulty: Difficulty) {
    this.difficulty = difficulty;
    for (const b of this.botConfigs) {
      b.difficulty = difficulty;
    }
    this.useCustomBots = false;
    if (this.phase === 'title') {
      this.resetWorldState(false);
    }
    this.emitHud();
  }

  public setMapSize(size: MapSizeLevel) {
    if (this.mapSize === size) return;
    this.mapSize = size;
    const maxBots = getMaxBotsForMapSize(size, this.battleMode);
    this.botCount = Math.max(this.getMinBotCount(), Math.min(maxBots, this.botCount));
    this.botLayoutSalt = 0;
    this.displayHqPositions = {};
    this.hqEntryTimers = {};
    this.departingHqs = [];
    this.ensureDistinctBotColors();
    this.triggerMapTransition(0.4);
    this.map = generateIslandMap(
      this.map.seed,
      this.mapSize,
      this.getEffectiveMapBotParam(),
      undefined,
      this.terrainTemplate,
      this.coverDensity
    );
    this.syncBotDifficultyMode();
    this.resetWorldState(false, true);
    this.emitHud();
  }

  public setUseCustomBots(enabled: boolean) {
    this.useCustomBots = enabled;
    if (!enabled) {
      for (const b of this.botConfigs) {
        b.difficulty = this.difficulty;
      }
    }
    if (this.phase === 'title') {
      this.resetWorldState(false);
    }
    this.emitHud();
  }

  public setPlayerColor(hex: string) {
    const prevColor = this.playerColor;
    if (prevColor === hex) return;
    const prevByFaction: Record<string, string> = {};
    for (const hq of this.hqs) prevByFaction[hq.faction] = hq.color;
    this.captureVisualColorsForLerp();

    this.playerColor = hex;
    for (let i = 0; i < this.botConfigs.length; i++) {
      if (this.botConfigs[i].color === hex) {
        this.botConfigs[i].color = prevColor;
      }
    }
    this.ensureDistinctBotColors();
    if (this.phase === 'title') {
      this.resetWorldState(false);
      this.triggerColorFlashesForChangedFactions(prevByFaction);
    }
    this.emitHud();
  }

  public setPlayerConfig(patch: Partial<PlayerConfig>) {
    if (typeof patch.influenceScale === 'number' && Number.isFinite(patch.influenceScale)) {
      this.playerConfig.influenceScale = Math.max(0.5, Math.min(2.0, patch.influenceScale));
    }
    if ('startGold' in patch) {
      this.playerConfig.startGold =
        patch.startGold === null || patch.startGold === undefined
          ? null
          : Math.max(0, Math.min(999, Math.round(patch.startGold)));
    }
    if (typeof patch.startEconLevel === 'number') {
      this.playerConfig.startEconLevel = Math.max(0, Math.min(5, Math.round(patch.startEconLevel))) as EconLevel;
    }
    if (patch.startingUnits) {
      this.playerConfig.startingUnits = cloneStartingUnits(patch.startingUnits);
    }
    if (
      typeof patch.economySpeed === 'number' &&
      (ECONOMY_SPEED_OPTIONS as readonly number[]).includes(patch.economySpeed)
    ) {
      this.playerConfig.economySpeed = patch.economySpeed;
    }
    if (this.phase === 'title') {
      this.resetWorldState(false);
    }
    this.emitHud();
  }

  public getParticipantEconomySpeed(faction: FactionId): EconomySpeedMultiplier {
    const valid = ECONOMY_SPEED_OPTIONS as readonly number[];
    if (faction === 'player') {
      const val = this.playerConfig.economySpeed ?? this.economySpeed;
      return valid.includes(val) ? val : this.economySpeed;
    }
    const idx = Number(faction.replace('bot_', ''));
    const val = this.botConfigs[idx]?.economySpeed ?? this.economySpeed;
    return valid.includes(val) ? val : this.economySpeed;
  }

  public setEconomySpeed(speed: EconomySpeedMultiplier) {
    const valid = (ECONOMY_SPEED_OPTIONS as readonly number[]).includes(speed);
    const clean: EconomySpeedMultiplier = valid ? speed : 1;
    this.economySpeed = clean;
    this.playerConfig.economySpeed = clean;
    for (let i = 0; i < this.botConfigs.length; i++) {
      this.botConfigs[i].economySpeed = clean;
    }
    if (this.phase === 'title') {
      this.resetWorldState(false);
    }
    this.emitHud();
  }

  public setEconomySpeedForTeam(team: TeamId, speed: EconomySpeedMultiplier) {
    const valid = (ECONOMY_SPEED_OPTIONS as readonly number[]).includes(speed);
    const clean: EconomySpeedMultiplier = valid ? speed : 1;
    if (this.battleMode !== 'observer' && this.playerTeam === team) {
      this.playerConfig.economySpeed = clean;
    }
    for (let i = 0; i < this.botConfigs.length; i++) {
      const botTeam = this.botConfigs[i]?.team ?? (i % 2 === 0 ? 2 : 1);
      if (botTeam === team) {
        this.botConfigs[i].economySpeed = clean;
      }
    }
    if (this.phase === 'title') {
      this.resetWorldState(false);
    }
    this.emitHud();
  }

  public setFogOfWar(enabled: boolean) {
    this.fogOfWar = enabled;
    this.emitHud();
  }

  public setStartingUnitsForAll(units: StartingUnitsMap) {
    const next = cloneStartingUnits(units);
    this.playerConfig.startingUnits = cloneStartingUnits(next);
    for (let i = 0; i < this.botConfigs.length; i++) {
      this.botConfigs[i].startingUnits = cloneStartingUnits(next);
    }
    if (this.phase === 'title') {
      this.resetWorldState(false);
    }
    this.emitHud();
  }

  public setStartingUnitsForTeam(team: TeamId, units: StartingUnitsMap) {
    const next = cloneStartingUnits(units);
    if (this.playerTeam === team) {
      this.playerConfig.startingUnits = cloneStartingUnits(next);
    }
    for (let i = 0; i < this.botConfigs.length; i++) {
      const botTeam = this.botConfigs[i]?.team ?? (i % 2 === 0 ? 2 : 1);
      if (botTeam === team) {
        this.botConfigs[i].startingUnits = cloneStartingUnits(next);
      }
    }
    if (this.phase === 'title') {
      this.resetWorldState(false);
    }
    this.emitHud();
  }

  public setStartEconLevelForAll(level: EconLevel) {
    const clean = Math.max(0, Math.min(5, Math.round(level))) as EconLevel;
    this.playerConfig.startEconLevel = clean;
    for (let i = 0; i < this.botConfigs.length; i++) {
      this.botConfigs[i].startEconLevel = clean;
    }
    if (this.phase === 'title') {
      this.resetWorldState(false);
    }
    this.emitHud();
  }

  public setStartEconLevelForTeam(team: TeamId, level: EconLevel) {
    const clean = Math.max(0, Math.min(5, Math.round(level))) as EconLevel;
    if (this.battleMode !== 'observer' && this.playerTeam === team) {
      this.playerConfig.startEconLevel = clean;
    }
    for (let i = 0; i < this.botConfigs.length; i++) {
      const botTeam = this.botConfigs[i]?.team ?? (i % 2 === 0 ? 2 : 1);
      if (botTeam === team) {
        this.botConfigs[i].startEconLevel = clean;
      }
    }
    if (this.phase === 'title') {
      this.resetWorldState(false);
    }
    this.emitHud();
  }

  public resetAdvancedSettings() {
    this.playerConfig = createDefaultPlayerConfig();
    this.economySpeed = 1;
    this.fogOfWar = false;
    this.useCustomBots = false;
    for (let i = 0; i < this.botConfigs.length; i++) {
      const def = DEFAULT_BOT_CONFIGS[i];
      this.botConfigs[i] = {
        ...this.botConfigs[i],
        color: def?.color ?? this.botConfigs[i].color,
        difficulty: this.difficulty,
        influenceScale: 1,
        startGold: null,
        startEconLevel: 0,
        startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS),
        economySpeed: 1,
      };
    }
    this.ensureDistinctBotColors();
    if (this.phase === 'title') {
      this.resetWorldState(false);
    }
    this.emitHud();
  }

  public setBattleMode(mode: BattleMode) {
    if (this.battleMode === mode) return;
    const prevMode = this.battleMode;
    this.battleMode = mode;

    const maxBots = getMaxBotsForMapSize(this.mapSize, mode);
    if (mode === 'observer' && this.botCount < 2) {
      this.botCount = Math.min(maxBots, 2);
      if (!this.useCustomBots && this.botConfigs[1]) {
        this.botConfigs[1].difficulty = this.difficulty;
      }
    } else if (this.botCount > maxBots) {
      this.botCount = Math.max(this.getMinBotCount(), maxBots);
    }
    this.ensureDistinctBotColors();

    const switchingObserver = prevMode === 'observer' || mode === 'observer';
    if (switchingObserver && this.phase === 'title') {
      this.captureVisualColorsForLerp();
      const prevHqsByFaction: Record<string, { hq: Headquarter; pos: Vec2; color: string }> = {};
      for (const hq of this.hqs) {
        const curPos = this.displayHqPositions[hq.faction];
        const pos = curPos ? { ...curPos } : { x: hq.x, y: hq.y };
        prevHqsByFaction[hq.faction] = {
          hq: { ...hq },
          pos,
          color: this.getDisplayFactionColor(hq.faction),
        };
        const isDepartingPlayer = mode === 'observer' && hq.faction === 'player';
        const isDepartingOverflowBot =
          hq.faction.startsWith('bot_') &&
          Number(hq.faction.replace('bot_', '')) >= this.botCount;
        if (isDepartingPlayer || isDepartingOverflowBot) {
          this.departingHqs.push({
            hq: { ...hq },
            pos,
            color: this.getDisplayFactionColor(hq.faction),
            timer: 0.38,
            duration: 0.38,
          });
        } else {
          this.displayHqPositions[hq.faction] = pos;
        }
      }

      // Preserve existing HQ coordinates without reshuffling/castling; only extend if current map lacks slots
      const neededHqs = mode === 'observer' ? this.botCount : 1 + this.botCount;
      if (this.map.hqPositions.length < neededHqs) {
        this.map.hqPositions = extendHqPositionsOnMap(this.map, neededHqs, this.botLayoutSalt);
      }

      this.syncBotDifficultyMode();
      this.resetWorldState(false);
      if (!this.isBackgroundDemo) {
        for (const hq of this.hqs) {
          const prev = prevHqsByFaction[hq.faction];
          if (!prev) {
            this.hqEntryTimers[hq.faction] = 0.44;
            this.hqEntryDurations[hq.faction] = 0.44;
            this.colorFlashTimers[hq.faction] = 0.54;
            this.colorFlashDurations[hq.faction] = 0.54;
            delete this.displayHqPositions[hq.faction];
          } else {
            const movedSq = (hq.x - prev.pos.x) ** 2 + (hq.y - prev.pos.y) ** 2;
            if (movedSq > 64) {
              this.colorFlashTimers[hq.faction] = 0.46;
              this.colorFlashDurations[hq.faction] = 0.46;
            }
          }
        }
      }
      this.emitHud();
      return;
    }

    if (this.phase === 'title') {
      this.resetWorldState(false);
    }
    this.emitHud();
  }

  public setObserverFormat(format: ObserverBattleFormat) {
    if (this.observerFormat === format) return;
    this.observerFormat = format;
    if (this.phase === 'title') {
      this.resetWorldState(false);
    }
    this.emitHud();
  }

  public setPlayerTeam(team: TeamId) {
    if (this.playerTeam === team) return;
    this.playerTeam = team;
    if (this.phase === 'title') {
      this.resetWorldState(false);
    }
    this.emitHud();
  }

  public setBotConfig(index: number, patch: Partial<BotConfig>) {
    if (index < 0 || index >= this.botConfigs.length) return;
    const prevColor = this.botConfigs[index].color;
    const prevByFaction: Record<string, string> = {};
    if (patch.color) {
      for (const hq of this.hqs) prevByFaction[hq.faction] = hq.color;
      this.captureVisualColorsForLerp();
      if (patch.color === this.playerColor) {
        this.playerColor = prevColor;
      } else {
        for (let i = 0; i < this.botConfigs.length; i++) {
          if (i !== index && this.botConfigs[i].color === patch.color) {
            this.botConfigs[i].color = prevColor;
          }
        }
      }
      this.botConfigs[index].color = patch.color;
      this.ensureDistinctBotColors();
    }
    if (patch.difficulty) {
      this.botConfigs[index].difficulty = patch.difficulty;
      this.syncBotDifficultyMode();
    }
    if (patch.team) {
      this.botConfigs[index].team = patch.team;
    }
    if (typeof patch.influenceScale === 'number' && Number.isFinite(patch.influenceScale)) {
      this.botConfigs[index].influenceScale = Math.max(0.5, Math.min(2.0, patch.influenceScale));
    }
    if ('startGold' in patch) {
      this.botConfigs[index].startGold =
        patch.startGold === null || patch.startGold === undefined
          ? null
          : Math.max(0, Math.min(999, Math.round(patch.startGold)));
    }
    if (typeof patch.startEconLevel === 'number') {
      this.botConfigs[index].startEconLevel = Math.max(0, Math.min(5, Math.round(patch.startEconLevel))) as EconLevel;
    }
    if (patch.startingUnits) {
      this.botConfigs[index].startingUnits = cloneStartingUnits(patch.startingUnits);
    }
    if (
      typeof patch.economySpeed === 'number' &&
      (ECONOMY_SPEED_OPTIONS as readonly number[]).includes(patch.economySpeed)
    ) {
      this.botConfigs[index].economySpeed = patch.economySpeed;
    }
    if (this.phase === 'title') {
      this.resetWorldState(false);
      if (patch.color) {
        this.triggerColorFlashesForChangedFactions(prevByFaction);
      }
    }
    this.emitHud();
  }

  private persistCurrentSettings() {
    saveSettings({
      volume: soundEngine.volume,
      theme: this.theme,
      showHotkeyHints: this.showHotkeyHints,
      defaultAutoUpgradeHq: this.defaultAutoUpgradeHq,
      batchShortageMode: this.batchShortageMode,
    });
  }

  public setVolume(v: number) {
    soundEngine.setVolume(v);
    this.persistCurrentSettings();
    this.emitHud();
  }

  public setTheme(theme: UiTheme) {
    this.theme = theme;
    this.persistCurrentSettings();
    this.emitHud();
  }

  public setShowHotkeyHints(show: boolean) {
    this.showHotkeyHints = show;
    this.persistCurrentSettings();
    this.emitHud();
  }

  public toggleHotkeyHints() {
    if (this.phase === 'playing' && this.isSpectatingMatch()) return;
    this.showHotkeyHints = !this.showHotkeyHints;
    this.lastHotkeyHintsFeedback = {
      enabled: this.showHotkeyHints,
      nonce: this.hotkeyHintsFeedbackSeq++,
    };
    this.persistCurrentSettings();
    soundEngine.playClick(this.showHotkeyHints ? 680 : 500);
    this.emitHud();
  }

  public setDefaultAutoUpgradeHq(enabled: boolean) {
    this.defaultAutoUpgradeHq = Boolean(enabled);
    if (this.phase === 'title') {
      this.autoUpgradeHq =
        this.defaultAutoUpgradeHq &&
        this.battleMode !== 'observer' &&
        this.playerConfig.startEconLevel < 5;
    }
    this.persistCurrentSettings();
    this.emitHud();
  }

  public setBatchShortageMode(mode: BatchShortageMode) {
    this.batchShortageMode = mode;
    this.persistCurrentSettings();
    soundEngine.playClick(620);
    this.emitHud();
  }

  public startGame() {
    if (!this.canStartMatch()) {
      this.showNotice(
        this.battleMode === 'observer' && this.botCount < 2
          ? 'В режиме наблюдения нужно минимум 2 ИИ'
          : 'В командном режиме нужно минимум 2 разные команды'
      );
      return;
    }
    this.previewObserverMode = false;
    this.spectatingAfterDefeat = false;
    this.observerSettling = false;
    this.isPanning = false;
    this.panLastScreen = null;
    this.observerDownScreen = null;
    this.observerDidDrag = false;
    this.mapTransitionTimer = 0;
    this.displayHqPositions = {};
    this.displayFactionColors = {};
    this.colorFlashTimers = {};
    this.hqEntryTimers = {};
    this.departingHqs = [];
    const expectedHqs = this.battleMode === 'observer' ? this.botCount : 1 + this.botCount;
    if (this.map.sizeLevel !== this.mapSize) {
      const mapBotParam = this.getEffectiveMapBotParam();
      this.map = generateIslandMap(
        this.map.seed,
        this.mapSize,
        mapBotParam,
        undefined,
        this.terrainTemplate,
        this.coverDensity
      );
      if (this.botLayoutSalt > 0) {
        this.map.hqPositions = reshuffleBotPositionsOnMap(
          this.map,
          mapBotParam,
          this.botLayoutSalt,
          this.battleMode === 'observer'
        );
      }
    } else if (this.map.hqPositions.length < expectedHqs) {
      this.map.hqPositions = extendHqPositionsOnMap(this.map, expectedHqs, this.botLayoutSalt);
    }
    this.resetWorldState(true);
    this.phase = 'playing';
    this.gameSpeed = 1;
    this.lastNonZeroSpeed = 1;
    if (typeof document !== 'undefined') document.body.dataset.state = 'playing';
    if (this.battleMode === 'observer') {
      this.camera.x = this.map.islandCenter.x;
      this.camera.y = this.map.islandCenter.y;
      this.camera.zoom = this.getTitleOverviewZoom();
    } else {
      // Focus camera near player HQ with slight bias toward island center
      this.camera.x = this.playerHq.x * 0.8 + this.map.islandCenter.x * 0.2;
      this.camera.y = this.playerHq.y * 0.8 + this.map.islandCenter.y * 0.2;
      this.camera.zoom = this.mapSize >= 4 ? 0.76 : 0.88;
    }
    soundEngine.playClick(720);
    this.emitHud();
  }

  public togglePause() {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      if (typeof document !== 'undefined') document.body.dataset.state = 'paused';
      this.keysHeld.clear();
      this.altAttackDrag = null;
      this.formationDragStart = null;
      this.formationDragCurrent = null;
      this.boxSelectStart = null;
      this.boxSelectCurrent = null;
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.phase = 'playing';
      if (typeof document !== 'undefined') document.body.dataset.state = 'playing';
      this.emitHud();
    }
  }

  public returnToMenu() {
    this.phase = 'title';
    this.previewObserverMode = false;
    this.spectatingAfterDefeat = false;
    this.observerSettling = false;
    if (typeof document !== 'undefined') document.body.dataset.state = 'title';
    this.keysHeld.clear();
    this.resetWorldState(false, true);
    this.emitHud();
  }

  public enterPostDefeatObserver() {
    if (this.phase !== 'gameover' || !this.stats.matchOngoing) return;
    this.spectatingAfterDefeat = true;
    this.phase = 'playing';
    this.selectedUnitIds.clear();
    this.selectedBuildingId = null;
    this.selectedHqFaction = null;
    this.buildMode = null;
    this.patrolMode = false;
    this.patrolDraftPoints = [];
    this.pingMode = null;
    this.activePing = null;
    this.productionQueue = [];
    this.boxSelectStart = null;
    this.formationDragStart = null;
    this.formationDragQueue = false;
    this.altAttackDrag = null;
    this.isPanning = false;
    this.panLastScreen = null;
    this.keysHeld.clear();
    if (typeof document !== 'undefined') document.body.dataset.state = 'playing';
    soundEngine.playClick(620);
    this.emitHud();
  }

  private resetWorldState(spawnInitialUnits: boolean, recenterCamera = false) {
    this.units = [];
    this.buildings = [];
    this.projectiles = [];
    this.scorchMarks = [];
    this.selectedUnitIds.clear();
    this.selectedBuildingId = null;
    this.selectedHqFaction = null;
    this.hqRallyMode = 'all';
    this.playerRallyPoints = createEmptyHqRallyPoints();
    this.rallyRoundRobin = { infantry: 0, vehicle: 0, air: 0 };
    this.spectatingAfterDefeat = false;
    this.buildMode = null;
    this.patrolMode = false;
    this.patrolDraftPoints = [];
    this.pingMode = null;
    this.activePing = null;
    this.productionQueue = [];
    this.unitAutoSquad = {};
    this.dockTab = 'infantry';
    this.dockPage = 0;
    this.boxSelectStart = null;
    this.formationDragStart = null;
    this.formationDragQueue = false;
    this.altAttackDrag = null;
    this.cameraGlideTarget = null;
    this.cameraZoomTarget = null;
    this.lastUnitClick = null;
    this.lastSquadTap = null;
    this.lastHqKeyTapAt = -1000;
    this.lastSquadFeedback = null;
    this.lastDockFeedback = null;
    this.lastHqFeedback = null;
    this.lastHotkeyHintsFeedback = null;
    this.lastAutoUpgradeFeedback = null;
    this.lastPatrolFeedback = null;
    this.lastPingFeedback = null;
    this.lastTeamRadioAt = -100;
    this.lastTeamRadioByFaction = {};
    this.chatHistory = [];
    this.playerHqUnderAttackTimer = 0;
    this.playerHqOffscreenAlertSeq = 0;
    this.lastPlayerHqAlertTriggerAt = -100;
    this.lastPlayerHqAlertNoticeAt = -100;
    if (spawnInitialUnits) {
      this.shakeTrauma = 0;
    }
    this.hitstopTimer = 0;
    this.gameOverDelay = 0;
    this.noticeText = null;
    this.noticeTimer = 0;
    this.notices = [];
    this.hostility = {};

    for (const p of this.particles) p.active = false;

    this.ensureDistinctBotColors();
    const isObserverMatch = this.battleMode === 'observer' && !this.isBackgroundDemo;
    const baseTerritoryRadius = this.mapSize === 1 ? 330 : this.mapSize === 2 ? 360 : 390;
    const positions = this.map.hqPositions;
    const pPos = positions[0] ?? { x: this.map.islandCenter.x - 360, y: this.map.islandCenter.y };
    const pickHqDesign = (seed: number, index: number): HqDesignVariant => {
      const h = ((Math.imul(seed | 0, 2654435761) ^ Math.imul(index + 1, 1597334677)) >>> 0) % 5;
      return h as HqDesignVariant;
    };

    const playerEconLevel = this.playerConfig.startEconLevel;
    const playerTier = ECONOMY_TIERS[playerEconLevel] ?? ECONOMY_TIERS[0];
    const playerTerritory = Math.round(baseTerritoryRadius * (this.playerConfig.influenceScale || 1));
    this.autoUpgradeHq = !isObserverMatch && this.defaultAutoUpgradeHq && playerEconLevel < 5;

    this.hqs = isObserverMatch
      ? []
      : [
          {
            id: 'hq_player',
            faction: 'player',
            name: 'Ваш штаб',
            color: this.playerColor,
            team: this.playerTeam,
            x: pPos.x,
            y: pPos.y,
            hp: 1600,
            maxHp: 1600,
            radius: 44,
            territoryRadius: playerTerritory,
            econLevel: playerEconLevel,
            designVariant: pickHqDesign(this.map.seed, 0),
            turretAngle: Math.atan2(this.map.islandCenter.y - pPos.y, this.map.islandCenter.x - pPos.x),
            turretReloadTimer: 0,
            destroyed: false,
            hitFlash: 0,
          },
        ];

    for (let i = 0; i < this.botCount; i++) {
      const cfg = this.botConfigs[i];
      const slotIdx = isObserverMatch
        ? i + 1 < positions.length
          ? i + 1
          : i === positions.length - 1
            ? 0
            : i % Math.max(1, positions.length)
        : i + 1;
      const bPos = positions[slotIdx] ?? {
        x: this.map.islandCenter.x + Math.cos((i / Math.max(1, this.botCount)) * Math.PI * 2) * 380,
        y: this.map.islandCenter.y + Math.sin((i / Math.max(1, this.botCount)) * Math.PI * 2) * 280,
      };
      const botEconLevel = cfg?.startEconLevel ?? 0;
      const botTerritory = Math.round(baseTerritoryRadius * (cfg?.influenceScale ?? 1));
      this.hqs.push({
        id: `hq_bot_${i}`,
        faction: `bot_${i}` as FactionId,
        name: `Бот ${i + 1}`,
        color: cfg?.color ?? FACTION_COLORS[(i + 1) % FACTION_COLORS.length].hex,
        team: cfg?.team ?? (i % 2 === 0 ? 2 : 1),
        x: bPos.x,
        y: bPos.y,
        hp: 1600,
        maxHp: 1600,
        radius: 44,
        territoryRadius: botTerritory,
        econLevel: botEconLevel,
        designVariant: pickHqDesign(this.map.seed, i + 1),
        turretAngle: Math.atan2(this.map.islandCenter.y - bPos.y, this.map.islandCenter.x - bPos.x),
        turretReloadTimer: 0,
        destroyed: false,
        hitFlash: 0,
      });
    }

    const playerEconSpeed = this.getParticipantEconomySpeed('player');
    this.economy = isObserverMatch
      ? {
          gold: 0,
          maxGold: playerTier.maxGold ?? GOLD_CAP,
          incomePerSec: 0,
          econLevel: 0,
          totalEarned: 0,
          totalSpent: 0,
        }
      : {
          gold:
            this.playerConfig.startGold !== null && this.playerConfig.startGold !== undefined
              ? this.playerConfig.startGold
              : 35,
          maxGold: playerTier.maxGold ?? GOLD_CAP,
          incomePerSec: Math.round(playerTier.income * playerEconSpeed * 100) / 100,
          econLevel: playerEconLevel,
          totalEarned: 0,
          totalSpent: 0,
        };

    this.bots = createBotCommanders(
      this.botCount,
      this.difficulty,
      this.useCustomBots,
      this.botConfigs,
      this.economySpeed
    );

    this.factionKills = {};
    this.factionLosses = {};
    this.factionDamage = {};
    this.factionEliminatedAt = {};
    this.factionBranchCounts = {};
    this.factionSpecCounts = {};

    this.stats = {
      elapsedSec: 0,
      playerUnitsSpawned: 0,
      playerUnitsLost: 0,
      enemyUnitsDestroyed: 0,
      buildingsBuilt: 0,
      goldEarned: 0,
      goldSpent: 0,
      damageDealt: 0,
      peakEconLevel: playerEconLevel,
      categorySpawnCounts: { infantry: 0, vehicle: 0, air: 0 },
      primaryCategory: null,
      topSpecId: null,
      topSpecCount: 0,
      factions: [],
      winner: null,
      battleMode: this.battleMode,
      observerFormat: this.observerFormat,
      playerTeam: this.playerTeam,
      winningTeam: null,
      matchOngoing: false,
    };

    if (spawnInitialUnits) {
      if (!isObserverMatch && this.getHq('player')) {
        this.spawnStartingUnitsForHq(this.playerHq, this.playerConfig.startingUnits);
      }
      for (let i = 0; i < this.botCount; i++) {
        const botHq = this.hqs[isObserverMatch ? i : i + 1];
        if (botHq) {
          this.spawnStartingUnitsForHq(
            botHq,
            this.botConfigs[i]?.startingUnits ?? DEFAULT_STARTING_UNITS,
            i
          );
        }
      }
    } else if (recenterCamera) {
      this.camera.x =
        this.map.islandCenter.x - 140 + Math.cos(this.titleAnimTime * 0.12) * 100;
      this.camera.y =
        this.map.islandCenter.y + Math.sin(this.titleAnimTime * 0.09) * 65;
      this.camera.zoom = this.getTitleOverviewZoom();
    }
  }

  private spawnStartingUnitsForHq(
    hq: Headquarter,
    unitsMap: StartingUnitsMap,
    botIndex?: number
  ) {
    const queue: UnitId[] = [];
    for (const [id, rawCount] of Object.entries(unitsMap)) {
      const count = Math.min(12, Math.max(0, Math.floor(rawCount ?? 0)));
      for (let k = 0; k < count; k++) {
        queue.push(id as UnitId);
      }
    }
    if (queue.length === 0) return;

    const baseAngle = Math.atan2(this.map.islandCenter.y - hq.y, this.map.islandCenter.x - hq.x);
    const total = queue.length;
    for (let idx = 0; idx < total; idx++) {
      const specId = queue[idx];
      const spec = UNIT_SPECS[specId];
      const arcSpread = Math.min(Math.PI * 1.4, Math.max(0.7, total * 0.35));
      const rel = total === 1 ? 0 : idx / (total - 1) - 0.5;
      const angle = baseAngle + rel * arcSpread;
      const ringDist = hq.radius + 32 + Math.floor(idx / 6) * 28;
      let sx = hq.x + Math.cos(angle) * ringDist;
      let sy = hq.y + Math.sin(angle) * ringDist;
      if (spec.category !== 'air' && !isPointOnIsland(this.map, sx, sy)) {
        sx = hq.x + Math.cos(baseAngle) * (hq.radius + 26);
        sy = hq.y + Math.sin(baseAngle) * (hq.radius + 26);
      }
      const u = this.createUnitAt(specId, hq.faction, sx, sy, botIndex);
      if (u && hq.faction === 'player' && idx < 12) {
        u.squadId = 1;
      }
    }
  }

  public setDemoSpeed(speed: number) {
    this.gameSpeed = Math.max(0, Math.min(3, Math.round(speed * 2) / 2));
  }

  public setDemoObserverMode(active: boolean) {
    if (this.demoObserverMode === active) return;
    this.demoObserverMode = active;
    this.isPanning = false;
    this.panLastScreen = null;
    this.keysHeld.clear();
    this.boxSelectStart = null;
    this.formationDragStart = null;
    this.observerSettling = active;
  }

  public setTitlePreviewObserverMode(active: boolean) {
    if (this.previewObserverMode === active) return;
    this.previewObserverMode = active;
    this.isPanning = false;
    this.panLastScreen = null;
    this.keysHeld.clear();
    this.boxSelectStart = null;
    this.formationDragStart = null;
    this.observerSettling = active;
  }

  public regenerateBackgroundDemoBattle() {
    this.demoVictoryFlash = 0.85;
    this.startBackgroundDemoBattle();
  }

  public startBackgroundDemoBattle() {
    const wasDemo = this.isBackgroundDemo;
    const preservedSpeed = wasDemo ? this.gameSpeed : 1;
    this.isBackgroundDemo = true;
    this.spectatingAfterDefeat = false;
    this.battleMode = 'ffa';
    this.economySpeed = 1;
    this.silentCombat = true;
    const demoMapSize: MapSizeLevel = Math.random() < 0.5 ? 2 : 3;
    const demoBotCount = 3 + Math.floor(Math.random() * 2); // 3 to 4 bots on brisk demo arenas
    this.mapSize = demoMapSize;
    this.botCount = demoBotCount - 1;
    this.difficulty = 'extreme';
    this.useCustomBots = false;
    this.map = generateIslandMap(undefined, demoMapSize, demoBotCount - 1, undefined, 'random', 'medium');

    this.units = [];
    this.buildings = [];
    this.projectiles = [];
    this.scorchMarks = [];
    this.selectedUnitIds.clear();
    this.selectedBuildingId = null;
    this.selectedHqFaction = null;
    this.buildMode = null;
    this.patrolMode = false;
    this.patrolDraftPoints = [];
    this.boxSelectStart = null;
    this.formationDragStart = null;
    this.shakeTrauma = 0;
    this.hitstopTimer = 0;
    this.gameOverDelay = 0;
    this.noticeText = null;
    this.notices = [];
    this.lastHqFeedback = null;
    this.hostility = {};
    for (const p of this.particles) p.active = false;

    const shuffledColors = [...FACTION_COLORS];
    for (let i = shuffledColors.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffledColors[i], shuffledColors[j]] = [shuffledColors[j], shuffledColors[i]];
    }

    const designPool: HqDesignVariant[] = [0, 1, 2, 3, 4];
    for (let i = designPool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [designPool[i], designPool[j]] = [designPool[j], designPool[i]];
    }

    const territoryRadius = 390;
    const positions = this.map.hqPositions;
    this.hqs = [];
    this.botConfigs = [];

    for (let i = 0; i < demoBotCount; i++) {
      const bPos = positions[i] ?? {
        x: this.map.islandCenter.x + Math.cos((i / demoBotCount) * Math.PI * 2) * 520,
        y: this.map.islandCenter.y + Math.sin((i / demoBotCount) * Math.PI * 2) * 380,
      };
      const color = shuffledColors[i % shuffledColors.length].hex;
      this.botConfigs.push({ color, difficulty: 'extreme', team: ((i % 4) + 1) as TeamId });
      this.hqs.push({
        id: `hq_bot_${i}`,
        faction: `bot_${i}` as FactionId,
        name: `Бот ${i + 1}`,
        color,
        team: ((i % 4) + 1) as TeamId,
        x: bPos.x,
        y: bPos.y,
        hp: 1600,
        maxHp: 1600,
        radius: 44,
        territoryRadius,
        econLevel: 5,
        designVariant: designPool[i % designPool.length],
        turretAngle: Math.atan2(this.map.islandCenter.y - bPos.y, this.map.islandCenter.x - bPos.x),
        turretReloadTimer: 0,
        destroyed: false,
        hitFlash: 0,
      });
    }

    this.economy = {
      gold: 0,
      maxGold: ECONOMY_TIERS[5].maxGold,
      incomePerSec: ECONOMY_TIERS[5].income,
      econLevel: 5,
      totalEarned: 0,
      totalSpent: 0,
    };

    const demoBots = createBotCommanders(demoBotCount, 'extreme', false, this.botConfigs);
    for (const bot of demoBots) {
      bot.economy = {
        gold: 115,
        maxGold: ECONOMY_TIERS[5].maxGold,
        incomePerSec: ECONOMY_TIERS[5].income,
        econLevel: 5,
        totalEarned: 0,
        totalSpent: 0,
      };
    }
    this.bots = demoBots;

    this.factionKills = {};
    this.factionLosses = {};
    this.factionDamage = {};
    this.factionEliminatedAt = {};
    this.factionBranchCounts = {};
    this.factionSpecCounts = {};

    this.stats = {
      elapsedSec: 0,
      playerUnitsSpawned: 0,
      playerUnitsLost: 0,
      enemyUnitsDestroyed: 0,
      buildingsBuilt: 0,
      goldEarned: 0,
      goldSpent: 0,
      damageDealt: 0,
      peakEconLevel: 5,
      categorySpawnCounts: { infantry: 0, vehicle: 0, air: 0 },
      primaryCategory: null,
      topSpecId: null,
      topSpecCount: 0,
      factions: [],
      winner: null,
    };

    this.phase = 'playing';
    this.gameSpeed = preservedSpeed;
    this.demoCameraOffset = this.demoObserverMode ? 0 : -140;
    this.observerSettling = false;
    this.isPanning = false;
    this.panLastScreen = null;
    this.keysHeld.clear();
    this.camera.x = this.map.islandCenter.x + this.demoCameraOffset;
    this.camera.y = this.map.islandCenter.y;
    this.camera.zoom = this.getTitleOverviewZoom();
  }

  private getTitleOverviewZoom(): number {
    const fitW = (this.viewport.width * 0.9) / Math.max(1, this.map.width);
    const fitH = (this.viewport.height * 0.88) / Math.max(1, this.map.height);
    const fitZoom = Math.min(fitW, fitH);
    return Math.max(0.08, Math.min(0.62, fitZoom * 1.08));
  }

  private inferNoticeTone(msg: string): HudNoticeTone {
    if (/уничтожен|разрушен/i.test(msg)) return 'critical';
    if (/Штаб ур\.|Отряд \[\d+\]/i.test(msg)) return 'milestone';
    if (/Нужно |Недостаточно|Нет боеспособных|Нельзя |Невозможно |только над сушей|нужно минимум/i.test(msg)) {
      return 'warning';
    }
    return 'info';
  }

  public showNotice(
    msg: string,
    tone?: HudNoticeTone,
    duration?: number,
    meta?: {
      accentColor?: string;
      senderName?: string;
      senderFaction?: FactionId;
      senderTeam?: TeamId;
      logToChat?: boolean;
      chatCategory?: ChatEntryCategory;
    }
  ) {
    const resolvedTone = tone ?? this.inferNoticeTone(msg);
    const resolvedDuration =
      duration ?? (resolvedTone === 'critical' ? 4.2 : resolvedTone === 'milestone' ? 3.2 : 2.6);

    this.noticeText = msg;
    this.noticeTimer = resolvedDuration;
    if (!this.isBackgroundDemo) {
      this.notices.push({
        id: this.noticeSeq++,
        text: msg,
        tone: resolvedTone,
        ttl: resolvedDuration,
        maxTtl: resolvedDuration,
        accentColor: meta?.accentColor,
        senderName: meta?.senderName,
        senderTeam: meta?.senderTeam,
      });
      if (this.notices.length > 4) {
        this.notices.shift();
      }
      const shouldLog =
        meta?.logToChat ?? (resolvedTone === 'critical' || resolvedTone === 'milestone');
      if (shouldLog) {
        const category: ChatEntryCategory =
          meta?.chatCategory ?? (resolvedTone === 'critical' ? 'alert' : 'combat');
        this.chatHistory.push({
          id: this.chatHistorySeq++,
          text: msg,
          tone: resolvedTone,
          category,
          elapsedSec: this.stats.elapsedSec,
          senderName: meta?.senderName,
          senderFaction: meta?.senderFaction,
          senderTeam: meta?.senderTeam,
          accentColor: meta?.accentColor,
        });
        if (this.chatHistory.length > 100) {
          this.chatHistory.shift();
        }
      }
    }
    this.emitHud();
  }

  public hasLivingAlliedBots(): boolean {
    if (this.isBackgroundDemo || this.battleMode !== 'team' || this.isSpectatingMatch()) {
      return false;
    }
    return this.hqs.some(
      (h) => h.faction !== 'player' && !h.destroyed && !this.isHostile('player', h.faction)
    );
  }

  public emitTeamRadio(
    faction: FactionId,
    message: string,
    tone: HudNoticeTone = 'info',
    forceImmediate = false
  ) {
    if (this.isBackgroundDemo) return;
    if (!forceImmediate) {
      const lastAt = this.lastTeamRadioByFaction[faction] ?? -100;
      if (this.stats.elapsedSec - lastAt < 4.5) return;
      this.lastTeamRadioByFaction[faction] = this.stats.elapsedSec;
      this.lastTeamRadioAt = this.stats.elapsedSec;
    }
    const hq = this.getHq(faction);
    const senderName = hq?.name ?? (faction === 'player' ? 'Вы' : faction);
    const accentColor = this.getFactionColor(faction);
    const senderTeam = this.isTeamBattle() ? this.getFactionTeam(faction) : undefined;
    this.showNotice(
      message,
      tone,
      tone === 'critical' ? 4.4 : 3.5,
      {
        senderName,
        senderFaction: faction,
        senderTeam,
        accentColor,
        logToChat: true,
        chatCategory: 'radio',
      }
    );
  }

  public screenToWorld(sx: number, sy: number): Vec2 {
    return {
      x: (sx - this.viewport.width / 2) / this.camera.zoom + this.camera.x,
      y: (sy - this.viewport.height / 2) / this.camera.zoom + this.camera.y,
    };
  }

  public worldToScreen(wx: number, wy: number): Vec2 {
    return {
      x: (wx - this.camera.x) * this.camera.zoom + this.viewport.width / 2,
      y: (wy - this.camera.y) * this.camera.zoom + this.viewport.height / 2,
    };
  }

  public zoomAt(screenX: number, screenY: number, factor: number) {
    this.cameraGlideTarget = null;
    this.cameraZoomTarget = null;
    const fitW = (this.viewport.width * 0.86) / Math.max(1, this.map.width);
    const fitH = (this.viewport.height * 0.86) / Math.max(1, this.map.height);
    const minZoom = Math.min(0.32, Math.max(0.075, Math.min(fitW, fitH) * 0.85));
    const before = this.screenToWorld(screenX, screenY);
    this.camera.zoom = Math.max(minZoom, Math.min(2.1, this.camera.zoom * factor));
    const after = this.screenToWorld(screenX, screenY);
    this.camera.x += before.x - after.x;
    this.camera.y += before.y - after.y;
    this.clampCamera();
  }

  public observerZoomAt(screenX: number, screenY: number, factor: number) {
    this.observerSettling = false;
    this.zoomAt(screenX, screenY, factor);
  }

  private isObserverActive(): boolean {
    return (
      (this.isBackgroundDemo && this.demoObserverMode) ||
      (!this.isBackgroundDemo && this.phase === 'title' && this.previewObserverMode)
    );
  }

  public handleObserverMouseDown(sx: number, sy: number, button: number) {
    this.mouseScreen = { x: sx, y: sy };
    this.mouseWorld = this.screenToWorld(sx, sy);
    if (!this.isObserverActive()) return;
    if (button === 0 || button === 1) {
      this.observerSettling = false;
      this.isPanning = true;
      this.panLastScreen = { x: sx, y: sy };
    }
  }

  public handleObserverMouseMove(sx: number, sy: number) {
    this.mouseScreen = { x: sx, y: sy };
    this.mouseWorld = this.screenToWorld(sx, sy);
    if (!this.isObserverActive()) return;
    if (this.isPanning && this.panLastScreen) {
      const dx = (sx - this.panLastScreen.x) / this.camera.zoom;
      const dy = (sy - this.panLastScreen.y) / this.camera.zoom;
      this.camera.x -= dx;
      this.camera.y -= dy;
      this.clampCamera();
      this.panLastScreen = { x: sx, y: sy };
    }
  }

  public handleObserverMouseUp() {
    this.isPanning = false;
    this.panLastScreen = null;
  }

  public isSimulationPaused(): boolean {
    return this.phase === 'paused' || (this.phase === 'playing' && this.gameSpeed <= 0);
  }

  public getCameraShakeOffset(): Vec2 {
    if (this.isSimulationPaused() || this.shakeTrauma <= 0) {
      return { x: 0, y: 0 };
    }
    const shakeMag = this.shakeTrauma * this.shakeTrauma * 14;
    if (shakeMag <= 0.1) return { x: 0, y: 0 };
    return {
      x: (Math.random() - 0.5) * 2 * shakeMag,
      y: (Math.random() - 0.5) * 2 * shakeMag,
    };
  }

  public isEntityVisibleInViewport(wx: number, wy: number, radius = 0): boolean {
    const halfW = this.viewport.width / (2 * Math.max(0.05, this.camera.zoom));
    const halfH = this.viewport.height / (2 * Math.max(0.05, this.camera.zoom));
    return (
      Math.abs(wx - this.camera.x) <= halfW + radius &&
      Math.abs(wy - this.camera.y) <= halfH + radius
    );
  }

  public focusHq(faction: FactionId, smooth = false) {
    const target = this.getHq(faction);
    if (!target) return;
    const nextZoom =
      this.camera.zoom < 0.65 ? (this.mapSize >= 4 ? 0.72 : 0.85) : undefined;
    if (smooth) {
      this.glideCameraTo(target.x, target.y, nextZoom);
    } else {
      this.cameraGlideTarget = null;
      this.cameraZoomTarget = null;
      this.camera.x = target.x;
      this.camera.y = target.y;
      if (nextZoom !== undefined) {
        this.camera.zoom = nextZoom;
      }
      this.clampCamera();
    }
    this.selectedUnitIds.clear();
    this.selectedBuildingId = null;
    this.selectedHqFaction = target.faction;
    soundEngine.playClick(560);
    this.emitHud();
  }

  public centerOnHq(smooth = false) {
    if (this.isSpectatingMatch() || !this.getHq('player') || this.getHq('player')?.destroyed) {
      const overviewZoom = this.getTitleOverviewZoom();
      if (smooth) {
        this.glideCameraTo(this.map.islandCenter.x, this.map.islandCenter.y, overviewZoom);
      } else {
        this.cameraGlideTarget = null;
        this.cameraZoomTarget = null;
        this.camera.x = this.map.islandCenter.x;
        this.camera.y = this.map.islandCenter.y;
        this.camera.zoom = overviewZoom;
        this.clampCamera();
      }
      this.emitHud();
      return;
    }
    if (smooth) {
      this.glideCameraTo(this.playerHq.x, this.playerHq.y);
      return;
    }
    this.cameraGlideTarget = null;
    this.cameraZoomTarget = null;
    this.camera.x = this.playerHq.x;
    this.camera.y = this.playerHq.y;
    this.clampCamera();
  }

  public jumpCameraTo(wx: number, wy: number) {
    this.cameraGlideTarget = null;
    this.cameraZoomTarget = null;
    this.camera.x = wx;
    this.camera.y = wy;
    this.clampCamera();
  }

  public glideCameraTo(wx: number, wy: number, targetZoom?: number) {
    const cx = Math.max(120, Math.min(this.map.width - 120, wx));
    const cy = Math.max(100, Math.min(this.map.height - 100, wy));
    this.cameraGlideTarget = { x: cx, y: cy };
    this.cameraZoomTarget =
      typeof targetZoom === 'number' && Number.isFinite(targetZoom)
        ? Math.max(0.08, Math.min(2.1, targetZoom))
        : null;
  }

  public handleHqHotkey() {
    if (this.phase !== 'playing') return;
    if (this.isSpectatingMatch()) {
      this.centerOnHq(true);
      this.lastHqFeedback = { kind: 'focus', nonce: this.hqFeedbackSeq++ };
      soundEngine.playClick(620);
      this.emitHud();
      return;
    }
    const hq = this.getHq('player');
    if (!hq) return;

    this.selectedUnitIds.clear();
    this.selectedBuildingId = null;
    this.selectedHqFaction = 'player';
    this.lastUnitClick = null;

    const now = performance.now();
    if (now - this.lastHqKeyTapAt <= 440) {
      this.glideCameraTo(hq.x, hq.y);
      this.lastHqKeyTapAt = 0;
      this.lastHqFeedback = { kind: 'focus', nonce: this.hqFeedbackSeq++ };
      soundEngine.playClick(700);
    } else {
      this.lastHqKeyTapAt = now;
      this.lastHqFeedback = { kind: 'select', nonce: this.hqFeedbackSeq++ };
      soundEngine.playClick(540);
    }
    this.emitHud();
  }

  public setGameSpeed(speed: number) {
    this.gameSpeed = speed;
    if (speed > 0) {
      this.lastNonZeroSpeed = speed;
    }
    this.emitHud();
  }

  public toggleSpeedPause() {
    if (this.phase !== 'playing') return;
    if (this.gameSpeed > 0) {
      this.lastNonZeroSpeed = this.gameSpeed;
      this.gameSpeed = 0;
      soundEngine.playClick(420);
      this.showNotice('Пауза (Space)');
    } else {
      this.gameSpeed = this.lastNonZeroSpeed > 0 ? this.lastNonZeroSpeed : 1;
      soundEngine.playClick(640);
      this.showNotice(`Скорость ${this.gameSpeed}x`);
    }
    this.emitHud();
  }

  public cycleGameSpeed() {
    if (this.phase !== 'playing') return;
    const order = this.isSpectatingMatch() ? [1, 1.5, 2, 3, 0.5] : [1, 1.5, 2, 0.5];
    const refSpeed = this.gameSpeed > 0 ? this.gameSpeed : this.lastNonZeroSpeed;
    const idx = order.indexOf(refSpeed);
    const next = order[(idx + 1) % order.length];
    this.gameSpeed = next;
    this.lastNonZeroSpeed = next;
    soundEngine.playClick(600);
    this.showNotice(`Скорость ${next}x`);
    this.emitHud();
  }

  private clampCamera() {
    this.camera.x = Math.max(120, Math.min(this.map.width - 120, this.camera.x));
    this.camera.y = Math.max(100, Math.min(this.map.height - 100, this.camera.y));
  }

  // === PLAYER ECONOMY & SPAWNING ===

  public tryUpgradeEconomy(): boolean {
    const activePlayerHq = this.getHq('player');
    if (
      this.phase !== 'playing' ||
      this.isSpectatingMatch() ||
      !activePlayerHq ||
      activePlayerHq.destroyed
    ) {
      return false;
    }
    const res = upgradeEconomy(this.economy);
    if (!res.upgraded) {
      this.showNotice('Недостаточно золота для улучшения штаба');
      return false;
    }
    const spent = this.economy.gold - res.econ.gold;
    const playerEconSpeed = this.getParticipantEconomySpeed('player');
    const scaledIncome =
      Math.round(ECONOMY_TIERS[res.econ.econLevel].income * playerEconSpeed * 100) / 100;
    this.economy = { ...res.econ, incomePerSec: scaledIncome };
    activePlayerHq.econLevel = res.econ.econLevel;
    this.stats.goldSpent += spent;
    this.stats.peakEconLevel = Math.max(this.stats.peakEconLevel, res.econ.econLevel) as EconLevel;
    soundEngine.playBuild();
    this.spawnRing(activePlayerHq.x, activePlayerHq.y, this.playerColor, 60);
    this.showNotice(
      `Штаб ур. ${this.economy.econLevel + 1}: +${this.economy.incomePerSec} з/с · лимит ${this.economy.maxGold}`
    );
    if (this.autoUpgradeHq && this.economy.econLevel >= 5) {
      this.autoUpgradeHq = false;
      this.lastAutoUpgradeFeedback = {
        enabled: false,
        reason: 'maxed',
        nonce: this.autoUpgradeFeedbackSeq++,
      };
      this.showNotice('Штаб достиг макс. 6 уровня — автоулучшение отключено', 'milestone');
    }
    this.emitHud();
    return true;
  }

  public toggleAutoUpgradeHq(): boolean {
    if (this.phase !== 'playing' || this.isSpectatingMatch()) return false;
    const activePlayerHq = this.getHq('player');
    if (!activePlayerHq || activePlayerHq.destroyed) {
      this.autoUpgradeHq = false;
      soundEngine.playClick(300);
      this.showNotice('Штаб разрушен', 'warning');
      this.emitHud();
      return false;
    }
    if (this.economy.econLevel >= 5) {
      this.autoUpgradeHq = false;
      soundEngine.playClick(380);
      this.showNotice('Достигнут максимальный 6-й уровень штаба');
      this.emitHud();
      return false;
    }
    this.autoUpgradeHq = !this.autoUpgradeHq;
    this.lastAutoUpgradeFeedback = {
      enabled: this.autoUpgradeHq,
      reason: 'toggle',
      nonce: this.autoUpgradeFeedbackSeq++,
    };
    soundEngine.playClick(this.autoUpgradeHq ? 720 : 480);
    this.showNotice(
      this.autoUpgradeHq ? 'Автоулучшение штаба: ВКЛ' : 'Автоулучшение штаба: ВЫКЛ',
      this.autoUpgradeHq ? 'milestone' : 'info'
    );
    if (this.autoUpgradeHq) {
      this.processAutoUpgradePlayerHq();
    }
    this.emitHud();
    return this.autoUpgradeHq;
  }

  private processAutoUpgradePlayerHq(): boolean {
    if (!this.autoUpgradeHq || this.isBackgroundDemo || this.isSpectatingMatch()) {
      return false;
    }
    const activePlayerHq = this.getHq('player');
    if (!activePlayerHq || activePlayerHq.destroyed || this.battleMode === 'observer') {
      if (this.autoUpgradeHq) {
        this.autoUpgradeHq = false;
        this.emitHud();
      }
      return false;
    }
    let upgradedAny = false;
    while (this.autoUpgradeHq && this.economy.econLevel < 5) {
      const tier = ECONOMY_TIERS[this.economy.econLevel];
      if (!tier || tier.upgradeCost === null || this.economy.gold < tier.upgradeCost) {
        break;
      }
      if (!this.tryUpgradeEconomy()) break;
      upgradedAny = true;
    }
    if (this.autoUpgradeHq && this.economy.econLevel >= 5) {
      this.autoUpgradeHq = false;
      this.lastAutoUpgradeFeedback = {
        enabled: false,
        reason: 'maxed',
        nonce: this.autoUpgradeFeedbackSeq++,
      };
      this.showNotice('Штаб достиг макс. 6 уровня — автоулучшение отключено', 'milestone');
      this.emitHud();
      upgradedAny = true;
    }
    return upgradedAny;
  }

  public getDockTotalPages(tab: DockTab = this.dockTab): number {
    if (tab === 'build') return 1;
    const count = UNIT_LIST.filter((u) => u.category === tab).length;
    return Math.max(1, Math.ceil(count / 6));
  }

  public handleCategoryTab(tab: DockTab, cyclePageIfSame = false) {
    if (this.phase !== 'playing' || this.isSpectatingMatch()) return;
    const totalPages = this.getDockTotalPages(tab);
    if (this.dockTab !== tab) {
      this.dockTab = tab;
      this.dockPage = 0;
      soundEngine.playClick(580);
    } else if (cyclePageIfSame && totalPages > 1) {
      this.dockPage = (this.dockPage + 1) % totalPages;
      soundEngine.playClick(640);
    } else {
      return;
    }
    this.emitHud();
  }

  public stepDockPage(delta: -1 | 1) {
    if (this.phase !== 'playing' || this.isSpectatingMatch()) return;
    const totalPages = this.getDockTotalPages(this.dockTab);
    if (totalPages <= 1) return;
    this.dockPage = (this.dockPage + delta + totalPages) % totalPages;
    soundEngine.playClick(delta > 0 ? 640 : 540);
    this.emitHud();
  }

  public handleDockSlotHotkey(slotIdx: number, batchFive = false) {
    if (this.phase !== 'playing' || this.isSpectatingMatch()) return;
    if (slotIdx < 0 || slotIdx >= 6) return;

    if (this.dockTab === 'build') {
      const building = BUILDING_LIST[slotIdx];
      if (!building) return;
      const activePlayerHq = this.getHq('player');
      if (!activePlayerHq || activePlayerHq.destroyed) {
        this.showNotice('Строительство невозможно: штаб разрушен');
        return;
      }
      this.setBuildMode(building.id);
      return;
    }

    const catUnits = UNIT_LIST.filter((u) => u.category === this.dockTab);
    const start = this.dockPage * 6;
    const spec = catUnits[start + slotIdx];
    if (!spec) return;

    if (batchFive) {
      this.trySpawnPlayerUnitBatch(spec.id, 5);
    } else {
      this.trySpawnPlayerUnit(spec.id);
    }
  }

  private emitDockSlotFeedback(
    specId: UnitId,
    kind: 'buy' | 'no_gold',
    count = 1,
    isBatch = false,
    queuedCount = 0
  ) {
    const spec = UNIT_SPECS[specId];
    const catUnits = UNIT_LIST.filter((u) => u.category === spec.category);
    const idxInCat = catUnits.findIndex((u) => u.id === specId);
    if (idxInCat < 0) return;
    this.lastDockFeedback = {
      tab: spec.category,
      page: Math.floor(idxInCat / 6),
      slotIdx: idxInCat % 6,
      kind,
      count,
      queuedCount: queuedCount > 0 ? queuedCount : undefined,
      isBatch,
      nonce: this.dockFeedbackSeq++,
    };
  }

  public setUnitAutoSquad(specId: UnitId, squadNum: number | null) {
    if (this.isSpectatingMatch()) return;
    if (squadNum !== null && (squadNum < 1 || squadNum > 9)) return;
    if (squadNum === null) {
      delete this.unitAutoSquad[specId];
      soundEngine.playClick(480);
    } else {
      this.unitAutoSquad[specId] = Math.floor(squadNum);
      soundEngine.playClick(680);
    }
    this.emitHud();
  }

  public cycleUnitAutoSquad(specId: UnitId, delta: -1 | 1 = 1) {
    const current = this.unitAutoSquad[specId] ?? 0;
    const next = (current + delta + 10) % 10;
    this.setUnitAutoSquad(specId, next === 0 ? null : next);
  }

  private applyAutoSquadToSpawnedUnit(u: Unit) {
    if (u.faction !== 'player') return;
    const targetSquad = this.unitAutoSquad[u.specId];
    if (!targetSquad || targetSquad < 1 || targetSquad > 9) return;
    u.squadId = targetSquad;

    const patrollingMate = this.units.find(
      (m) =>
        m.id !== u.id &&
        m.faction === 'player' &&
        m.hp > 0 &&
        !m.boardedInId &&
        m.squadId === targetSquad &&
        m.order === 'patrol' &&
        m.patrolRoute &&
        m.patrolRoute.length >= 2
    );
    if (!patrollingMate || !patrollingMate.patrolRoute) return;

    this.assignPatrolRoute([u], patrollingMate.patrolRoute);
    if (u.patrolRoute && u.patrolRoute.length >= 2) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < u.patrolRoute.length; i++) {
        const d = distance(u.x, u.y, u.patrolRoute[i].x, u.patrolRoute[i].y);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      u.patrolIndex = bestIdx;
      u.patrolDir = patrollingMate.patrolDir ?? 1;
      u.targetPos = { ...u.patrolRoute[bestIdx] };
      const domain = getNavDomainForSpec(u.specId);
      if (domain) {
        const navGrid = this.getNavigationGrid();
        u.navPath = navGrid.findPath(u.x, u.y, u.targetPos.x, u.targetPos.y, domain);
        u.navGoalPos = { ...u.targetPos };
        u.navGridVersion = navGrid.version;
      }
    }
  }

  public cancelProductionQueueItem(batchId: number, wholeBatch = false): boolean {
    if (this.phase !== 'playing' || this.isSpectatingMatch()) return false;
    const res = cancelProductionQueueBatch(this.productionQueue, batchId, wholeBatch);
    if (res.removedCount <= 0) return false;
    this.productionQueue = res.queue;
    soundEngine.playClick(wholeBatch ? 420 : 500);
    if (res.specId) {
      const spec = UNIT_SPECS[res.specId];
      this.showNotice(
        `Убрано из очереди: ${spec.shortName}${res.removedCount > 1 ? ` ×${res.removedCount}` : ''}`,
        'info'
      );
    }
    this.emitHud();
    return true;
  }

  private processProductionQueue(): boolean {
    if (this.productionQueue.length === 0) return false;
    const activePlayerHq = this.getHq('player');
    if (
      this.phase !== 'playing' ||
      this.isSpectatingMatch() ||
      !activePlayerHq ||
      activePlayerHq.destroyed
    ) {
      return false;
    }

    let spawnedAny = false;
    while (this.productionQueue.length > 0) {
      const head = this.productionQueue[0];
      const spec = UNIT_SPECS[head.specId];
      if (!spec) {
        this.productionQueue = shiftProductionQueueHead(this.productionQueue);
        continue;
      }
      if (this.economy.gold < spec.cost) {
        break;
      }
      const u = this.spawnUnitNearHq(head.specId, 'player');
      if (!u) break;

      this.economy.gold -= spec.cost;
      this.economy.totalSpent += spec.cost;
      this.stats.goldSpent += spec.cost;
      this.stats.playerUnitsSpawned++;
      this.applyAutoSquadToSpawnedUnit(u);
      this.routeSpawnedPlayerUnitToRally(u);
      this.productionQueue = shiftProductionQueueHead(this.productionQueue);
      this.emitDockSlotFeedback(head.specId, 'buy', 1, false, 0);
      spawnedAny = true;
    }

    if (spawnedAny) {
      soundEngine.playClick(580);
      this.emitHud();
    }
    return spawnedAny;
  }

  public trySpawnPlayerUnit(specId: UnitId): Unit | null {
    const activePlayerHq = this.getHq('player');
    if (
      this.phase !== 'playing' ||
      this.isSpectatingMatch() ||
      !activePlayerHq ||
      activePlayerHq.destroyed
    ) {
      return null;
    }
    const spec = UNIT_SPECS[specId];
    if (this.economy.gold < spec.cost) {
      const enq = enqueueProductionUnits(
        this.productionQueue,
        specId,
        1,
        () => this.productionQueueSeq++
      );
      this.productionQueue = enq.queue;
      if (enq.added > 0) {
        this.emitDockSlotFeedback(specId, 'no_gold', 0, false, enq.added);
        soundEngine.playClick(460);
        this.showNotice(`В очередь: ${spec.shortName} (${spec.cost} з)`, 'info');
        this.emitHud();
      } else {
        this.emitDockSlotFeedback(specId, 'no_gold', 0, false, 0);
        soundEngine.playClick(260);
        this.showNotice('Очередь производства заполнена', 'warning');
      }
      return null;
    }
    const u = this.spawnUnitNearHq(specId, 'player');
    if (!u) return null;

    this.economy.gold -= spec.cost;
    this.economy.totalSpent += spec.cost;
    this.stats.goldSpent += spec.cost;
    this.stats.playerUnitsSpawned++;
    this.applyAutoSquadToSpawnedUnit(u);
    this.routeSpawnedPlayerUnitToRally(u);
    this.emitDockSlotFeedback(specId, 'buy', 1, false, 0);
    soundEngine.playClick(540);
    this.emitHud();
    return u;
  }

  public trySpawnPlayerUnitBatch(specId: UnitId, maxCount = 5): Unit[] {
    const activePlayerHq = this.getHq('player');
    if (
      this.phase !== 'playing' ||
      this.isSpectatingMatch() ||
      !activePlayerHq ||
      activePlayerHq.destroyed
    ) {
      return [];
    }
    const spec = UNIT_SPECS[specId];
    const affordableCount = Math.min(maxCount, Math.floor(this.economy.gold / spec.cost));
    if (affordableCount < maxCount && this.batchShortageMode === 'cancel') {
      this.emitDockSlotFeedback(specId, 'no_gold', 0, true, 0);
      soundEngine.playClick(260);
      this.showNotice(
        `Нужно ${spec.cost * maxCount} з для ${spec.shortName} ×${maxCount} — отменено`,
        'warning'
      );
      this.emitHud();
      return [];
    }

    const spawned: Unit[] = [];
    for (let i = 0; i < affordableCount; i++) {
      if (this.economy.gold < spec.cost) break;
      const u = this.spawnUnitNearHq(specId, 'player');
      if (!u) break;
      this.economy.gold -= spec.cost;
      this.economy.totalSpent += spec.cost;
      this.stats.goldSpent += spec.cost;
      this.stats.playerUnitsSpawned++;
      this.applyAutoSquadToSpawnedUnit(u);
      this.routeSpawnedPlayerUnitToRally(u);
      spawned.push(u);
    }

    const shortage = Math.max(0, maxCount - spawned.length);
    if (shortage > 0 && this.batchShortageMode === 'queue') {
      const enq = enqueueProductionUnits(
        this.productionQueue,
        specId,
        shortage,
        () => this.productionQueueSeq++
      );
      this.productionQueue = enq.queue;
      if (spawned.length > 0) {
        this.emitDockSlotFeedback(specId, 'buy', spawned.length, true, enq.added);
        soundEngine.playClick(600);
        this.showNotice(
          `Нанято: ${spec.shortName} ×${spawned.length}${enq.added > 0 ? ` · в очередь ×${enq.added}` : ''}`,
          'info'
        );
      } else if (enq.added > 0) {
        this.emitDockSlotFeedback(specId, 'no_gold', 0, true, enq.added);
        soundEngine.playClick(480);
        this.showNotice(`В очередь: ${spec.shortName} ×${enq.added}`, 'info');
      } else {
        this.emitDockSlotFeedback(specId, 'no_gold', 0, true, 0);
        soundEngine.playClick(260);
        this.showNotice('Очередь производства заполнена', 'warning');
      }
      this.emitHud();
      return spawned;
    }

    if (spawned.length === 0) {
      this.emitDockSlotFeedback(specId, 'no_gold', 0, true, 0);
      soundEngine.playClick(260);
      this.showNotice(`Нужно ${spec.cost} золота для: ${spec.name}`, 'warning');
      return [];
    }
    this.emitDockSlotFeedback(specId, 'buy', spawned.length, true, 0);
    soundEngine.playClick(spawned.length >= maxCount ? 640 : 560);
    this.showNotice(`Нанято: ${spec.shortName} ×${spawned.length}`, 'info');
    this.emitHud();
    return spawned;
  }

  private getPreferredRivalHq(faction: FactionId, x: number, y: number): Headquarter | null {
    const bot = this.bots.find((b) => b.faction === faction);
    if (bot?.preferredTargetFaction) {
      const pref = this.hqs.find(
        (h) => h.faction === bot.preferredTargetFaction && !h.destroyed
      );
      if (pref) return pref;
    }
    return this.findNearestEnemyHq(x, y, faction);
  }

  private spawnUnitNearHq(specId: UnitId, faction: FactionId, botIndex?: number): Unit | null {
    const hq = this.getHq(faction);
    if (!hq || hq.destroyed) return null;
    const targetRef =
      this.getPreferredRivalHq(faction, hq.x, hq.y) ??
      { x: this.map.islandCenter.x, y: this.map.islandCenter.y };
    const dirToTarget = Math.atan2(targetRef.y - hq.y, targetRef.x - hq.x);
    const angle = dirToTarget + (Math.random() - 0.5) * 1.4;
    const dist = hq.radius + 34 + Math.random() * 28;
    const sx = hq.x + Math.cos(angle) * dist;
    const sy = hq.y + Math.sin(angle) * dist;
    return this.createUnitAt(specId, faction, sx, sy, botIndex);
  }

  private createUnitAt(
    specId: UnitId,
    faction: FactionId,
    x: number,
    y: number,
    botIndex?: number
  ): Unit | null {
    const spec = UNIT_SPECS[specId];
    const rival = this.getPreferredRivalHq(faction, x, y);
    const facing = rival
      ? Math.atan2(rival.y - y, rival.x - x)
      : Math.atan2(this.map.islandCenter.y - y, this.map.islandCenter.x - x);

    const unit: Unit = {
      id: `u_${this.nextId++}`,
      specId,
      faction,
      x,
      y,
      vx: 0,
      vy: 0,
      angle: facing,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      reloadTimer: 0,
      order: 'idle',
      targetPos: null,
      targetEntityId: null,
      orderQueue: [],
      stance: 'defensive',
      anchorPos: { x, y },
      anchorAngle: facing,
      anchorHoldDelay: 0,
      anchorStuckTime: 0,
      anchorTotalWait: 0,
      boardedInId: null,
      passengers: [],
      squadId: null,
      hitFlash: 0,
      walkPhase: Math.random() * Math.PI * 2,
      botIndex,
    };
    this.units.push(unit);
    this.recordUnitSpawnTelemetry(faction, specId);
    return unit;
  }

  private resolveBranchSummary(faction: FactionId): {
    primaryCategory: UnitCategory | null;
    topSpecId: UnitId | null;
    topSpecCount: number;
  } {
    const branches = this.factionBranchCounts[faction];
    let primaryCategory: UnitCategory | null = null;
    let bestCatCount = 0;
    if (branches) {
      for (const cat of ['infantry', 'vehicle', 'air'] as UnitCategory[]) {
        if ((branches[cat] ?? 0) > bestCatCount) {
          bestCatCount = branches[cat];
          primaryCategory = cat;
        }
      }
    }
    const specs = this.factionSpecCounts[faction];
    let topSpecId: UnitId | null = null;
    let topSpecCount = 0;
    if (specs) {
      for (const [id, cnt] of Object.entries(specs)) {
        if ((cnt ?? 0) > topSpecCount) {
          topSpecCount = cnt ?? 0;
          topSpecId = id as UnitId;
        }
      }
    }
    return { primaryCategory, topSpecId, topSpecCount };
  }

  private recordUnitSpawnTelemetry(faction: FactionId, specId: UnitId) {
    const cat = UNIT_SPECS[specId].category;
    if (!this.factionBranchCounts[faction]) {
      this.factionBranchCounts[faction] = { infantry: 0, vehicle: 0, air: 0 };
    }
    this.factionBranchCounts[faction]![cat] = (this.factionBranchCounts[faction]![cat] ?? 0) + 1;
    if (!this.factionSpecCounts[faction]) {
      this.factionSpecCounts[faction] = {};
    }
    this.factionSpecCounts[faction]![specId] =
      (this.factionSpecCounts[faction]![specId] ?? 0) + 1;

    if (faction === 'player') {
      this.stats.categorySpawnCounts[cat] = (this.stats.categorySpawnCounts[cat] ?? 0) + 1;
      const summary = this.resolveBranchSummary('player');
      this.stats.primaryCategory = summary.primaryCategory;
      this.stats.topSpecId = summary.topSpecId;
      this.stats.topSpecCount = summary.topSpecCount;
    }
  }

  private recordDamageDealt(faction: FactionId | undefined, amount: number) {
    if (!faction || amount <= 0 || !Number.isFinite(amount)) return;
    this.factionDamage[faction] = (this.factionDamage[faction] ?? 0) + amount;
    if (faction === 'player') {
      this.stats.damageDealt += amount;
    }
  }

  private buildFactionMatchStats(): FactionMatchStats[] {
    return this.hqs.map((hq) => {
      const isPlayer = hq.faction === 'player';
      const botIdx = isPlayer ? -1 : Number(hq.faction.replace('bot_', ''));
      const bot = isPlayer ? undefined : this.bots[botIdx];
      const aliveUnitsAtEnd = this.units.reduce(
        (sum, u) => (u.faction === hq.faction && u.hp > 0 ? sum + 1 : sum),
        0
      );
      const survived = !hq.destroyed;
      const branchSummary = this.resolveBranchSummary(hq.faction);
      const goldEarned = Math.round(
        isPlayer ? this.economy.totalEarned : bot?.economy.totalEarned ?? 0
      );
      const goldSpent = Math.round(
        isPlayer ? this.economy.totalSpent : bot?.economy.totalSpent ?? 0
      );
      const peakEconLevel = (
        isPlayer
          ? Math.max(this.stats.peakEconLevel, this.economy.econLevel, hq.econLevel)
          : Math.max(bot?.economy.econLevel ?? 0, hq.econLevel)
      ) as EconLevel;
      const difficulty = isPlayer
        ? undefined
        : this.useCustomBots
          ? this.botConfigs[botIdx]?.difficulty ?? this.difficulty
          : this.difficulty;
      return {
        faction: hq.faction,
        name: isPlayer ? 'Вы' : hq.name,
        color: hq.color,
        team: hq.team ?? this.getFactionTeam(hq.faction),
        isPlayer,
        survived,
        hqDestroyed: hq.destroyed,
        eliminatedAtSec: survived ? null : this.factionEliminatedAt[hq.faction] ?? null,
        unitsDestroyed: this.factionKills[hq.faction] ?? 0,
        unitsLost: this.factionLosses[hq.faction] ?? 0,
        damageDealt: Math.round(this.factionDamage[hq.faction] ?? 0),
        goldEarned,
        goldSpent,
        peakEconLevel,
        aliveUnitsAtEnd,
        primaryCategory: branchSummary.primaryCategory,
        topSpecId: branchSummary.topSpecId,
        topSpecCount: branchSummary.topSpecCount,
        difficulty,
      };
    });
  }

  public setBuildMode(type: BuildingType | null) {
    if (this.isSpectatingMatch()) return;
    this.buildMode = this.buildMode === type ? null : type;
    if (this.buildMode) {
      this.patrolMode = false;
      this.patrolDraftPoints = [];
      this.pingMode = null;
      soundEngine.playClick(680);
    }
    this.emitHud();
  }

  public togglePingMode(kind: TacticalPingKind) {
    if (this.phase !== 'playing' || !this.hasLivingAlliedBots()) return;
    if (this.pingMode === kind) {
      this.cancelPingMode();
      return;
    }
    this.buildMode = null;
    this.patrolMode = false;
    this.patrolDraftPoints = [];
    this.pingMode = kind;
    this.lastPingFeedback = { kind, active: true, nonce: this.pingFeedbackSeq++ };
    soundEngine.playClick(640);
    this.emitHud();
  }

  public cancelPingMode(silent = false) {
    if (!this.pingMode) return;
    const prev = this.pingMode;
    this.pingMode = null;
    this.lastPingFeedback = { kind: prev, active: false, nonce: this.pingFeedbackSeq++ };
    if (!silent) soundEngine.playClick(450);
    this.emitHud();
  }

  public issueTacticalPingAt(
    wx: number,
    wy: number,
    explicitKind?: TacticalPingKind
  ): TacticalPing | null {
    if (this.phase !== 'playing' || !this.hasLivingAlliedBots()) return null;

    const clampedX = Math.max(36, Math.min(this.map.width - 36, wx));
    const clampedY = Math.max(36, Math.min(this.map.height - 36, wy));
    const classified = classifyContextPingAt(
      clampedX,
      clampedY,
      this.hqs,
      this.buildings,
      this.units,
      (a, b) => this.isHostile(a, b),
      explicitKind
    );

    const ping: TacticalPing = {
      id: this.pingSeq++,
      kind: classified.kind,
      x: classified.x,
      y: classified.y,
      ttl: TACTICAL_PING_TTL_SEC,
      maxTtl: TACTICAL_PING_TTL_SEC,
      senderFaction: 'player',
      senderColor: this.playerColor,
      senderName: 'Вы',
      targetFaction: classified.targetFaction,
      targetEntityId: classified.targetEntityId,
      targetKind: classified.targetKind,
    };

    this.activePing = ping;
    this.pingMode = null;
    this.lastPingFeedback = {
      kind: ping.kind,
      active: false,
      nonce: this.pingFeedbackSeq++,
    };
    soundEngine.playPing(ping.kind);
    this.spawnRing(ping.x, ping.y, this.playerColor, 30);

    const reports = coordinateAlliedBotsOnPing({
      ping,
      bots: this.bots,
      hqs: this.hqs,
      units: this.units,
      buildings: this.buildings,
      map: this.map,
      isHostile: (a, b) => this.isHostile(a, b),
      cb: this.buildAiCallbacks(),
    });

    const pingSignalText = `Сигнал команде: ${TACTICAL_PING_LABELS[ping.kind]}`;
    if (reports.length > 0) {
      this.chatHistory.push({
        id: this.chatHistorySeq++,
        text: pingSignalText,
        tone: 'info',
        category: 'radio',
        elapsedSec: this.stats.elapsedSec,
        senderName: 'Вы',
        senderFaction: 'player',
        senderTeam: this.isTeamBattle() ? this.playerTeam : undefined,
        accentColor: this.playerColor,
      });
      if (this.chatHistory.length > 100) this.chatHistory.shift();
      for (const r of reports) {
        this.emitTeamRadio(r.faction, r.message, r.tone, true);
      }
    } else {
      this.showNotice(pingSignalText, 'info', 2.8, {
        senderName: 'Вы',
        senderFaction: 'player',
        senderTeam: this.isTeamBattle() ? this.playerTeam : undefined,
        accentColor: this.playerColor,
        logToChat: true,
        chatCategory: 'radio',
      });
    }

    this.emitHud();
    return ping;
  }

  public setHqRallyMode(mode: HqRallyMode) {
    if (this.phase !== 'playing' || this.isSpectatingMatch()) return;
    if (this.hqRallyMode === mode) return;
    this.hqRallyMode = mode;
    soundEngine.playClick(620);
    this.emitHud();
  }

  public clearHqRallyPoints(mode?: HqRallyMode) {
    if (this.phase !== 'playing' || this.isSpectatingMatch()) return;
    this.playerRallyPoints = clearHqRallyPointsForMode(this.playerRallyPoints, mode);
    if (!mode) {
      this.rallyRoundRobin = { infantry: 0, vehicle: 0, air: 0 };
      this.showNotice('Точки спавна штаба сброшены', 'info');
    } else {
      if (mode === 'all') {
        this.rallyRoundRobin = { infantry: 0, vehicle: 0, air: 0 };
      } else {
        this.rallyRoundRobin[mode] = 0;
      }
      this.showNotice(`Сброшены точки спавна: ${HQ_RALLY_MODE_BY_ID[mode].label}`, 'info');
    }
    soundEngine.playClick(460);
    this.emitHud();
  }

  public setPlayerHqRallyPointAt(wx: number, wy: number, appendWithCtrl = false): boolean {
    if (this.phase !== 'playing' || this.isSpectatingMatch()) return false;
    const hq = this.getHq('player');
    if (!hq || hq.destroyed) return false;

    const clampedX = Math.max(36, Math.min(this.map.width - 36, wx));
    const clampedY = Math.max(36, Math.min(this.map.height - 36, wy));
    const mode = this.hqRallyMode;
    const pt =
      mode === 'infantry' || mode === 'vehicle'
        ? this.getNavigationGrid().findClosestPassablePoint(clampedX, clampedY, mode, hq.x, hq.y)
        : { x: clampedX, y: clampedY };

    const res = setOrAppendHqRallyPoint(
      this.playerRallyPoints,
      mode,
      pt,
      appendWithCtrl,
      MAX_HQ_RALLY_POINTS
    );
    this.playerRallyPoints = res.points;
    if (res.capped) {
      soundEngine.playClick(280);
      this.showNotice(
        `Максимум ${MAX_HQ_RALLY_POINTS} точек для «${HQ_RALLY_MODE_BY_ID[mode].label}»`,
        'warning'
      );
      this.emitHud();
      return false;
    }

    const meta = HQ_RALLY_MODE_BY_ID[mode];
    const count = this.playerRallyPoints[mode].length;
    this.spawnRing(pt.x, pt.y, meta.color, 26);
    soundEngine.playOrder();
    this.showNotice(
      appendWithCtrl
        ? `Точка спавна #${count}: ${meta.label}`
        : `Точка спавна: ${meta.label}`,
      'info'
    );
    this.emitHud();
    return true;
  }

  private routeSpawnedPlayerUnitToRally(u: Unit) {
    if (u.faction !== 'player' || u.order === 'patrol') return;
    const cat = UNIT_SPECS[u.specId].category;
    const rallyPt = pickHqRallyPointForUnit(this.playerRallyPoints, cat, this.rallyRoundRobin);
    if (!rallyPt) return;
    this.applyUnitOrder(u, 'move', rallyPt, null, false);
  }

  public issueAltAttackArea(
    startW: Vec2,
    endW: Vec2,
    hasSelectedUnits: boolean,
    queue = false
  ): boolean {
    if (this.phase !== 'playing' || this.isSpectatingMatch()) return false;
    const clampedStart = {
      x: Math.max(32, Math.min(this.map.width - 32, startW.x)),
      y: Math.max(32, Math.min(this.map.height - 32, startW.y)),
    };
    const clampedEnd = {
      x: Math.max(32, Math.min(this.map.width - 32, endW.x)),
      y: Math.max(32, Math.min(this.map.height - 32, endW.y)),
    };
    const area = normalizeAttackAreaRect(clampedStart, clampedEnd);

    if (hasSelectedUnits) {
      const selected = this.units.filter(
        (u) =>
          u.faction === 'player' && u.hp > 0 && !u.boardedInId && this.selectedUnitIds.has(u.id)
      );
      if (selected.length === 0) return false;

      const refPoint = {
        x: selected.reduce((sum, u) => sum + u.x, 0) / selected.length,
        y: selected.reduce((sum, u) => sum + u.y, 0) / selected.length,
      };
      const sortedTargets = collectHostileTargetsInArea(
        area,
        refPoint,
        this.units,
        this.buildings,
        this.hqs,
        (a, b) => this.isHostile(a, b)
      );

      if (sortedTargets.length > 0) {
        let orderedUnits = 0;
        for (const u of selected) {
          const steps = buildStructuredAttackChain(
            UNIT_SPECS[u.specId].targetDomain,
            sortedTargets,
            24
          );
          if (steps.length > 0) {
            this.applyUnitOrder(
              u,
              steps[0].order,
              steps[0].targetPos,
              steps[0].targetEntityId,
              queue
            );
            for (let i = 1; i < steps.length; i++) {
              this.applyUnitOrder(
                u,
                steps[i].order,
                steps[i].targetPos,
                steps[i].targetEntityId,
                true
              );
            }
            orderedUnits++;
          } else {
            this.applyUnitOrder(u, 'attack_move', area.center, null, queue);
          }
        }
        const first = sortedTargets[0];
        this.spawnRing(first.x, first.y, '#EF4444', 32);
        if (sortedTargets.length > 1) {
          const last = sortedTargets[sortedTargets.length - 1];
          this.spawnRing(last.x, last.y, '#F97316', 24);
        }
        soundEngine.playOrder();
        if (orderedUnits > 0) {
          this.showNotice(`Тактический удар: ${sortedTargets.length} цел.`, 'info');
        }
        return true;
      }

      for (const u of selected) {
        this.applyUnitOrder(u, 'attack_move', area.center, null, queue);
      }
      this.spawnRing(area.center.x, area.center.y, '#EF4444', 30);
      soundEngine.playOrder();
      this.showNotice('Атака по области', 'info');
      return true;
    }

    if (!this.hasLivingAlliedBots()) return false;
    if (area.isPointTap) {
      return Boolean(this.issueTacticalPingAt(area.center.x, area.center.y));
    }

    const targets = collectHostileTargetsInArea(
      area,
      area.center,
      this.units,
      this.buildings,
      this.hqs,
      (a, b) => this.isHostile(a, b)
    );
    const dominantFaction = findDominantHostileFaction(targets) ?? targets[0]?.faction ?? null;
    const focusTarget = targets[0] ?? null;

    const ping: TacticalPing = {
      id: this.pingSeq++,
      kind: 'attack',
      x: focusTarget ? focusTarget.x : area.center.x,
      y: focusTarget ? focusTarget.y : area.center.y,
      ttl: TACTICAL_PING_TTL_SEC,
      maxTtl: TACTICAL_PING_TTL_SEC,
      senderFaction: 'player',
      senderColor: this.playerColor,
      senderName: 'Вы',
      targetFaction: dominantFaction,
      targetEntityId: focusTarget ? focusTarget.id : null,
      targetKind: focusTarget ? focusTarget.kind : null,
      areaRect: { ...area.rect },
    };

    this.activePing = ping;
    this.pingMode = null;
    this.lastPingFeedback = {
      kind: 'attack',
      active: false,
      nonce: this.pingFeedbackSeq++,
    };
    soundEngine.playPing('attack');
    this.spawnRing(area.center.x, area.center.y, this.playerColor, 36);

    const reports = coordinateAlliedBotsOnPing({
      ping,
      bots: this.bots,
      hqs: this.hqs,
      units: this.units,
      buildings: this.buildings,
      map: this.map,
      isHostile: (a, b) => this.isHostile(a, b),
      cb: this.buildAiCallbacks(),
    });

    const zoneSignalText =
      targets.length > 0
        ? `Сигнал команде: зачистка зоны (${targets.length} цел.)`
        : 'Сигнал команде: атака зоны';
    if (reports.length > 0) {
      this.chatHistory.push({
        id: this.chatHistorySeq++,
        text: zoneSignalText,
        tone: 'info',
        category: 'radio',
        elapsedSec: this.stats.elapsedSec,
        senderName: 'Вы',
        senderFaction: 'player',
        senderTeam: this.isTeamBattle() ? this.playerTeam : undefined,
        accentColor: this.playerColor,
      });
      if (this.chatHistory.length > 100) this.chatHistory.shift();
      for (const r of reports) {
        this.emitTeamRadio(r.faction, r.message, r.tone, true);
      }
    } else {
      this.showNotice(zoneSignalText, 'info', 2.8, {
        senderName: 'Вы',
        senderFaction: 'player',
        senderTeam: this.isTeamBattle() ? this.playerTeam : undefined,
        accentColor: this.playerColor,
        logToChat: true,
        chatCategory: 'radio',
      });
    }

    this.emitHud();
    return true;
  }

  public setSelectedUnitsStance(stance: CombatStance) {
    if (this.phase !== 'playing' || this.isSpectatingMatch()) return;
    const selected = this.units.filter(
      (u) => u.faction === 'player' && u.hp > 0 && this.selectedUnitIds.has(u.id)
    );
    if (selected.length === 0) return;

    for (const u of selected) {
      u.stance = stance;
      if (stance === 'hold') {
        u.alertEntityId = null;
        u.alertPos = null;
        u.alertTimer = 0;
        u.alertSourceKind = undefined;
        if (u.order === 'idle') {
          u.anchorPos = { x: u.x, y: u.y };
          u.anchorAngle = u.angle;
          u.navPath = undefined;
          u.navGoalPos = null;
        }
      }
    }
    soundEngine.playClick(stance === 'aggressive' ? 720 : stance === 'hold' ? 520 : 620);
    this.showNotice(`Стойка: ${COMBAT_STANCE_LABELS[stance]}`);
    this.emitHud();
  }

  public togglePatrolMode() {
    if (this.phase !== 'playing' || this.isSpectatingMatch()) return;
    if (this.patrolMode) {
      this.cancelPatrolMode();
      return;
    }
    const selected = this.units.filter(
      (u) => u.faction === 'player' && u.hp > 0 && !u.boardedInId && this.selectedUnitIds.has(u.id)
    );
    if (selected.length === 0) {
      this.showNotice('Выберите войска для патрулирования', 'warning');
      soundEngine.playClick(340);
      return;
    }
    this.buildMode = null;
    this.pingMode = null;
    this.patrolMode = true;
    this.patrolDraftPoints = [];
    this.lastPatrolFeedback = { active: true, nonce: this.patrolFeedbackSeq++ };
    soundEngine.playClick(660);
    this.emitHud();
  }

  public cancelPatrolMode(silent = false) {
    if (!this.patrolMode && this.patrolDraftPoints.length === 0) return;
    this.patrolMode = false;
    this.patrolDraftPoints = [];
    this.lastPatrolFeedback = { active: false, nonce: this.patrolFeedbackSeq++ };
    if (!silent) soundEngine.playClick(460);
    this.emitHud();
  }

  public addPatrolDraftPoint(wx: number, wy: number, keepAddingWithCtrl = false) {
    if (this.phase !== 'playing' || !this.patrolMode || this.isSpectatingMatch()) return;
    const selected = this.units.filter(
      (u) => u.faction === 'player' && u.hp > 0 && !u.boardedInId && this.selectedUnitIds.has(u.id)
    );
    if (selected.length === 0) {
      this.cancelPatrolMode(true);
      return;
    }

    let pt: Vec2 = { x: wx, y: wy };
    const hasAir = selected.some((u) => UNIT_SPECS[u.specId].category === 'air');
    if (!hasAir) {
      const hasVehicle = selected.some((u) => UNIT_SPECS[u.specId].category === 'vehicle');
      const domain = hasVehicle ? 'vehicle' : 'infantry';
      const refPt =
        this.patrolDraftPoints[this.patrolDraftPoints.length - 1] ?? {
          x: selected[0].x,
          y: selected[0].y,
        };
      pt = this.getNavigationGrid().findClosestPassablePoint(wx, wy, domain, refPt.x, refPt.y);
    } else {
      pt = {
        x: Math.max(40, Math.min(this.map.width - 40, wx)),
        y: Math.max(40, Math.min(this.map.height - 40, wy)),
      };
    }

    if (this.patrolDraftPoints.length < MAX_PATROL_WAYPOINTS) {
      this.patrolDraftPoints.push(pt);
    }

    soundEngine.playClick(620 + Math.min(180, this.patrolDraftPoints.length * 8));
    this.spawnRing(pt.x, pt.y, '#06B6D4', 18);

    if (
      this.patrolDraftPoints.length >= MAX_PATROL_WAYPOINTS ||
      (this.patrolDraftPoints.length >= 2 && !keepAddingWithCtrl)
    ) {
      this.commitPatrolDraft();
    } else {
      this.emitHud();
    }
  }

  public commitPatrolDraft(): boolean {
    if (this.patrolDraftPoints.length < 2) return false;
    const selected = this.units.filter(
      (u) => u.faction === 'player' && u.hp > 0 && !u.boardedInId && this.selectedUnitIds.has(u.id)
    );
    if (selected.length === 0) {
      this.cancelPatrolMode(true);
      return false;
    }

    const route = this.patrolDraftPoints.slice(0, MAX_PATROL_WAYPOINTS);
    this.assignPatrolRoute(selected, route);
    const lastPt = route[route.length - 1];
    this.patrolMode = false;
    this.patrolDraftPoints = [];
    this.lastPatrolFeedback = { active: false, nonce: this.patrolFeedbackSeq++ };
    this.spawnRing(lastPt.x, lastPt.y, '#06B6D4', 28);
    soundEngine.playOrder();
    this.showNotice(`Патруль: ${route.length} тчк.`);
    this.emitHud();
    return true;
  }

  public assignPatrolRoute(units: Unit[], rawRoute: Vec2[]) {
    if (rawRoute.length < 2 || units.length === 0) return;
    const navGrid = this.getNavigationGrid();
    const trimmed = rawRoute.slice(0, MAX_PATROL_WAYPOINTS);

    for (const u of units) {
      const domain = getNavDomainForSpec(u.specId);
      const unitRoute: Vec2[] = [];
      let prevX = u.x;
      let prevY = u.y;
      for (const rawPt of trimmed) {
        const resolved = domain
          ? navGrid.findClosestPassablePoint(rawPt.x, rawPt.y, domain, prevX, prevY)
          : {
              x: Math.max(40, Math.min(this.map.width - 40, rawPt.x)),
              y: Math.max(40, Math.min(this.map.height - 40, rawPt.y)),
            };
        unitRoute.push(resolved);
        prevX = resolved.x;
        prevY = resolved.y;
      }

      this.clearUnitAnchor(u);
      u.order = 'patrol';
      u.patrolRoute = unitRoute;
      u.patrolIndex = 0;
      u.patrolDir = 1;
      u.orderQueue = [];
      u.targetEntityId = null;
      u.targetPos = { ...unitRoute[0] };
      u.alertEntityId = null;
      u.alertPos = null;
      u.alertTimer = 0;
      u.alertSourceKind = undefined;
      u.navRecalcCooldown = 0;
      if (domain) {
        u.navPath = navGrid.findPath(u.x, u.y, unitRoute[0].x, unitRoute[0].y, domain);
        u.navGoalPos = { ...unitRoute[0] };
        u.navGridVersion = navGrid.version;
      } else {
        u.navPath = undefined;
        u.navGoalPos = null;
      }
    }
  }

  public tryPlacePlayerBuilding(worldX: number, worldY: number): boolean {
    const activePlayerHq = this.getHq('player');
    if (!this.buildMode || this.phase !== 'playing' || this.isSpectatingMatch()) return false;
    if (!activePlayerHq || activePlayerHq.destroyed) {
      this.buildMode = null;
      this.showNotice('Нельзя строить после разрушения штаба');
      this.emitHud();
      return false;
    }
    const spec = BUILDING_SPECS[this.buildMode];
    if (this.economy.gold < spec.cost) {
      this.showNotice(`Недостаточно золота (${spec.cost} з)`);
      return false;
    }
    const check = canPlaceBuilding(
      this.map,
      this.playerHq,
      this.buildings,
      worldX,
      worldY,
      spec.radius,
      (x, y) => isPointOnIsland(this.map, x, y)
    );
    if (!check.ok) {
      this.showNotice(check.reason ?? 'Невозможно построить здесь');
      return false;
    }

    const placed = this.placeBuildingEntity(this.buildMode, worldX, worldY, 'player');
    if (placed) {
      this.economy.gold -= spec.cost;
      this.economy.totalSpent += spec.cost;
      this.stats.goldSpent += spec.cost;
      this.stats.buildingsBuilt++;
      soundEngine.playBuild();
      this.spawnBurst(worldX, worldY, this.playerColor, 8, 'spark');
      this.buildMode = null;
      this.emitHud();
      return true;
    }
    return false;
  }

  private placeBuildingEntity(
    type: BuildingType,
    x: number,
    y: number,
    faction: FactionId
  ): Building {
    const spec = BUILDING_SPECS[type];
    const hq = this.getHq(faction);
    const dir = hq ? Math.atan2(this.map.islandCenter.y - hq.y, this.map.islandCenter.x - hq.x) : 0;
    const b: Building = {
      id: `b_${this.nextId++}`,
      type,
      faction,
      x,
      y,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      radius: spec.radius,
      garrisonIds: [],
      reloadTimer: 0,
      turretAngle: dir,
      hitFlash: 0,
    };
    this.buildings.push(b);
    return b;
  }

  // === SELECTION & SQUADS ===

  public setFormation(f: FormationType, reformIfAlreadyActive = false) {
    const wasAlreadyActive = this.activeFormation === f;
    this.activeFormation = f;
    if (reformIfAlreadyActive && wasAlreadyActive) {
      this.reformSelectedInPlace();
      return;
    }
    soundEngine.playClick(580);
    this.emitHud();
  }

  public handleFormationHotkey(f: FormationType) {
    if (this.phase !== 'playing' || this.isSpectatingMatch()) return;
    const wasAlreadyActive = this.activeFormation === f;
    this.activeFormation = f;
    if (wasAlreadyActive) {
      const reformed = this.reformSelectedInPlace();
      if (!reformed) {
        soundEngine.playClick(580);
        this.emitHud();
      }
      return;
    }
    soundEngine.playClick(580);
    this.emitHud();
  }

  public reformSelectedInPlace(): boolean {
    if (this.phase !== 'playing' || this.isSpectatingMatch()) return false;
    const selected = this.units.filter(
      (u) => u.faction === 'player' && u.hp > 0 && !u.boardedInId && this.selectedUnitIds.has(u.id)
    );
    if (selected.length === 0) return false;

    const avgX = selected.reduce((s, u) => s + u.x, 0) / selected.length;
    const avgY = selected.reduce((s, u) => s + u.y, 0) / selected.length;

    let headingSumX = 0;
    let headingSumY = 0;
    for (const u of selected) {
      if (u.targetPos && (u.order === 'move' || u.order === 'attack_move')) {
        const dx = u.targetPos.x - avgX;
        const dy = u.targetPos.y - avgY;
        const len = Math.hypot(dx, dy);
        if (len > 4) {
          headingSumX += dx / len;
          headingSumY += dy / len;
          continue;
        }
      }
      headingSumX += Math.cos(u.angle);
      headingSumY += Math.sin(u.angle);
    }
    const facing =
      this.activeFormation === 'current'
        ? null
        : Math.hypot(headingSumX, headingSumY) > 0.01
          ? Math.atan2(headingSumY, headingSumX)
          : selected[0].angle;

    const slots = computeFormationPositions(
      { x: avgX, y: avgY },
      facing,
      selected,
      this.activeFormation,
      this.formationSpacing,
      getCurrentFormationBaseAngle(selected)
    );
    for (const u of selected) {
      const slot = slots.get(u.id) ?? { x: avgX, y: avgY };
      this.applyUnitOrder(u, 'move', slot, null, false);
    }
    this.spawnRing(avgX, avgY, this.playerColor, 34);
    soundEngine.playOrder();
    this.showNotice(`Перестроение: ${FORMATION_LABELS[this.activeFormation]}`);
    this.emitHud();
    return true;
  }

  public setFormationSpacing(spacing: number) {
    this.formationSpacing = Math.max(24, Math.min(72, spacing));
    this.emitHud();
  }

  public selectAllPlayerArmy() {
    if (this.phase !== 'playing' || this.isSpectatingMatch()) return;
    this.selectedUnitIds.clear();
    this.selectedBuildingId = null;
    this.selectedHqFaction = null;
    this.lastUnitClick = null;

    let count = 0;
    for (const u of this.units) {
      if (u.faction === 'player' && u.hp > 0 && !u.boardedInId) {
        this.selectedUnitIds.add(u.id);
        count++;
      }
    }
    if (count > 0) {
      soundEngine.playClick(700);
      this.showNotice(`Вся армия (${count} ед.)`);
    } else {
      soundEngine.playClick(340);
      this.showNotice('Нет боеспособных юнитов');
    }
    this.emitHud();
  }

  private emitSquadFeedback(squadNum: number, kind: SquadFeedbackKind) {
    this.lastSquadFeedback = {
      squadNum,
      kind,
      nonce: this.squadFeedbackSeq++,
    };
  }

  public overwriteSquad(squadNum: number) {
    if (this.isSpectatingMatch() || squadNum < 1 || squadNum > 9) return;
    const selected = this.units.filter(
      (u) => u.faction === 'player' && u.hp > 0 && !u.boardedInId && this.selectedUnitIds.has(u.id)
    );
    if (selected.length === 0) {
      this.emitSquadFeedback(squadNum, 'empty');
      soundEngine.playClick(340);
      this.emitHud();
      return;
    }

    const selectedSet = new Set(selected.map((u) => u.id));
    for (const u of this.units) {
      if (u.faction === 'player' && u.squadId === squadNum && !selectedSet.has(u.id)) {
        u.squadId = null;
      }
    }
    for (const u of selected) {
      u.squadId = squadNum;
    }

    soundEngine.playClick(760);
    this.showNotice(`Отряд [${squadNum}] создан (${selected.length})`);
    this.emitSquadFeedback(squadNum, 'formed');
    this.emitHud();
  }

  public addToSquad(squadNum: number) {
    if (this.isSpectatingMatch() || squadNum < 1 || squadNum > 9) return;
    const selected = this.units.filter(
      (u) => u.faction === 'player' && u.hp > 0 && !u.boardedInId && this.selectedUnitIds.has(u.id)
    );
    if (selected.length === 0) {
      this.emitSquadFeedback(squadNum, 'empty');
      soundEngine.playClick(340);
      this.emitHud();
      return;
    }

    let existingCount = 0;
    for (const u of this.units) {
      if (u.faction === 'player' && u.hp > 0 && !u.boardedInId && u.squadId === squadNum) {
        existingCount++;
      }
    }

    let joinedCount = 0;
    for (const u of selected) {
      if (u.squadId !== squadNum) {
        u.squadId = squadNum;
        joinedCount++;
      }
    }

    let totalCount = 0;
    for (const u of this.units) {
      if (u.faction === 'player' && u.hp > 0 && !u.boardedInId && u.squadId === squadNum) {
        totalCount++;
      }
    }

    soundEngine.playClick(760);
    if (existingCount > 0 && joinedCount > 0) {
      this.showNotice(`В отряд [${squadNum}] добавлены юниты (+${joinedCount}, всего ${totalCount})`);
    } else {
      this.showNotice(`Отряд [${squadNum}] сформирован (${totalCount})`);
    }
    this.emitSquadFeedback(squadNum, 'formed');
    this.emitHud();
  }

  public assignSquad(squadNum: number, mode: 'overwrite' | 'append' = 'overwrite') {
    if (mode === 'append') {
      this.addToSquad(squadNum);
    } else {
      this.overwriteSquad(squadNum);
    }
  }

  public filterSelectionBySpec(specId: UnitId) {
    if (this.selectedUnitIds.size <= 1) return;
    const nextIds = new Set<string>();
    for (const u of this.units) {
      if (u.hp > 0 && this.selectedUnitIds.has(u.id) && u.specId === specId) {
        nextIds.add(u.id);
      }
    }
    if (nextIds.size > 0 && nextIds.size < this.selectedUnitIds.size) {
      this.selectedUnitIds = nextIds;
      soundEngine.playClick(640);
      this.emitHud();
    }
  }

  public selectSquad(squadNum: number) {
    if (this.isSpectatingMatch() || squadNum < 1 || squadNum > 9) return;
    const members = this.units.filter(
      (u) => u.faction === 'player' && u.hp > 0 && u.squadId === squadNum && !u.boardedInId
    );
    if (members.length === 0) {
      const hasSelected = this.units.some(
        (u) =>
          u.faction === 'player' &&
          u.hp > 0 &&
          !u.boardedInId &&
          this.selectedUnitIds.has(u.id)
      );
      if (hasSelected) {
        this.overwriteSquad(squadNum);
        return;
      }
      this.lastSquadTap = null;
      this.emitSquadFeedback(squadNum, 'empty');
      soundEngine.playClick(340);
      this.emitHud();
      return;
    }
    this.selectedUnitIds.clear();
    this.selectedBuildingId = null;
    this.selectedHqFaction = null;
    this.lastUnitClick = null;
    for (const m of members) this.selectedUnitIds.add(m.id);

    const now = performance.now();
    if (this.lastSquadTap && this.lastSquadTap.id === squadNum && now - this.lastSquadTap.at <= 420) {
      const avgX = members.reduce((s, u) => s + u.x, 0) / members.length;
      const avgY = members.reduce((s, u) => s + u.y, 0) / members.length;
      this.glideCameraTo(avgX, avgY);
      this.lastSquadTap = null;
      soundEngine.playClick(720);
    } else {
      this.lastSquadTap = { id: squadNum, at: now };
      soundEngine.playClick(640);
    }
    this.emitSquadFeedback(squadNum, 'existing');
    this.emitHud();
  }

  public handleSquadAction(
    squadNum: number,
    action: 'select' | 'overwrite' | 'append' = 'select'
  ) {
    if (squadNum < 1 || squadNum > 9 || this.isSpectatingMatch()) return;
    if (action === 'overwrite') {
      this.overwriteSquad(squadNum);
    } else if (action === 'append') {
      this.addToSquad(squadNum);
    } else {
      this.selectSquad(squadNum);
    }
  }

  public unloadSelected() {
    if (this.isSpectatingMatch()) return;
    if (this.patrolMode) this.cancelPatrolMode(true);
    let unloaded = 0;
    if (this.selectedBuildingId) {
      const b = this.buildings.find((item) => item.id === this.selectedBuildingId);
      if (b && b.faction === 'player' && b.garrisonIds.length > 0) {
        unloaded += this.ejectGarrisonFromBuilding(b);
      }
    }
    for (const id of this.selectedUnitIds) {
      const u = this.units.find((item) => item.id === id);
      if (u && u.faction === 'player' && u.passengers.length > 0) {
        unloaded += this.ejectPassengersFromUnit(u);
      }
    }
    if (unloaded > 0) {
      soundEngine.playOrder();
      this.emitHud();
    }
  }

  private ejectPassengersFromUnit(transport: Unit): number {
    if (transport.passengers.length === 0) return 0;
    const spec = UNIT_SPECS[transport.specId];
    if (spec.category === 'air' && !isPointOnIsland(this.map, transport.x, transport.y)) {
      if (transport.faction === 'player') {
        this.showNotice('Вертолёт может высаживать десант только над сушей');
      }
      return 0;
    }
    let count = 0;
    transport.passengers.forEach((pid, idx) => {
      const p = this.units.find((u) => u.id === pid);
      if (p && p.hp > 0) {
        const a = (idx / Math.max(1, transport.passengers.length)) * Math.PI * 2;
        p.boardedInId = null;
        p.x = transport.x + Math.cos(a) * (spec.radius + 14);
        p.y = transport.y + Math.sin(a) * (spec.radius + 14);
        p.order = 'idle';
        p.targetEntityId = null;
        p.targetPos = null;
        p.orderQueue = [];
        p.navPath = undefined;
        p.navGoalPos = null;
        p.anchorPos = { x: p.x, y: p.y };
        p.anchorAngle = p.angle;
        p.anchorHoldDelay = 0;
        p.anchorStuckTime = 0;
        p.anchorTotalWait = 0;
        count++;
      }
    });
    transport.passengers = [];
    return count;
  }

  private ejectGarrisonFromBuilding(building: Building): number {
    let count = 0;
    building.garrisonIds.forEach((pid, idx) => {
      const p = this.units.find((u) => u.id === pid);
      if (p && p.hp > 0) {
        const a = (idx / Math.max(1, building.garrisonIds.length)) * Math.PI * 2;
        p.boardedInId = null;
        p.x = building.x + Math.cos(a) * (building.radius + 14);
        p.y = building.y + Math.sin(a) * (building.radius + 14);
        p.order = 'idle';
        p.targetEntityId = null;
        p.targetPos = null;
        p.orderQueue = [];
        p.navPath = undefined;
        p.navGoalPos = null;
        p.anchorPos = { x: p.x, y: p.y };
        p.anchorAngle = p.angle;
        p.anchorHoldDelay = 0;
        p.anchorStuckTime = 0;
        p.anchorTotalWait = 0;
        count++;
      }
    });
    building.garrisonIds = [];
    return count;
  }

  // === MOUSE HANDLERS ===

  public handleMouseDown(
    sx: number,
    sy: number,
    button: number,
    shiftKey: boolean,
    ctrlKey = false,
    altKey = false
  ) {
    this.mouseScreen = { x: sx, y: sy };
    this.mouseWorld = this.screenToWorld(sx, sy);

    if (this.phase === 'gameover') {
      if (button === 0 || button === 1 || button === 2) {
        this.cameraGlideTarget = null;
        this.cameraZoomTarget = null;
        this.isPanning = true;
        this.panLastScreen = { x: sx, y: sy };
      }
      return;
    }

    if (this.phase !== 'playing') return;

    if (this.isSpectatingMatch()) {
      if (button === 0 || button === 1 || button === 2) {
        this.cameraGlideTarget = null;
        this.cameraZoomTarget = null;
        this.isPanning = true;
        this.panLastScreen = { x: sx, y: sy };
        this.observerDownScreen = button === 0 ? { x: sx, y: sy } : null;
        this.observerDidDrag = false;
      }
      return;
    }

    if (button === 1) {
      this.cameraGlideTarget = null;
      this.cameraZoomTarget = null;
      this.isPanning = true;
      this.panLastScreen = { x: sx, y: sy };
      return;
    }

    if (button === 0) {
      const isAltPing =
        altKey || this.keysHeld.has('AltLeft') || this.keysHeld.has('AltRight');
      if (isAltPing && this.hasLivingAlliedBots()) {
        this.issueTacticalPingAt(this.mouseWorld.x, this.mouseWorld.y);
        return;
      }
      if (this.pingMode && this.hasLivingAlliedBots()) {
        this.issueTacticalPingAt(this.mouseWorld.x, this.mouseWorld.y, this.pingMode);
        return;
      }
      if (this.patrolMode) {
        const keepAdding =
          ctrlKey || this.keysHeld.has('ControlLeft') || this.keysHeld.has('ControlRight');
        this.addPatrolDraftPoint(this.mouseWorld.x, this.mouseWorld.y, keepAdding);
        return;
      }
      if (this.buildMode) {
        this.tryPlacePlayerBuilding(this.mouseWorld.x, this.mouseWorld.y);
        return;
      }
      this.boxSelectStart = { x: sx, y: sy };
      this.boxSelectCurrent = { x: sx, y: sy };
    } else if (button === 2) {
      if (this.pingMode) {
        this.cancelPingMode();
        return;
      }
      if (this.patrolMode) {
        this.cancelPatrolMode();
        return;
      }
      if (this.buildMode) {
        this.buildMode = null;
        this.emitHud();
        return;
      }
      const isAltPressed =
        altKey || this.keysHeld.has('AltLeft') || this.keysHeld.has('AltRight');
      const isCtrlPressed =
        ctrlKey || this.keysHeld.has('ControlLeft') || this.keysHeld.has('ControlRight');

      if (isAltPressed && (this.selectedUnitIds.size > 0 || this.hasLivingAlliedBots())) {
        this.formationDragStart = null;
        this.formationDragCurrent = null;
        this.formationDragQueue = false;
        this.altAttackDrag = {
          startWorld: { ...this.mouseWorld },
          currentWorld: { ...this.mouseWorld },
          hasSelectedUnits: this.selectedUnitIds.size > 0,
          queue: isCtrlPressed,
        };
        return;
      }

      if (!isAltPressed && this.selectedUnitIds.size === 0 && this.selectedHqFaction === 'player') {
        this.setPlayerHqRallyPointAt(this.mouseWorld.x, this.mouseWorld.y, isCtrlPressed);
        return;
      }

      if (this.selectedUnitIds.size > 0) {
        this.formationDragStart = { ...this.mouseWorld };
        this.formationDragCurrent = { ...this.mouseWorld };
        this.formationDragQueue = isCtrlPressed;
      }
    }
    void shiftKey;
  }

  public handleMouseMove(sx: number, sy: number) {
    this.mouseScreen = { x: sx, y: sy };
    this.mouseWorld = this.screenToWorld(sx, sy);

    if (this.isPanning && this.panLastScreen) {
      this.cameraGlideTarget = null;
      this.cameraZoomTarget = null;
      if (
        this.observerDownScreen &&
        Math.hypot(sx - this.observerDownScreen.x, sy - this.observerDownScreen.y) > 6
      ) {
        this.observerDidDrag = true;
      }
      const dx = (sx - this.panLastScreen.x) / this.camera.zoom;
      const dy = (sy - this.panLastScreen.y) / this.camera.zoom;
      this.camera.x -= dx;
      this.camera.y -= dy;
      this.clampCamera();
      this.panLastScreen = { x: sx, y: sy };
      return;
    }

    if (this.boxSelectStart) {
      this.boxSelectCurrent = { x: sx, y: sy };
    }
    if (this.altAttackDrag) {
      this.altAttackDrag.currentWorld = { ...this.mouseWorld };
    }
    if (this.formationDragStart) {
      this.formationDragCurrent = { ...this.mouseWorld };
    }
  }

  public handleMouseUp(
    sx: number,
    sy: number,
    button: number,
    shiftKey: boolean,
    ctrlKey = false
  ) {
    this.mouseScreen = { x: sx, y: sy };
    this.mouseWorld = this.screenToWorld(sx, sy);

    if (this.phase === 'playing' && this.isSpectatingMatch()) {
      const shouldInspect =
        button === 0 && this.observerDownScreen !== null && !this.observerDidDrag;
      this.isPanning = false;
      this.panLastScreen = null;
      this.observerDownScreen = null;
      this.observerDidDrag = false;
      if (shouldInspect) {
        this.selectSingleAt(this.mouseWorld.x, this.mouseWorld.y, false);
      }
      return;
    }

    if (button === 1 || this.isPanning) {
      this.isPanning = false;
      this.panLastScreen = null;
      if (button === 1) return;
    }

    if (this.phase !== 'playing') return;

    const additiveLmb =
      shiftKey ||
      ctrlKey ||
      this.keysHeld.has('ShiftLeft') ||
      this.keysHeld.has('ShiftRight') ||
      this.keysHeld.has('ControlLeft') ||
      this.keysHeld.has('ControlRight');

    if (button === 0 && this.boxSelectStart) {
      const start = this.boxSelectStart;
      const dragDist = Math.hypot(sx - start.x, sy - start.y);
      this.boxSelectStart = null;
      this.boxSelectCurrent = null;

      if (dragDist > 8) {
        this.lastUnitClick = null;
        const w1 = this.screenToWorld(Math.min(start.x, sx), Math.min(start.y, sy));
        const w2 = this.screenToWorld(Math.max(start.x, sx), Math.max(start.y, sy));
        if (!additiveLmb) this.selectedUnitIds.clear();
        let addedUnit = false;
        for (const u of this.units) {
          if (
            u.faction === 'player' &&
            u.hp > 0 &&
            !u.boardedInId &&
            u.x >= w1.x &&
            u.x <= w2.x &&
            u.y >= w1.y &&
            u.y <= w2.y
          ) {
            this.selectedUnitIds.add(u.id);
            addedUnit = true;
          }
        }
        if (!additiveLmb || addedUnit) {
          this.selectedBuildingId = null;
          this.selectedHqFaction = null;
        }
        soundEngine.playClick(560);
        if (this.patrolMode && this.selectedUnitIds.size === 0) {
          this.cancelPatrolMode(true);
        }
        this.emitHud();
      } else {
        this.selectSingleAt(this.mouseWorld.x, this.mouseWorld.y, additiveLmb);
      }
    } else if (button === 2 && this.altAttackDrag) {
      const drag = this.altAttackDrag;
      const endW = this.mouseWorld;
      const shouldQueue =
        ctrlKey ||
        drag.queue ||
        this.keysHeld.has('ControlLeft') ||
        this.keysHeld.has('ControlRight');
      this.altAttackDrag = null;
      this.issueAltAttackArea(drag.startWorld, endW, drag.hasSelectedUnits, shouldQueue);
    } else if (button === 2 && this.formationDragStart) {
      const startW = this.formationDragStart;
      const endW = this.mouseWorld;
      const shouldQueue =
        ctrlKey ||
        this.formationDragQueue ||
        this.keysHeld.has('ControlLeft') ||
        this.keysHeld.has('ControlRight');
      this.formationDragStart = null;
      this.formationDragCurrent = null;
      this.formationDragQueue = false;

      const dragDist = distance(startW.x, startW.y, endW.x, endW.y);
      const customAngle = dragDist > 22 ? Math.atan2(endW.y - startW.y, endW.x - startW.x) : null;
      this.issueContextOrder(startW.x, startW.y, customAngle, shouldQueue);
    }
  }

  private selectSingleAt(wx: number, wy: number, additive: boolean) {
    if (!additive) {
      this.selectedUnitIds.clear();
      this.selectedBuildingId = null;
      this.selectedHqFaction = null;
    }

    const clickedUnit =
      (!this.isSpectatingMatch()
        ? this.units.find(
            (u) =>
              u.faction === 'player' &&
              u.hp > 0 &&
              !u.boardedInId &&
              distance(wx, wy, u.x, u.y) <= UNIT_SPECS[u.specId].radius + 8
          )
        : undefined) ??
      this.units.find(
        (u) => u.hp > 0 && !u.boardedInId && distance(wx, wy, u.x, u.y) <= UNIT_SPECS[u.specId].radius + 8
      );

    if (clickedUnit && (clickedUnit.faction === 'player' || this.isSpectatingMatch())) {
      this.selectedBuildingId = null;
      this.selectedHqFaction = null;

      if (clickedUnit.faction === 'player' && !this.isSpectatingMatch()) {
        const now = performance.now();
        const sameStreak =
          this.lastUnitClick !== null &&
          (this.lastUnitClick.unitId === clickedUnit.id ||
            this.lastUnitClick.specId === clickedUnit.specId) &&
          now - this.lastUnitClick.at <= 420;

        if (sameStreak && this.lastUnitClick!.clicks === 2) {
          // Triple-click LMB: select entire combat army
          for (const u of this.units) {
            if (u.faction === 'player' && u.hp > 0 && !u.boardedInId) {
              this.selectedUnitIds.add(u.id);
            }
          }
          this.lastUnitClick = null;
          soundEngine.playClick(760);
          this.showNotice(`Вся армия (${this.selectedUnitIds.size} ед.)`);
          this.emitHud();
          return;
        }

        if (sameStreak && this.lastUnitClick!.clicks === 1) {
          // Double-click LMB: select all units of same type
          for (const u of this.units) {
            if (u.faction === 'player' && u.hp > 0 && !u.boardedInId && u.specId === clickedUnit.specId) {
              this.selectedUnitIds.add(u.id);
            }
          }
          this.lastUnitClick = {
            unitId: clickedUnit.id,
            specId: clickedUnit.specId,
            at: now,
            clicks: 2,
          };
          soundEngine.playClick(720);
          this.emitHud();
          return;
        }

        this.lastUnitClick = {
          unitId: clickedUnit.id,
          specId: clickedUnit.specId,
          at: now,
          clicks: 1,
        };
      } else {
        this.lastUnitClick = null;
      }

      this.selectedUnitIds.add(clickedUnit.id);
      soundEngine.playClick(600);
      this.emitHud();
      return;
    }

    this.lastUnitClick = null;

    if (additive) {
      this.emitHud();
      return;
    }

    const clickedBld = this.buildings.find(
      (b) => b.hp > 0 && distance(wx, wy, b.x, b.y) <= b.radius + 6
    );
    if (clickedBld) {
      this.selectedUnitIds.clear();
      this.selectedBuildingId = clickedBld.id;
      soundEngine.playClick(520);
      this.emitHud();
      return;
    }

    for (const hq of this.hqs) {
      if (distance(wx, wy, hq.x, hq.y) <= hq.radius + 6) {
        this.selectedUnitIds.clear();
        this.selectedHqFaction = hq.faction;
        soundEngine.playClick(hq.faction === 'player' ? 500 : 460);
        this.emitHud();
        return;
      }
    }

    if (this.patrolMode && this.selectedUnitIds.size === 0) {
      this.cancelPatrolMode(true);
    }
    this.emitHud();
  }

  public getNavigationGrid(): GroundNavigationGrid {
    if (!this.navGrid || this.navGrid.map !== this.map) {
      this.navGrid = new GroundNavigationGrid(this.map);
    }
    this.navGrid.syncDynamic(this.buildings, this.hqs);
    return this.navGrid;
  }

  public getLiveOrderTargetPos(
    order: Unit['order'],
    targetPos: Vec2 | null,
    targetEntityId: string | null
  ): Vec2 | null {
    if (targetEntityId) {
      if (order === 'attack_unit' || order === 'board_unit' || order === 'repair_unit') {
        const target = this.units.find(
          (item) => item.id === targetEntityId && item.hp > 0 && !item.boardedInId
        );
        if (target) return { x: target.x, y: target.y };
      } else if (
        order === 'attack_building' ||
        order === 'garrison_building' ||
        order === 'repair_building' ||
        order === 'dock_depot'
      ) {
        const bld = this.buildings.find((item) => item.id === targetEntityId && item.hp > 0);
        if (bld) return { x: bld.x, y: bld.y };
      } else if (order === 'attack_hq' || order === 'repair_hq') {
        const hq = this.hqs.find((item) => item.id === targetEntityId && !item.destroyed);
        if (hq) return { x: hq.x, y: hq.y };
      }
    }
    return targetPos ? { x: targetPos.x, y: targetPos.y } : null;
  }

  public getUnitActiveRenderPath(u: Unit): {
    points: Vec2[];
    endpoint: Vec2 | null;
    colorKind: 'move' | 'attack' | 'support';
  } {
    const colorKind: 'move' | 'attack' | 'support' =
      u.order === 'attack_unit' ||
      u.order === 'attack_building' ||
      u.order === 'attack_hq' ||
      u.order === 'attack_move'
        ? 'attack'
        : u.order === 'repair_unit' ||
            u.order === 'repair_building' ||
            u.order === 'repair_hq' ||
            u.order === 'board_unit' ||
            u.order === 'garrison_building' ||
            u.order === 'dock_depot'
          ? 'support'
          : 'move';

    const liveEnd = this.getLiveOrderTargetPos(u.order, u.targetPos, u.targetEntityId);
    if (u.order === 'idle' || !liveEnd) {
      return { points: [], endpoint: null, colorKind };
    }

    const domain = getNavDomainForSpec(u.specId);
    if (!domain) {
      return { points: [liveEnd], endpoint: liveEnd, colorKind };
    }

    const navGrid = this.getNavigationGrid();
    const spec = UNIT_SPECS[u.specId];
    const isEntityTarget =
      u.order === 'attack_unit' ||
      u.order === 'attack_building' ||
      u.order === 'attack_hq' ||
      u.order === 'board_unit' ||
      u.order === 'garrison_building' ||
      u.order === 'repair_unit' ||
      u.order === 'repair_building' ||
      u.order === 'repair_hq' ||
      u.order === 'dock_depot';

    if (u.order === 'attack_unit') {
      const target = u.targetEntityId
        ? this.units.find((item) => item.id === u.targetEntityId && item.hp > 0 && !item.boardedInId)
        : undefined;
      if (target) {
        const { rangeBonus } = getBuildingCoverForUnit(u, this.buildings);
        const effRange = spec.range * (1 + rangeBonus + (u.onPlateau ? 0.2 : 0));
        const d = distance(u.x, u.y, target.x, target.y);
        const losBlocked = isLineBlockedByObstacle(
          u.x,
          u.y,
          target.x,
          target.y,
          this.map.obstacles,
          spec.arcing
        );
        if (d <= effRange && !losBlocked) {
          return { points: [liveEnd], endpoint: liveEnd, colorKind };
        }
      }
    }

    const goalMoved =
      u.navGoalPos && Math.hypot(liveEnd.x - u.navGoalPos.x, liveEnd.y - u.navGoalPos.y) > 32;
    if (!u.navPath || u.navPath.length === 0 || u.navGridVersion !== navGrid.version || goalMoved) {
      u.navPath = navGrid.findPath(u.x, u.y, liveEnd.x, liveEnd.y, domain);
      u.navGoalPos = { x: liveEnd.x, y: liveEnd.y };
      u.navGridVersion = navGrid.version;
    }

    navGrid.prunePassedWaypoints(u.x, u.y, u.navPath, domain);

    if (isEntityTarget) {
      const pts = u.navPath.length > 1 ? u.navPath.slice(0, -1) : [];
      const last = u.navPath[u.navPath.length - 1];
      if (last && pts.length > 0 && distance(last.x, last.y, liveEnd.x, liveEnd.y) > 28) {
        pts.push(last);
      }
      pts.push(liveEnd);
      return { points: pts, endpoint: liveEnd, colorKind };
    }

    const finalPt = u.navPath[u.navPath.length - 1] ?? liveEnd;
    return { points: u.navPath, endpoint: finalPt, colorKind };
  }

  public getQueuedLegRenderPath(
    fromX: number,
    fromY: number,
    q: QueuedOrder,
    specId: UnitId
  ): { points: Vec2[]; endpoint: Vec2 | null } {
    const liveEnd = this.getLiveOrderTargetPos(q.order, q.targetPos, q.targetEntityId);
    if (!liveEnd) return { points: [], endpoint: null };

    const domain = getNavDomainForSpec(specId);
    if (!domain) {
      return { points: [liveEnd], endpoint: liveEnd };
    }

    const navGrid = this.getNavigationGrid();
    const cachedFrom = this.queuedFromCache.get(q);
    const fromShifted =
      !cachedFrom || Math.hypot(fromX - cachedFrom.x, fromY - cachedFrom.y) > 24;
    const targetShifted =
      Boolean(q.targetEntityId) &&
      (!q.targetPos || Math.hypot(liveEnd.x - q.targetPos.x, liveEnd.y - q.targetPos.y) > 24);

    if (targetShifted) {
      q.targetPos = { x: liveEnd.x, y: liveEnd.y };
    }

    if (
      !q.navPath ||
      q.navPath.length === 0 ||
      q.navGridVersion !== navGrid.version ||
      fromShifted ||
      targetShifted
    ) {
      q.navPath = navGrid.findPath(fromX, fromY, liveEnd.x, liveEnd.y, domain);
      q.navGridVersion = navGrid.version;
      this.queuedFromCache.set(q, { x: fromX, y: fromY });
    }

    if (q.targetEntityId) {
      const pts = q.navPath.length > 1 ? q.navPath.slice(0, -1) : [];
      const last = q.navPath[q.navPath.length - 1];
      if (last && pts.length > 0 && distance(last.x, last.y, liveEnd.x, liveEnd.y) > 28) {
        pts.push(last);
      }
      pts.push(liveEnd);
      return { points: pts, endpoint: liveEnd };
    }

    const finalPt = q.navPath[q.navPath.length - 1] ?? liveEnd;
    return { points: q.navPath, endpoint: finalPt };
  }

  private clearUnitAnchor(u: Unit) {
    u.anchorPos = null;
    u.anchorAngle = null;
    u.anchorHoldDelay = 0;
    u.anchorStuckTime = 0;
    u.anchorTotalWait = 0;
  }

  private prepareUnitForBotOrder(u: Unit, nextGoal: Vec2 | null) {
    this.clearUnitAnchor(u);
    u.patrolRoute = undefined;
    u.patrolIndex = undefined;
    u.patrolDir = undefined;
    const goalChanged =
      !nextGoal ||
      !u.navGoalPos ||
      Math.hypot(nextGoal.x - u.navGoalPos.x, nextGoal.y - u.navGoalPos.y) > 28;
    if (goalChanged) {
      u.navPath = undefined;
      u.navGoalPos = null;
      u.navRecalcCooldown = 0;
    }
  }

  private applyUnitOrder(
    u: Unit,
    order: Unit['order'],
    targetPos: Vec2 | null,
    targetEntityId: string | null,
    queue: boolean
  ) {
    const navGrid = this.getNavigationGrid();
    const domain = getNavDomainForSpec(u.specId);
    let resolvedTargetPos = targetPos ? { x: targetPos.x, y: targetPos.y } : null;
    if (domain && resolvedTargetPos && (order === 'move' || order === 'attack_move')) {
      resolvedTargetPos = navGrid.findClosestPassablePoint(
        resolvedTargetPos.x,
        resolvedTargetPos.y,
        domain,
        u.x,
        u.y
      );
    }

    if (queue && u.order !== 'idle' && u.order !== 'patrol') {
      if (!u.orderQueue) u.orderQueue = [];
      if (u.orderQueue.length < 24) {
        const tail =
          u.orderQueue.length > 0 ? u.orderQueue[u.orderQueue.length - 1] : null;
        const fromPt =
          (tail
            ? this.getLiveOrderTargetPos(tail.order, tail.targetPos, tail.targetEntityId)
            : this.getLiveOrderTargetPos(u.order, u.targetPos, u.targetEntityId)) ?? {
            x: u.x,
            y: u.y,
          };
        const legGoal = this.getLiveOrderTargetPos(order, resolvedTargetPos, targetEntityId);
        const legPath =
          domain && legGoal
            ? navGrid.findPath(fromPt.x, fromPt.y, legGoal.x, legGoal.y, domain)
            : legGoal
              ? [legGoal]
              : undefined;
        const entry: QueuedOrder = {
          order,
          targetPos: resolvedTargetPos,
          targetEntityId,
          navPath: legPath,
          navGridVersion: navGrid.version,
        };
        this.queuedFromCache.set(entry, { x: fromPt.x, y: fromPt.y });
        u.orderQueue.push(entry);
      }
      return;
    }

    this.clearUnitAnchor(u);
    if (order !== 'patrol') {
      u.patrolRoute = undefined;
      u.patrolIndex = undefined;
      u.patrolDir = undefined;
    }
    u.order = order;
    u.targetPos = resolvedTargetPos;
    u.targetEntityId = targetEntityId;
    u.orderQueue = [];
    u.navRecalcCooldown = 0;

    if (domain && resolvedTargetPos) {
      u.navPath = navGrid.findPath(u.x, u.y, resolvedTargetPos.x, resolvedTargetPos.y, domain);
      u.navGoalPos = { x: resolvedTargetPos.x, y: resolvedTargetPos.y };
      u.navGridVersion = navGrid.version;
    } else {
      u.navPath = undefined;
      u.navGoalPos = null;
    }
  }

  private finishUnitOrder(u: Unit): boolean {
    const prevOrder = u.order;
    const prevTarget = u.targetPos;
    if (u.orderQueue && u.orderQueue.length > 0) {
      const next = u.orderQueue.shift()!;
      const navGrid = this.getNavigationGrid();
      this.clearUnitAnchor(u);
      u.order = next.order;
      u.targetPos = next.targetPos;
      u.targetEntityId = next.targetEntityId;
      u.navRecalcCooldown = 0;
      if (next.navPath && next.navPath.length > 0 && next.navGridVersion === navGrid.version) {
        u.navPath = next.navPath.map((p) => ({ x: p.x, y: p.y }));
        u.navGoalPos = next.targetPos ? { x: next.targetPos.x, y: next.targetPos.y } : null;
        u.navGridVersion = next.navGridVersion;
      } else {
        u.navPath = undefined;
        u.navGoalPos = null;
      }
      return true;
    }

    const domain = getNavDomainForSpec(u.specId);
    const navGrid = this.getNavigationGrid();
    let anchor: Vec2 = { x: u.x, y: u.y };
    if (
      (prevOrder === 'move' || prevOrder === 'attack_move') &&
      prevTarget &&
      distance(u.x, u.y, prevTarget.x, prevTarget.y) <= 32 &&
      (!domain || navGrid.isWorldWalkable(prevTarget.x, prevTarget.y, domain))
    ) {
      anchor = { x: prevTarget.x, y: prevTarget.y };
    }

    u.order = 'idle';
    u.targetPos = null;
    u.targetEntityId = null;
    u.navPath = undefined;
    u.navGoalPos = null;
    u.navRecalcCooldown = 0;
    u.anchorPos = anchor;
    u.anchorAngle = u.angle;
    u.anchorHoldDelay = 0;
    u.anchorStuckTime = 0;
    u.anchorTotalWait = 0;
    return false;
  }

  public getLastPathAnchor(selected: Unit[]): Vec2 | null {
    if (selected.length === 0) return null;
    let sumX = 0;
    let sumY = 0;
    for (const u of selected) {
      const tail =
        u.orderQueue && u.orderQueue.length > 0
          ? u.orderQueue[u.orderQueue.length - 1]
          : null;
      const pt =
        tail?.targetPos ?? (u.order !== 'idle' ? u.targetPos : null) ?? { x: u.x, y: u.y };
      sumX += pt.x;
      sumY += pt.y;
    }
    return { x: sumX / selected.length, y: sumY / selected.length };
  }

  public issueContextOrder(wx: number, wy: number, customAngle: number | null, queue = false) {
    const selected = this.units.filter(
      (u) => u.faction === 'player' && u.hp > 0 && !u.boardedInId && this.selectedUnitIds.has(u.id)
    );
    if (selected.length === 0) return;

    // 1. Check hostile enemy unit target (never attack allied team units)
    const enemyUnit = this.units.find(
      (u) =>
        this.isHostile('player', u.faction) &&
        u.hp > 0 &&
        !u.boardedInId &&
        distance(wx, wy, u.x, u.y) <= UNIT_SPECS[u.specId].radius + 12
    );
    if (enemyUnit) {
      for (const u of selected) {
        this.applyUnitOrder(
          u,
          'attack_unit',
          { x: enemyUnit.x, y: enemyUnit.y },
          enemyUnit.id,
          queue
        );
      }
      this.spawnRing(enemyUnit.x, enemyUnit.y, this.getFactionColor(enemyUnit.faction), 28);
      soundEngine.playOrder();
      return;
    }

    // 2. Check hostile enemy building target or destructible neutral ruin
    const enemyBld = this.buildings.find(
      (b) =>
        (b.isRuin || this.isHostile('player', b.faction)) &&
        b.hp > 0 &&
        distance(wx, wy, b.x, b.y) <= b.radius + 10
    );
    if (enemyBld) {
      for (const u of selected) {
        this.applyUnitOrder(
          u,
          'attack_building',
          { x: enemyBld.x, y: enemyBld.y },
          enemyBld.id,
          queue
        );
      }
      this.spawnRing(
        enemyBld.x,
        enemyBld.y,
        enemyBld.isRuin ? '#71717A' : this.getFactionColor(enemyBld.faction),
        32
      );
      soundEngine.playOrder();
      return;
    }

    // 3. Check any living hostile enemy HQ target
    const enemyHq = this.hqs.find(
      (h) => this.isHostile('player', h.faction) && !h.destroyed && distance(wx, wy, h.x, h.y) <= h.radius + 12
    );
    if (enemyHq) {
      for (const u of selected) {
        this.applyUnitOrder(u, 'attack_hq', { x: enemyHq.x, y: enemyHq.y }, enemyHq.id, queue);
      }
      this.spawnRing(enemyHq.x, enemyHq.y, enemyHq.color, 54);
      soundEngine.playOrder();
      return;
    }

    // 4. Allied Transport Boarding or Sapper Repair
    const alliedUnit = this.units.find(
      (u) =>
        u.faction === 'player' &&
        u.hp > 0 &&
        !u.boardedInId &&
        !this.selectedUnitIds.has(u.id) &&
        distance(wx, wy, u.x, u.y) <= UNIT_SPECS[u.specId].radius + 12
    );
    if (alliedUnit) {
      const targetSpec = UNIT_SPECS[alliedUnit.specId];
      let interacted = false;

      if (targetSpec.transportCapacity && targetSpec.transportCapacity > 0) {
        for (const u of selected) {
          if (UNIT_SPECS[u.specId].category === 'infantry') {
            this.applyUnitOrder(
              u,
              'board_unit',
              { x: alliedUnit.x, y: alliedUnit.y },
              alliedUnit.id,
              queue
            );
            interacted = true;
          }
        }
      }
      if (!interacted && alliedUnit.hp < alliedUnit.maxHp) {
        for (const u of selected) {
          if (UNIT_SPECS[u.specId].canRepair) {
            this.applyUnitOrder(
              u,
              'repair_unit',
              { x: alliedUnit.x, y: alliedUnit.y },
              alliedUnit.id,
              queue
            );
            interacted = true;
          }
        }
      }
      if (interacted) {
        this.spawnRing(alliedUnit.x, alliedUnit.y, '#10B981', 30);
        soundEngine.playOrder();
        return;
      }
    }

    // 5. Allied Building Interaction (excludes ruins)
    const alliedBld = this.buildings.find(
      (b) => !b.isRuin && b.faction === 'player' && b.hp > 0 && distance(wx, wy, b.x, b.y) <= b.radius + 10
    );
    if (alliedBld) {
      const bSpec = BUILDING_SPECS[alliedBld.type];
      let interacted = false;

      if (bSpec.garrisonCapacity > 0) {
        for (const u of selected) {
          if (UNIT_SPECS[u.specId].category === 'infantry') {
            this.applyUnitOrder(
              u,
              'garrison_building',
              { x: alliedBld.x, y: alliedBld.y },
              alliedBld.id,
              queue
            );
            interacted = true;
          }
        }
      }
      if (bSpec.repairsVehicles) {
        for (const u of selected) {
          if (UNIT_SPECS[u.specId].category === 'vehicle') {
            this.applyUnitOrder(
              u,
              'dock_depot',
              { x: alliedBld.x, y: alliedBld.y },
              alliedBld.id,
              queue
            );
            interacted = true;
          }
        }
      }
      if (!interacted && alliedBld.hp < alliedBld.maxHp) {
        for (const u of selected) {
          if (UNIT_SPECS[u.specId].canRepair) {
            this.applyUnitOrder(
              u,
              'repair_building',
              { x: alliedBld.x, y: alliedBld.y },
              alliedBld.id,
              queue
            );
            interacted = true;
          }
        }
      }
      if (interacted) {
        this.spawnRing(alliedBld.x, alliedBld.y, '#10B981', 34);
        soundEngine.playOrder();
        return;
      }
    }

    // 6. Allied HQ Repair by Sapper
    if (
      !this.playerHq.destroyed &&
      this.playerHq.hp < this.playerHq.maxHp &&
      distance(wx, wy, this.playerHq.x, this.playerHq.y) <= this.playerHq.radius + 10
    ) {
      let repaired = false;
      for (const u of selected) {
        if (UNIT_SPECS[u.specId].canRepair) {
          this.applyUnitOrder(
            u,
            'repair_hq',
            { x: this.playerHq.x, y: this.playerHq.y },
            this.playerHq.id,
            queue
          );
          repaired = true;
        }
      }
      if (repaired) {
        this.spawnRing(this.playerHq.x, this.playerHq.y, '#10B981', 48);
        soundEngine.playOrder();
        return;
      }
    }

    // 7. Standard Formation Move (relative to previous path anchor when queueing with Ctrl)
    const anchor = queue
      ? this.getLastPathAnchor(selected)
      : {
          x: selected.reduce((s, u) => s + u.x, 0) / selected.length,
          y: selected.reduce((s, u) => s + u.y, 0) / selected.length,
        };
    const refX = anchor?.x ?? wx;
    const refY = anchor?.y ?? wy;
    const angle =
      this.activeFormation === 'current'
        ? customAngle
        : customAngle ?? Math.atan2(wy - refY, wx - refX);

    const slots = computeFormationPositions(
      { x: wx, y: wy },
      angle,
      selected,
      this.activeFormation,
      this.formationSpacing,
      getCurrentFormationBaseAngle(selected)
    );

    const anyQueued = queue && selected.some((u) => u.order !== 'idle');
    for (const u of selected) {
      const slot = slots.get(u.id) ?? { x: wx, y: wy };
      this.applyUnitOrder(u, 'move', slot, null, queue);
    }
    this.spawnRing(wx, wy, anyQueued ? '#E5B55C' : this.playerColor, anyQueued ? 22 : 26);
    soundEngine.playOrder();
  }

  private buildAiCallbacks(): AiCallbacks {
    return {
      spawnUnit: (specId, faction, botIndex) => this.spawnUnitNearHq(specId, faction, botIndex),
      placeBuilding: (type, x, y, faction) => this.placeBuildingEntity(type, x, y, faction),
      orderMoveSlots: (units, slots) => {
        for (const u of units) {
          const p = slots.get(u.id);
          if (p) {
            this.prepareUnitForBotOrder(u, p);
            u.order = 'move';
            u.targetPos = { x: p.x, y: p.y };
            u.targetEntityId = null;
            u.orderQueue = [];
          }
        }
      },
      orderAttackMove: (units, x, y, targetHq) => {
        for (const u of units) {
          const p = { x, y };
          this.prepareUnitForBotOrder(u, p);
          u.order = 'attack_move';
          u.targetPos = p;
          u.targetEntityId = targetHq ? targetHq.id : null;
          u.orderQueue = [];
        }
      },
      orderAttackUnit: (units, targetUnit) => {
        for (const u of units) {
          const p = { x: targetUnit.x, y: targetUnit.y };
          this.prepareUnitForBotOrder(u, p);
          u.order = 'attack_unit';
          u.targetEntityId = targetUnit.id;
          u.targetPos = p;
          u.orderQueue = [];
        }
      },
      orderAttackBuilding: (units, targetBld) => {
        for (const u of units) {
          const p = { x: targetBld.x, y: targetBld.y };
          this.prepareUnitForBotOrder(u, p);
          u.order = 'attack_building';
          u.targetEntityId = targetBld.id;
          u.targetPos = p;
          u.orderQueue = [];
        }
      },
      orderAttackHq: (units, targetHq) => {
        for (const u of units) {
          const p = { x: targetHq.x, y: targetHq.y };
          this.prepareUnitForBotOrder(u, p);
          u.order = 'attack_hq';
          u.targetEntityId = targetHq.id;
          u.targetPos = p;
          u.orderQueue = [];
        }
      },
      orderGarrison: (infantry, building) => {
        const p = { x: building.x, y: building.y };
        this.prepareUnitForBotOrder(infantry, p);
        infantry.order = 'garrison_building';
        infantry.targetEntityId = building.id;
        infantry.targetPos = p;
        infantry.orderQueue = [];
      },
      orderBoard: (infantry, transport) => {
        const p = { x: transport.x, y: transport.y };
        this.prepareUnitForBotOrder(infantry, p);
        infantry.order = 'board_unit';
        infantry.targetEntityId = transport.id;
        infantry.targetPos = p;
        infantry.orderQueue = [];
      },
      orderUnload: (transport) => {
        this.ejectPassengersFromUnit(transport);
      },
      orderRepairUnit: (sapper, ally) => {
        const p = { x: ally.x, y: ally.y };
        this.prepareUnitForBotOrder(sapper, p);
        sapper.order = 'repair_unit';
        sapper.targetEntityId = ally.id;
        sapper.targetPos = p;
        sapper.orderQueue = [];
      },
      orderRepairBuilding: (sapper, bld) => {
        const p = { x: bld.x, y: bld.y };
        this.prepareUnitForBotOrder(sapper, p);
        sapper.order = 'repair_building';
        sapper.targetEntityId = bld.id;
        sapper.targetPos = p;
        sapper.orderQueue = [];
      },
      orderRepairHq: (sapper, hq) => {
        const p = { x: hq.x, y: hq.y };
        this.prepareUnitForBotOrder(sapper, p);
        sapper.order = 'repair_hq';
        sapper.targetEntityId = hq.id;
        sapper.targetPos = p;
        sapper.orderQueue = [];
      },
      orderDockDepot: (vehicle, depot) => {
        const p = { x: depot.x, y: depot.y };
        this.prepareUnitForBotOrder(vehicle, p);
        vehicle.order = 'dock_depot';
        vehicle.targetEntityId = depot.id;
        vehicle.targetPos = p;
        vehicle.orderQueue = [];
      },
      orderPatrol: (units, route) => {
        this.assignPatrolRoute(units, route);
      },
      onTeamRadio: (faction, message, tone) => {
        this.emitTeamRadio(faction, message, tone);
      },
    };
  }

  // === MAIN SIMULATION STEP ===

  public update(rawDt: number) {
    const dt = Math.min(rawDt, 0.05);

    if (this.demoVictoryFlash > 0) {
      this.demoVictoryFlash = Math.max(0, this.demoVictoryFlash - dt * 1.1);
    }

    if (this.isBackgroundDemo) {
      if (this.demoObserverMode) {
        const hasPanKey =
          this.keysHeld.has('KeyW') ||
          this.keysHeld.has('KeyS') ||
          this.keysHeld.has('KeyA') ||
          this.keysHeld.has('KeyD') ||
          this.keysHeld.has('ArrowUp') ||
          this.keysHeld.has('ArrowDown') ||
          this.keysHeld.has('ArrowLeft') ||
          this.keysHeld.has('ArrowRight');
        if (hasPanKey || this.isPanning) {
          this.observerSettling = false;
        }
        if (this.observerSettling) {
          const targetZoom = this.getTitleOverviewZoom();
          const settleLerp = 1 - Math.exp(-dt * 6.0);
          this.camera.x += (this.map.islandCenter.x - this.camera.x) * settleLerp;
          this.camera.y += (this.map.islandCenter.y - this.camera.y) * settleLerp;
          this.camera.zoom += (targetZoom - this.camera.zoom) * settleLerp;
          if (
            Math.abs(this.map.islandCenter.x - this.camera.x) < 0.75 &&
            Math.abs(this.map.islandCenter.y - this.camera.y) < 0.75 &&
            Math.abs(targetZoom - this.camera.zoom) < 0.002
          ) {
            this.camera.x = this.map.islandCenter.x;
            this.camera.y = this.map.islandCenter.y;
            this.camera.zoom = targetZoom;
            this.observerSettling = false;
          }
        }
        this.updateCameraPan(dt);
      } else {
        this.titleAnimTime += dt;
        const targetX =
          this.map.islandCenter.x - 140 + Math.cos(this.titleAnimTime * 0.11) * 140;
        const targetY =
          this.map.islandCenter.y + Math.sin(this.titleAnimTime * 0.085) * 85;
        const targetZoom = this.getTitleOverviewZoom();
        const returnLerp = 1 - Math.exp(-dt * 4.2);
        this.camera.x += (targetX - this.camera.x) * returnLerp;
        this.camera.y += (targetY - this.camera.y) * returnLerp;
        this.camera.zoom += (targetZoom - this.camera.zoom) * returnLerp;
      }
    } else if (this.phase === 'playing' || this.phase === 'gameover') {
      this.updateCameraPan(dt);
      if (this.phase === 'gameover') {
        this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 1.9);
        this.updateParticles(dt);
        for (const b of this.buildings) {
          if (b.isRuin && (b.ruinFade ?? 0) < 1) {
            b.ruinFade = Math.min(1, (b.ruinFade ?? 0) + dt * 1.45);
          }
        }
      }
    } else if (this.phase === 'title') {
      if (this.previewObserverMode) {
        const hasPanKey =
          this.keysHeld.has('KeyW') ||
          this.keysHeld.has('KeyS') ||
          this.keysHeld.has('KeyA') ||
          this.keysHeld.has('KeyD') ||
          this.keysHeld.has('ArrowUp') ||
          this.keysHeld.has('ArrowDown') ||
          this.keysHeld.has('ArrowLeft') ||
          this.keysHeld.has('ArrowRight');
        if (hasPanKey || this.isPanning) {
          this.observerSettling = false;
        }
        if (this.observerSettling) {
          const targetZoom = this.getTitleOverviewZoom();
          const settleLerp = 1 - Math.exp(-dt * 6.0);
          this.camera.x += (this.map.islandCenter.x - this.camera.x) * settleLerp;
          this.camera.y += (this.map.islandCenter.y - this.camera.y) * settleLerp;
          this.camera.zoom += (targetZoom - this.camera.zoom) * settleLerp;
          if (
            Math.abs(this.map.islandCenter.x - this.camera.x) < 0.75 &&
            Math.abs(this.map.islandCenter.y - this.camera.y) < 0.75 &&
            Math.abs(targetZoom - this.camera.zoom) < 0.002
          ) {
            this.camera.x = this.map.islandCenter.x;
            this.camera.y = this.map.islandCenter.y;
            this.camera.zoom = targetZoom;
            this.observerSettling = false;
          }
        }
        this.updateCameraPan(dt);
      } else {
        this.titleAnimTime += dt;
        const targetX =
          this.map.islandCenter.x - 140 + Math.cos(this.titleAnimTime * 0.12) * 100;
        const targetY =
          this.map.islandCenter.y + Math.sin(this.titleAnimTime * 0.09) * 65;
        const targetZoom = this.getTitleOverviewZoom();
        const returnLerp = 1 - Math.exp(-dt * 4.2);
        this.camera.x += (targetX - this.camera.x) * returnLerp;
        this.camera.y += (targetY - this.camera.y) * returnLerp;
        this.camera.zoom += (targetZoom - this.camera.zoom) * returnLerp;
      }
      if (this.shakeTrauma > 0) {
        this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.5);
      }
      if (this.mapTransitionTimer > 0) {
        this.mapTransitionTimer = Math.max(0, this.mapTransitionTimer - dt);
      }
      // Smoothly interpolate HQ colors and reshuffled HQ coordinates in title preview
      const colorBlend = 1 - Math.exp(-dt * 9.5);
      const posBlend = 1 - Math.exp(-dt * 12.5);
      for (const hq of this.hqs) {
        const curColor = this.displayFactionColors[hq.faction];
        if (curColor && curColor.toLowerCase() !== hq.color.toLowerCase()) {
          const nextHex = lerpHexColor(curColor, hq.color, colorBlend);
          if (
            colorBlend > 0.99 ||
            nextHex.toLowerCase() === hq.color.toLowerCase() ||
            nextHex.toLowerCase() === curColor.toLowerCase()
          ) {
            this.displayFactionColors[hq.faction] = hq.color;
          } else {
            this.displayFactionColors[hq.faction] = nextHex;
          }
        } else {
          this.displayFactionColors[hq.faction] = hq.color;
        }

        const curPos = this.displayHqPositions[hq.faction];
        if (curPos) {
          const dx = hq.x - curPos.x;
          const dy = hq.y - curPos.y;
          if (dx * dx + dy * dy < 0.8) {
            delete this.displayHqPositions[hq.faction];
          } else {
            curPos.x += dx * posBlend;
            curPos.y += dy * posBlend;
          }
        }

        if ((this.colorFlashTimers[hq.faction] ?? 0) > 0) {
          this.colorFlashTimers[hq.faction] = Math.max(
            0,
            this.colorFlashTimers[hq.faction] - dt
          );
        }

        if ((this.hqEntryTimers[hq.faction] ?? 0) > 0) {
          this.hqEntryTimers[hq.faction] = Math.max(
            0,
            this.hqEntryTimers[hq.faction] - dt
          );
        }
      }
      if (this.departingHqs.length > 0) {
        for (let i = this.departingHqs.length - 1; i >= 0; i--) {
          this.departingHqs[i].timer -= dt;
          if (this.departingHqs[i].timer <= 0) {
            this.departingHqs.splice(i, 1);
          }
        }
      }
      return;
    }

    if (this.phase !== 'playing') return;

    if (this.notices.length > 0) {
      const prevCount = this.notices.length;
      for (const n of this.notices) {
        n.ttl -= dt;
      }
      this.notices = this.notices.filter((n) => n.ttl > 0);
      if (this.notices.length !== prevCount) {
        this.noticeText = this.notices[this.notices.length - 1]?.text ?? null;
        this.emitHud();
      }
    } else if (this.noticeTimer > 0) {
      this.noticeTimer -= dt;
      if (this.noticeTimer <= 0) {
        this.noticeText = null;
        this.emitHud();
      }
    }

    if (this.gameSpeed <= 0) {
      return;
    }

    this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 1.9);
    this.updateParticles(dt * Math.min(2, Math.max(0.5, this.gameSpeed)));

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    const totalSimDt = dt * this.gameSpeed;

    if (this.gameOverDelay > 0) {
      for (const b of this.buildings) {
        if (b.isRuin && (b.ruinFade ?? 0) < 1) {
          b.ruinFade = Math.min(1, (b.ruinFade ?? 0) + dt * 1.45);
        }
      }
      this.gameOverDelay -= dt;
      if (this.gameOverDelay <= 0) {
        if (this.isBackgroundDemo) {
          this.demoVictoryFlash = 1;
          this.startBackgroundDemoBattle();
          return;
        }
        this.phase = 'gameover';
        if (typeof document !== 'undefined') document.body.dataset.state = 'gameover';
        if (!this.silentCombat) {
          soundEngine.playVictory(this.stats.winner === 'player' || this.battleMode === 'observer');
        }
        this.emitHud();
      }
      return;
    }

    const subSteps = Math.max(1, Math.ceil(totalSimDt / 0.05));
    const stepDt = totalSimDt / subSteps;

    for (let step = 0; step < subSteps; step++) {
      this.stats.elapsedSec += stepDt;

      // 1. Player economy
      const activePlayerHq = this.getHq('player');
      if (
        !this.isBackgroundDemo &&
        this.battleMode !== 'observer' &&
        activePlayerHq &&
        !activePlayerHq.destroyed
      ) {
        this.economy = advanceEconomy(this.economy, stepDt);
        this.stats.goldEarned = this.economy.totalEarned;
        this.processProductionQueue();
        if (this.productionQueue.length === 0) {
          this.processAutoUpgradePlayerHq();
        }
      }

      // Decay hostility memory gradually over time
      for (const victimKey of Object.keys(this.hostility)) {
        const attackers = this.hostility[victimKey];
        for (const attKey of Object.keys(attackers)) {
          attackers[attKey] = Math.max(0, attackers[attKey] - stepDt * 5.5);
        }
      }

      // 2. AI Bot Commanders (FFA & Team Modes)
      updateBotCommanders(
        this.bots,
        stepDt,
        this.map,
        this.hqs,
        this.units,
        this.buildings,
        this.buildAiCallbacks(),
        this.hostility,
        this.getEffectiveBattleMode(),
        this.getActiveTeamMap(),
        this.economySpeed
      );

      this.updateHqs(stepDt);
      this.updateBuildings(stepDt);
      this.updateUnits(stepDt);
      this.updateProjectiles(stepDt);

      for (let i = this.units.length - 1; i >= 0; i--) {
        const u = this.units[i];
        if (u.hp <= 0) {
          if (u.isDying && u.deathTimer && u.deathTimer > 0) {
            u.deathTimer -= stepDt;
          } else {
            this.selectedUnitIds.delete(u.id);
            this.units.splice(i, 1);
          }
        }
      }
      if (this.patrolMode && this.selectedUnitIds.size === 0) {
        this.cancelPatrolMode(true);
      }

      for (let i = this.buildings.length - 1; i >= 0; i--) {
        if (this.buildings[i].hp <= 0) {
          if (this.selectedBuildingId === this.buildings[i].id) {
            this.selectedBuildingId = null;
          }
          this.buildings.splice(i, 1);
        }
      }

      for (const hq of this.hqs) {
        if (hq.hitFlash > 0) hq.hitFlash = Math.max(0, hq.hitFlash - stepDt);
      }
      if (this.playerHqUnderAttackTimer > 0) {
        this.playerHqUnderAttackTimer = Math.max(0, this.playerHqUnderAttackTimer - stepDt);
        if (this.playerHqUnderAttackTimer === 0) {
          this.emitHud();
        }
      }

      // Decay active tactical ping & sync locked entity position without 1-frame lag
      if (this.activePing) {
        if (!this.hasLivingAlliedBots()) {
          this.activePing = null;
          this.emitHud();
        } else {
          this.activePing.ttl -= stepDt;
          let stillValid = this.activePing.ttl > 0;
          if (stillValid && this.activePing.targetEntityId) {
            if (this.activePing.targetKind === 'unit') {
              const targetU = this.units.find(
                (u) => u.id === this.activePing!.targetEntityId && u.hp > 0 && !u.boardedInId
              );
              if (targetU) {
                this.activePing.x = targetU.x;
                this.activePing.y = targetU.y;
              } else {
                stillValid = false;
              }
            } else if (this.activePing.targetKind === 'building') {
              const targetB = this.buildings.find(
                (b) => b.id === this.activePing!.targetEntityId && b.hp > 0 && !b.isRuin
              );
              if (!targetB) stillValid = false;
            } else if (this.activePing.targetKind === 'hq') {
              const targetH = this.hqs.find(
                (h) => h.id === this.activePing!.targetEntityId && !h.destroyed
              );
              if (!targetH) stillValid = false;
            }
          }
          if (!stillValid) {
            this.activePing = null;
            this.emitHud();
          }
        }
      }
      if (this.pingMode && !this.hasLivingAlliedBots()) {
        this.cancelPingMode(true);
      }
    }

    this.hudThrottle += dt;
    if (this.hudThrottle >= 0.25) {
      this.hudThrottle = 0;
      this.emitHud();
    }
  }

  private updateCameraPan(dt: number) {
    const panSpeed = 620 / this.camera.zoom;
    let dx = 0;
    let dy = 0;
    if (this.keysHeld.has('KeyW') || this.keysHeld.has('ArrowUp')) dy -= 1;
    if (this.keysHeld.has('KeyS') || this.keysHeld.has('ArrowDown')) dy += 1;
    if (this.keysHeld.has('KeyA') || this.keysHeld.has('ArrowLeft')) dx -= 1;
    if (this.keysHeld.has('KeyD') || this.keysHeld.has('ArrowRight')) dx += 1;

    if (dx !== 0 || dy !== 0) {
      this.cameraGlideTarget = null;
      this.cameraZoomTarget = null;
      const len = Math.hypot(dx, dy);
      this.camera.x += (dx / len) * panSpeed * dt;
      this.camera.y += (dy / len) * panSpeed * dt;
      this.clampCamera();
    } else if (this.cameraGlideTarget || this.cameraZoomTarget !== null) {
      const lerp = 1 - Math.exp(-dt * 11);
      if (this.cameraGlideTarget) {
        const gx = this.cameraGlideTarget.x - this.camera.x;
        const gy = this.cameraGlideTarget.y - this.camera.y;
        if (gx * gx + gy * gy <= 2.25) {
          this.camera.x = this.cameraGlideTarget.x;
          this.camera.y = this.cameraGlideTarget.y;
          this.cameraGlideTarget = null;
        } else {
          this.camera.x += gx * lerp;
          this.camera.y += gy * lerp;
        }
      }
      if (this.cameraZoomTarget !== null) {
        const gz = this.cameraZoomTarget - this.camera.zoom;
        if (Math.abs(gz) <= 0.002) {
          this.camera.zoom = this.cameraZoomTarget;
          this.cameraZoomTarget = null;
        } else {
          this.camera.zoom += gz * lerp;
        }
      }
      this.clampCamera();
    }
  }

  private updateHqs(dt: number) {
    for (const hq of this.hqs) {
      if (hq.destroyed) continue;
      if (hq.turretReloadTimer > 0) {
        hq.turretReloadTimer = Math.max(0, hq.turretReloadTimer - dt);
      }
      const stats = getHqTurretStats(hq.econLevel);
      let target: Unit | null = null;
      let bestDist = stats.range;
      for (const other of this.units) {
        if (!this.isHostile(hq.faction, other.faction) || other.hp <= 0 || other.boardedInId) continue;
        const d = distance(hq.x, hq.y, other.x, other.y);
        if (d <= bestDist) {
          const oSpec = UNIT_SPECS[other.specId];
          if (
            oSpec.category !== 'air' &&
            isLineBlockedByObstacle(hq.x, hq.y, other.x, other.y, this.map.obstacles, false)
          ) {
            continue;
          }
          target = other;
          bestDist = d;
        }
      }
      if (target) {
        hq.turretAngle = Math.atan2(target.y - hq.y, target.x - hq.x);
        if (hq.turretReloadTimer <= 0) {
          hq.turretReloadTimer = stats.reload;
          this.fireProjectile(
            hq.id,
            hq.faction,
            hq.x + Math.cos(hq.turretAngle) * 18,
            hq.y + Math.sin(hq.turretAngle) * 18,
            target.x,
            target.y,
            target.id,
            stats.damage,
            'kinetic',
            'both',
            0,
            false,
            false,
            hq.color,
            620
          );
          if (!this.silentCombat) soundEngine.playShot('light');
        }
      }
    }
  }

  private updateBuildings(dt: number) {
    for (const b of this.buildings) {
      if (b.hp <= 0) continue;
      if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt);

      if (b.isRuin) {
        b.ruinFade = Math.min(1, (b.ruinFade ?? 0) + dt * 1.45);
        continue;
      }

      const bSpec = BUILDING_SPECS[b.type];

      if (bSpec.repairsVehicles) {
        for (const u of this.units) {
          if (
            u.faction === b.faction &&
            u.hp > 0 &&
            !u.boardedInId &&
            UNIT_SPECS[u.specId].category === 'vehicle' &&
            distance(u.x, u.y, b.x, b.y) <= b.radius + 54
          ) {
            u.repairedByDepot = true;
            if (u.hp < u.maxHp) {
              u.hp = Math.min(u.maxHp, u.hp + 12 * dt);
              if (Math.random() < 0.08) {
                this.spawnBurst(u.x, u.y, '#10B981', 1, 'heal');
              }
            }
          }
        }
      }

      if (bSpec.attackDamage > 0 && bSpec.attackType && bSpec.targetDomain) {
        if (b.reloadTimer > 0) b.reloadTimer -= dt;
        const target = this.findNearestEnemyUnit(
          b.x,
          b.y,
          b.faction,
          bSpec.attackRange,
          bSpec.targetDomain,
          b.type === 'aa_turret'
        );
        if (target) {
          b.turretAngle = Math.atan2(target.y - b.y, target.x - b.x);
          if (b.reloadTimer <= 0) {
            b.reloadTimer = bSpec.attackReload;
            this.fireProjectile(
              b.id,
              b.faction,
              b.x + Math.cos(b.turretAngle) * 14,
              b.y + Math.sin(b.turretAngle) * 14,
              target.x,
              target.y,
              target.id,
              bSpec.attackDamage,
              bSpec.attackType,
              bSpec.targetDomain,
              b.type === 'aa_turret' ? 14 : 0,
              b.type === 'aa_turret',
              false,
              b.type === 'aa_turret' ? '#06B6D4' : '#F59E0B',
              640
            );
            if (!this.silentCombat) soundEngine.playShot(b.type === 'aa_turret' ? 'aa' : 'light');
          }
        }
      }
    }
  }

  private updateUnits(dt: number) {
    const unitById = new Map<string, Unit>();
    const bldById = new Map<string, Building>();
    const navGrid = this.getNavigationGrid();
    let aStarBudget = 16;
    let playerAStarBudget = 24;

    for (const b of this.buildings) {
      if (b.hp > 0) bldById.set(b.id, b);
    }

    for (const u of this.units) {
      u.inCover = false;
      u.onPlateau = false;
      u.repairedByDepot = false;
      if (u.hp > 0) {
        unitById.set(u.id, u);
      }
    }

    for (const u of this.units) {
      if (u.hp <= 0) continue;
      if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - dt);
      if (u.reloadTimer > 0) u.reloadTimer -= dt;
      if ((u.navRecalcCooldown ?? 0) > 0) {
        u.navRecalcCooldown = Math.max(0, (u.navRecalcCooldown ?? 0) - dt);
      }
      if ((u.alertTimer ?? 0) > 0) {
        u.alertTimer = Math.max(0, (u.alertTimer ?? 0) - dt);
        if (u.alertTimer <= 0) {
          u.alertEntityId = null;
          u.alertPos = null;
          u.alertSourceKind = undefined;
        }
      }

      const spec = UNIT_SPECS[u.specId];
      const domain = getNavDomainForSpec(u.specId);

      if (u.boardedInId) {
        const hostBld = bldById.get(u.boardedInId);
        if (hostBld) {
          u.x = hostBld.x;
          u.y = hostBld.y;
          u.inCover = true;
          this.tryGarrisonFire(u, hostBld);
          continue;
        }
        const hostTrans = unitById.get(u.boardedInId);
        if (hostTrans) {
          u.x = hostTrans.x;
          u.y = hostTrans.y;
          continue;
        }
        u.boardedInId = null;
      }

      if (u.order === 'idle' && u.anchorPos === undefined) {
        u.anchorPos = { x: u.x, y: u.y };
        u.anchorAngle = u.angle;
      }

      let speedMult = 1.0;
      for (const obs of this.map.obstacles) {
        const odx = u.x - obs.x;
        const ody = u.y - obs.y;
        if (odx * odx + ody * ody <= obs.radius * obs.radius) {
          if (obs.type === 'plateau' && spec.category !== 'air') {
            u.onPlateau = true;
          } else if (obs.type === 'tree' && spec.category === 'infantry') {
            u.inCover = true;
          } else if (obs.type === 'rough' && spec.category !== 'air') {
            speedMult *= spec.subType === 'car' ? 0.55 : 0.72;
          } else if (obs.type === 'rock' && spec.category === 'infantry') {
            u.inCover = true;
            speedMult *= 0.85;
          }
        }
      }

      for (const b of this.buildings) {
        if (b.hp <= 0) continue;
        const bdx = u.x - b.x;
        const bdy = u.y - b.y;
        const bDistSq = bdx * bdx + bdy * bdy;
        if (
          b.type === 'sandbags' &&
          spec.category === 'infantry' &&
          (b.isRuin || b.faction === u.faction)
        ) {
          const r = b.radius + 22;
          if (bDistSq <= r * r) u.inCover = true;
        }
        if (
          !b.isRuin &&
          b.faction === u.faction &&
          b.type === 'repair_depot' &&
          spec.category === 'vehicle'
        ) {
          const r = b.radius + 54;
          if (bDistSq <= r * r) u.repairedByDepot = true;
        }
      }

      const { coverBonus, rangeBonus } = getBuildingCoverForUnit(u, this.buildings);
      void coverBonus;
      const effectiveRange = spec.range * (1 + rangeBonus + (u.onPlateau ? 0.2 : 0));

      let moveGoal: Vec2 | null = null;
      let stopDistance = 6;

      if (u.order === 'move' && u.targetPos) {
        moveGoal = u.targetPos;
      } else if (u.order === 'board_unit' && u.targetEntityId) {
        const trans = unitById.get(u.targetEntityId);
        if (!trans) {
          this.finishUnitOrder(u);
        } else {
          u.targetPos = { x: trans.x, y: trans.y };
          const tSpec = UNIT_SPECS[trans.specId];
          const cap = tSpec.transportCapacity ?? 0;
          if (trans.passengers.length >= cap) {
            this.finishUnitOrder(u);
          } else if (distance(u.x, u.y, trans.x, trans.y) <= tSpec.radius + spec.radius + 16) {
            u.boardedInId = trans.id;
            trans.passengers.push(u.id);
            u.order = 'idle';
            u.targetPos = null;
            u.targetEntityId = null;
            u.orderQueue = [];
            u.navPath = undefined;
            this.clearUnitAnchor(u);
            continue;
          } else {
            moveGoal = { x: trans.x, y: trans.y };
          }
        }
      } else if (u.order === 'garrison_building' && u.targetEntityId) {
        const bld = bldById.get(u.targetEntityId);
        if (!bld || bld.isRuin) {
          this.finishUnitOrder(u);
        } else {
          u.targetPos = { x: bld.x, y: bld.y };
          const bCap = BUILDING_SPECS[bld.type].garrisonCapacity;
          if (bld.garrisonIds.length >= bCap) {
            this.finishUnitOrder(u);
          } else if (distance(u.x, u.y, bld.x, bld.y) <= bld.radius + spec.radius + 14) {
            u.boardedInId = bld.id;
            bld.garrisonIds.push(u.id);
            u.order = 'idle';
            u.targetPos = null;
            u.targetEntityId = null;
            u.orderQueue = [];
            u.navPath = undefined;
            this.clearUnitAnchor(u);
            continue;
          } else {
            moveGoal = { x: bld.x, y: bld.y };
          }
        }
      } else if (u.order === 'dock_depot' && u.targetEntityId) {
        const bld = bldById.get(u.targetEntityId);
        if (!bld || bld.isRuin || u.hp >= u.maxHp) this.finishUnitOrder(u);
        else {
          u.targetPos = { x: bld.x, y: bld.y };
          moveGoal = { x: bld.x, y: bld.y };
          stopDistance = 18;
        }
      } else if (u.order === 'repair_unit' && u.targetEntityId && spec.canRepair) {
        const ally = unitById.get(u.targetEntityId);
        if (!ally || ally.hp >= ally.maxHp) this.finishUnitOrder(u);
        else {
          u.targetPos = { x: ally.x, y: ally.y };
          const d = distance(u.x, u.y, ally.x, ally.y);
          if (d <= spec.range * 0.7) {
            u.angle = Math.atan2(ally.y - u.y, ally.x - u.x);
            ally.hp = Math.min(ally.maxHp, ally.hp + 18 * dt);
            if (Math.random() < 0.14) this.spawnBurst(ally.x, ally.y, '#10B981', 1, 'heal');
          } else {
            moveGoal = { x: ally.x, y: ally.y };
            stopDistance = spec.range * 0.55;
          }
        }
      } else if (u.order === 'repair_building' && u.targetEntityId && spec.canRepair) {
        const bld = bldById.get(u.targetEntityId);
        if (!bld || bld.isRuin || bld.hp >= bld.maxHp) this.finishUnitOrder(u);
        else {
          u.targetPos = { x: bld.x, y: bld.y };
          const d = distance(u.x, u.y, bld.x, bld.y);
          if (d <= spec.range * 0.75) {
            u.angle = Math.atan2(bld.y - u.y, bld.x - u.x);
            bld.hp = Math.min(bld.maxHp, bld.hp + 20 * dt);
            if (Math.random() < 0.14) this.spawnBurst(bld.x, bld.y, '#10B981', 1, 'heal');
          } else {
            moveGoal = { x: bld.x, y: bld.y };
            stopDistance = spec.range * 0.6;
          }
        }
      } else if (u.order === 'repair_hq' && spec.canRepair) {
        const hq = this.getHq(u.faction);
        if (!hq || hq.destroyed || hq.hp >= hq.maxHp) this.finishUnitOrder(u);
        else {
          u.targetPos = { x: hq.x, y: hq.y };
          const d = distance(u.x, u.y, hq.x, hq.y);
          if (d <= hq.radius + 45) {
            hq.hp = Math.min(hq.maxHp, hq.hp + 24 * dt);
            if (Math.random() < 0.16) this.spawnBurst(hq.x, hq.y, '#10B981', 1, 'heal');
          } else {
            moveGoal = { x: hq.x, y: hq.y };
          }
        }
      } else if (u.order === 'attack_unit' && u.targetEntityId) {
        const target = unitById.get(u.targetEntityId);
        if (!target || target.boardedInId || !this.isHostile(u.faction, target.faction)) {
          this.finishUnitOrder(u);
        } else {
          u.targetPos = { x: target.x, y: target.y };
          const d = distance(u.x, u.y, target.x, target.y);
          const blocked =
            spec.category !== 'air' &&
            isLineBlockedByObstacle(u.x, u.y, target.x, target.y, this.map.obstacles, spec.arcing);
          if (d > effectiveRange || blocked) {
            moveGoal = { x: target.x, y: target.y };
            stopDistance = blocked ? 12 : effectiveRange * 0.85;
          } else {
            u.navPath = undefined;
            u.navGoalPos = null;
            this.fireAtUnit(u, target);
          }
        }
      } else if (u.order === 'attack_building' && u.targetEntityId) {
        const bld = bldById.get(u.targetEntityId);
        if (!bld || (!bld.isRuin && !this.isHostile(u.faction, bld.faction))) {
          this.finishUnitOrder(u);
        } else {
          u.targetPos = { x: bld.x, y: bld.y };
          const d = distance(u.x, u.y, bld.x, bld.y) - bld.radius;
          const blocked =
            spec.category !== 'air' &&
            isLineBlockedByObstacle(u.x, u.y, bld.x, bld.y, this.map.obstacles, spec.arcing);
          if (d > effectiveRange || blocked) {
            moveGoal = { x: bld.x, y: bld.y };
            stopDistance = blocked ? 12 : effectiveRange * 0.85;
          } else {
            u.navPath = undefined;
            u.navGoalPos = null;
            this.fireAtBuilding(u, bld);
          }
        }
      } else if (u.order === 'attack_move') {
        const enemyInRange = this.findBestEnemyUnit(
          u,
          effectiveRange,
          spec.category === 'air' || spec.arcing
        );
        if (enemyInRange) {
          this.fireAtUnit(u, enemyInRange);
          u.angle = Math.atan2(enemyInRange.y - u.y, enemyInRange.x - u.x);
        } else {
          const enemyBldInRange =
            spec.targetDomain !== 'air'
              ? this.buildings.find(
                  (b) =>
                    !b.isRuin &&
                    this.isHostile(u.faction, b.faction) &&
                    b.hp > 0 &&
                    distance(u.x, u.y, b.x, b.y) - b.radius <= effectiveRange &&
                    (spec.category === 'air' ||
                      !isLineBlockedByObstacle(u.x, u.y, b.x, b.y, this.map.obstacles, spec.arcing))
                )
              : undefined;
          const enemyHqInRange =
            spec.targetDomain !== 'air' && !enemyBldInRange
              ? this.hqs.find(
                  (h) =>
                    this.isHostile(u.faction, h.faction) &&
                    !h.destroyed &&
                    distance(u.x, u.y, h.x, h.y) - h.radius <= effectiveRange &&
                    (spec.category === 'air' ||
                      !isLineBlockedByObstacle(u.x, u.y, h.x, h.y, this.map.obstacles, spec.arcing))
                )
              : undefined;

          if (enemyBldInRange) {
            this.fireAtBuilding(u, enemyBldInRange);
          } else if (enemyHqInRange) {
            this.fireAtHq(u, enemyHqInRange);
          } else {
            const interceptEnemy =
              getUnitStance(u) === 'hold'
                ? null
                : this.findBestEnemyUnit(
                    u,
                    effectiveRange + 90,
                    spec.category === 'air' || spec.arcing
                  );
            if (interceptEnemy) {
              moveGoal = { x: interceptEnemy.x, y: interceptEnemy.y };
              stopDistance = effectiveRange * 0.85;
            } else if (u.targetPos) {
              moveGoal = u.targetPos;
              stopDistance = 16;
            } else if (u.targetEntityId) {
              const targetHq = this.hqs.find(
                (h) =>
                  h.id === u.targetEntityId && !h.destroyed && this.isHostile(u.faction, h.faction)
              );
              if (targetHq) {
                u.order = 'attack_hq';
                u.targetPos = { x: targetHq.x, y: targetHq.y };
                moveGoal = { x: targetHq.x, y: targetHq.y };
                stopDistance = effectiveRange * 0.82;
              } else {
                this.finishUnitOrder(u);
              }
            } else {
              this.finishUnitOrder(u);
            }
          }
        }
      } else if (u.order === 'attack_hq') {
        const targetHq =
          this.hqs.find(
            (h) =>
              h.id === u.targetEntityId && !h.destroyed && this.isHostile(u.faction, h.faction)
          ) ??
          (u.orderQueue && u.orderQueue.length > 0
            ? undefined
            : this.findNearestEnemyHq(u.x, u.y, u.faction));
        if (!targetHq || targetHq.destroyed) {
          this.finishUnitOrder(u);
        } else {
          u.targetEntityId = targetHq.id;
          u.targetPos = { x: targetHq.x, y: targetHq.y };
          const d = distance(u.x, u.y, targetHq.x, targetHq.y) - targetHq.radius;
          const blockingEnemy = this.findBestEnemyUnit(
            u,
            effectiveRange,
            spec.category === 'air' || spec.arcing
          );
          if (
            blockingEnemy &&
            (d > effectiveRange ||
              distance(u.x, u.y, blockingEnemy.x, blockingEnemy.y) < effectiveRange * 0.8)
          ) {
            this.fireAtUnit(u, blockingEnemy);
            u.angle = Math.atan2(blockingEnemy.y - u.y, blockingEnemy.x - u.x);
          } else {
            const blockedHq =
              spec.category !== 'air' &&
              isLineBlockedByObstacle(
                u.x,
                u.y,
                targetHq.x,
                targetHq.y,
                this.map.obstacles,
                spec.arcing
              );
            if (d > effectiveRange || blockedHq) {
              const blockingBld =
                spec.targetDomain !== 'air'
                  ? this.buildings.find(
                      (b) =>
                        !b.isRuin &&
                        this.isHostile(u.faction, b.faction) &&
                        b.hp > 0 &&
                        distance(u.x, u.y, b.x, b.y) - b.radius <= effectiveRange &&
                        (spec.category === 'air' ||
                          !isLineBlockedByObstacle(
                            u.x,
                            u.y,
                            b.x,
                            b.y,
                            this.map.obstacles,
                            spec.arcing
                          ))
                    )
                  : undefined;
              if (blockingBld) {
                this.fireAtBuilding(u, blockingBld);
              } else {
                moveGoal = { x: targetHq.x, y: targetHq.y };
                stopDistance = blockedHq ? 12 : effectiveRange * 0.82;
              }
            } else if (spec.targetDomain !== 'air') {
              u.navPath = undefined;
              u.navGoalPos = null;
              this.fireAtHq(u, targetHq);
            }
          }
        }
      } else if (u.order === 'patrol') {
        const route = u.patrolRoute;
        if (!route || route.length < 2) {
          this.finishUnitOrder(u);
        } else {
          const enemyInRange = this.findBestEnemyUnit(
            u,
            effectiveRange,
            spec.category === 'air' || spec.arcing
          );
          if (enemyInRange) {
            this.fireAtUnit(u, enemyInRange);
            u.angle = Math.atan2(enemyInRange.y - u.y, enemyInRange.x - u.x);
            if (u.alertEntityId !== enemyInRange.id || (u.alertTimer ?? 0) <= 0.8) {
              propagateThreatAlert(
                u,
                this.units,
                enemyInRange.id,
                { x: enemyInRange.x, y: enemyInRange.y },
                'spotted',
                2.0
              );
            }
          } else {
            const enemyBldInRange =
              spec.targetDomain !== 'air'
                ? this.buildings.find(
                    (b) =>
                      !b.isRuin &&
                      this.isHostile(u.faction, b.faction) &&
                      b.hp > 0 &&
                      distance(u.x, u.y, b.x, b.y) - b.radius <= effectiveRange &&
                      (spec.category === 'air' ||
                        !isLineBlockedByObstacle(u.x, u.y, b.x, b.y, this.map.obstacles, spec.arcing))
                  )
                : undefined;
            const enemyHqInRange =
              spec.targetDomain !== 'air' && !enemyBldInRange
                ? this.hqs.find(
                    (h) =>
                      this.isHostile(u.faction, h.faction) &&
                      !h.destroyed &&
                      distance(u.x, u.y, h.x, h.y) - h.radius <= effectiveRange &&
                      (spec.category === 'air' ||
                        !isLineBlockedByObstacle(u.x, u.y, h.x, h.y, this.map.obstacles, spec.arcing))
                  )
                : undefined;
            if (enemyBldInRange) {
              this.fireAtBuilding(u, enemyBldInRange);
            } else if (enemyHqInRange) {
              this.fireAtHq(u, enemyHqInRange);
            } else {
              const { aggroRadius, maxRouteLeash } = getPatrolInterceptRadius(u, effectiveRange);
              let interceptPt: Vec2 | null = null;
              if (aggroRadius > 0) {
                const candidate = this.findBestEnemyUnit(
                  u,
                  aggroRadius,
                  spec.category === 'air' || spec.arcing
                );
                if (
                  candidate &&
                  distanceToPatrolRoute(candidate.x, candidate.y, route) <= maxRouteLeash
                ) {
                  interceptPt = { x: candidate.x, y: candidate.y };
                } else if (u.alertTimer && u.alertTimer > 0 && u.alertEntityId) {
                  const threat = this.resolveUnitThreatTarget(u, unitById, bldById);
                  if (
                    threat &&
                    canTargetDomain(spec.targetDomain, threat.armorClass) &&
                    distanceToPatrolRoute(threat.x, threat.y, route) <=
                      maxRouteLeash + (u.alertSourceKind === 'damage' ? 140 : 0)
                  ) {
                    interceptPt = { x: threat.x, y: threat.y };
                  }
                }
              }

              if (interceptPt) {
                moveGoal = interceptPt;
                stopDistance = Math.max(14, effectiveRange * 0.84);
              } else {
                const idx = Math.max(0, Math.min(route.length - 1, u.patrolIndex ?? 0));
                const wp = route[idx];
                const arriveR = spec.category === 'air' ? 32 : 24;
                const lastNavPt =
                  domain !== null && u.navPath && u.navPath.length === 1 ? u.navPath[0] : null;
                const arrivedAtWaypoint =
                  distance(u.x, u.y, wp.x, wp.y) <= arriveR ||
                  (lastNavPt !== null && distance(u.x, u.y, lastNavPt.x, lastNavPt.y) <= 14);
                if (arrivedAtWaypoint) {
                  const nextStep = advancePatrolWaypoint(route.length, idx, u.patrolDir ?? 1);
                  u.patrolIndex = nextStep.index;
                  u.patrolDir = nextStep.dir;
                  const nextWp = route[nextStep.index];
                  u.targetPos = { x: nextWp.x, y: nextWp.y };
                  u.navPath = undefined;
                  u.navGoalPos = null;
                  moveGoal = nextWp;
                } else {
                  u.targetPos = { x: wp.x, y: wp.y };
                  moveGoal = wp;
                }
                stopDistance = 8;
              }
            }
          }
        }
      }

      // Opportunistic auto-acquire when idle or moving (respects teams & never targets allies)
      let firedOpportunistic = false;
      if (u.order === 'idle' || (u.order === 'move' && u.reloadTimer <= 0)) {
        const oppTarget = this.findBestEnemyUnit(
          u,
          effectiveRange,
          spec.category === 'air' || spec.arcing
        );
        if (oppTarget) {
          this.fireAtUnit(u, oppTarget);
          firedOpportunistic = true;
          if (u.order === 'idle') {
            u.angle = Math.atan2(oppTarget.y - u.y, oppTarget.x - u.x);
            if (u.alertEntityId !== oppTarget.id || (u.alertTimer ?? 0) <= 0.8) {
              propagateThreatAlert(
                u,
                this.units,
                oppTarget.id,
                { x: oppTarget.x, y: oppTarget.y },
                'spotted',
                2.0
              );
            }
          }
        } else if (spec.targetDomain !== 'air') {
          const oppBld = this.buildings.find(
            (b) =>
              !b.isRuin &&
              this.isHostile(u.faction, b.faction) &&
              b.hp > 0 &&
              distance(u.x, u.y, b.x, b.y) - b.radius <= effectiveRange &&
              (spec.category === 'air' ||
                !isLineBlockedByObstacle(u.x, u.y, b.x, b.y, this.map.obstacles, spec.arcing))
          );
          if (oppBld) {
            this.fireAtBuilding(u, oppBld);
            firedOpportunistic = true;
          } else {
            const enemyHq = this.hqs.find(
              (h) =>
                this.isHostile(u.faction, h.faction) &&
                !h.destroyed &&
                distance(u.x, u.y, h.x, h.y) - h.radius <= effectiveRange &&
                (spec.category === 'air' ||
                  !isLineBlockedByObstacle(u.x, u.y, h.x, h.y, this.map.obstacles, spec.arcing))
            );
            if (enemyHq) {
              this.fireAtHq(u, enemyHq);
              firedOpportunistic = true;
            }
          }
        }
      }

      // Coordinated Stance Response for idle units when not firing within weapon range
      if (u.order === 'idle' && !firedOpportunistic && !moveGoal) {
        const stance = getUnitStance(u);
        if (stance !== 'hold') {
          let threat = this.resolveUnitThreatTarget(u, unitById, bldById);
          if (!threat && stance === 'aggressive') {
            const aggroRange = Math.max(effectiveRange + 220, spec.visionRange * 1.25);
            const spotted = this.findBestEnemyUnit(
              u,
              aggroRange,
              spec.category === 'air' || spec.arcing
            );
            if (spotted) {
              propagateThreatAlert(
                u,
                this.units,
                spotted.id,
                { x: spotted.x, y: spotted.y },
                'spotted',
                2.2
              );
              threat = {
                entityId: spotted.id,
                x: spotted.x,
                y: spotted.y,
                armorClass: UNIT_SPECS[spotted.specId].armorClass,
                radius: UNIT_SPECS[spotted.specId].radius,
              };
            }
          }

          if (threat) {
            const decision = shouldIdleUnitRespondToThreat(u, effectiveRange, threat);
            if (decision.respond) {
              const blocked =
                spec.category !== 'air' &&
                isLineBlockedByObstacle(
                  u.x,
                  u.y,
                  threat.x,
                  threat.y,
                  this.map.obstacles,
                  spec.arcing
                );
              moveGoal = { x: threat.x, y: threat.y };
              stopDistance = blocked ? 12 : decision.stopDistance;
              u.anchorStuckTime = 0;
              u.anchorTotalWait = 0;
              if (
                decision.updateAnchorForward &&
                u.anchorPos &&
                distance(u.x, u.y, u.anchorPos.x, u.anchorPos.y) > 85
              ) {
                u.anchorPos = { x: u.x, y: u.y };
                u.anchorAngle = u.angle;
              }
            }
          }
        }
      }

      const steerGroundOrAir = (targetVec: Vec2, spd: number, ignoreStationaryUnitPush = false) => {
        let steerTarget = targetVec;
        if (domain !== null) {
          const goalMoved =
            !u.navGoalPos ||
            Math.hypot(targetVec.x - u.navGoalPos.x, targetVec.y - u.navGoalPos.y) >
              Math.max(28, distance(u.x, u.y, targetVec.x, targetVec.y) * 0.14);
          const needsRefresh =
            !u.navPath ||
            u.navPath.length === 0 ||
            u.navGridVersion !== navGrid.version ||
            (goalMoved && (u.navRecalcCooldown ?? 0) <= 0);

          if (needsRefresh) {
            if (
              navGrid.isWorldWalkable(u.x, u.y, domain) &&
              navGrid.isWorldWalkable(targetVec.x, targetVec.y, domain) &&
              navGrid.hasLineOfSight(u.x, u.y, targetVec.x, targetVec.y, domain)
            ) {
              u.navPath = [{ x: targetVec.x, y: targetVec.y }];
              u.navGoalPos = { x: targetVec.x, y: targetVec.y };
              u.navGridVersion = navGrid.version;
            } else if (aStarBudget > 0 || (u.faction === 'player' && playerAStarBudget > 0)) {
              u.navPath = navGrid.findPath(u.x, u.y, targetVec.x, targetVec.y, domain);
              u.navGoalPos = { x: targetVec.x, y: targetVec.y };
              u.navGridVersion = navGrid.version;
              u.navRecalcCooldown = 0.22;
              if (u.faction === 'player' && aStarBudget <= 0) playerAStarBudget--;
              else aStarBudget--;
            }
          }

          if (u.navPath && u.navPath.length > 0) {
            navGrid.prunePassedWaypoints(u.x, u.y, u.navPath, domain);
            steerTarget = u.navPath[0];
          }
        }

        const sdx = steerTarget.x - u.x;
        const sdy = steerTarget.y - u.y;
        const steerDist = Math.hypot(sdx, sdy) || 1;
        let dirX = sdx / steerDist;
        let dirY = sdy / steerDist;

        if (domain !== null) {
          for (const obs of this.map.obstacles) {
            const isBlocker =
              obs.type === 'boulder' ||
              (spec.category === 'vehicle' && (obs.type === 'tree' || obs.type === 'rock'));
            if (!isBlocker) continue;
            const ox = u.x - obs.x;
            const oy = u.y - obs.y;
            const avoidR = obs.radius + spec.radius + 6;
            const oDistSq = ox * ox + oy * oy;
            if (oDistSq < avoidR * avoidR && oDistSq > 0.0001) {
              const od = Math.sqrt(oDistSq);
              const push = (avoidR - od) / avoidR;
              dirX += (ox / od) * push * 1.35;
              dirY += (oy / od) * push * 1.35;
            }
          }
          for (const b of this.buildings) {
            if (b.hp <= 0) continue;
            if (u.order === 'garrison_building' && u.targetEntityId === b.id) continue;
            const bSpec = BUILDING_SPECS[b.type];
            const blocksMe =
              (spec.category === 'vehicle' && bSpec.blocksVehicles) ||
              (spec.category === 'infantry' && bSpec.blocksInfantry);
            if (!blocksMe) continue;
            const ox = u.x - b.x;
            const oy = u.y - b.y;
            const avoidR = b.radius + spec.radius + 5;
            const bDistSq = ox * ox + oy * oy;
            if (bDistSq < avoidR * avoidR && bDistSq > 0.0001) {
              const od = Math.sqrt(bDistSq);
              const push = (avoidR - od) / avoidR;
              dirX += (ox / od) * push * 1.45;
              dirY += (oy / od) * push * 1.45;
            }
          }
          for (const hq of this.hqs) {
            if (hq.destroyed) continue;
            if ((u.order === 'attack_hq' || u.order === 'repair_hq') && u.targetEntityId === hq.id) {
              continue;
            }
            const ox = u.x - hq.x;
            const oy = u.y - hq.y;
            const avoidR = hq.radius + spec.radius + 6;
            const hDistSq = ox * ox + oy * oy;
            if (hDistSq < avoidR * avoidR && hDistSq > 0.0001) {
              const od = Math.sqrt(hDistSq);
              const push = (avoidR - od) / avoidR;
              dirX += (ox / od) * push * 1.5;
              dirY += (oy / od) * push * 1.5;
            }
          }
        }

        const isAir = domain === null;
        for (const other of this.units) {
          if (other === u || other.hp <= 0 || other.boardedInId) continue;
          if ((UNIT_SPECS[other.specId].category === 'air') !== isAir) continue;
          if (ignoreStationaryUnitPush && other.vx * other.vx + other.vy * other.vy < 4) continue;
          const ox = u.x - other.x;
          const oy = u.y - other.y;
          const minSep = spec.radius + UNIT_SPECS[other.specId].radius + 2.5;
          const uDistSq = ox * ox + oy * oy;
          if (uDistSq < minSep * minSep && uDistSq > 0.0001) {
            const od = Math.sqrt(uDistSq);
            const push = (minSep - od) / minSep;
            dirX += (ox / od) * push * 1.05;
            dirY += (oy / od) * push * 1.05;
          }
        }

        const dLen = Math.hypot(dirX, dirY) || 1;
        dirX /= dLen;
        dirY /= dLen;

        const nextX = u.x + dirX * spd * dt;
        const nextY = u.y + dirY * spd * dt;

        if (isAir) {
          u.x = Math.max(40, Math.min(this.map.width - 40, nextX));
          u.y = Math.max(40, Math.min(this.map.height - 40, nextY));
        } else {
          if (isPointOnIsland(this.map, nextX, nextY)) {
            u.x = nextX;
            u.y = nextY;
          } else if (isPointOnIsland(this.map, nextX, u.y)) {
            u.x = nextX;
          } else if (isPointOnIsland(this.map, u.x, nextY)) {
            u.y = nextY;
          } else if (!isPointOnIsland(this.map, u.x, u.y)) {
            let targetLand = this.map.islandCenter;
            let bestD = Infinity;
            for (const hp of this.map.hqPositions) {
              const hd = distance(u.x, u.y, hp.x, hp.y);
              if (hd < bestD) {
                bestD = hd;
                targetLand = hp;
              }
            }
            const cx = targetLand.x - u.x;
            const cy = targetLand.y - u.y;
            const cl = Math.hypot(cx, cy) || 1;
            u.x += (cx / cl) * spd * 0.45 * dt;
            u.y += (cy / cl) * spd * 0.45 * dt;
          }
        }

        u.vx = dirX * spd;
        u.vy = dirY * spd;
        if (!firedOpportunistic) {
          u.angle = Math.atan2(dirY, dirX);
        }
        u.walkPhase += spd * dt * 0.16;
      };

      // Movement execution
      if (moveGoal) {
        const dx = moveGoal.x - u.x;
        const dy = moveGoal.y - u.y;
        const distSq = dx * dx + dy * dy;
        const lastWp =
          u.navPath && u.navPath.length === 1 ? u.navPath[0] : null;
        const arrivedAtResolvedGoal =
          domain !== null &&
          (u.order === 'move' || u.order === 'attack_move') &&
          lastWp !== null &&
          distance(u.x, u.y, lastWp.x, lastWp.y) <= Math.max(stopDistance, 10) &&
          distance(lastWp.x, lastWp.y, moveGoal.x, moveGoal.y) > stopDistance;

        if (distSq <= stopDistance * stopDistance || arrivedAtResolvedGoal) {
          let advancedQueue = false;
          if (u.order === 'move') {
            advancedQueue = this.finishUnitOrder(u);
          } else if (
            u.order === 'attack_move' &&
            u.targetPos &&
            distance(moveGoal.x, moveGoal.y, u.targetPos.x, u.targetPos.y) < 4
          ) {
            if (u.targetEntityId) {
              const targetHq = this.hqs.find(
                (h) =>
                  h.id === u.targetEntityId && !h.destroyed && this.isHostile(u.faction, h.faction)
              );
              if (targetHq) {
                u.order = 'attack_hq';
                u.targetPos = { x: targetHq.x, y: targetHq.y };
                u.navPath = undefined;
              } else {
                advancedQueue = this.finishUnitOrder(u);
              }
            } else {
              advancedQueue = this.finishUnitOrder(u);
            }
          }
          if (!advancedQueue) {
            u.vx = 0;
            u.vy = 0;
          }
        } else {
          steerGroundOrAir(moveGoal, spec.speed * speedMult, false);
        }
      } else {
        // Stationary / firing-in-place unit collision separation + formation anchor recovery
        u.vx = 0;
        u.vy = 0;
        const isAir = domain === null;
        let bumpedByTraffic = false;

        for (const other of this.units) {
          if (other === u || other.hp <= 0 || other.boardedInId) continue;
          if ((UNIT_SPECS[other.specId].category === 'air') !== isAir) continue;
          const ox = u.x - other.x;
          const oy = u.y - other.y;
          const minSep = spec.radius + UNIT_SPECS[other.specId].radius + 2;
          const uDistSq = ox * ox + oy * oy;
          if (uDistSq < minSep * minSep && uDistSq > 0.0001) {
            const od = Math.sqrt(uDistSq);
            const otherSpeedSq = other.vx * other.vx + other.vy * other.vy;
            const otherMoving = otherSpeedSq > 16;
            let pushDirX = ox / od;
            let pushDirY = oy / od;
            if (otherMoving) {
              bumpedByTraffic = true;
              const oSpd = Math.sqrt(otherSpeedSq);
              const mvx = other.vx / oSpd;
              const mvy = other.vy / oSpd;
              const cross = mvx * oy - mvy * ox;
              const sideSign = cross >= 0 ? 1 : -1;
              const aheadDot = pushDirX * mvx + pushDirY * mvy;
              if (aheadDot > 0.45) {
                pushDirX = pushDirX * 0.45 + -mvy * sideSign * 0.85;
                pushDirY = pushDirY * 0.45 + mvx * sideSign * 0.85;
                const pLen = Math.hypot(pushDirX, pushDirY) || 1;
                pushDirX /= pLen;
                pushDirY /= pLen;
              }
            }
            const pushX = pushDirX * (minSep - od) * 0.35;
            const pushY = pushDirY * (minSep - od) * 0.35;
            if (isAir || isPointOnIsland(this.map, u.x + pushX, u.y + pushY)) {
              u.x += pushX;
              u.y += pushY;
            }
          }
        }

        if (u.order === 'idle' && u.anchorPos) {
          if (bumpedByTraffic) {
            u.anchorHoldDelay = 0.25;
            u.anchorStuckTime = 0;
          } else if ((u.anchorHoldDelay ?? 0) > 0) {
            u.anchorHoldDelay = Math.max(0, (u.anchorHoldDelay ?? 0) - dt);
          } else {
            const adx = u.anchorPos.x - u.x;
            const ady = u.anchorPos.y - u.y;
            const anchorDist = Math.hypot(adx, ady);

            if (anchorDist <= 2.2) {
              u.anchorStuckTime = 0;
              u.anchorTotalWait = 0;
              u.navPath = undefined;
              u.navGoalPos = null;
              if (
                !firedOpportunistic &&
                u.anchorAngle !== null &&
                u.anchorAngle !== undefined
              ) {
                let diff = u.anchorAngle - u.angle;
                while (diff > Math.PI) diff -= Math.PI * 2;
                while (diff < -Math.PI) diff += Math.PI * 2;
                if (Math.abs(diff) < 0.08) u.angle = u.anchorAngle;
                else u.angle += diff * Math.min(1, dt * 8);
              }
            } else {
              // Lock nearby if anchor is now blocked by new structure/obstacle/water or held by another stationary unit
              let anchorBlockedByTerrain = false;
              if (domain !== null && !navGrid.isWorldWalkable(u.anchorPos.x, u.anchorPos.y, domain)) {
                anchorBlockedByTerrain =
                  !isPointOnIsland(this.map, u.anchorPos.x, u.anchorPos.y) ||
                  this.map.obstacles.some(
                    (obs) =>
                      (obs.type === 'boulder' ||
                        (spec.category === 'vehicle' &&
                          (obs.type === 'tree' || obs.type === 'rock'))) &&
                      distance(u.anchorPos!.x, u.anchorPos!.y, obs.x, obs.y) <=
                        obs.radius + spec.radius
                  ) ||
                  this.buildings.some((b) => {
                    if (b.hp <= 0) return false;
                    const bSpec = BUILDING_SPECS[b.type];
                    const blocksMe =
                      (spec.category === 'vehicle' && bSpec.blocksVehicles) ||
                      (spec.category === 'infantry' && bSpec.blocksInfantry);
                    return (
                      blocksMe &&
                      distance(u.anchorPos!.x, u.anchorPos!.y, b.x, b.y) <= b.radius + spec.radius
                    );
                  }) ||
                  this.hqs.some(
                    (hq) =>
                      !hq.destroyed &&
                      distance(u.anchorPos!.x, u.anchorPos!.y, hq.x, hq.y) <=
                        hq.radius + spec.radius
                  );
              }

              let holdForStationary = false;
              let stuckCredit = 0;
              const segLenSq = adx * adx + ady * ady;

              for (const other of this.units) {
                if (other === u || other.hp <= 0 || other.boardedInId) continue;
                if ((UNIT_SPECS[other.specId].category === 'air') !== isAir) continue;
                const otherIdleLike =
                  other.vx * other.vx + other.vy * other.vy < 16 &&
                  other.order !== 'move' &&
                  other.order !== 'attack_move';
                if (!otherIdleLike) continue;
                const occSep = spec.radius + UNIT_SPECS[other.specId].radius + 2;
                const dOtherAnchor = distance(other.x, other.y, u.anchorPos.x, u.anchorPos.y);
                const dOtherMe = distance(u.x, u.y, other.x, other.y);

                if (dOtherAnchor < occSep * 0.92) {
                  // Someone stationary sits directly on our anchor spot
                  stuckCredit = Math.max(stuckCredit, dOtherMe <= occSep + 2.5 ? dt : dt * 0.6);
                  if (dOtherMe <= occSep + 2.5) {
                    holdForStationary = true;
                    break;
                  }
                }

                // Check whether a stationary unit physically blocks the segment [u -> anchorPos]
                const tProj = Math.max(
                  0,
                  Math.min(
                    1,
                    ((other.x - u.x) * adx + (other.y - u.y) * ady) / (segLenSq || 1)
                  )
                );
                if (tProj > 0.05) {
                  const projX = u.x + adx * tProj;
                  const projY = u.y + ady * tProj;
                  const perpDist = Math.hypot(other.x - projX, other.y - projY);
                  if (perpDist < occSep * 0.85 && dOtherMe <= occSep + 3) {
                    holdForStationary = true;
                    stuckCredit = dt;
                    break;
                  }
                }
              }

              if (stuckCredit > 0) {
                u.anchorStuckTime = (u.anchorStuckTime ?? 0) + stuckCredit;
                u.anchorTotalWait = (u.anchorTotalWait ?? 0) + dt;
              } else {
                u.anchorStuckTime = Math.max(0, (u.anchorStuckTime ?? 0) - dt * 0.5);
                if (holdForStationary) {
                  u.anchorTotalWait = (u.anchorTotalWait ?? 0) + dt;
                } else {
                  u.anchorTotalWait = Math.max(0, (u.anchorTotalWait ?? 0) - dt * 0.5);
                }
              }

              if (
                anchorBlockedByTerrain ||
                (u.anchorStuckTime ?? 0) >= 0.45 ||
                (u.anchorTotalWait ?? 0) >= 3.0
              ) {
                u.anchorPos = { x: u.x, y: u.y };
                u.anchorAngle = u.angle;
                u.anchorStuckTime = 0;
                u.anchorTotalWait = 0;
                u.navPath = undefined;
                u.navGoalPos = null;
              } else if (!holdForStationary) {
                const maxStepSpd = anchorDist / Math.max(dt, 0.001);
                const returnSpd = Math.min(
                  spec.speed * speedMult * Math.min(1, 0.45 + anchorDist / 18),
                  maxStepSpd
                );
                steerGroundOrAir(u.anchorPos, returnSpd, false);
              }
            }
          }
        }
      }

      if (domain !== null) {
        for (const obs of this.map.obstacles) {
          const isBlocker =
            obs.type === 'boulder' ||
            (spec.category === 'vehicle' && (obs.type === 'tree' || obs.type === 'rock'));
          if (!isBlocker) continue;
          const ox = u.x - obs.x;
          const oy = u.y - obs.y;
          const minD = obs.radius + spec.radius;
          const oDistSq = ox * ox + oy * oy;
          if (oDistSq < minD * minD && oDistSq > 0.0001) {
            const od = Math.sqrt(oDistSq);
            u.x = obs.x + (ox / od) * minD;
            u.y = obs.y + (oy / od) * minD;
          }
        }
        for (const b of this.buildings) {
          if (b.hp <= 0) continue;
          if (u.order === 'garrison_building' && u.targetEntityId === b.id) continue;
          const bSpec = BUILDING_SPECS[b.type];
          const blocksMe =
            (spec.category === 'vehicle' && bSpec.blocksVehicles) ||
            (spec.category === 'infantry' && bSpec.blocksInfantry);
          if (!blocksMe) continue;
          const ox = u.x - b.x;
          const oy = u.y - b.y;
          const minD = b.radius + spec.radius;
          const bDistSq = ox * ox + oy * oy;
          if (bDistSq < minD * minD && bDistSq > 0.0001) {
            const od = Math.sqrt(bDistSq);
            u.x = b.x + (ox / od) * minD;
            u.y = b.y + (oy / od) * minD;
          }
        }
        for (const hq of this.hqs) {
          if (hq.destroyed) continue;
          const ox = u.x - hq.x;
          const oy = u.y - hq.y;
          const minD = hq.radius + spec.radius;
          const hDistSq = ox * ox + oy * oy;
          if (hDistSq < minD * minD && hDistSq > 0.0001) {
            const od = Math.sqrt(hDistSq);
            u.x = hq.x + (ox / od) * minD;
            u.y = hq.y + (oy / od) * minD;
          }
        }
      }
    }

    // Post-step live sync so moving entity-target orders reflect exact end-of-tick positions
    for (const u of this.units) {
      if (u.hp <= 0 || u.boardedInId || !u.targetEntityId) continue;
      if (u.order === 'attack_unit' || u.order === 'board_unit' || u.order === 'repair_unit') {
        const target = unitById.get(u.targetEntityId);
        if (target && target.hp > 0 && !target.boardedInId) {
          u.targetPos = { x: target.x, y: target.y };
        }
      }
    }
  }

  private resolveUnitThreatTarget(
    u: Unit,
    unitById: Map<string, Unit>,
    bldById: Map<string, Building>
  ): ResolvedThreatTarget | null {
    if (!u.alertEntityId) return null;
    const enemyUnit = unitById.get(u.alertEntityId);
    if (enemyUnit && enemyUnit.hp > 0 && !enemyUnit.boardedInId && this.isHostile(u.faction, enemyUnit.faction)) {
      const eSpec = UNIT_SPECS[enemyUnit.specId];
      return {
        entityId: enemyUnit.id,
        x: enemyUnit.x,
        y: enemyUnit.y,
        armorClass: eSpec.armorClass,
        radius: eSpec.radius,
      };
    }
    const enemyBld = bldById.get(u.alertEntityId);
    if (enemyBld && enemyBld.hp > 0 && !enemyBld.isRuin && this.isHostile(u.faction, enemyBld.faction)) {
      return {
        entityId: enemyBld.id,
        x: enemyBld.x,
        y: enemyBld.y,
        armorClass: BUILDING_SPECS[enemyBld.type].armorClass,
        radius: enemyBld.radius,
      };
    }
    const enemyHq = this.hqs.find(
      (h) => h.id === u.alertEntityId && !h.destroyed && this.isHostile(u.faction, h.faction)
    );
    if (enemyHq) {
      return {
        entityId: enemyHq.id,
        x: enemyHq.x,
        y: enemyHq.y,
        armorClass: 'heavy',
        radius: enemyHq.radius,
      };
    }
    u.alertEntityId = null;
    u.alertPos = null;
    u.alertTimer = 0;
    u.alertSourceKind = undefined;
    return null;
  }

  private findNearestEnemyHq(x: number, y: number, myFaction: FactionId): Headquarter | null {
    let best: Headquarter | null = null;
    let bestDist = Infinity;
    for (const h of this.hqs) {
      if (!this.isHostile(myFaction, h.faction) || h.destroyed) continue;
      const d = distance(x, y, h.x, h.y);
      if (d < bestDist) {
        bestDist = d;
        best = h;
      }
    }
    return best;
  }

  private tryGarrisonFire(u: Unit, bld: Building) {
    if (u.reloadTimer > 0) return;
    const spec = UNIT_SPECS[u.specId];
    const bSpec = BUILDING_SPECS[bld.type];
    const range = spec.range * (1 + bSpec.rangeBonus);
    const target = this.findNearestEnemyUnit(
      bld.x,
      bld.y,
      u.faction,
      range,
      spec.targetDomain,
      spec.arcing
    );
    if (target) {
      this.fireAtUnit(u, target);
      return;
    }
    if (spec.targetDomain !== 'air') {
      const enemyBld = this.buildings.find(
        (b) =>
          !b.isRuin &&
          this.isHostile(u.faction, b.faction) &&
          b.hp > 0 &&
          distance(bld.x, bld.y, b.x, b.y) <= range
      );
      if (enemyBld) this.fireAtBuilding(u, enemyBld);
    }
  }

  private findBestEnemyUnit(
    attacker: Unit,
    maxRange: number,
    ignoreObstacles: boolean
  ): Unit | null {
    const aSpec = UNIT_SPECS[attacker.specId];
    const maxRangeSq = maxRange * maxRange;
    const candidates: Unit[] = [];
    for (const other of this.units) {
      if (!this.isHostile(attacker.faction, other.faction) || other.hp <= 0 || other.boardedInId) continue;
      const oSpec = UNIT_SPECS[other.specId];
      if (!canTargetDomain(aSpec.targetDomain, oSpec.armorClass)) continue;
      const dx = attacker.x - other.x;
      const dy = attacker.y - other.y;
      if (dx * dx + dy * dy <= maxRangeSq) {
        if (!ignoreObstacles && isLineBlockedByObstacle(attacker.x, attacker.y, other.x, other.y, this.map.obstacles, false)) {
          continue;
        }
        candidates.push(other);
      }
    }
    if (candidates.length === 0) return null;
    if (candidates.length === 1) return candidates[0];
    return pickBestCounterTarget(attacker, candidates);
  }

  private findNearestEnemyUnit(
    x: number,
    y: number,
    myFaction: FactionId,
    maxRange: number,
    domain: 'ground' | 'air' | 'both',
    ignoreObstacles: boolean
  ): Unit | null {
    let best: Unit | null = null;
    let bestDistSq = maxRange * maxRange;
    for (const other of this.units) {
      if (!this.isHostile(myFaction, other.faction) || other.hp <= 0 || other.boardedInId) continue;
      const oSpec = UNIT_SPECS[other.specId];
      if (!canTargetDomain(domain, oSpec.armorClass)) continue;
      const dx = x - other.x;
      const dy = y - other.y;
      const dSq = dx * dx + dy * dy;
      if (dSq <= bestDistSq) {
        if (!ignoreObstacles && isLineBlockedByObstacle(x, y, other.x, other.y, this.map.obstacles, false)) {
          continue;
        }
        best = other;
        bestDistSq = dSq;
      }
    }
    return best;
  }

  private projectileColor(type: string): string {
    switch (type) {
      case 'aa':
        return '#06B6D4';
      case 'ap':
        return '#EF4444';
      case 'explosive':
        return '#F97316';
      case 'thermal':
        return '#F59E0B';
      default:
        return '#64748B';
    }
  }

  private fireAtUnit(attacker: Unit, target: Unit) {
    if (attacker.reloadTimer > 0) return;
    const spec = UNIT_SPECS[attacker.specId];
    if (!canTargetDomain(spec.targetDomain, UNIT_SPECS[target.specId].armorClass)) return;

    attacker.reloadTimer = spec.reloadTime;
    attacker.angle = Math.atan2(target.y - attacker.y, target.x - attacker.x);

    this.fireProjectile(
      attacker.id,
      attacker.faction,
      attacker.x + Math.cos(attacker.angle) * spec.radius,
      attacker.y + Math.sin(attacker.angle) * spec.radius,
      target.x,
      target.y,
      target.id,
      spec.damage,
      spec.damageType,
      spec.targetDomain,
      spec.splashRadius,
      spec.arcing,
      !!spec.ignoresCover,
      this.projectileColor(spec.damageType),
      spec.projectileSpeed
    );

    const soundKind =
      spec.damageType === 'aa'
        ? 'aa'
        : spec.damageType === 'thermal'
          ? 'flame'
          : spec.damage >= 35
            ? 'cannon'
            : 'light';
    if (!this.silentCombat) soundEngine.playShot(soundKind);
  }

  private fireAtBuilding(attacker: Unit, bld: Building) {
    if (attacker.reloadTimer > 0) return;
    const spec = UNIT_SPECS[attacker.specId];
    if (spec.targetDomain === 'air') return;
    attacker.reloadTimer = spec.reloadTime;
    attacker.angle = Math.atan2(bld.y - attacker.y, bld.x - attacker.x);

    this.fireProjectile(
      attacker.id,
      attacker.faction,
      attacker.x,
      attacker.y,
      bld.x,
      bld.y,
      bld.id,
      spec.damage,
      spec.damageType,
      'ground',
      spec.splashRadius,
      spec.arcing,
      !!spec.ignoresCover,
      this.projectileColor(spec.damageType),
      spec.projectileSpeed
    );
    if (!this.silentCombat) soundEngine.playShot(spec.damage >= 35 ? 'cannon' : 'light');
  }

  private fireAtHq(attacker: Unit, hq: Headquarter) {
    if (attacker.reloadTimer > 0) return;
    const spec = UNIT_SPECS[attacker.specId];
    if (spec.targetDomain === 'air') return;
    attacker.reloadTimer = spec.reloadTime;
    attacker.angle = Math.atan2(hq.y - attacker.y, hq.x - attacker.x);

    this.fireProjectile(
      attacker.id,
      attacker.faction,
      attacker.x,
      attacker.y,
      hq.x,
      hq.y,
      hq.id,
      spec.damage,
      spec.damageType,
      'ground',
      spec.splashRadius,
      spec.arcing,
      !!spec.ignoresCover,
      this.projectileColor(spec.damageType),
      spec.projectileSpeed
    );
    if (!this.silentCombat) soundEngine.playShot(spec.damage >= 35 ? 'cannon' : 'light');
  }

  private fireProjectile(
    sourceUnitId: string,
    faction: FactionId,
    startX: number,
    startY: number,
    targetX: number,
    targetY: number,
    targetEntityId: string | null,
    damage: number,
    damageType: Projectile['damageType'],
    targetDomain: Projectile['targetDomain'],
    splashRadius: number,
    arcing: boolean,
    ignoresCover: boolean,
    color: string,
    speed: number
  ) {
    const dist = Math.max(20, distance(startX, startY, targetX, targetY));
    const duration = Math.max(0.06, dist / speed);

    this.spawnBurst(startX, startY, color, 2, damageType === 'thermal' ? 'flame' : 'spark');

    this.projectiles.push({
      id: `p_${this.nextId++}`,
      faction,
      sourceUnitId,
      x: startX,
      y: startY,
      startX,
      startY,
      targetX,
      targetY,
      targetEntityId,
      progress: 0,
      duration,
      damage,
      damageType,
      targetDomain,
      splashRadius,
      arcing,
      ignoresCover,
      color,
      trail: [{ x: startX, y: startY }],
    });
  }

  private updateProjectiles(dt: number) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];

      if (p.targetEntityId && !p.arcing) {
        const u = this.units.find((item) => item.id === p.targetEntityId && item.hp > 0);
        if (u) {
          p.targetX = u.x;
          p.targetY = u.y;
        }
      }

      p.progress += dt / p.duration;
      const t = Math.min(1, p.progress);
      const nx = p.startX + (p.targetX - p.startX) * t;
      const arcOffset = p.arcing ? Math.sin(t * Math.PI) * 34 : 0;
      const ny = p.startY + (p.targetY - p.startY) * t - arcOffset;

      p.x = nx;
      p.y = ny;
      p.trail.push({ x: nx, y: ny });
      if (p.trail.length > 5) p.trail.shift();

      if (!p.arcing) {
        let hitBoulder = false;
        for (const obs of this.map.obstacles) {
          if (obs.type === 'boulder' && distance(p.x, p.y, obs.x, obs.y) <= obs.radius * 0.85) {
            hitBoulder = true;
            break;
          }
        }
        if (hitBoulder) {
          this.spawnBurst(p.x, p.y, '#94A3B8', 4, 'spark');
          this.projectiles.splice(i, 1);
          continue;
        }
      }

      if (p.progress >= 1) {
        this.resolveProjectileImpact(p);
        this.projectiles.splice(i, 1);
      }
    }
  }

  private recordHostility(victimFaction: FactionId, attackerFaction: FactionId, dmg: number) {
    if (!this.isHostile(victimFaction, attackerFaction)) return;
    if (!this.hostility[victimFaction]) this.hostility[victimFaction] = {};
    this.hostility[victimFaction][attackerFaction] = Math.min(
      600,
      (this.hostility[victimFaction][attackerFaction] ?? 0) + dmg
    );
  }

  private resolveProjectileImpact(p: Projectile) {
    const attacker = this.units.find((u) => u.id === p.sourceUnitId);
    const attackerOnPlateau = attacker?.onPlateau ?? false;

    const applyToUnit = (target: Unit, falloff = 1) => {
      if (!this.isHostile(p.faction, target.faction)) return;
      const tSpec = UNIT_SPECS[target.specId];
      if (!canTargetDomain(p.targetDomain, tSpec.armorClass)) return;
      const { coverBonus } = getBuildingCoverForUnit(target, this.buildings);
      const dmg = calculateDamage(p.damage * falloff, p.damageType, tSpec.armorClass, {
        inCover: target.inCover,
        coverBonus,
        ignoresCover: p.ignoresCover,
        attackerOnPlateau,
        targetOnPlateau: target.onPlateau,
        nearDepot: target.repairedByDepot,
      });
      const dealt = Math.min(Math.max(0, target.hp), dmg);
      if (dealt > 0 && target.hp > 0 && !target.boardedInId) {
        const alertId =
          attacker && attacker.hp > 0
            ? attacker.boardedInId ?? attacker.id
            : p.sourceUnitId;
        const alertPt =
          attacker && attacker.hp > 0
            ? { x: attacker.x, y: attacker.y }
            : { x: p.startX, y: p.startY };
        propagateThreatAlert(target, this.units, alertId, alertPt, 'damage', 5.0);
      }
      target.hp -= dmg;
      target.hitFlash = 0.08;
      this.recordDamageDealt(p.faction, dealt);
      this.recordHostility(target.faction, p.faction, dmg);
      if (target.hp <= 0 && !target.isDying) {
        this.handleUnitDeath(target, p.faction);
      }
    };

    if (p.splashRadius > 0) {
      for (const u of this.units) {
        if (!this.isHostile(p.faction, u.faction) || u.hp <= 0 || u.boardedInId) continue;
        const d = distance(p.targetX, p.targetY, u.x, u.y);
        if (d <= p.splashRadius) {
          const falloff = 1 - (d / p.splashRadius) * 0.45;
          applyToUnit(u, falloff);
        }
      }
      for (const b of this.buildings) {
        if ((!b.isRuin && !this.isHostile(p.faction, b.faction)) || b.hp <= 0) continue;
        const d = distance(p.targetX, p.targetY, b.x, b.y) - b.radius;
        if (d <= p.splashRadius) {
          const bSpec = BUILDING_SPECS[b.type];
          const dmg = calculateDamage(p.damage * 0.9, p.damageType, bSpec.armorClass, {
            ignoresCover: p.ignoresCover,
          });
          const dealt = Math.min(Math.max(0, b.hp), dmg);
          b.hp -= dmg;
          b.hitFlash = 0.08;
          this.recordDamageDealt(p.faction, dealt);
          if (!b.isRuin) this.recordHostility(b.faction, p.faction, dmg);
          if (b.hp <= 0) this.handleBuildingDestroyed(b);
        }
      }
      for (const hq of this.hqs) {
        if (
          this.isHostile(p.faction, hq.faction) &&
          !hq.destroyed &&
          distance(p.targetX, p.targetY, hq.x, hq.y) - hq.radius <= p.splashRadius
        ) {
          const dmg = calculateDamage(p.damage * 0.9, p.damageType, 'heavy', { ignoresCover: true });
          const dealt = Math.min(Math.max(0, hq.hp), dmg);
          this.recordDamageDealt(p.faction, dealt);
          this.recordHostility(hq.faction, p.faction, dmg * 1.6);
          this.damageHq(hq, dmg);
        }
      }

      this.spawnBurst(p.targetX, p.targetY, p.color, p.splashRadius > 30 ? 16 : 9, 'spark');
      this.spawnRing(p.targetX, p.targetY, p.color, p.splashRadius);
      if (p.splashRadius >= 24) {
        this.addScorchMark(p.targetX, p.targetY, p.splashRadius * 0.55);
        if (!this.silentCombat) soundEngine.playExplosion(p.splashRadius >= 45);
      }
    } else if (p.targetEntityId) {
      const targetUnit = this.units.find(
        (u) => u.id === p.targetEntityId && u.hp > 0 && this.isHostile(p.faction, u.faction)
      );
      if (targetUnit) {
        applyToUnit(targetUnit, 1);
        this.spawnBurst(p.targetX, p.targetY, p.color, 4, 'spark');
        return;
      }
      const targetBld = this.buildings.find(
        (b) =>
          b.id === p.targetEntityId &&
          b.hp > 0 &&
          (b.isRuin || this.isHostile(p.faction, b.faction))
      );
      if (targetBld) {
        const dmg = calculateDamage(
          p.damage,
          p.damageType,
          BUILDING_SPECS[targetBld.type].armorClass,
          { ignoresCover: p.ignoresCover }
        );
        const dealt = Math.min(Math.max(0, targetBld.hp), dmg);
        targetBld.hp -= dmg;
        targetBld.hitFlash = 0.08;
        this.recordDamageDealt(p.faction, dealt);
        if (!targetBld.isRuin) this.recordHostility(targetBld.faction, p.faction, dmg);
        if (targetBld.hp <= 0) this.handleBuildingDestroyed(targetBld);
        this.spawnBurst(p.targetX, p.targetY, p.color, 5, 'spark');
        return;
      }
      const targetHq = this.hqs.find(
        (h) =>
          h.id === p.targetEntityId && this.isHostile(p.faction, h.faction) && !h.destroyed
      );
      if (targetHq) {
        const dmg = calculateDamage(p.damage, p.damageType, 'heavy', { ignoresCover: true });
        const dealt = Math.min(Math.max(0, targetHq.hp), dmg);
        this.recordDamageDealt(p.faction, dealt);
        this.recordHostility(targetHq.faction, p.faction, dmg * 1.6);
        this.damageHq(targetHq, dmg);
        this.spawnBurst(p.targetX, p.targetY, p.color, 6, 'spark');
      }
    }
  }

  private handleUnitDeath(u: Unit, killerFaction?: FactionId) {
    u.hp = 0;
    u.isDying = true;
    u.deathTimer = 0.28;
    const spec = UNIT_SPECS[u.specId];

    for (const pid of u.passengers) {
      const p = this.units.find((item) => item.id === pid);
      if (p && p.hp > 0) {
        p.hp = 0;
        p.isDying = true;
        p.deathTimer = 0.2;
        this.factionLosses[p.faction] = (this.factionLosses[p.faction] ?? 0) + 1;
        if (killerFaction) {
          this.factionKills[killerFaction] = (this.factionKills[killerFaction] ?? 0) + 1;
        }
        if (p.faction === 'player') this.stats.playerUnitsLost++;
        else if (killerFaction === 'player') this.stats.enemyUnitsDestroyed++;
      }
    }
    u.passengers = [];

    this.factionLosses[u.faction] = (this.factionLosses[u.faction] ?? 0) + 1;
    if (killerFaction) {
      this.factionKills[killerFaction] = (this.factionKills[killerFaction] ?? 0) + 1;
    }
    if (u.faction === 'player') this.stats.playerUnitsLost++;
    else if (killerFaction === 'player') this.stats.enemyUnitsDestroyed++;

    const heavy = spec.category !== 'infantry';
    this.spawnBurst(u.x, u.y, heavy ? '#F97316' : '#EF4444', heavy ? 16 : 7, 'spark');
    if (heavy) {
      this.spawnBurst(u.x, u.y, '#374151', 6, 'smoke');
      this.spawnRing(u.x, u.y, '#F59E0B', spec.radius * 2.2);
      this.addScorchMark(u.x, u.y, spec.radius * 1.1);
      this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.22);
      if (!this.silentCombat) soundEngine.playExplosion(false);
    }
  }

  private handleBuildingDestroyed(b: Building) {
    b.hp = 0;
    for (const pid of b.garrisonIds) {
      const p = this.units.find((u) => u.id === pid);
      if (p && p.hp > 0) {
        p.boardedInId = null;
        p.hp = Math.max(1, p.hp * 0.55);
        p.x = b.x + (Math.random() - 0.5) * 24;
        p.y = b.y + (Math.random() - 0.5) * 24;
      }
    }
    b.garrisonIds = [];
    this.spawnBurst(b.x, b.y, '#F97316', 18, 'spark');
    this.spawnBurst(b.x, b.y, '#1F2937', 8, 'smoke');
    this.spawnRing(b.x, b.y, '#EF4444', b.radius * 2.1);
    this.addScorchMark(b.x, b.y, b.radius * 1.1);
    this.shakeTrauma = Math.min(1, this.shakeTrauma + 0.28);
    if (!this.silentCombat) soundEngine.playExplosion(true);
  }

  private checkTeamMatchResolution(): boolean {
    if (this.battleMode !== 'team' || this.isBackgroundDemo) return false;
    const aliveTeams = getAliveTeams(this.hqs, this.units, 'team', this.getActiveTeamMap());
    if (aliveTeams.length <= 1) {
      const winningTeam = aliveTeams[0] ?? null;
      this.stats.battleMode = 'team';
      this.stats.playerTeam = this.playerTeam;
      this.stats.winningTeam = winningTeam;
      this.stats.matchOngoing = false;
      this.spectatingAfterDefeat = false;
      if (winningTeam === this.playerTeam) {
        this.stats.winner = 'player';
      } else {
        const survivingBot = this.hqs.find(
          (h) =>
            h.faction !== 'player' &&
            this.getFactionTeam(h.faction) === winningTeam &&
            !h.destroyed
        );
        this.stats.winner = survivingBot ? survivingBot.faction : 'bot_0';
      }
      this.gameOverDelay = 0.75;
      this.emitHud();
      return true;
    }
    return false;
  }

  private damageHq(hq: Headquarter, dmg: number) {
    if (hq.destroyed) return;
    hq.hp = Math.max(0, hq.hp - dmg);
    hq.hitFlash = 0.1;

    if (!this.isBackgroundDemo && hq.faction === 'player' && dmg > 0 && hq.hp > 0) {
      const wasUnderAttack = this.playerHqUnderAttackTimer > 0;
      this.playerHqUnderAttackTimer = 1.25;
      const offscreen = !this.isEntityVisibleInViewport(hq.x, hq.y, hq.radius);
      let emittedUrgent = false;
      if (offscreen) {
        if (this.stats.elapsedSec - this.lastPlayerHqAlertTriggerAt >= 1.6) {
          this.lastPlayerHqAlertTriggerAt = this.stats.elapsedSec;
          this.playerHqOffscreenAlertSeq++;
          if (!this.silentCombat) soundEngine.playHqAlert();
          emittedUrgent = true;
        }
        if (this.stats.elapsedSec - this.lastPlayerHqAlertNoticeAt >= 10) {
          this.lastPlayerHqAlertNoticeAt = this.stats.elapsedSec;
          this.showNotice('Внимание: Ваш штаб под атакой!', 'critical', 4.0, {
            senderName: 'Тревога базы',
            senderFaction: 'player',
            senderTeam: this.isTeamBattle() ? this.playerTeam : undefined,
            accentColor: '#EF4444',
            logToChat: true,
            chatCategory: 'alert',
          });
          emittedUrgent = true;
        }
      }
      if (emittedUrgent || !wasUnderAttack) {
        this.emitHud();
      }
    }

    if (hq.hp <= 0) {
      if (hq.faction === 'player') {
        this.playerHqUnderAttackTimer = 0;
      }
      hq.destroyed = true;
      this.factionEliminatedAt[hq.faction] ??= this.stats.elapsedSec;
      const res = destroyFactionOnHqFall(hq.faction, this.units, this.buildings);
      for (const uid of res.killedUnitIds) {
        const dead = this.units.find((u) => u.id === uid);
        if (dead) {
          this.spawnBurst(dead.x, dead.y, '#EF4444', 9, 'spark');
          this.spawnRing(dead.x, dead.y, hq.color, UNIT_SPECS[dead.specId].radius * 1.9);
          this.addScorchMark(dead.x, dead.y, UNIT_SPECS[dead.specId].radius * 0.9);
        }
      }
      for (const bid of res.ruinedBuildingIds) {
        const ruin = this.buildings.find((b) => b.id === bid);
        if (ruin) {
          this.spawnBurst(ruin.x, ruin.y, '#9CA3AF', 7, 'smoke');
          this.spawnRing(ruin.x, ruin.y, '#71717A', ruin.radius * 1.6);
        }
      }
      if (hq.faction === 'player') {
        this.buildMode = null;
        this.productionQueue = [];
        this.selectedUnitIds.clear();
      }
      this.spawnBurst(hq.x, hq.y, '#F97316', 44, 'spark');
      this.spawnBurst(hq.x, hq.y, '#FACC15', 22, 'flame');
      this.spawnBurst(hq.x, hq.y, '#111827', 18, 'smoke');
      this.spawnRing(hq.x, hq.y, hq.color, 180);
      this.addScorchMark(hq.x, hq.y, 75);
      if (!this.isBackgroundDemo) {
        this.hitstopTimer = 0.065;
      }
      this.shakeTrauma = 1.0;
      if (!this.silentCombat) soundEngine.playExplosion(true);

      if (this.isBackgroundDemo) {
        const aliveHqs = this.hqs.filter((h) => !h.destroyed);
        if (aliveHqs.length <= 1) {
          this.stats.winner = aliveHqs[0]?.faction ?? 'bot_0';
          this.gameOverDelay = 0.85;
        }
        return;
      }

      if (this.battleMode === 'team') {
        const resolved = this.checkTeamMatchResolution();
        if (!resolved) {
          const remTeams = getAliveTeams(
            this.hqs,
            this.units,
            'team',
            this.getActiveTeamMap()
          ).length;
          if (hq.faction === 'player') {
            this.stats.matchOngoing = true;
            this.stats.battleMode = 'team';
            this.stats.playerTeam = this.playerTeam;
            this.stats.winner = null;
            this.stats.winningTeam = null;
            this.gameOverDelay = 0.75;
            this.showNotice('Ваш штаб разрушен! Союзники продолжают бой!');
          } else {
            this.showNotice(
              `${hq.name} (К${hq.team ?? 2}) разрушен! В бою команд: ${remTeams}`
            );
          }
        }
        this.emitHud();
        return;
      }

      if (this.battleMode === 'observer') {
        if (this.observerFormat === 'team') {
          const aliveTeams = getAliveTeams(this.hqs, this.units, 'team', this.getActiveTeamMap());
          if (aliveTeams.length <= 1) {
            const winningTeam = aliveTeams[0] ?? null;
            this.stats.matchOngoing = false;
            this.spectatingAfterDefeat = false;
            this.stats.battleMode = 'observer';
            this.stats.observerFormat = 'team';
            this.stats.winningTeam = winningTeam;
            const survivingBot = this.hqs.find(
              (h) => this.getFactionTeam(h.faction) === winningTeam && !h.destroyed
            );
            this.stats.winner = survivingBot?.faction ?? null;
            this.gameOverDelay = 0.85;
          } else {
            this.showNotice(
              `${hq.name} (К${hq.team ?? 2}) разрушен! В бою команд: ${aliveTeams.length}`
            );
          }
          this.emitHud();
          return;
        }
        const remainingBots = this.hqs.filter((h) => !h.destroyed);
        if (remainingBots.length <= 1) {
          this.stats.matchOngoing = false;
          this.spectatingAfterDefeat = false;
          this.stats.battleMode = 'observer';
          this.stats.observerFormat = 'ffa';
          this.stats.winningTeam = null;
          this.stats.winner = remainingBots[0]?.faction ?? null;
          this.gameOverDelay = 0.85;
        } else {
          this.showNotice(`${hq.name} уничтожен! Осталось участников: ${remainingBots.length}`);
        }
        this.emitHud();
        return;
      }

      if (hq.faction === 'player') {
        const remainingBots = this.hqs.filter((h) => h.faction !== 'player' && !h.destroyed);
        if (remainingBots.length >= 2) {
          this.stats.matchOngoing = true;
          this.stats.winner = null;
          this.stats.winningTeam = null;
          this.gameOverDelay = 0.75;
          this.showNotice('Ваш штаб разрушен!');
        } else {
          this.stats.matchOngoing = false;
          this.stats.winner = remainingBots[0]?.faction ?? 'bot_0';
          this.gameOverDelay = 0.75;
        }
      } else {
        const remainingHqs = this.hqs.filter((h) => !h.destroyed);
        if (remainingHqs.length <= 1) {
          this.stats.matchOngoing = false;
          this.spectatingAfterDefeat = false;
          this.stats.winner = remainingHqs[0]?.faction ?? 'player';
          this.gameOverDelay = 0.75;
        } else {
          this.showNotice(`${hq.name} уничтожен! Осталось в бою: ${remainingHqs.length}`);
        }
      }
      this.emitHud();
    }
  }

  // === POOLED PARTICLES ===

  private spawnBurst(
    x: number,
    y: number,
    color: string,
    count: number,
    kind: Particle['kind']
  ) {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
      const a = Math.random() * Math.PI * 2;
      const spd = kind === 'smoke' ? 14 + Math.random() * 28 : 45 + Math.random() * 140;
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(a) * spd;
      p.vy = Math.sin(a) * spd - (kind === 'heal' ? 28 : 0);
      p.size = kind === 'smoke' ? 7 + Math.random() * 9 : kind === 'heal' ? 4 : 2.5 + Math.random() * 3;
      p.color = color;
      p.alpha = 1;
      p.maxLife = kind === 'smoke' ? 0.7 + Math.random() * 0.45 : 0.25 + Math.random() * 0.25;
      p.life = p.maxLife;
      p.kind = kind;
    }
  }

  private spawnRing(x: number, y: number, color: string, maxRadius: number) {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % PARTICLE_POOL_SIZE;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = maxRadius;
    p.vy = 0;
    p.size = 6;
    p.color = color;
    p.alpha = 0.9;
    p.maxLife = 0.36;
    p.life = 0.36;
    p.kind = 'ring';
  }

  private addScorchMark(x: number, y: number, radius: number) {
    if (this.scorchMarks.length >= MAX_SCORCH_MARKS) {
      this.scorchMarks.shift();
    }
    this.scorchMarks.push({ x, y, radius, alpha: 0.24 });
  }

  private updateParticles(dt: number) {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      const progress = 1 - p.life / p.maxLife;
      if (p.kind === 'ring') {
        p.size = 6 + (p.vx - 6) * progress;
        p.alpha = 0.85 * (1 - progress);
      } else {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.94;
        p.vy *= 0.94;
        p.alpha = 1 - progress;
      }
    }
  }

  // === HUD SNAPSHOT ===

  public getHudSnapshot(): HudSnapshot {
    const squadCounts: Record<number, number> = {};
    for (let i = 1; i <= 9; i++) squadCounts[i] = 0;

    let playerUnitCount = 0;
    let enemyUnitCount = 0;
    const unitCountsByFaction: Partial<Record<FactionId, number>> = {};
    for (const u of this.units) {
      if (u.hp <= 0) continue;
      unitCountsByFaction[u.faction] = (unitCountsByFaction[u.faction] ?? 0) + 1;
      if (u.faction === 'player') {
        playerUnitCount++;
        if (u.squadId !== null && u.squadId >= 1 && u.squadId <= 9) {
          squadCounts[u.squadId] = (squadCounts[u.squadId] ?? 0) + 1;
        }
      } else if (this.battleMode === 'observer' || this.isHostile('player', u.faction)) {
        enemyUnitCount++;
      }
    }

    let selectedSummary: HudSnapshot['selectedSummary'] = null;
    if (this.selectedUnitIds.size === 1) {
      const id = Array.from(this.selectedUnitIds)[0];
      const u = this.units.find((item) => item.id === id && item.hp > 0);
      if (u) {
        const spec = UNIT_SPECS[u.specId];
        const ownerHq = this.getHq(u.faction);
        selectedSummary = {
          kind: 'unit',
          title: spec.name,
          subtitle:
            (this.isSpectatingMatch() || u.faction !== 'player') && ownerHq
              ? `${ownerHq.name} · ${spec.role}`
              : spec.role,
          hp: Math.round(u.hp),
          maxHp: u.maxHp,
          squadId: u.squadId,
          damage: spec.damage,
          damageTypeLabel: DAMAGE_TYPE_LABELS[spec.damageType],
          armorClassLabel: ARMOR_CLASS_LABELS[spec.armorClass],
          range: spec.range,
          speed: spec.speed,
          strengths: spec.strengths,
          weaknesses: spec.weaknesses,
          passengersCount: u.passengers.length,
          passengersCap: spec.transportCapacity,
          inCover: u.inCover,
          onPlateau: u.onPlateau,
          canUnload: u.faction === 'player' && !this.spectatingAfterDefeat && u.passengers.length > 0,
          stance:
            !this.isSpectatingMatch() && u.faction === 'player' ? getUnitStance(u) : undefined,
          isPatrolling:
            !this.isSpectatingMatch() && u.faction === 'player' ? u.order === 'patrol' : undefined,
          patrolWaypointsCount:
            !this.isSpectatingMatch() && u.faction === 'player' && u.order === 'patrol'
              ? u.patrolRoute?.length ?? 0
              : undefined,
        };
      }
    } else if (this.selectedUnitIds.size > 1) {
      const sel = this.units.filter((u) => this.selectedUnitIds.has(u.id) && u.hp > 0);
      if (sel.length > 0) {
        const totalHp = sel.reduce((s, u) => s + u.hp, 0);
        const totalMax = sel.reduce((s, u) => s + u.maxHp, 0);
        const canUnload =
          !this.spectatingAfterDefeat &&
          sel.some((u) => u.faction === 'player' && u.passengers.length > 0);
        const squadIds = new Set(sel.map((u) => u.squadId));
        const sharedSquad =
          squadIds.size === 1 ? sel[0].squadId : null;
        const playerSel =
          !this.isSpectatingMatch() ? sel.filter((u) => u.faction === 'player') : [];
        const stanceSet = new Set(playerSel.map((u) => getUnitStance(u)));
        const sharedStance: CombatStance | 'mixed' | undefined =
          playerSel.length > 0
            ? stanceSet.size === 1
              ? Array.from(stanceSet)[0]
              : 'mixed'
            : undefined;
        const anyPatrolling = playerSel.some((u) => u.order === 'patrol');
        const patrolWpCount = playerSel.find((u) => u.order === 'patrol')?.patrolRoute?.length ?? 0;

        const groupMap = new Map<UnitId, SelectedUnitGroup>();
        for (const u of sel) {
          const existing = groupMap.get(u.specId);
          if (existing) {
            existing.count += 1;
            existing.hp += u.hp;
            existing.maxHp += u.maxHp;
          } else {
            const spec = UNIT_SPECS[u.specId];
            groupMap.set(u.specId, {
              specId: u.specId,
              shortName: spec.shortName,
              name: spec.name,
              count: 1,
              hp: u.hp,
              maxHp: u.maxHp,
            });
          }
        }
        const unitGroups = Array.from(groupMap.values())
          .map((g) => ({ ...g, hp: Math.round(g.hp), maxHp: Math.round(g.maxHp) }))
          .sort((a, b) => b.count - a.count);

        selectedSummary = {
          kind: 'group',
          title:
            sharedSquad !== null && sharedSquad >= 1 && sharedSquad <= 9
              ? `Отряд #${sharedSquad} · ${sel.length} ед.`
              : `Смешанное выделение · ${sel.length} ед.`,
          subtitle:
            unitGroups.length > 1
              ? 'Нажмите на плашку юнита, чтобы оставить только этот тип'
              : `${unitGroups[0].name} · ПКМ — приказ, перетаскивание ПКМ — строй`,
          hp: Math.round(totalHp),
          maxHp: Math.round(totalMax),
          squadId: sharedSquad,
          unitGroups,
          canUnload,
          stance: sharedStance,
          isPatrolling: playerSel.length > 0 ? anyPatrolling : undefined,
          patrolWaypointsCount: anyPatrolling ? patrolWpCount : undefined,
        };
      }
    } else if (this.selectedBuildingId) {
      const b = this.buildings.find((item) => item.id === this.selectedBuildingId && item.hp > 0);
      if (b) {
        const bSpec = BUILDING_SPECS[b.type];
        selectedSummary = b.isRuin
          ? {
              kind: 'building',
              title: `Руины · ${bSpec.name}`,
              subtitle:
                b.type === 'sandbags'
                  ? 'Нейтральные руины. Всё ещё дают укрытие пехоте; можно разрушить.'
                  : 'Нейтральные руины. Активные функции отключены; можно разрушить.',
              hp: Math.round(b.hp),
              maxHp: b.maxHp,
              armorClassLabel: ARMOR_CLASS_LABELS[bSpec.armorClass],
              canUnload: false,
            }
          : {
              kind: 'building',
              title: bSpec.name,
              subtitle: bSpec.description,
              hp: Math.round(b.hp),
              maxHp: b.maxHp,
              armorClassLabel: ARMOR_CLASS_LABELS[bSpec.armorClass],
              garrisonCount: b.garrisonIds.length,
              garrisonCap: bSpec.garrisonCapacity,
              canUnload:
                b.faction === 'player' &&
                !this.spectatingAfterDefeat &&
                b.garrisonIds.length > 0,
            };
      }
    } else if (this.selectedHqFaction) {
      const hq = this.getHq(this.selectedHqFaction);
      if (hq) {
        const tierInfo = ECONOMY_TIERS[hq.econLevel];
        const turret = getHqTurretStats(hq.econLevel);
        const teamSuffix = this.isTeamBattle()
          ? this.battleMode === 'observer'
            ? ` · Команда ${this.getFactionTeam(hq.faction)}`
            : ` · Команда ${this.getFactionTeam(hq.faction)} (${
                !this.isHostile('player', hq.faction) ? 'Союзник' : 'Враг'
              })`
          : '';
        selectedSummary = {
          kind: 'hq',
          title: hq.faction === 'player' ? 'Ваш Штаб' : `Штаб: ${hq.name}${teamSuffix}`,
          subtitle: `${HQ_DESIGN_LABELS[hq.designVariant]} · Ур. ${hq.econLevel + 1}/6 (+${tierInfo.income} з/с, макс. ${tierInfo.maxGold} з)`,
          hp: Math.round(hq.hp),
          maxHp: hq.maxHp,
          damage: turret.damage,
          damageTypeLabel: 'Турель крыши',
          armorClassLabel: 'Тяжёлая броня',
          range: turret.range,
          econLevel: hq.econLevel,
        };
      }
    }

    const tier = ECONOMY_TIERS[this.economy.econLevel];
    const hqHudList: HqHudInfo[] = this.hqs.map((hq) => {
      const botIdx = hq.faction === 'player' ? -1 : Number(hq.faction.replace('bot_', ''));
      return {
        id: hq.id,
        faction: hq.faction,
        name: hq.name,
        color: hq.color,
        team: hq.team ?? this.getFactionTeam(hq.faction),
        aliveUnits: unitCountsByFaction[hq.faction] ?? 0,
        hp: Math.round(hq.hp),
        maxHp: hq.maxHp,
        destroyed: hq.destroyed,
        difficulty:
          hq.faction === 'player'
            ? undefined
            : this.useCustomBots
              ? this.botConfigs[botIdx]?.difficulty ?? this.difficulty
              : this.difficulty,
      };
    });
    const activePlayerHq = this.getHq('player');

    return {
      phase: this.phase,
      battleMode: this.battleMode,
      observerFormat: this.observerFormat,
      playerTeam: this.playerTeam,
      difficulty: this.difficulty,
      useCustomBots: this.useCustomBots,
      economySpeed: this.economySpeed,
      playerEconomySpeed: this.getParticipantEconomySpeed('player'),
      fogOfWar: this.fogOfWar,
      playerColor: this.playerColor,
      playerConfig: {
        ...this.playerConfig,
        startingUnits: cloneStartingUnits(this.playerConfig.startingUnits),
      },
      botConfigs: this.botConfigs.map((b) => ({
        ...b,
        startingUnits: cloneStartingUnits(b.startingUnits),
      })),
      botCount: this.botCount,
      maxBots: getMaxBotsForMapSize(this.mapSize, this.battleMode),
      mapSize: this.mapSize,
      islandShape: this.map.shape,
      terrainTemplate: this.terrainTemplate,
      resolvedTerrain: this.map.resolvedTerrain,
      coverDensity: this.coverDensity,
      seed: this.map.seed,
      gold: Math.floor(this.economy.gold),
      maxGold: this.economy.maxGold,
      incomePerSec: this.economy.incomePerSec,
      econLevel: this.economy.econLevel,
      nextUpgradeCost: tier.upgradeCost,
      hqs: hqHudList,
      playerHqHp: activePlayerHq ? Math.round(activePlayerHq.hp) : 0,
      playerHqMaxHp: activePlayerHq ? activePlayerHq.maxHp : 0,
      playerHqDestroyed: activePlayerHq ? activePlayerHq.destroyed : true,
      playerHqUnderAttack: this.playerHqUnderAttackTimer > 0,
      playerHqOffscreenAlertNonce: this.playerHqOffscreenAlertSeq,
      selectedUnitIds: Array.from(this.selectedUnitIds),
      selectedBuildingId: this.selectedBuildingId,
      selectedHqFaction: this.selectedHqFaction,
      hqRallyMode: this.hqRallyMode,
      playerRallyPoints: cloneHqRallyPoints(this.playerRallyPoints),
      selectedSummary,
      squadCounts,
      lastSquadFeedback: this.lastSquadFeedback ? { ...this.lastSquadFeedback } : null,
      lastDockFeedback: this.lastDockFeedback ? { ...this.lastDockFeedback } : null,
      lastHqFeedback: this.lastHqFeedback ? { ...this.lastHqFeedback } : null,
      lastHotkeyHintsFeedback: this.lastHotkeyHintsFeedback
        ? { ...this.lastHotkeyHintsFeedback }
        : null,
      lastAutoUpgradeFeedback: this.lastAutoUpgradeFeedback
        ? { ...this.lastAutoUpgradeFeedback }
        : null,
      lastPatrolFeedback: this.lastPatrolFeedback ? { ...this.lastPatrolFeedback } : null,
      lastPingFeedback: this.lastPingFeedback ? { ...this.lastPingFeedback } : null,
      activeFormation: this.activeFormation,
      formationSpacing: this.formationSpacing,
      buildMode: this.buildMode,
      patrolMode: this.patrolMode,
      patrolDraftCount: this.patrolDraftPoints.length,
      canPingAllies: this.hasLivingAlliedBots(),
      pingMode: this.pingMode,
      activePing: this.activePing ? { ...this.activePing } : null,
      dockTab: this.dockTab,
      dockPage: this.dockPage,
      showHotkeyHints: this.showHotkeyHints,
      autoUpgradeHq: this.autoUpgradeHq,
      defaultAutoUpgradeHq: this.defaultAutoUpgradeHq,
      batchShortageMode: this.batchShortageMode,
      productionQueue: this.productionQueue.map((item) => ({ ...item })),
      goldExact: this.economy.gold,
      unitAutoSquad: { ...this.unitAutoSquad },
      gameSpeed: this.gameSpeed,
      volume: soundEngine.volume,
      muted: soundEngine.muted,
      theme: this.theme,
      stats: {
        ...this.stats,
        observerFormat: this.observerFormat,
        goldEarned: Math.round(this.economy.totalEarned),
        goldSpent: Math.round(this.stats.goldSpent),
        damageDealt: Math.round(this.stats.damageDealt),
        categorySpawnCounts: { ...this.stats.categorySpawnCounts },
        factions: this.buildFactionMatchStats(),
      },
      playerUnitCount,
      enemyUnitCount,
      spectatingAfterDefeat: this.spectatingAfterDefeat,
      noticeText: this.noticeText,
      notices: this.notices.map((n) => ({ ...n })),
      chatHistory: this.chatHistory.map((entry) => ({ ...entry })),
    };
  }

  public emitHud() {
    this.onHudChange?.(this.getHudSnapshot());
  }
}
