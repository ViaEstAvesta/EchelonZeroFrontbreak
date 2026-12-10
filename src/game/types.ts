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

export type ObstacleCountLevel = 'none' | 'low' | 'medium' | 'high' | 'max';
export type ObstacleSizeLevel = 'small' | 'normal' | 'large' | 'giant';
export type RockFormationStyle = 'mixed' | 'boulders' | 'ridges';
export type ObstacleCategoryId = 'rocks' | 'forests' | 'rubble';

export interface ObstacleCategorySetting {
  count: ObstacleCountLevel;
  size: ObstacleSizeLevel;
}

export interface MapObstacleSettings {
  rocks: ObstacleCategorySetting;
  forests: ObstacleCategorySetting;
  rubble: ObstacleCategorySetting;
  rockStyle: RockFormationStyle;
  rockStyleCustom?: boolean;
}

export type UiTheme = 'light' | 'dark' | 'night' | 'ocean';

export type UnitCategory = 'infantry' | 'vehicle' | 'air';
export type DockTab = UnitCategory | 'build';

export type VehicleSubType = 'car' | 'apc' | 'tank';
export type AirSubType =
  | 'plane'
  | 'attack_heli'
  | 'transport_heli'
  | 'support_plane'
  | 'gunship'
  | 'dropship';

export type DamageType = 'kinetic' | 'explosive' | 'ap' | 'aa' | 'thermal';

export type ArmorClass = 'infantry' | 'light' | 'heavy' | 'fortification';

export type SkyAltitude = 'low' | 'medium' | 'high';

export type TargetDomain = 'ground' | 'air' | 'both';

export type ProjectileKind =
  | 'bullet'
  | 'shell'
  | 'ap_shell'
  | 'grenade'
  | 'rocket'
  | 'missile'
  | 'tactical_missile'
  | 'cruise_missile'
  | 'nuke_missile'
  | 'bomb'
  | 'flame'
  | 'aa_missile'
  | 'flare';

export type FormationType = 'line' | 'column' | 'wedge' | 'dispersed' | 'current';

export type ObstacleType = 'rough' | 'rock' | 'tree' | 'boulder' | 'plateau';

export type BuildingType =
  | 'bunker'
  | 'pillbox'
  | 'relay_post'
  | 'at_turret'
  | 'sam_turret'
  | 'extractor'
  | 'radar_station'
  | 'repair_depot'
  | 'artillery_pos'
  | 'pro_station'
  | 'missile_silo'
  | 'nuke_silo';

export type HqBranchId = 'bastion' | 'barrage' | 'command';

export type HqFinalId =
  | 'bastion_citadel'
  | 'bastion_aegis'
  | 'barrage_salvo'
  | 'barrage_tactical'
  | 'command_industry'
  | 'command_orbital';

export type UnitId =
  // 12 Infantry (6 Line + 6 Special)
  | 'inf_scout'
  | 'inf_specops'
  | 'inf_mg'
  | 'inf_rpg'
  | 'inf_sniper'
  | 'inf_flamer'
  | 'inf_medic'
  | 'inf_engineer'
  | 'inf_manpads'
  | 'inf_radio'
  | 'inf_atgm'
  | 'inf_saboteur'
  // 12 Vehicles (6 Armored + 6 Artillery & Special)
  | 'veh_armored_car'
  | 'veh_apc'
  | 'veh_ifv'
  | 'veh_light_tank'
  | 'veh_sam'
  | 'veh_heavy_tank'
  | 'veh_mortar'
  | 'veh_command'
  | 'veh_spg'
  | 'veh_howitzer'
  | 'veh_mlrs'
  | 'veh_tos'
  // 12 Air (Page 0 Tactical + Page 1 Strategic)
  | 'air_transport_heli'
  | 'air_light_heli'
  | 'air_attack_heli'
  | 'air_fighter'
  | 'air_attacker'
  | 'air_bomber'
  | 'air_awacs'
  | 'air_ew'
  | 'air_dropship'
  | 'air_interceptor'
  | 'air_gunship'
  | 'air_strat_bomber';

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
  startGold: number | null; // null = default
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

