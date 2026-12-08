export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type FactionId =
  | 'player'
  | 'bot_0'
  | 'bot_1'
  | 'bot_2'
  | 'bot_3'
  | 'bot_4'
  | 'bot_5'
  | 'bot_6'
  | 'bot_7'
  | 'bot_8'
  | 'bot_9'
  | 'bot_10'
  | 'bot_11';
export type Faction = FactionId; // alias for compatibility

export type BattleMode = 'ffa' | 'team' | 'observer';
export type ObserverBattleFormat = 'ffa' | 'team';
export type TeamId = 1 | 2 | 3 | 4;

export type Difficulty = 'easy' | 'medium' | 'hard' | 'extreme';

export type MapSizeLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type IslandShape = 'crescent' | 'hourglass' | 'fjord' | 'bastion' | 'ridge';

export type TerrainTemplate = 'random' | 'plains' | 'ridges' | 'cliffs' | 'archipelago';

export type CoverDensity = 'low' | 'medium' | 'high';

export type UiTheme = 'light' | 'dark' | 'night' | 'ocean';

export type UnitCategory = 'infantry' | 'vehicle' | 'air';
export type DockTab = UnitCategory | 'build';

export type VehicleSubType = 'car' | 'apc' | 'tank';
export type AirSubType = 'plane' | 'attack_heli' | 'transport_heli';

export type DamageType = 'kinetic' | 'explosive' | 'ap' | 'aa' | 'thermal';

export type ArmorClass = 'infantry' | 'light' | 'heavy' | 'air';

export type TargetDomain = 'ground' | 'air' | 'both';

export type FormationType = 'line' | 'column' | 'wedge' | 'dispersed' | 'current';

export type ObstacleType = 'rough' | 'rock' | 'tree' | 'boulder' | 'plateau';

export type BuildingType =
  | 'sandbags'
  | 'hedgehogs'
  | 'trench'
  | 'bunker'
  | 'aa_turret'
  | 'repair_depot';

export type UnitId =
  // 6 Infantry
  | 'inf_rifleman'
  | 'inf_mg'
  | 'inf_at'
  | 'inf_sniper'
  | 'inf_aa'
  | 'inf_sapper'
  // 8 Vehicles (2 cars, 2 APCs, 4 tanks)
  | 'veh_scout_car'
  | 'veh_aa_truck'
  | 'veh_wheeled_apc'
  | 'veh_ifv'
  | 'veh_light_tank'
  | 'veh_medium_tank'
  | 'veh_heavy_tank'
  | 'veh_siege_tank'
  // 8 Air (4 planes, 3 attack helicopters, 1 transport helicopter)
  | 'air_fighter'
  | 'air_attacker'
  | 'air_bomber'
  | 'air_recon_jet'
  | 'air_light_heli'
  | 'air_at_heli'
  | 'air_heavy_heli'
  | 'air_transport_heli';

export type EconomySpeedMultiplier =
  | 0.5
  | 0.75
  | 1
  | 1.1
  | 1.25
  | 1.5
  | 1.75
  | 2
  | 2.5
  | 3;

export type StartingUnitsMap = Partial<Record<UnitId, number>>;

export interface PlayerConfig {
  influenceScale: number;
  startGold: number | null; // null = default (35)
  startEconLevel: EconLevel;
  startingUnits: StartingUnitsMap;
  economySpeed?: EconomySpeedMultiplier;
}

export interface BotConfig {
  color: string;
  difficulty: Difficulty;
  team?: TeamId;
  influenceScale?: number;
  startGold?: number | null; // null/undefined = default per difficulty
  startEconLevel?: EconLevel;
  startingUnits?: StartingUnitsMap;
  economySpeed?: EconomySpeedMultiplier;
}

export type BatchShortageMode = 'queue' | 'affordable' | 'cancel';

export interface ProductionQueueBatch {
  id: number;
  specId: UnitId;
  count: number;
}

export interface GameSettings {
  volume: number; // 0..100
  theme: UiTheme;
  showHotkeyHints?: boolean;
  defaultAutoUpgradeHq?: boolean;
  batchShortageMode?: BatchShortageMode;
}

