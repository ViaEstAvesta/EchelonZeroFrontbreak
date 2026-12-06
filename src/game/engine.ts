import { BotCommander, createBotCommanders, pickBestCounterTarget, updateBotCommanders } from './ai';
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
  findGroundNavigationTarget,
  generateIslandMap,
  isPointOnIsland,
  reshuffleBotPositionsOnMap,
} from './mapGen';
import {
  BattleMode,
  BotConfig,
  Building,
  BuildingType,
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
  HqDesignVariant,
  HqFeedback,
  HqHudInfo,
  HudNoticeItem,
  HudNoticeTone,
  HudSnapshot,
  MapData,
  MapSizeLevel,
  ObserverBattleFormat,
  Particle,
  PlayerConfig,
  Projectile,
  QueuedOrder,
  ScorchMark,
  SelectedUnitGroup,
  SquadFeedback,
  SquadFeedbackKind,
  StartingUnitsMap,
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
});

const DEFAULT_BOT_CONFIGS: BotConfig[] = [
  { color: FACTION_COLORS[1].hex, difficulty: 'medium', team: 2, influenceScale: 1, startGold: null, startEconLevel: 0, startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS) },
  { color: FACTION_COLORS[2].hex, difficulty: 'medium', team: 1, influenceScale: 1, startGold: null, startEconLevel: 0, startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS) },
  { color: FACTION_COLORS[3].hex, difficulty: 'medium', team: 2, influenceScale: 1, startGold: null, startEconLevel: 0, startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS) },
  { color: FACTION_COLORS[4].hex, difficulty: 'medium', team: 1, influenceScale: 1, startGold: null, startEconLevel: 0, startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS) },
  { color: FACTION_COLORS[5].hex, difficulty: 'medium', team: 2, influenceScale: 1, startGold: null, startEconLevel: 0, startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS) },
  { color: FACTION_COLORS[6].hex, difficulty: 'medium', team: 1, influenceScale: 1, startGold: null, startEconLevel: 0, startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS) },
  { color: FACTION_COLORS[7].hex, difficulty: 'medium', team: 2, influenceScale: 1, startGold: null, startEconLevel: 0, startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS) },
  { color: FACTION_COLORS[8].hex, difficulty: 'medium', team: 1, influenceScale: 1, startGold: null, startEconLevel: 0, startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS) },
  { color: FACTION_COLORS[9].hex, difficulty: 'medium', team: 2, influenceScale: 1, startGold: null, startEconLevel: 0, startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS) },
  { color: FACTION_COLORS[10].hex, difficulty: 'medium', team: 1, influenceScale: 1, startGold: null, startEconLevel: 0, startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS) },
  { color: FACTION_COLORS[11].hex, difficulty: 'medium', team: 2, influenceScale: 1, startGold: null, startEconLevel: 0, startingUnits: cloneStartingUnits(DEFAULT_STARTING_UNITS) },
];