export interface WeaponSpec {
  id: string;
  name: string;
  damage: number;
  damageType: DamageType;
  targetDomain: TargetDomain;
  targetAltitudes?: SkyAltitude[];
  altitudeDamageMult?: Partial<Record<SkyAltitude, number>>;
  range: number;
  reloadTime: number;
  splashRadius: number;
  arcing: boolean;
  ignoresCover?: boolean;
  projectileSpeed: number;
  projectileKind?: ProjectileKind;
  isInterceptableMissile?: boolean;
  burstCount?: number;
  burstInterval?: number;
  proxyBoosted?: boolean;
  signalerDamageMult?: number;
  fortificationDamageMult?: number;
}

export interface UnitSpec {
  id: UnitId;
  name: string;
  shortName: string;
  category: UnitCategory;
  subType?: VehicleSubType | AirSubType;
  page?: 0 | 1;
  requiredEconLevel?: EconLevel;
  cost: number;
  maxHp: number;
  speed: number;
  range: number;
  damage: number;
  damageType: DamageType;
  armorClass: ArmorClass;
  skyAltitude?: SkyAltitude;
  targetDomain: TargetDomain;
  targetAltitudes?: SkyAltitude[];
  altitudeDamageMult?: Partial<Record<SkyAltitude, number>>;
  reloadTime: number;
  splashRadius: number;
  arcing: boolean;
  ignoresCover?: boolean;
  transportCapacity?: number;
  canRepair?: boolean;
  healAuraRadius?: number;
  healRate?: number;
  repairAuraRadius?: number;
  repairAuraRate?: number;
  reloadAuraRadius?: number;
  reloadAuraBoost?: number;
  isSignaler?: boolean;
  proxyRadius?: number;
  proxyDuration?: number;
  proxyCooldown?: number;
  radarRadius?: number;
  isStealth?: boolean;
  stealthDetectRange?: number;
  requiresDeploy?: boolean;
  deployDuration?: number;
  proxyBoosted?: boolean;
  isInterceptableMissile?: boolean;
  burstCount?: number;
  burstInterval?: number;
  projectileKind?: ProjectileKind;
  weapons?: WeaponSpec[];
  dropsLightVehicle?: boolean;
  ewJamRadius?: number;
  airPassMode?: 'hover' | 'strafe' | 'orbit';
  priorityAirTargets?: UnitId[];
  flareCooldown?: number;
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
  page?: 0 | 1;
  cost: number;
  maxHp: number;
  radius: number;
  buildTime: number;
  requiredEconLevel?: EconLevel;
  maxPerFaction?: number;
  armorClass: ArmorClass;
  garrisonCapacity: number;
  blocksVehicles: boolean;
  blocksInfantry: boolean;
  slowsInfantry: boolean;
  coverBonus: number;
  rangeBonus: number;
  repairsVehicles: boolean;
  repairRadius?: number;
  healRateInfantry?: number;
  repairRateVehicle?: number;
  incomeBonus?: number;
  territoryRadiusBonus?: number;
  explosionRadius?: number;
  explosionDamage?: number;
  stealthDetectRange?: number;
  radarRadiusBoost?: number;
  proRadius?: number;
  proCooldown?: number;
  launchCost?: number;
  launchCooldown?: number;
  requiresProxyForFire?: boolean;
  nukeLockTime?: number;
  nukeRadius?: number;
  nukeDamage?: number;
  attackDamage: number;
  attackRange: number;
  attackReload: number;
  attackType?: DamageType;
  targetDomain?: TargetDomain;
  targetAltitudes?: SkyAltitude[];
  splashRadius?: number;
  arcing?: boolean;
  ignoresCover?: boolean;
  proxyBoosted?: boolean;
  projectileSpeed?: number;
  projectileKind?: ProjectileKind;
  weapons?: WeaponSpec[];
  visionRange: number;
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
  burned?: boolean;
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
  hqBranch?: HqBranchId | null;
  hqFinal?: HqFinalId | null;
  branchCooldown?: number;
  specialCooldown?: number;
  proInterceptCooldown?: number;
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
  weaponReloadTimers?: number[];
  turretAngle: number;
  hitFlash: number;
  buildProgress?: number;
  underConstruction?: boolean;
  isRuin?: boolean;
  ruinFade?: number;
  proCooldown?: number;
  siloCooldown?: number;
  siloMaxCooldown?: number;
  siloHatchOpen?: number;
  radarAngle?: number;
  recoil?: number;
}