export interface UnitSpec {
  id: UnitId;
  name: string;
  shortName: string;
  category: UnitCategory;
  subType?: VehicleSubType | AirSubType;
  cost: number;
  maxHp: number;
  speed: number;
  range: number;
  damage: number;
  damageType: DamageType;
  armorClass: ArmorClass;
  targetDomain: TargetDomain;
  reloadTime: number;
  splashRadius: number;
  arcing: boolean;
  ignoresCover?: boolean;
  transportCapacity?: number;
  canRepair?: boolean;
  visionRange: number;
  radius: number;
  projectileSpeed: number;
  strengths: string;
  weaknesses: string;
  role: string;
}

export interface BuildingSpec {
  id: BuildingType;
  name: string;
  shortName: string;
  cost: number;
  maxHp: number;
  radius: number;
  armorClass: ArmorClass;
  garrisonCapacity: number;
  blocksVehicles: boolean;
  blocksInfantry: boolean;
  slowsInfantry: boolean;
  coverBonus: number;
  rangeBonus: number;
  repairsVehicles: boolean;
  attackDamage: number;
  attackRange: number;
  attackReload: number;
  attackType?: DamageType;
  targetDomain?: TargetDomain;
  description: string;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface Obstacle {
  id: string;
  type: ObstacleType;
  x: number;
  y: number;
  radius: number;
  rotation: number;
  points: Vec2[];
  heightLevel: number;
}

export type EconLevel = 0 | 1 | 2 | 3 | 4 | 5;
export type HqDesignVariant = 0 | 1 | 2 | 3 | 4;

export interface Headquarter {
  id: string;
  faction: FactionId;
  name: string;
  color: string;
  team?: TeamId;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  radius: number;
  territoryRadius: number;
  econLevel: EconLevel;
  designVariant: HqDesignVariant;
  turretAngle: number;
  turretReloadTimer: number;
  destroyed: boolean;
  hitFlash: number;
}

export interface Building {
  id: string;
  type: BuildingType;
  faction: FactionId;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  radius: number;
  garrisonIds: string[];
  reloadTimer: number;
  turretAngle: number;
  hitFlash: number;
  isRuin?: boolean;
  ruinFade?: number;
}

export type CombatStance = 'aggressive' | 'defensive' | 'hold';

export type OrderType =
  | 'idle'
  | 'move'
  | 'attack_move'
  | 'attack_unit'
  | 'attack_building'
  | 'attack_hq'
  | 'patrol'
  | 'board_unit'
  | 'garrison_building'
  | 'repair_unit'
  | 'repair_building'
  | 'repair_hq'
  | 'dock_depot';

export interface QueuedOrder {
  order: OrderType;
  targetPos: Vec2 | null;
  targetEntityId: string | null;
  navPath?: Vec2[];
  navGridVersion?: number;
}

export interface Unit {
  id: string;
  specId: UnitId;
  faction: FactionId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  hp: number;
  maxHp: number;
  reloadTimer: number;
  order: OrderType;
  targetPos: Vec2 | null;
  targetEntityId: string | null;
  orderQueue?: QueuedOrder[];
  navPath?: Vec2[];
  navGoalPos?: Vec2 | null;
  navGridVersion?: number;
  navRecalcCooldown?: number;
  stance?: CombatStance;
  patrolRoute?: Vec2[];
  patrolIndex?: number;
  patrolDir?: 1 | -1;
  alertEntityId?: string | null;
  alertPos?: Vec2 | null;
  alertTimer?: number;
  alertSourceKind?: 'damage' | 'spotted';
  anchorPos?: Vec2 | null;
  anchorAngle?: number | null;
  anchorHoldDelay?: number;
  anchorStuckTime?: number;
  anchorTotalWait?: number;
  boardedInId: string | null;
  passengers: string[];
  squadId: number | null;
  hitFlash: number;
  walkPhase: number;
  botIndex?: number;
  aiRole?: 'vanguard' | 'support' | 'flank' | 'garrison' | 'repair' | 'air_raid';
  isDying?: boolean;
  deathTimer?: number;
  inCover?: boolean;
  onPlateau?: boolean;
  repairedByDepot?: boolean;
}

export interface Projectile {
  id: string;
  faction: FactionId;
  sourceUnitId: string;
  x: number;
  y: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  targetEntityId: string | null;
  progress: number;
  duration: number;
  damage: number;
  damageType: DamageType;
  targetDomain: TargetDomain;
  splashRadius: number;
  arcing: boolean;
  ignoresCover: boolean;
  color: string;
  trail: Vec2[];
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  kind: 'spark' | 'smoke' | 'ring' | 'debris' | 'heal' | 'flame';
}

export interface ScorchMark {
  x: number;
  y: number;
  radius: number;
  alpha: number;
}

export interface BridgeWaypoint {
  a: Vec2;
  mid: Vec2;
  b: Vec2;
  islandA: number;
  islandB: number;
}

export interface MapData {
  seed: number;
  sizeLevel: MapSizeLevel;
  shape: IslandShape;
  terrainTemplate: TerrainTemplate;
  resolvedTerrain: Exclude<TerrainTemplate, 'random'>;
  coverDensity: CoverDensity;
  width: number;
  height: number;
  islandPolygon: Vec2[];
  shallowPolygon: Vec2[];
  landPolygons: Vec2[][];
  shallowPolygons: Vec2[][];
  fordPolygons: Vec2[][];
  bridgeWaypoints: BridgeWaypoint[];
  islandCenter: Vec2;
  islandRadiusX: number;
  islandRadiusY: number;
  obstacles: Obstacle[];
  hqPositions: Vec2[]; // Index 0 = player, 1..N = bots
}

export interface EconomyState {
  gold: number;
  maxGold: number;
  incomePerSec: number;
  econLevel: EconLevel;
  totalEarned: number;
  totalSpent: number;
}

export interface FactionMatchStats {
  faction: FactionId;
  name: string;
  color: string;
  team: TeamId;
  isPlayer: boolean;
  survived: boolean;
  hqDestroyed: boolean;
  eliminatedAtSec: number | null;
  unitsDestroyed: number;
  unitsLost: number;
  damageDealt: number;
  goldEarned: number;
  goldSpent: number;
  peakEconLevel: EconLevel;
  aliveUnitsAtEnd: number;
  primaryCategory: UnitCategory | null;
  topSpecId: UnitId | null;
  topSpecCount: number;
  difficulty?: Difficulty;
}

export interface GameStats {
  elapsedSec: number;
  playerUnitsSpawned: number;
  playerUnitsLost: number;
  enemyUnitsDestroyed: number;
  buildingsBuilt: number;
  goldEarned: number;
  goldSpent: number;
  damageDealt: number;
  peakEconLevel: EconLevel;
  categorySpawnCounts: Record<UnitCategory, number>;
  primaryCategory: UnitCategory | null;
  topSpecId: UnitId | null;
  topSpecCount: number;
  factions: FactionMatchStats[];
  winner: FactionId | null;
  battleMode?: BattleMode;
  observerFormat?: ObserverBattleFormat;
  playerTeam?: TeamId;
  winningTeam?: TeamId | null;
  matchOngoing?: boolean;
}

export interface HqHudInfo {
  id: string;
  faction: FactionId;
  name: string;
  color: string;
  team: TeamId;
  aliveUnits: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  difficulty?: Difficulty;
}

export type SquadFeedbackKind = 'existing' | 'empty' | 'formed';

export interface SquadFeedback {
  squadNum: number;
  kind: SquadFeedbackKind;
  nonce: number;
}

export type HudNoticeTone = 'info' | 'warning' | 'critical' | 'milestone';

export interface HudNoticeItem {
  id: number;
  text: string;
  tone: HudNoticeTone;
  ttl: number;
  maxTtl: number;
  accentColor?: string;
  senderName?: string;
  senderTeam?: TeamId;
}

export type ChatEntryCategory = 'radio' | 'alert' | 'combat' | 'system';

export interface ChatHistoryEntry {
  id: number;
  text: string;
  tone: HudNoticeTone;
  category: ChatEntryCategory;
  elapsedSec: number;
  senderName?: string;
  senderFaction?: FactionId;
  senderTeam?: TeamId;
  accentColor?: string;
}

export type TacticalPingKind = 'attack' | 'defend' | 'rally';

export interface TacticalAreaRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export type HqRallyMode = 'all' | 'infantry' | 'vehicle' | 'air';
export type HqRallyPoints = Record<HqRallyMode, Vec2[]>;

export interface TacticalPing {
  id: number;
  kind: TacticalPingKind;
  x: number;
  y: number;
  ttl: number;
  maxTtl: number;
  senderFaction?: FactionId;
  senderColor?: string;
  senderName?: string;
  targetFaction?: FactionId | null;
  targetEntityId?: string | null;
  targetKind?: 'unit' | 'building' | 'hq' | null;
  areaRect?: TacticalAreaRect | null;
}

export interface PingFeedback {
  kind: TacticalPingKind;
  active: boolean;
  nonce: number;
}

export interface DockFeedback {
  tab: DockTab;
  page: number;
  slotIdx: number;
  kind: 'buy' | 'no_gold';
  count?: number;
  queuedCount?: number;
  isBatch?: boolean;
  nonce: number;
}

export interface HqFeedback {
  kind: 'select' | 'focus';
  nonce: number;
}

export interface HotkeyHintsFeedback {
  enabled: boolean;
  nonce: number;
}

export interface AutoUpgradeFeedback {
  enabled: boolean;
  reason: 'toggle' | 'maxed';
  nonce: number;
}

export interface PatrolFeedback {
  active: boolean;
  nonce: number;
}

export interface SelectedUnitGroup {
  specId: UnitId;
  shortName: string;
  name: string;
  count: number;
  hp: number;
  maxHp: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  battleMode: BattleMode;
  observerFormat: ObserverBattleFormat;
  playerTeam: TeamId;
  difficulty: Difficulty;
  useCustomBots: boolean;
  economySpeed: EconomySpeedMultiplier;
  playerEconomySpeed: EconomySpeedMultiplier;
  fogOfWar: boolean;
  playerColor: string;
  playerConfig: PlayerConfig;
  botConfigs: BotConfig[];
  botCount: number;
  maxBots: number;
  mapSize: MapSizeLevel;
  islandShape: IslandShape;
  terrainTemplate: TerrainTemplate;
  resolvedTerrain: Exclude<TerrainTemplate, 'random'>;
  coverDensity: CoverDensity;
  seed: number;
  gold: number;
  maxGold: number;
  incomePerSec: number;
  econLevel: EconLevel;
  nextUpgradeCost: number | null;
  hqs: HqHudInfo[];
  playerHqHp: number;
  playerHqMaxHp: number;
  playerHqDestroyed: boolean;
  playerHqUnderAttack: boolean;
  playerHqOffscreenAlertNonce: number;
  selectedUnitIds: string[];
  selectedBuildingId: string | null;
  selectedHqFaction: FactionId | null;
  hqRallyMode: HqRallyMode;
  playerRallyPoints: HqRallyPoints;
  selectedSummary: {
    kind?: 'unit' | 'group' | 'building' | 'hq';
    title: string;
    subtitle: string;
    hp: number;
    maxHp: number;
    squadId?: number | null;
    unitGroups?: SelectedUnitGroup[];
    damage?: number;
    damageTypeLabel?: string;
    armorClassLabel?: string;
    range?: number;
    speed?: number;
    strengths?: string;
    weaknesses?: string;
    passengersCount?: number;
    passengersCap?: number;
    garrisonCount?: number;
    garrisonCap?: number;
    inCover?: boolean;
    onPlateau?: boolean;
    canUnload?: boolean;
    econLevel?: number;
    stance?: CombatStance | 'mixed';
    isPatrolling?: boolean;
    patrolWaypointsCount?: number;
  } | null;
  squadCounts: Record<number, number>;
  lastSquadFeedback: SquadFeedback | null;
  lastDockFeedback: DockFeedback | null;
  lastHqFeedback: HqFeedback | null;
  lastHotkeyHintsFeedback: HotkeyHintsFeedback | null;
  lastAutoUpgradeFeedback: AutoUpgradeFeedback | null;
  lastPatrolFeedback: PatrolFeedback | null;
  lastPingFeedback: PingFeedback | null;
  activeFormation: FormationType;
  formationSpacing: number;
  buildMode: BuildingType | null;
  patrolMode: boolean;
  patrolDraftCount: number;
  canPingAllies: boolean;
  pingMode: TacticalPingKind | null;
  activePing: TacticalPing | null;
  dockTab: DockTab;
  dockPage: number;
  showHotkeyHints: boolean;
  autoUpgradeHq: boolean;
  defaultAutoUpgradeHq: boolean;
  batchShortageMode: BatchShortageMode;
  productionQueue: ProductionQueueBatch[];
  goldExact: number;
  unitAutoSquad: Partial<Record<UnitId, number>>;
  gameSpeed: number;
  volume: number;
  muted: boolean;
  theme: UiTheme;
  stats: GameStats;
  playerUnitCount: number;
  enemyUnitCount: number;
  spectatingAfterDefeat: boolean;
  noticeText: string | null;
  notices: HudNoticeItem[];
  chatHistory: ChatHistoryEntry[];
}