function loadSavedSettings(): GameSettings {
  try {
    if (typeof localStorage === 'undefined') {
      return { volume: 70, theme: 'light', showHotkeyHints: true };
    }
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { volume: 70, theme: 'light', showHotkeyHints: true };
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
    return { volume: vol, theme, showHotkeyHints };
  } catch {
    return { volume: 70, theme: 'light', showHotkeyHints: true };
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

  public activeFormation: FormationType = 'line';
  public formationSpacing = 36;
  public buildMode: BuildingType | null = null;
  public dockTab: DockTab = 'infantry';
  public dockPage = 0;
  public showHotkeyHints = true;
  public gameSpeed = 1;
  private lastNonZeroSpeed = 1;

  public camera = { x: 1300, y: 875, zoom: 0.72 };
  private cameraGlideTarget: Vec2 | null = null;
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
  private onHudChange?: (snapshot: HudSnapshot) => void;
  private hudThrottle = 0;
  private observerDownScreen: Vec2 | null = null;
  private observerDidDrag = false;
  public hostility: Record<string, Record<string, number>> = {};

  constructor(onHudChange?: (snapshot: HudSnapshot) => void) {
    this.onHudChange = onHudChange;
    const saved = loadSavedSettings();
    this.theme = saved.theme;
    this.showHotkeyHints = saved.showHotkeyHints ?? true;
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
    const maxBots = getMaxBotsForMapSize(this.mapSize);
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
    const maxBots = getMaxBotsForMapSize(size);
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
    if (this.phase === 'title') {
      this.resetWorldState(false);
    }
    this.emitHud();
  }

  public setEconomySpeed(speed: EconomySpeedMultiplier) {
    const valid = (ECONOMY_SPEED_OPTIONS as readonly number[]).includes(speed);
    this.economySpeed = valid ? speed : 1;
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

    const maxBots = getMaxBotsForMapSize(this.mapSize);
    if (mode === 'observer' && this.botCount < 2) {
      this.botCount = Math.min(maxBots, 2);
      if (!this.useCustomBots && this.botConfigs[1]) {
        this.botConfigs[1].difficulty = this.difficulty;
      }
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
        if (mode === 'observer' && hq.faction === 'player') {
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
            mode === 'observer'
          );
        }
      } else {
        this.map.hqPositions = reshuffleBotPositionsOnMap(
          this.map,
          mapBotParam,
          this.botLayoutSalt,
          mode === 'observer'
        );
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
        this.shakeTrauma = Math.max(this.shakeTrauma, 0.16);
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
    this.showHotkeyHints = !this.showHotkeyHints;
    this.persistCurrentSettings();
    soundEngine.playClick(this.showHotkeyHints ? 680 : 500);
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
    if (this.map.hqPositions.length !== expectedHqs || this.map.sizeLevel !== this.mapSize) {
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
    this.boxSelectStart = null;
    this.formationDragStart = null;
    this.formationDragQueue = false;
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
    this.spectatingAfterDefeat = false;
    this.buildMode = null;
    this.dockTab = 'infantry';
    this.dockPage = 0;
    this.boxSelectStart = null;
    this.formationDragStart = null;
    this.formationDragQueue = false;
    this.cameraGlideTarget = null;
    this.lastUnitClick = null;
    this.lastSquadTap = null;
    this.lastHqKeyTapAt = -1000;
    this.lastSquadFeedback = null;
    this.lastDockFeedback = null;
    this.lastHqFeedback = null;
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
      const slotIdx = isObserverMatch ? i : i + 1;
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
        designVariant: pickHqDesign(this.map.seed, slotIdx),
        turretAngle: Math.atan2(this.map.islandCenter.y - bPos.y, this.map.islandCenter.x - bPos.x),
        turretReloadTimer: 0,
        destroyed: false,
        hitFlash: 0,
      });
    }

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
          incomePerSec: Math.round(playerTier.income * this.economySpeed * 100) / 100,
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

  public showNotice(msg: string, tone?: HudNoticeTone, duration?: number) {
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
      });
      if (this.notices.length > 4) {
        this.notices.shift();
      }
    }
    this.emitHud();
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

  public focusHq(faction: FactionId) {
    const target = this.getHq(faction);
    if (!target) return;
    this.cameraGlideTarget = null;
    this.camera.x = target.x;
    this.camera.y = target.y;
    if (this.camera.zoom < 0.65) {
      this.camera.zoom = this.mapSize >= 4 ? 0.72 : 0.85;
    }
    this.clampCamera();
    this.selectedUnitIds.clear();
    this.selectedBuildingId = null;
    this.selectedHqFaction = target.faction;
    soundEngine.playClick(560);
    this.emitHud();
  }

  public centerOnHq() {
    this.cameraGlideTarget = null;
    if (this.isSpectatingMatch() || !this.getHq('player') || this.getHq('player')?.destroyed) {
      this.camera.x = this.map.islandCenter.x;
      this.camera.y = this.map.islandCenter.y;
      this.camera.zoom = this.getTitleOverviewZoom();
      this.clampCamera();
      this.emitHud();
      return;
    }
    this.camera.x = this.playerHq.x;
    this.camera.y = this.playerHq.y;
    this.clampCamera();
  }

  public jumpCameraTo(wx: number, wy: number) {
    this.cameraGlideTarget = null;
    this.camera.x = wx;
    this.camera.y = wy;
    this.clampCamera();
  }

  public glideCameraTo(wx: number, wy: number) {
    const cx = Math.max(120, Math.min(this.map.width - 120, wx));
    const cy = Math.max(100, Math.min(this.map.height - 100, wy));
    this.cameraGlideTarget = { x: cx, y: cy };
  }

  public handleHqHotkey() {
    if (this.phase !== 'playing') return;
    if (this.isSpectatingMatch()) {
      this.centerOnHq();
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
    const scaledIncome =
      Math.round(ECONOMY_TIERS[res.econ.econLevel].income * this.economySpeed * 100) / 100;
    this.economy = { ...res.econ, incomePerSec: scaledIncome };
    activePlayerHq.econLevel = res.econ.econLevel;
    this.stats.goldSpent += spent;
    this.stats.peakEconLevel = Math.max(this.stats.peakEconLevel, res.econ.econLevel) as EconLevel;
    soundEngine.playBuild();
    this.spawnRing(activePlayerHq.x, activePlayerHq.y, this.playerColor, 60);
    this.showNotice(
      `Штаб ур. ${this.economy.econLevel + 1}: +${this.economy.incomePerSec} з/с · лимит ${this.economy.maxGold}`
    );
    this.emitHud();
    return true;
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
    isBatch = false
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
      isBatch,
      nonce: this.dockFeedbackSeq++,
    };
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
      this.emitDockSlotFeedback(specId, 'no_gold', 0, false);
      soundEngine.playClick(260);
      this.showNotice(`Нужно ${spec.cost} золота для: ${spec.name}`, 'warning');
      return null;
    }
    const u = this.spawnUnitNearHq(specId, 'player');
    if (!u) return null;

    this.economy.gold -= spec.cost;
    this.economy.totalSpent += spec.cost;
    this.stats.goldSpent += spec.cost;
    this.stats.playerUnitsSpawned++;
    this.emitDockSlotFeedback(specId, 'buy', 1, false);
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
    const spawned: Unit[] = [];
    for (let i = 0; i < maxCount; i++) {
      if (this.economy.gold < spec.cost) break;
      const u = this.spawnUnitNearHq(specId, 'player');
      if (!u) break;
      this.economy.gold -= spec.cost;
      this.economy.totalSpent += spec.cost;
      this.stats.goldSpent += spec.cost;
      this.stats.playerUnitsSpawned++;
      spawned.push(u);
    }
    if (spawned.length === 0) {
      this.emitDockSlotFeedback(specId, 'no_gold', 0, true);
      soundEngine.playClick(260);
      this.showNotice(`Нужно ${spec.cost} золота для: ${spec.name}`, 'warning');
      return [];
    }
    this.emitDockSlotFeedback(specId, 'buy', spawned.length, true);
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
      soundEngine.playClick(680);
    }
    this.emitHud();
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
    ctrlKey = false
  ) {
    this.mouseScreen = { x: sx, y: sy };
    this.mouseWorld = this.screenToWorld(sx, sy);

    if (this.phase === 'gameover') {
      if (button === 0 || button === 1 || button === 2) {
        this.cameraGlideTarget = null;
        this.isPanning = true;
        this.panLastScreen = { x: sx, y: sy };
      }
      return;
    }

    if (this.phase !== 'playing') return;

    if (this.isSpectatingMatch()) {
      if (button === 0 || button === 1 || button === 2) {
        this.isPanning = true;
        this.panLastScreen = { x: sx, y: sy };
        this.observerDownScreen = button === 0 ? { x: sx, y: sy } : null;
        this.observerDidDrag = false;
      }
      return;
    }

    if (button === 1) {
      this.cameraGlideTarget = null;
      this.isPanning = true;
      this.panLastScreen = { x: sx, y: sy };
      return;
    }

    if (button === 0) {
      if (this.buildMode) {
        this.tryPlacePlayerBuilding(this.mouseWorld.x, this.mouseWorld.y);
        return;
      }
      this.boxSelectStart = { x: sx, y: sy };
      this.boxSelectCurrent = { x: sx, y: sy };
    } else if (button === 2) {
      if (this.buildMode) {
        this.buildMode = null;
        this.emitHud();
        return;
      }
      if (this.selectedUnitIds.size > 0) {
        this.formationDragStart = { ...this.mouseWorld };
        this.formationDragCurrent = { ...this.mouseWorld };
        this.formationDragQueue =
          ctrlKey || this.keysHeld.has('ControlLeft') || this.keysHeld.has('ControlRight');
      }
    }
    void shiftKey;
  }

  public handleMouseMove(sx: number, sy: number) {
    this.mouseScreen = { x: sx, y: sy };
    this.mouseWorld = this.screenToWorld(sx, sy);

    if (this.isPanning && this.panLastScreen) {
      this.cameraGlideTarget = null;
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
        this.emitHud();
      } else {
        this.selectSingleAt(this.mouseWorld.x, this.mouseWorld.y, additiveLmb);
      }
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

    this.emitHud();
  }

  private applyUnitOrder(
    u: Unit,
    order: Unit['order'],
    targetPos: Vec2 | null,
    targetEntityId: string | null,
    queue: boolean
  ) {
    if (queue && u.order !== 'idle') {
      if (!u.orderQueue) u.orderQueue = [];
      if (u.orderQueue.length < 24) {
        const entry: QueuedOrder = {
          order,
          targetPos: targetPos ? { x: targetPos.x, y: targetPos.y } : null,
          targetEntityId,
        };
        u.orderQueue.push(entry);
      }
      return;
    }
    u.order = order;
    u.targetPos = targetPos ? { x: targetPos.x, y: targetPos.y } : null;
    u.targetEntityId = targetEntityId;
    u.orderQueue = [];
  }

  private finishUnitOrder(u: Unit): boolean {
    if (u.orderQueue && u.orderQueue.length > 0) {
      const next = u.orderQueue.shift()!;
      u.order = next.order;
      u.targetPos = next.targetPos;
      u.targetEntityId = next.targetEntityId;
      return true;
    }
    u.order = 'idle';
    u.targetPos = null;
    u.targetEntityId = null;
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
      }

      // Decay hostility memory gradually over time
      for (const victimKey of Object.keys(this.hostility)) {
        const attackers = this.hostility[victimKey];
        for (const attKey of Object.keys(attackers)) {
          attackers[attKey] = Math.max(0, attackers[attKey] - stepDt * 5.5);
        }
      }

      // 2. AI Bot Commanders (FFA across all living HQs!)
      updateBotCommanders(
        this.bots,
        stepDt,
        this.map,
        this.hqs,
        this.units,
        this.buildings,
        {
          spawnUnit: (specId, faction, botIdx) => this.spawnUnitNearHq(specId, faction, botIdx),
          placeBuilding: (type, x, y, faction) => this.placeBuildingEntity(type, x, y, faction),
          orderMoveSlots: (list, slots) => {
            for (const u of list) {
              const slot = slots.get(u.id);
              u.order = 'move';
              u.targetEntityId = null;
              u.targetPos = slot ?? null;
            }
          },
          orderAttackMove: (list, x, y, targetHq) => {
            for (const u of list) {
              u.order = 'attack_move';
              u.targetEntityId = targetHq?.id ?? null;
              u.targetPos = { x, y };
            }
          },
          orderAttackUnit: (list, targetUnit) => {
            for (const u of list) {
              u.order = 'attack_unit';
              u.targetEntityId = targetUnit.id;
              u.targetPos = { x: targetUnit.x, y: targetUnit.y };
            }
          },
          orderAttackBuilding: (list, targetBld) => {
            for (const u of list) {
              u.order = 'attack_building';
              u.targetEntityId = targetBld.id;
              u.targetPos = { x: targetBld.x, y: targetBld.y };
            }
          },
          orderAttackHq: (list, targetHq) => {
            for (const u of list) {
              u.order = 'attack_hq';
              u.targetEntityId = targetHq.id;
              u.targetPos = { x: targetHq.x, y: targetHq.y };
            }
          },
          orderGarrison: (inf, bld) => {
            inf.order = 'garrison_building';
            inf.targetEntityId = bld.id;
            inf.targetPos = { x: bld.x, y: bld.y };
          },
          orderBoard: (inf, trans) => {
            inf.order = 'board_unit';
            inf.targetEntityId = trans.id;
            inf.targetPos = { x: trans.x, y: trans.y };
          },
          orderUnload: (trans) => {
            this.ejectPassengersFromUnit(trans);
          },
          orderRepairUnit: (sapper, ally) => {
            sapper.order = 'repair_unit';
            sapper.targetEntityId = ally.id;
            sapper.targetPos = { x: ally.x, y: ally.y };
          },
          orderRepairBuilding: (sapper, bld) => {
            sapper.order = 'repair_building';
            sapper.targetEntityId = bld.id;
            sapper.targetPos = { x: bld.x, y: bld.y };
          },
          orderRepairHq: (sapper, hq) => {
            sapper.order = 'repair_hq';
            sapper.targetEntityId = hq.id;
            sapper.targetPos = { x: hq.x, y: hq.y };
          },
          orderDockDepot: (veh, depot) => {
            veh.order = 'dock_depot';
            veh.targetEntityId = depot.id;
            veh.targetPos = { x: depot.x, y: depot.y };
          },
        },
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
      const len = Math.hypot(dx, dy);
      this.camera.x += (dx / len) * panSpeed * dt;
      this.camera.y += (dy / len) * panSpeed * dt;
      this.clampCamera();
    } else if (this.cameraGlideTarget) {
      const gx = this.cameraGlideTarget.x - this.camera.x;
      const gy = this.cameraGlideTarget.y - this.camera.y;
      if (gx * gx + gy * gy <= 2.25) {
        this.camera.x = this.cameraGlideTarget.x;
        this.camera.y = this.cameraGlideTarget.y;
        this.cameraGlideTarget = null;
      } else {
        const lerp = 1 - Math.exp(-dt * 13);
        this.camera.x += gx * lerp;
        this.camera.y += gy * lerp;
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

      const spec = UNIT_SPECS[u.specId];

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
          const tSpec = UNIT_SPECS[trans.specId];
          const cap = tSpec.transportCapacity ?? 0;
          if (trans.passengers.length >= cap) {
            this.finishUnitOrder(u);
          } else if (distance(u.x, u.y, trans.x, trans.y) <= tSpec.radius + spec.radius + 16) {
            u.boardedInId = trans.id;
            trans.passengers.push(u.id);
            u.order = 'idle';
            u.orderQueue = [];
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
          const bCap = BUILDING_SPECS[bld.type].garrisonCapacity;
          if (bld.garrisonIds.length >= bCap) {
            this.finishUnitOrder(u);
          } else if (distance(u.x, u.y, bld.x, bld.y) <= bld.radius + spec.radius + 14) {
            u.boardedInId = bld.id;
            bld.garrisonIds.push(u.id);
            u.order = 'idle';
            u.orderQueue = [];
            continue;
          } else {
            moveGoal = { x: bld.x, y: bld.y };
          }
        }
      } else if (u.order === 'dock_depot' && u.targetEntityId) {
        const bld = bldById.get(u.targetEntityId);
        if (!bld || bld.isRuin || u.hp >= u.maxHp) this.finishUnitOrder(u);
        else {
          moveGoal = { x: bld.x, y: bld.y };
          stopDistance = 18;
        }
      } else if (u.order === 'repair_unit' && u.targetEntityId && spec.canRepair) {
        const ally = unitById.get(u.targetEntityId);
        if (!ally || ally.hp >= ally.maxHp) this.finishUnitOrder(u);
        else {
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
          const d = distance(u.x, u.y, target.x, target.y);
          const blocked =
            spec.category !== 'air' &&
            isLineBlockedByObstacle(u.x, u.y, target.x, target.y, this.map.obstacles, spec.arcing);
          if (d > effectiveRange || blocked) {
            moveGoal = { x: target.x, y: target.y };
            stopDistance = blocked ? 12 : effectiveRange * 0.85;
          } else {
            this.fireAtUnit(u, target);
          }
        }
      } else if (u.order === 'attack_building' && u.targetEntityId) {
        const bld = bldById.get(u.targetEntityId);
        if (!bld || (!bld.isRuin && !this.isHostile(u.faction, bld.faction))) {
          this.finishUnitOrder(u);
        } else {
          const d = distance(u.x, u.y, bld.x, bld.y) - bld.radius;
          if (d > effectiveRange) {
            moveGoal = { x: bld.x, y: bld.y };
            stopDistance = effectiveRange * 0.85;
          } else {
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
                    distance(u.x, u.y, b.x, b.y) - b.radius <= effectiveRange
                )
              : undefined;
          const enemyHqInRange =
            spec.targetDomain !== 'air' && !enemyBldInRange
              ? this.hqs.find(
                  (h) =>
                    this.isHostile(u.faction, h.faction) &&
                    !h.destroyed &&
                    distance(u.x, u.y, h.x, h.y) - h.radius <= effectiveRange
                )
              : undefined;

          if (enemyBldInRange) {
            this.fireAtBuilding(u, enemyBldInRange);
          } else if (enemyHqInRange) {
            this.fireAtHq(u, enemyHqInRange);
          } else {
            const interceptEnemy = this.findBestEnemyUnit(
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
          ) ?? this.findNearestEnemyHq(u.x, u.y, u.faction);
        if (!targetHq || targetHq.destroyed) {
          this.finishUnitOrder(u);
        } else {
          u.targetEntityId = targetHq.id;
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
          } else if (d > effectiveRange) {
            const blockingBld =
              spec.targetDomain !== 'air'
                ? this.buildings.find(
                    (b) =>
                      !b.isRuin &&
                      this.isHostile(u.faction, b.faction) &&
                      b.hp > 0 &&
                      distance(u.x, u.y, b.x, b.y) - b.radius <= effectiveRange
                  )
                : undefined;
            if (blockingBld) {
              this.fireAtBuilding(u, blockingBld);
            } else {
              moveGoal = { x: targetHq.x, y: targetHq.y };
              stopDistance = effectiveRange * 0.82;
            }
          } else if (spec.targetDomain !== 'air') {
            this.fireAtHq(u, targetHq);
          }
        }
      }

      // Opportunistic auto-acquire when idle or moving (respects teams & never targets allies)
      if (u.order === 'idle' || (u.order === 'move' && u.reloadTimer <= 0)) {
        const oppTarget = this.findBestEnemyUnit(
          u,
          effectiveRange,
          spec.category === 'air' || spec.arcing
        );
        if (oppTarget) {
          this.fireAtUnit(u, oppTarget);
          if (u.order === 'idle') {
            u.angle = Math.atan2(oppTarget.y - u.y, oppTarget.x - u.x);
          }
        } else if (spec.targetDomain !== 'air') {
          const oppBld = this.buildings.find(
            (b) =>
              !b.isRuin &&
              this.isHostile(u.faction, b.faction) &&
              b.hp > 0 &&
              distance(u.x, u.y, b.x, b.y) - b.radius <= effectiveRange
          );
          if (oppBld) {
            this.fireAtBuilding(u, oppBld);
          } else {
            const enemyHq = this.hqs.find(
              (h) =>
                this.isHostile(u.faction, h.faction) &&
                !h.destroyed &&
                distance(u.x, u.y, h.x, h.y) - h.radius <= effectiveRange
            );
            if (enemyHq) {
              this.fireAtHq(u, enemyHq);
            }
          }
        }
      }

      // Movement execution
      if (moveGoal) {
        const dx = moveGoal.x - u.x;
        const dy = moveGoal.y - u.y;
        const distSq = dx * dx + dy * dy;

        if (distSq <= stopDistance * stopDistance) {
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
                u.targetPos = null;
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
          const distToGoal = Math.sqrt(distSq);
          const navTarget =
            spec.category !== 'air'
              ? findGroundNavigationTarget(this.map, u.x, u.y, moveGoal.x, moveGoal.y)
              : null;
          const steerTarget = navTarget ?? moveGoal;
          const sdx = steerTarget.x - u.x;
          const sdy = steerTarget.y - u.y;
          const steerDist = Math.hypot(sdx, sdy) || distToGoal;
          let dirX = sdx / steerDist;
          let dirY = sdy / steerDist;

          if (spec.category !== 'air') {
            for (const obs of this.map.obstacles) {
              const isBlocker =
                obs.type === 'boulder' ||
                (spec.category === 'vehicle' && (obs.type === 'tree' || obs.type === 'rock'));
              if (!isBlocker) continue;
              const ox = u.x - obs.x;
              const oy = u.y - obs.y;
              const avoidR = obs.radius + spec.radius + 14;
              const oDistSq = ox * ox + oy * oy;
              if (oDistSq < avoidR * avoidR && oDistSq > 0.0001) {
                const od = Math.sqrt(oDistSq);
                const push = (avoidR - od) / avoidR;
                dirX += (ox / od) * push * 1.9;
                dirY += (oy / od) * push * 1.9;
              }
            }
            for (const b of this.buildings) {
              if (b.hp <= 0) continue;
              const bSpec = BUILDING_SPECS[b.type];
              const blocksMe =
                (spec.category === 'vehicle' && bSpec.blocksVehicles) ||
                (spec.category === 'infantry' && bSpec.blocksInfantry);
              if (!blocksMe) continue;
              const ox = u.x - b.x;
              const oy = u.y - b.y;
              const avoidR = b.radius + spec.radius + 10;
              const bDistSq = ox * ox + oy * oy;
              if (bDistSq < avoidR * avoidR && bDistSq > 0.0001) {
                const od = Math.sqrt(bDistSq);
                const push = (avoidR - od) / avoidR;
                dirX += (ox / od) * push * 2.0;
                dirY += (oy / od) * push * 2.0;
              }
            }
          }

          const isAir = spec.category === 'air';
          for (const other of this.units) {
            if (other === u || other.hp <= 0 || other.boardedInId) continue;
            if ((UNIT_SPECS[other.specId].category === 'air') !== isAir) continue;
            const ox = u.x - other.x;
            const oy = u.y - other.y;
            const minSep = spec.radius + UNIT_SPECS[other.specId].radius + 3;
            const uDistSq = ox * ox + oy * oy;
            if (uDistSq < minSep * minSep && uDistSq > 0.0001) {
              const od = Math.sqrt(uDistSq);
              const push = (minSep - od) / minSep;
              dirX += (ox / od) * push * 1.1;
              dirY += (oy / od) * push * 1.1;
            }
          }

          const dLen = Math.hypot(dirX, dirY) || 1;
          dirX /= dLen;
          dirY /= dLen;

          const spd = spec.speed * speedMult;
          const nextX = u.x + dirX * spd * dt;
          const nextY = u.y + dirY * spd * dt;

          if (spec.category === 'air') {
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
          u.angle = Math.atan2(dirY, dirX);
          u.walkPhase += spd * dt * 0.16;
        }
      } else {
        u.vx = 0;
        u.vy = 0;
        const isAir = spec.category === 'air';
        for (const other of this.units) {
          if (other === u || other.hp <= 0 || other.boardedInId) continue;
          if ((UNIT_SPECS[other.specId].category === 'air') !== isAir) continue;
          const ox = u.x - other.x;
          const oy = u.y - other.y;
          const minSep = spec.radius + UNIT_SPECS[other.specId].radius + 2;
          const uDistSq = ox * ox + oy * oy;
          if (uDistSq < minSep * minSep && uDistSq > 0.0001) {
            const od = Math.sqrt(uDistSq);
            const pushX = (ox / od) * (minSep - od) * 0.35;
            const pushY = (oy / od) * (minSep - od) * 0.35;
            if (isAir || isPointOnIsland(this.map, u.x + pushX, u.y + pushY)) {
              u.x += pushX;
              u.y += pushY;
            }
          }
        }
      }

      if (spec.category !== 'air') {
        for (const obs of this.map.obstacles) {
          const isBlocker =
            obs.type === 'boulder' || (spec.category === 'vehicle' && obs.type === 'tree');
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
      }
    }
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

    if (hq.hp <= 0) {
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
      maxBots: getMaxBotsForMapSize(this.mapSize),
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
      selectedUnitIds: Array.from(this.selectedUnitIds),
      selectedBuildingId: this.selectedBuildingId,
      selectedHqFaction: this.selectedHqFaction,
      selectedSummary,
      squadCounts,
      lastSquadFeedback: this.lastSquadFeedback ? { ...this.lastSquadFeedback } : null,
      lastDockFeedback: this.lastDockFeedback ? { ...this.lastDockFeedback } : null,
      lastHqFeedback: this.lastHqFeedback ? { ...this.lastHqFeedback } : null,
      activeFormation: this.activeFormation,
      formationSpacing: this.formationSpacing,
      buildMode: this.buildMode,
      dockTab: this.dockTab,
      dockPage: this.dockPage,
      showHotkeyHints: this.showHotkeyHints,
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
    };
  }

  public emitHud() {
    this.onHudChange?.(this.getHudSnapshot());
  }
}