export interface ProxyZone {
  id: string;
  faction: FactionId;
  sourceUnitId?: string | null;
  sourceKind: 'radio' | 'command' | 'orbital' | 'awacs' | 'pro';
  x: number;
  y: number;
  radius: number;
  ttl: number;
  maxTtl: number;
  revealsStealth?: boolean;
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

export interface SalvoBurstTask {
  remaining: number;
  timer: number;
  interval: number;
  weaponIndex: number;
  targetX: number;
  targetY: number;
  targetEntityId: string | null;
  shotIndex?: number;
  salvoTotal?: number;
  salvoHeading?: number;
}

export type UnitDeployState = 'packed' | 'deploying' | 'deployed' | 'packing';

export interface Unit {
  id: string;
  specId: UnitId;
  faction: FactionId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  turretAngle?: number;
  hp: number;
  maxHp: number;
  reloadTimer: number;
  weaponReloadTimers?: number[];
  deployState?: UnitDeployState;
  deployTimer?: number;
  proxyCooldown?: number;
  stealthRevealedTimer?: number;
  salvoQueue?: SalvoBurstTask[];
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
  coverKind?: 'bunker' | 'forest' | 'rubble' | 'ruins' | 'crater' | null;
  coverBonus?: number;
  onPlateau?: boolean;
  inShallows?: boolean;
  inForest?: boolean;
  repairedByDepot?: boolean;
  recoil?: number;
  flareCooldown?: number;
  airOrbitAngle?: number;
  airPassPhase?: 'approach' | 'overshoot';
  airPassUntil?: number;
  airPassAnchor?: Vec2 | null;
  ewJammed?: boolean;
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
  targetAltitudes?: SkyAltitude[];
  altitudeDamageMult?: Partial<Record<SkyAltitude, number>>;
  signalerDamageMult?: number;
  fortificationDamageMult?: number;
  splashRadius: number;
  arcing: boolean;
  ignoresCover: boolean;
  projectileKind?: ProjectileKind;
  isHoming?: boolean;
  isInterceptableMissile?: boolean;
  intercepted?: boolean;
  maxArcHeight?: number;
  isCruiseMissile?: boolean;
  isNuke?: boolean;
  sinusSeed?: number;
  pendingNukeId?: string;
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
  kind: 'spark' | 'smoke' | 'ring' | 'debris' | 'heal' | 'flame' | 'mushroom' | 'napalm' | 'flare';
}

export interface ScorchMark {
  x: number;
  y: number;
  radius: number;
  alpha: number;
  isNuclear?: boolean;
  isRadioactive?: boolean;
  craterRim?: boolean;
  age?: number;
}

export interface VehicleWreck {
  id: string;
  specId: UnitId;
  x: number;
  y: number;
  angle: number;
  radius: number;
  color: string;
  life: number;
  maxLife: number;
  smokeTimer: number;
}

export interface TreadTrack {
  x: number;
  y: number;
  angle: number;
  width: number;
  alpha: number;
}

export interface HeatFlare {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

export interface WaterRipple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
  life: number;
  maxLife: number;
}

export interface PendingNukeLaunch {
  id: string;
  faction: FactionId;
  siloId: string;
  x: number;
  y: number;
  sourceProxyId: string;
  sourceUnitId: string | null;
  timer: number;
  maxTimer: number;
  color: string;
  aborted?: boolean;
  abortedTimer?: number;
}

export interface NukeFlashEvent {
  x: number;
  y: number;
  timer: number;
  maxTimer: number;
  radius: number;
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
  obstacleSettings?: MapObstacleSettings;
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
  terrainRevision?: number;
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
  hqBranch?: HqBranchId | null;
  hqFinal?: HqFinalId | null;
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

export interface WeaponHudReadout {
  id: string;
  name: string;
  damage: number;
  damageTypeLabel: string;
  range: number;
  reloadTime: number;
  cooldownLeft: number;
  targetDomain: TargetDomain;
}

export type AbilityAimMode = 'proxy' | 'orbital' | 'tactical_missile' | 'silo_missile' | 'silo_nuke';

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
  obstacleSettings: MapObstacleSettings;
  useCustomObstacles: boolean;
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
  playerHqBranch: HqBranchId | null;
  playerHqFinal: HqFinalId | null;
  selectedUnitIds: string[];
  selectedBuildingId: string | null;
  selectedHqFaction: FactionId | null;
  hqRallyMode: HqRallyMode;
  playerRallyPoints: HqRallyPoints;
  abilityAimMode: AbilityAimMode | null;
  selectedSummary: {
    kind?: 'unit' | 'group' | 'building' | 'hq';
    specId?: UnitId;
    faction?: FactionId;
    title: string;
    subtitle: string;
    hp: number;
    maxHp: number;
    squadId?: number | null;
    unitGroups?: SelectedUnitGroup[];
    damage?: number;
    damageTypeLabel?: string;
    armorClassLabel?: string;
    skyAltitudeLabel?: string;
    weapons?: WeaponHudReadout[];
    range?: number;
    speed?: number;
    strengths?: string;
    weaknesses?: string;
    passengersCount?: number;
    passengersCap?: number;
    garrisonCount?: number;
    garrisonCap?: number;
    inCover?: boolean;
    coverKind?: 'bunker' | 'forest' | 'rubble' | 'ruins' | 'crater' | null;
    coverBonus?: number;
    onPlateau?: boolean;
    inShallows?: boolean;
    inForest?: boolean;
    canUnload?: boolean;
    econLevel?: number;
    hqBranch?: HqBranchId | null;
    hqFinal?: HqFinalId | null;
    hqSpecialCooldown?: number;
    hqSpecialMaxCooldown?: number;
    hqTerritoryRadius?: number;
    isStealth?: boolean;
    stealthRevealed?: boolean;
    isSignaler?: boolean;
    proxyCooldown?: number;
    proxyMaxCooldown?: number;
    requiresDeploy?: boolean;
    deployState?: UnitDeployState;
    deployProgress?: number;
    underConstruction?: boolean;
    buildProgress?: number;
    stance?: CombatStance | 'mixed';
    isPatrolling?: boolean;
    patrolWaypointsCount?: number;
    buildingType?: BuildingType;
    buildingCountForFaction?: number;
    buildingMaxPerFaction?: number;
    siloCooldown?: number;
    siloMaxCooldown?: number;
    siloLaunchCost?: number;
    launchCost?: number;
    siloCanLaunch?: boolean;
    canFireSiloNow?: boolean;
    siloRequiresProxy?: boolean;
    requiresProxyForFire?: boolean;
    cargoUnitName?: string | null;
    cargoLabel?: string | null;
    dropsLightVehicle?: boolean;
    ewJamRadius?: number;
    ewJammed?: boolean;
    radarBoosted?: boolean;
    incomeBonus?: number;
    proCooldown?: number;
    proMaxCooldown?: number;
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
  buildingCounts: Partial<Record<BuildingType, number>>;
  pendingNukes: PendingNukeLaunch[];
  activeNukes?: { x: number; y: number; countdown: number; faction: FactionId }[];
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
