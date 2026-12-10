import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import {
  RefreshCw,
  Play,
  Shield,
  Crosshair,
  Settings,
  SlidersHorizontal,
  Map as MapIcon,
  Palette,
  Swords,
  Compass,
  Target,
  BookOpen,
  Power,
  ChevronRight,
  Construction,
  Volume2,
  VolumeX,
  Minus,
  Plus,
  Copy,
  Check,
  Pencil,
  Sparkles,
  Trees,
  Mountain,
  Layers,
  Shuffle,
  Waves,
  Flag,
  Users,
  AlertTriangle,
  RotateCcw,
  Scale,
  Skull,
  X,
  Eye,
} from 'lucide-react';
import { soundEngine } from '../game/audio';
import {
  BATTLE_MODE_LABELS,
  COVER_DENSITY_OPTIONS,
  DIFFICULTY_LABELS,
  FACTION_COLORS,
  ISLAND_SHAPE_LABELS,
  MAP_SIZE_CONFIGS,
  TEAM_BADGE_COLORS,
  TEAM_IDS,
  TERRAIN_TEMPLATE_LABELS,
  TERRAIN_TEMPLATE_OPTIONS,
  ThemePalette,
  UI_THEMES,
} from '../game/catalog';
import { hasAtLeastTwoTeams } from '../game/combat';
import {
  BatchShortageMode,
  BattleMode,
  BotConfig,
  CoverDensity,
  Difficulty,
  EconLevel,
  EconomySpeedMultiplier,
  IslandShape,
  MapSizeLevel,
  MapObstacleSettings,
  ObserverBattleFormat,
  ObstacleCategoryId,
  ObstacleCountLevel,
  ObstacleSizeLevel,
  PlayerConfig,
  RockFormationStyle,
  StartingUnitsMap,
  TeamId,
  TerrainTemplate,
  UiTheme,
  UnitCategory,
} from '../game/types';
import { AdvancedSettingsPanel, ModifiersWipPanel } from './AdvancedSettingsPanel';
import { BrandWordmark } from './BrandWordmark';
import {
  LuxuryOptionButton,
  SectionSurface,
  TacticalSheen,
  useOneShotSheen,
} from './MenuControls';
import { SettingsContent } from './SettingsModal';

export type MenuView =
  | 'main'
  | 'skirmish'
  | 'advanced'
  | 'modifiers'
  | 'campaign'
  | 'range'
  | 'arsenal'
  | 'settings';

interface TitleScreenProps {
  seed: number;
  mapSize: MapSizeLevel;
  islandShape: IslandShape;
  terrainTemplate: TerrainTemplate;
  resolvedTerrain: Exclude<TerrainTemplate, 'random'>;
  coverDensity: CoverDensity;
  obstacleSettings: MapObstacleSettings;
  useCustomObstacles: boolean;
  difficulty: Difficulty;
  battleMode: BattleMode;
  observerFormat: ObserverBattleFormat;
  playerTeam: TeamId;
  useCustomBots: boolean;
  economySpeed: EconomySpeedMultiplier;
  fogOfWar: boolean;
  botCount: number;
  maxBots: number;
  playerColor: string;
  playerConfig: PlayerConfig;
  botConfigs: BotConfig[];
  theme: UiTheme;
  volume: number;
  muted: boolean;
  defaultAutoUpgradeHq: boolean;
  batchShortageMode: BatchShortageMode;
  onChangeDifficulty: (d: Difficulty) => void;
  onChangeBattleMode: (mode: BattleMode) => void;
  onChangeObserverFormat: (fmt: ObserverBattleFormat) => void;
  onChangePlayerTeam: (team: TeamId) => void;
  onChangeBotCount: (n: number) => void;
  onChangeMapSize: (s: MapSizeLevel) => void;
  onChangeSeed: (seed: number) => void;
  onChangeTerrainTemplate: (tpl: TerrainTemplate) => void;
  onChangeCoverDensity: (density: CoverDensity) => void;
  onChangeObstacleCount: (category: ObstacleCategoryId, count: ObstacleCountLevel) => void;
  onChangeObstacleSize: (category: ObstacleCategoryId, size: ObstacleSizeLevel) => void;
  onChangeRockStyle: (style: RockFormationStyle) => void;
  onChangePlayerColor: (hex: string) => void;
  onChangePlayerConfig: (patch: Partial<PlayerConfig>) => void;
  onToggleCustomBots: (enabled: boolean) => void;
  onChangeBotConfig: (index: number, patch: Partial<BotConfig>) => void;
  onChangeEconomySpeed: (speed: EconomySpeedMultiplier) => void;
  onSetEconomySpeedForTeam: (team: TeamId, speed: EconomySpeedMultiplier) => void;
  onChangeFogOfWar: (enabled: boolean) => void;
  onSetStartEconLevelForAll: (level: EconLevel) => void;
  onSetStartEconLevelForTeam: (team: TeamId, level: EconLevel) => void;
  onSetStartingUnitsForAll: (units: StartingUnitsMap) => void;
  onSetStartingUnitsForTeam: (team: TeamId, units: StartingUnitsMap) => void;
  onResetAdvancedSettings: () => void;
  onRegenerateMap: () => void;
  onChangeVolume: (v: number) => void;
  onToggleMute: () => void;
  onChangeTheme: (t: UiTheme) => void;
  onChangeDefaultAutoUpgradeHq: (enabled: boolean) => void;
  onChangeBatchShortageMode: (mode: BatchShortageMode) => void;
  onExitToSplash: () => void;
  onStart: () => void;
  onActiveViewChange?: (view: MenuView, inSkirmishFlow: boolean) => void;
  observerMode: boolean;
  demoSpeed: number;
  onToggleObserverMode: () => void;
  onChangeDemoSpeed: (speed: number) => void;
  onRegenerateDemoBattle: () => void;
}

interface MenuCommandButtonProps {
  indexNum: string;
  label: string;
  hoverLabel?: string;
  sublabel: string;
  icon: ReactNode;
  accentColor: string;
  isDark: boolean;
  panelSubBg: string;
  panelBorder: string;
  textPrimary: string;
  textMuted: string;
  primary?: boolean;
  danger?: boolean;
  index: number;
  onClick: () => void;
}

function MenuCommandButton({
  indexNum,
  label,
  hoverLabel,
  sublabel,
  icon,
  accentColor,
  isDark,
  panelSubBg,
  panelBorder,
  textPrimary,
  textMuted,
  primary = false,
  danger = false,
  index,
  onClick,
}: MenuCommandButtonProps) {
  const [hovered, setHovered] = useState(false);
  const cmdSheen = useOneShotSheen();

  const idleBg = primary
    ? isDark
      ? 'linear-gradient(125deg, rgba(229,181,92,0.12) 0%, rgba(255,255,255,0.03) 55%, rgba(255,255,255,0.015) 100%)'
      : 'linear-gradient(125deg, rgba(212,162,74,0.16) 0%, rgba(255,255,255,0.55) 60%, rgba(240,238,230,0.45) 100%)'
    : isDark
      ? 'linear-gradient(125deg, rgba(255,255,255,0.045) 0%, rgba(255,255,255,0.015) 100%)'
      : panelSubBg;

  const hoverBg = danger
    ? 'linear-gradient(125deg, #27070D 0%, #3E0B14 60%, #1F050A 100%)'
    : primary
      ? isDark
        ? 'linear-gradient(125deg, rgba(229,181,92,0.22) 0%, rgba(255,255,255,0.06) 100%)'
        : 'linear-gradient(125deg, rgba(212,162,74,0.24) 0%, rgba(255,255,255,0.88) 100%)'
      : isDark
        ? 'linear-gradient(125deg, rgba(255,255,255,0.095) 0%, rgba(229,181,92,0.06) 100%)'
        : 'linear-gradient(125deg, rgba(255,255,255,0.92) 0%, rgba(229,181,92,0.12) 100%)';

  const activeAccent = danger ? '#EF4444' : primary ? '#E5B55C' : accentColor;

  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => {
        setHovered(true);
        cmdSheen.triggerSheen();
      }}
      onMouseLeave={() => setHovered(false)}
      onFocus={cmdSheen.triggerSheen}
      style={{
        animationDelay: `${130 + index * 58}ms`,
        background: hovered ? hoverBg : idleBg,
        borderColor: hovered
          ? danger
            ? '#B91C1C'
            : activeAccent
          : primary
            ? 'rgba(212, 162, 74, 0.48)'
            : panelBorder,
        color: hovered && danger ? '#FECACA' : textPrimary,
        boxShadow: hovered
          ? danger
            ? '0 10px 24px rgba(127, 29, 29, 0.42), inset 0 1px 0 rgba(248, 113, 113, 0.25)'
            : primary
              ? '0 10px 24px rgba(0, 0, 0, 0.2), inset 0 1px 0 rgba(229, 181, 92, 0.35)'
              : '0 8px 20px rgba(0, 0, 0, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.22)'
          : primary
            ? 'inset 0 1px 0 rgba(229, 181, 92, 0.22)'
            : 'inset 0 1px 0 rgba(255, 255, 255, 0.08)',
      }}
      className="animate-menu-stagger group relative w-full rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] active:scale-[0.99] overflow-hidden"
    >
      {/* Non-interruptible Specular Light Sheen on Hover */}
      <TacticalSheen
        sheenKey={cmdSheen.sheenKey}
        onDone={cmdSheen.clearSheen}
        tint={danger ? 'white' : 'brass'}
        variant={primary ? 'dual-prism' : 'razor-brass'}
      />

      {/* Left Precision Tactical Rail */}
      <span
        aria-hidden="true"
        className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
        style={{
          backgroundColor: activeAccent,
          opacity: hovered ? 1 : primary ? 0.65 : 0,
          transform: hovered ? 'scaleY(1)' : primary ? 'scaleY(0.55)' : 'scaleY(0.2)',
        }}
      />

      {/* Inner Content Gently Shifts Right on Hover Without Overflowing Button Bounds */}
      <div
        className="relative z-10 flex items-center gap-3 min-w-0 flex-1 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
        style={{ transform: hovered ? 'translateX(3px)' : 'translateX(0)' }}
      >
        {/* Editorial Index Column */}
        <span
          className="font-mono-tabular text-[11px] font-bold tracking-wider transition-colors duration-300 w-5 text-center shrink-0"
          style={{
            color: hovered ? activeAccent : primary ? '#C9963B' : textMuted,
          }}
        >
          {indexNum}
        </span>

        {/* Precision Icon Housing */}
        <div
          className="w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
          style={{
            backgroundColor: hovered
              ? danger
                ? 'rgba(127, 29, 29, 0.55)'
                : isDark
                  ? 'rgba(15, 20, 29, 0.85)'
                  : 'rgba(20, 22, 26, 0.08)'
              : isDark
                ? 'rgba(15, 20, 29, 0.55)'
                : 'rgba(20, 22, 26, 0.045)',
            borderColor: hovered ? activeAccent : panelBorder,
            color: hovered ? activeAccent : danger ? '#DC2626' : primary ? '#C9963B' : textPrimary,
            transform: hovered ? 'scale(1.06)' : 'scale(1)',
          }}
        >
          {icon}
        </div>

        <div className="min-w-0 flex-1 text-left">
          {/* Kinetic Dual-Layer Text Morph + Micro-Tracking Expansion */}
          <div className="relative h-5 overflow-hidden">
            <span
              className={`block font-display text-[17px] font-semibold leading-5 whitespace-nowrap transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                hoverLabel && hovered
                  ? '-translate-y-full opacity-0 blur-[2px] tracking-[0.08em]'
                  : hovered
                    ? 'translate-y-0 opacity-100 blur-0 tracking-[0.07em]'
                    : 'translate-y-0 opacity-100 blur-0 tracking-[0.03em]'
              }`}
            >
              {label}
            </span>
            {hoverLabel && (
              <span
                aria-hidden={!hovered}
                style={{ color: activeAccent }}
                className={`absolute inset-0 block font-display text-[17px] font-semibold leading-5 whitespace-nowrap transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  hovered
                    ? 'translate-y-0 opacity-100 blur-0 tracking-[0.07em]'
                    : 'translate-y-full opacity-0 blur-[2px] tracking-[0.02em]'
                }`}
              >
                {hoverLabel}
              </span>
            )}
          </div>

          <div
            className="text-[11px] truncate transition-colors duration-300 mt-0.5"
            style={{ color: hovered && danger ? '#FCA5A5' : textMuted }}
          >
            {sublabel}
          </div>

          {/* Animated Underline Accent Trace */}
          <div className="mt-1 h-[1px] w-full overflow-hidden">
            <div
              className="h-full w-20 origin-left transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
              style={{
                background: `linear-gradient(90deg, ${activeAccent}, transparent)`,
                transform: hovered ? 'scaleX(1)' : 'scaleX(0)',
              }}
            />
          </div>
        </div>
      </div>

      <ChevronRight
        className="relative z-10 w-4 h-4 shrink-0 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]"
        style={{
          color: hovered ? activeAccent : textMuted,
          transform: hovered ? 'translateX(2px)' : 'translateX(0)',
          opacity: hovered ? 1 : 0.55,
        }}
      />
    </button>
  );
}

interface BuildVersionBadgeProps {
  isDark: boolean;
  textPrimary: string;
  playerColor: string;
  hidden: boolean;
}

function BuildVersionBadge({ isDark, textPrimary, playerColor, hidden }: BuildVersionBadgeProps) {
  const [isAnimActive, setIsAnimActive] = useState(false);
  const hoveredRef = useRef(false);
  const cooldownUntilRef = useRef(0);
  const deferredTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (hidden) {
      hoveredRef.current = false;
      if (deferredTimerRef.current !== null) {
        window.clearTimeout(deferredTimerRef.current);
        deferredTimerRef.current = null;
      }
    }
  }, [hidden]);

  useEffect(() => {
    return () => {
      if (deferredTimerRef.current !== null) {
        window.clearTimeout(deferredTimerRef.current);
      }
    };
  }, []);

  const clearDeferred = () => {
    if (deferredTimerRef.current !== null) {
      window.clearTimeout(deferredTimerRef.current);
      deferredTimerRef.current = null;
    }
  };

  const handleEnter = () => {
    hoveredRef.current = true;
    clearDeferred();
    if (isAnimActive) return;

    const remaining = cooldownUntilRef.current - performance.now();
    if (remaining > 0) {
      deferredTimerRef.current = window.setTimeout(() => {
        deferredTimerRef.current = null;
        if (hoveredRef.current) {
          setIsAnimActive(true);
        }
      }, remaining);
      return;
    }
    setIsAnimActive(true);
  };

  const handleLeave = () => {
    hoveredRef.current = false;
    clearDeferred();
  };

  const handleAnimationIteration = () => {
    if (!hoveredRef.current) {
      setIsAnimActive(false);
      cooldownUntilRef.current = performance.now() + 260;
    }
  };

  return (
    <div
      data-testid="build-version-wrapper"
      aria-hidden={hidden}
      className={`transition-[opacity,transform,filter] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        hidden
          ? 'opacity-0 translate-y-3 scale-95 blur-[4px] pointer-events-none'
          : 'opacity-100 translate-y-0 scale-100 blur-0 pointer-events-auto delay-75'
      }`}
    >
      <button
        type="button"
        data-testid="build-version-button"
        data-menu-interactive={hidden ? undefined : 'true'}
        tabIndex={hidden ? -1 : 0}
        onClick={() => soundEngine.playClick(680)}
        onMouseEnter={handleEnter}
        onMouseLeave={handleLeave}
        onFocus={handleEnter}
        onBlur={handleLeave}
        style={{
          background: isDark
            ? 'linear-gradient(135deg, rgba(24, 29, 39, 0.92), rgba(16, 20, 28, 0.9))'
            : 'linear-gradient(135deg, rgba(247, 246, 241, 0.94), rgba(235, 233, 224, 0.92))',
          borderColor: isAnimActive
            ? '#E5B55C'
            : isDark
              ? 'rgba(201, 150, 59, 0.36)'
              : 'rgba(20, 22, 26, 0.22)',
          color: textPrimary,
          boxShadow: isAnimActive
            ? isDark
              ? '0 12px 28px rgba(0,0,0,0.45), 0 0 18px rgba(201,150,59,0.22), inset 0 1px 0 rgba(255,255,255,0.12)'
              : '0 12px 28px rgba(15,23,42,0.18), 0 0 16px rgba(201,150,59,0.18), inset 0 1px 0 rgba(255,255,255,0.85)'
            : isDark
              ? '0 10px 26px rgba(0,0,0,0.38), inset 0 1px 0 rgba(255,255,255,0.07)'
              : '0 10px 24px rgba(15,23,42,0.14), inset 0 1px 0 rgba(255,255,255,0.8)',
        }}
        className={`build-badge-btn ${
          isAnimActive ? 'is-animating' : ''
        } animate-hint-enter group relative overflow-hidden rounded-lg border px-3.5 py-2 flex items-center gap-2.5 cursor-pointer transition-[border-color,box-shadow,transform] duration-[800ms] ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] ${
          hidden ? 'pointer-events-none' : 'pointer-events-auto'
        }`}
      >
        {/* Soft Ambient Brass Glow Halo (fades out gracefully over 850ms after cycle completes) */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 transition-opacity duration-[850ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isAnimActive ? 'opacity-100' : 'opacity-0'
          }`}
          style={{
            background:
              'radial-gradient(circle at 22% 50%, rgba(229,181,92,0.22), rgba(201,150,59,0.06) 55%, transparent 80%)',
          }}
        />

        {/* Continuous Diagonal Light Sheen */}
        <span
          aria-hidden="true"
          className="build-badge-sheen pointer-events-none absolute inset-y-0 left-0 w-10"
          style={{
            background:
              'linear-gradient(90deg, transparent, rgba(229,181,92,0.32), rgba(255,255,255,0.28), transparent)',
          }}
        />

        {/* Inset Brass Corner Pins (strictly inside outer rounded border) */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-[5px] left-[5px] w-[6px] h-[6px] border-t border-l border-[#C9963B]/75 rounded-tl-[1px]"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-[5px] right-[5px] w-[6px] h-[6px] border-b border-r border-[#C9963B]/75 rounded-br-[1px]"
        />

        {/* Synchronized Rotating Emblem (finishes loop gracefully on leave) */}
        <span className="relative w-5 h-5 flex items-center justify-center shrink-0">
          <span
            aria-hidden="true"
            className="build-badge-pulse absolute -inset-0.5 rounded-full blur-[4px]"
            style={{ backgroundColor: '#C9963B' }}
          />
          <span
            aria-hidden="true"
            onAnimationIteration={handleAnimationIteration}
            className="build-badge-rotor absolute inset-0 rounded-full border border-dashed border-[#E5B55C]/80"
          />
          <span
            aria-hidden="true"
            className="build-badge-core w-2.5 h-2.5 rounded-[2px] border transition-colors duration-500"
            style={{
              borderColor: '#E5B55C',
              backgroundColor: playerColor,
            }}
          />
        </span>

        <span className="relative z-10 flex items-baseline gap-1.5 leading-none">
          <span
            className="font-display text-[11px] font-bold tracking-[0.16em]"
            style={{ color: '#C9963B' }}
          >
            BUILD
          </span>
          <span className="font-mono-tabular text-[11px] font-bold tracking-wider">
            v0.9.4
          </span>
        </span>
      </button>
    </div>
  );
}

const WIP_DETAILS: Record<
  'campaign' | 'range' | 'arsenal',
  { title: string; subtitle: string; summary: string; icon: 'compass' | 'target' | 'book' }
> = {
  campaign: {
    title: 'КАМПАНИЯ',
    subtitle: 'Операции на архипелаге',
    summary:
      'Серия сюжетных высадок с изменяющимися погодными условиями, особыми задачами штаба и поэтапным захватом островов.',
    icon: 'compass',
  },
  range: {
    title: 'ПОЛИГОН · ОБУЧЕНИЕ',
    subtitle: 'Тактическая подготовка',
    summary:
      'Интерактивный учебный сектор для отработки построений, взаимодействия родов войск, высадки десанта и обороны береговой линии.',
    icon: 'target',
  },
  arsenal: {
    title: 'АРСЕНАЛ · СПРАВОЧНИК',
    subtitle: 'Каталог техники и укреплений',
    summary:
      'Подробные тактико-технические характеристики всех 22 боевых единиц, 6 типов укреплений и матрицы бронепробития.',
    icon: 'book',
  },
};

interface SkirmishTabButtonProps {
  id: 'classic' | 'special';
  label: string;
  sub: string;
  icon: ReactNode;
  active: boolean;
  palette: ThemePalette;
  onClick: () => void;
}

function SkirmishTabButton({
  id,
  label,
  sub,
  icon,
  active,
  palette,
  onClick,
}: SkirmishTabButtonProps) {
  const { sheenKey, triggerSheen, clearSheen } = useOneShotSheen();

  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      data-testid={`skirmish-tab-${id}`}
      onMouseEnter={triggerSheen}
      onFocus={triggerSheen}
      onClick={onClick}
      style={{
        backgroundColor: 'transparent',
        borderColor: active ? '#E5B55C' : 'transparent',
        color: active ? palette.textPrimary : palette.textMuted,
        boxShadow: active
          ? '0 8px 20px rgba(0,0,0,0.18), inset 0 1px 0 rgba(255,255,255,0.2)'
          : 'none',
      }}
      className="group relative overflow-hidden rounded-lg border px-3.5 py-2.5 flex items-center gap-3 cursor-pointer transition-[border-color,box-shadow,transform,color] duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#E5B55C]/65 hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.985]"
    >
      {/* Opacity-crossfaded Active Tab Background (never snaps when switching tabs) */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          active ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          background: palette.isDark
            ? 'linear-gradient(135deg, rgba(229,181,92,0.24) 0%, rgba(28,34,46,0.92) 100%)'
            : 'linear-gradient(135deg, rgba(212,162,74,0.28) 0%, rgba(255,255,255,0.94) 100%)',
        }}
      />

      {/* Smooth ambient hover glow overlay */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-400 ease-out"
        style={{
          background: active
            ? 'radial-gradient(circle at 30% 0%, rgba(255,255,255,0.18), transparent 72%)'
            : 'radial-gradient(circle at 30% 50%, rgba(229,181,92,0.18), transparent 75%)',
        }}
      />

      {/* Non-interruptible Dual-Prism Optical Glint that always completes smoothly */}
      <TacticalSheen
        sheenKey={sheenKey}
        onDone={clearSheen}
        tint={active ? 'white' : 'brass'}
        variant="dual-prism"
      />

      {/* Precision bottom brass highlight rail */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-0 left-3 right-3 h-[2px] rounded-full transition-all duration-350 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          active ? 'opacity-95 scale-x-100' : 'opacity-0 scale-x-0 group-hover:opacity-45 group-hover:scale-x-75'
        }`}
        style={{
          background: 'linear-gradient(90deg, transparent, #E5B55C, transparent)',
        }}
      />

      <span
        className="relative z-10 w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 transition-all duration-350 group-hover:scale-105"
        style={{
          backgroundColor: active
            ? palette.isDark
              ? 'rgba(15,20,29,0.88)'
              : 'rgba(20,22,26,0.08)'
            : palette.isDark
              ? 'rgba(255,255,255,0.03)'
              : 'rgba(20,22,26,0.04)',
          borderColor: active ? '#E5B55C' : palette.panelBorder,
          color: active ? '#E5B55C' : palette.textMuted,
        }}
      >
        {icon}
      </span>
      <div className="relative z-10 min-w-0 text-left">
        <div className="font-display text-sm font-bold tracking-[0.12em] leading-none">
          {label}
        </div>
        <div className="text-[10px] mt-1 leading-none truncate" style={{ color: palette.textMuted }}>
          {sub}
        </div>
      </div>
    </button>
  );
}

export function TitleScreen({
  seed,
  mapSize,
  islandShape,
  terrainTemplate,
  resolvedTerrain,
  coverDensity,
  obstacleSettings,
  useCustomObstacles,
  difficulty,
  battleMode,
  observerFormat,
  playerTeam,
  useCustomBots,
  economySpeed,
  fogOfWar,
  botCount,
  maxBots,
  playerColor,
  playerConfig,
  botConfigs,
  theme,
  volume,
  muted,
  defaultAutoUpgradeHq,
  batchShortageMode,
  onChangeDifficulty,
  onChangeBattleMode,
  onChangeObserverFormat,
  onChangePlayerTeam,
  onChangeBotCount,
  onChangeMapSize,
  onChangeSeed,
  onChangeTerrainTemplate,
  onChangeCoverDensity,
  onChangeObstacleCount,
  onChangeObstacleSize,
  onChangeRockStyle,
  onChangePlayerColor,
  onChangePlayerConfig,
  onToggleCustomBots: _onToggleCustomBots,
  onChangeBotConfig,
  onChangeEconomySpeed,
  onSetEconomySpeedForTeam,
  onChangeFogOfWar,
  onSetStartEconLevelForAll,
  onSetStartEconLevelForTeam,
  onSetStartingUnitsForAll,
  onSetStartingUnitsForTeam,
  onResetAdvancedSettings,
  onRegenerateMap,
  onChangeVolume,
  onToggleMute,
  onChangeTheme,
  onChangeDefaultAutoUpgradeHq,
  onChangeBatchShortageMode,
  onExitToSplash,
  onStart,
  onActiveViewChange,
  observerMode,
  demoSpeed,
  onToggleObserverMode,
  onChangeDemoSpeed,
  onRegenerateDemoBattle,
}: TitleScreenProps) {
  const [activeView, setActiveView] = useState<MenuView>('main');
  const [displayedView, setDisplayedView] = useState<MenuView>('main');
  const [inSkirmishFlow, setInSkirmishFlow] = useState(false);
  const [transitionStage, setTransitionStage] = useState<'idle' | 'out' | 'in'>('idle');
  const [skirmishTab, setSkirmishTab] = useState<'classic' | 'special'>('classic');
  const [seedEditing, setSeedEditing] = useState(false);
  const [seedDraft, setSeedDraft] = useState(String(seed));
  const [seedCopied, setSeedCopied] = useState(false);
  const [mapRegenAnimKey, setMapRegenAnimKey] = useState(0);
  const [balanceAnimKey, setBalanceAnimKey] = useState(0);
  const [terrainDescKey, setTerrainDescKey] = useState(0);
  const [colorPulse, setColorPulse] = useState<{ id: string; key: number }>({ id: '', key: 0 });
  const [sweepKey, setSweepKey] = useState(0);
  const [mainAnimKey, setMainAnimKey] = useState(0);
  const [regenAnimKey, setRegenAnimKey] = useState(0);
  const [reshufflePulseKey, setReshufflePulseKey] = useState(0);
  const [reshuffledCount, setReshuffledCount] = useState<number | null>(null);
  const [unitsScope, setUnitsScope] = useState<'participant' | 'all' | 'team'>('participant');
  const [unitsTarget, setUnitsTarget] = useState<'player' | number>('player');
  const [unitsTeamTarget, setUnitsTeamTarget] = useState<TeamId>(1);
  const [unitsCategory, setUnitsCategory] = useState<UnitCategory>('infantry');

  const regenSheen = useOneShotSheen();
  const balanceSheen = useOneShotSheen();
  const advSheen = useOneShotSheen();
  const startSheen = useOneShotSheen();
  const specialBackSheen = useOneShotSheen();
  const backBtnSheen = useOneShotSheen();
  const gearSheen = useOneShotSheen();
  const seedCopySheen = useOneShotSheen();
  const seedEditSheen = useOneShotSheen();
  const seedApplySheen = useOneShotSheen();
  const seedCancelSheen = useOneShotSheen();

  const shellRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLDivElement | null>(null);
  const bodyContentRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const [panelHeight, setPanelHeight] = useState<number | null>(null);
  const [isViewportClamped, setIsViewportClamped] = useState(false);
  const [enableHeightAnim, setEnableHeightAnim] = useState(false);

  type NavNode = { view: MenuView };
  const navStackRef = useRef<NavNode[]>([{ view: 'main' }]);
  const activeViewRef = useRef<MenuView>(activeView);
  activeViewRef.current = activeView;
  const observerModeRef = useRef<boolean>(observerMode);
  observerModeRef.current = observerMode;
  const ignorePopCountRef = useRef(0);
  const historyDepthRef = useRef(0);
  const lastBackHandledAtRef = useRef(0);
  const transitionTimersRef = useRef<number[]>([]);

  const difficulties: Difficulty[] = ['easy', 'medium', 'hard', 'extreme'];
  const botCounts = Array.from({ length: maxBots }, (_, i) => i + 1);
  const palette = UI_THEMES[theme];
  const sizeCfg = MAP_SIZE_CONFIGS[mapSize];

  useEffect(() => {
    if (!seedEditing) {
      setSeedDraft(String(seed));
    }
  }, [seed, seedEditing]);

  useEffect(() => {
    if (battleMode === 'observer') {
      if (unitsTarget === 'player' || (typeof unitsTarget === 'number' && unitsTarget >= botCount)) {
        setUnitsTarget(0);
      }
    } else if (typeof unitsTarget === 'number' && unitsTarget >= botCount) {
      setUnitsTarget('player');
    }
  }, [battleMode, botCount, unitsTarget]);

  useEffect(() => {
    const isTeamFmt =
      battleMode === 'team' || (battleMode === 'observer' && observerFormat === 'team');
    if (!isTeamFmt && unitsScope === 'team') {
      setUnitsScope('participant');
    }
  }, [battleMode, observerFormat, unitsScope]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const clearTransitionTimers = () => {
    for (const id of transitionTimersRef.current) {
      window.clearTimeout(id);
    }
    transitionTimersRef.current = [];
  };

  useEffect(() => {
    onActiveViewChange?.('main', false);
    return () => clearTransitionTimers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Measure natural header + body content height so outer window resizes smoothly without scrollbar flashes
  useLayoutEffect(() => {
    const shellEl = shellRef.current;
    const headerEl = headerRef.current;
    const contentEl = bodyContentRef.current;
    if (!shellEl || !headerEl || !contentEl) return;

    const measure = () => {
      const style = window.getComputedStyle(shellEl);
      const padTop = parseFloat(style.paddingTop) || 0;
      const padBottom = parseFloat(style.paddingBottom) || 0;
      const rowGap = parseFloat(style.rowGap) || 14;
      const borderY =
        (parseFloat(style.borderTopWidth) || 0) + (parseFloat(style.borderBottomWidth) || 0);
      const maxH = Math.max(260, window.innerHeight - 96);
      const naturalH = Math.ceil(
        padTop + padBottom + borderY + rowGap + headerEl.offsetHeight + contentEl.offsetHeight
      );
      const clampedOut = naturalH > maxH;
      const clamped = clampedOut ? maxH : naturalH;
      setIsViewportClamped((prev) => (prev === clampedOut ? prev : clampedOut));
      setPanelHeight((prev) => (prev === clamped ? prev : clamped));
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(headerEl);
    ro.observe(contentEl);
    window.addEventListener('resize', measure);

    let rafId = 0;
    if (!enableHeightAnim) {
      rafId = requestAnimationFrame(() => setEnableHeightAnim(true));
    }

    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measure);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [
    displayedView,
    skirmishTab,
    enableHeightAnim,
    botCount,
    battleMode,
    observerFormat,
    useCustomBots,
    unitsScope,
    unitsTarget,
    unitsTeamTarget,
    unitsCategory,
    seedEditing,
  ]);

  const runViewTransition = (target: MenuView) => {
    if (target === activeViewRef.current) return;
    clearTransitionTimers();

    const nextInSkirmishFlow = navStackRef.current.some((n) => n.view === 'skirmish');
    setInSkirmishFlow(nextInSkirmishFlow);
    setActiveView(target);
    activeViewRef.current = target;
    onActiveViewChange?.(target, nextInSkirmishFlow);
    setSweepKey((k) => k + 1);
    setTransitionStage('out');

    const swapTimer = window.setTimeout(() => {
      if (target === 'main') {
        setMainAnimKey((k) => k + 1);
      }
      setDisplayedView(target);
      setTransitionStage('in');
      const settleTimer = window.setTimeout(() => {
        setTransitionStage('idle');
      }, 340);
      transitionTimersRef.current.push(settleTimer);
    }, 200);
    transitionTimersRef.current.push(swapTimer);
  };

  const pushNavNode = (node: NavNode) => {
    const current = navStackRef.current[navStackRef.current.length - 1];
    if (current && current.view === node.view) return;
    navStackRef.current = [...navStackRef.current, node];
    try {
      window.history.pushState({ echelonMenuDepth: navStackRef.current.length - 1 }, '');
      historyDepthRef.current += 1;
    } catch {
      // Ignore restricted history environments
    }
  };

  const openSubmenu = (target: Exclude<MenuView, 'main'>) => {
    soundEngine.playClick(600);
    pushNavNode({ view: target });
    runViewTransition(target);
  };

  const stepBack = (fromPopState = false) => {
    if (navStackRef.current.length <= 1) {
      if (activeViewRef.current !== 'main') {
        resetToMain(fromPopState);
      }
      return;
    }

    soundEngine.playClick(470);
    const nextStack = navStackRef.current.slice(0, -1);
    const prevNode = nextStack[nextStack.length - 1] ?? { view: 'main' as MenuView };
    navStackRef.current = nextStack;

    if (!fromPopState && historyDepthRef.current > 0) {
      historyDepthRef.current -= 1;
      ignorePopCountRef.current += 1;
      try {
        window.history.back();
      } catch {
        ignorePopCountRef.current = Math.max(0, ignorePopCountRef.current - 1);
      }
    } else if (fromPopState && historyDepthRef.current > 0) {
      historyDepthRef.current -= 1;
    }

    runViewTransition(prevNode.view);
  };

  const resetToMain = (fromPopState = false) => {
    const isAtRoot = activeViewRef.current === 'main' && navStackRef.current.length <= 1;
    if (isAtRoot) return;

    soundEngine.playClick(450);
    navStackRef.current = [{ view: 'main' }];

    if (!fromPopState && historyDepthRef.current > 0) {
      const depth = historyDepthRef.current;
      historyDepthRef.current = 0;
      ignorePopCountRef.current += 1;
      try {
        window.history.go(-depth);
      } catch {
        ignorePopCountRef.current = Math.max(0, ignorePopCountRef.current - 1);
      }
    } else if (fromPopState && historyDepthRef.current > 0) {
      historyDepthRef.current = 0;
    }

    runViewTransition('main');
  };

  // Intercept browser popstate (step-by-step), mouse back (button === 3, step-by-step), Escape (direct to main), and RMB on empty space (observer mode)
  useEffect(() => {
    const onPopState = () => {
      if (observerModeRef.current) return;
      if (ignorePopCountRef.current > 0) {
        ignorePopCountRef.current -= 1;
        return;
      }
      if (navStackRef.current.length > 1 || activeViewRef.current !== 'main') {
        stepBack(true);
      }
    };

    const handleMouseBack = (e: MouseEvent) => {
      if (observerModeRef.current) return;
      if (e.button !== 3) return;
      if (navStackRef.current.length > 1 || activeViewRef.current !== 'main') {
        e.preventDefault();
        e.stopPropagation();
        const now = performance.now();
        if (now - lastBackHandledAtRef.current < 160) return;
        lastBackHandledAtRef.current = now;
        stepBack(false);
      }
    };

    const onMouseDownBack = (e: MouseEvent) => {
      if (observerModeRef.current) return;
      if (e.button === 3 && (navStackRef.current.length > 1 || activeViewRef.current !== 'main')) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const onKeyEscape = (e: KeyboardEvent) => {
      if (observerModeRef.current) return;
      if (e.code === 'Escape' && (activeViewRef.current !== 'main' || navStackRef.current.length > 1)) {
        e.preventDefault();
        e.stopPropagation();
        resetToMain(false);
      }
    };

    const onContextMenuToggleObserver = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-menu-interactive="true"]')) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      onToggleObserverMode();
    };

    window.addEventListener('popstate', onPopState);
    window.addEventListener('mousedown', onMouseDownBack, true);
    window.addEventListener('mouseup', handleMouseBack, true);
    window.addEventListener('auxclick', handleMouseBack, true);
    window.addEventListener('keydown', onKeyEscape);
    window.addEventListener('contextmenu', onContextMenuToggleObserver, true);

    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('mousedown', onMouseDownBack, true);
      window.removeEventListener('mouseup', handleMouseBack, true);
      window.removeEventListener('auxclick', handleMouseBack, true);
      window.removeEventListener('keydown', onKeyEscape);
      window.removeEventListener('contextmenu', onContextMenuToggleObserver, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleStartBattle = () => {
    if (historyDepthRef.current > 0) {
      historyDepthRef.current = 0;
      try {
        window.history.replaceState(null, '');
      } catch {
        // Ignore
      }
    }
    onStart();
  };

  const handleExit = () => {
    soundEngine.playClick(410);
    if (historyDepthRef.current > 0) {
      historyDepthRef.current = 0;
      try {
        window.history.replaceState(null, '');
      } catch {
        // Ignore
      }
    }
    onExitToSplash();
  };

  const headerStageClass =
    transitionStage === 'out'
      ? 'menu-header-out'
      : transitionStage === 'in'
        ? 'menu-header-in'
        : '';

  const bodyStageClass =
    transitionStage === 'out'
      ? 'menu-stage-out pointer-events-none'
      : transitionStage === 'in'
        ? 'menu-stage-in'
        : '';

  const handleCopySeed = () => {
    soundEngine.playClick(660);
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(String(seed)).catch(() => {});
    }
    setSeedCopied(true);
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    copyTimerRef.current = window.setTimeout(() => {
      setSeedCopied(false);
      copyTimerRef.current = null;
    }, 1500);
  };

  const handleApplySeed = () => {
    const cleaned = seedDraft.replace(/[^\d]/g, '');
    const parsed = Number(cleaned);
    if (cleaned.length > 0 && Number.isFinite(parsed) && parsed > 0) {
      soundEngine.playClick(650);
      onChangeSeed(parsed);
    } else {
      setSeedDraft(String(seed));
    }
    setSeedEditing(false);
  };

  const submenuMeta: Record<
    Exclude<MenuView, 'main'>,
    { title: string; subtitle: string }
  > = {
    skirmish: {
      title: 'СРАЖЕНИЕ',
      subtitle: '',
    },
    advanced: {
      title: 'РАСШИРЕННЫЕ НАСТРОЙКИ',
      subtitle: 'Участники, темп экономики и правила боя',
    },
    modifiers: {
      title: 'МОДИФИКАТОРЫ',
      subtitle: 'Особые условия и тактические мутаторы',
    },
    campaign: {
      title: WIP_DETAILS.campaign.title,
      subtitle: WIP_DETAILS.campaign.subtitle,
    },
    range: {
      title: WIP_DETAILS.range.title,
      subtitle: WIP_DETAILS.range.subtitle,
    },
    arsenal: {
      title: WIP_DETAILS.arsenal.title,
      subtitle: WIP_DETAILS.arsenal.subtitle,
    },
    settings: {
      title: 'НАСТРОЙКИ',
      subtitle: 'Звук и оформление интерфейса',
    },
  };

  const shellBackground = palette.isDark
    ? 'linear-gradient(165deg, rgba(24, 29, 39, 0.96) 0%, rgba(16, 20, 28, 0.94) 100%)'
    : 'linear-gradient(165deg, rgba(247, 246, 241, 0.96) 0%, rgba(238, 236, 228, 0.94) 100%)';

  const isSoundEnabled = !muted && volume > 0;
  const allowScroll = transitionStage === 'idle' && isViewportClamped;
  const isSkirmishFlowView = inSkirmishFlow;

  const handleToggleTopSound = () => {
    if (!isSoundEnabled) {
      if (volume <= 0) onChangeVolume(50);
      if (muted) onToggleMute();
      soundEngine.playClick(660);
    } else {
      onToggleMute();
    }
  };

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between p-4 md:p-6 pointer-events-none"
      style={{ '--echelon-accent': playerColor } as CSSProperties}
    >
      {/* Top Row: Left Architectural Command Hub + Top-Right Label-Free Animated Sound Slider */}
      <div className="flex items-start justify-between gap-4 min-h-0">
        <div
          data-testid="menu-shell-wrapper"
          data-menu-interactive={observerMode ? undefined : 'true'}
          aria-hidden={observerMode}
          className={`w-full ${
            displayedView === 'advanced'
              ? 'max-w-[700px]'
              : displayedView === 'skirmish'
                ? 'max-w-[608px]'
                : 'max-w-[548px]'
          } transition-[opacity,transform,filter,max-width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            observerMode
              ? 'opacity-0 -translate-x-7 scale-[0.965] blur-[6px] pointer-events-none'
              : 'opacity-100 translate-x-0 scale-100 blur-0 pointer-events-auto delay-75'
          }`}
        >
          <div
            ref={shellRef}
            style={{
              background: shellBackground,
              borderColor: palette.isDark ? 'rgba(229, 181, 92, 0.24)' : 'rgba(20, 22, 26, 0.22)',
              color: palette.textPrimary,
              height: panelHeight !== null ? `${panelHeight}px` : undefined,
              transition: enableHeightAnim
                ? 'height 420ms cubic-bezier(0.16, 1, 0.3, 1)'
                : undefined,
              boxShadow: palette.isDark
                ? '0 28px 64px rgba(0, 0, 0, 0.52), inset 0 1px 0 rgba(255, 255, 255, 0.08)'
                : '0 26px 60px rgba(15, 23, 42, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.85)',
            }}
            className={`animate-menu-shell backdrop-blur-md relative w-full max-h-[calc(100vh-5.2rem)] border rounded-xl p-4 sm:p-5 flex flex-col gap-3.5 overflow-hidden ${
              observerMode ? 'pointer-events-none' : 'pointer-events-auto'
            }`}
          >
          {/* Ambient Top Header Glow (interpolates via --echelon-accent) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 -left-16 w-72 h-40 rounded-full blur-2xl opacity-25 transition-opacity duration-500"
            style={{
              background:
                'radial-gradient(circle, var(--echelon-accent), rgba(229,181,92,0.5) 55%, transparent 75%)',
            }}
          />

          {/* Four Architectural Brass Corner Pins */}
          <span aria-hidden="true" className="pointer-events-none absolute top-1.5 left-1.5 w-2.5 h-2.5 border-t-[1.5px] border-l-[1.5px] border-[#C9963B]/70 rounded-tl-[2px]" />
          <span aria-hidden="true" className="pointer-events-none absolute top-1.5 right-1.5 w-2.5 h-2.5 border-t-[1.5px] border-r-[1.5px] border-[#C9963B]/70 rounded-tr-[2px]" />
          <span aria-hidden="true" className="pointer-events-none absolute bottom-1.5 left-1.5 w-2.5 h-2.5 border-b-[1.5px] border-l-[1.5px] border-[#C9963B]/70 rounded-bl-[2px]" />
          <span aria-hidden="true" className="pointer-events-none absolute bottom-1.5 right-1.5 w-2.5 h-2.5 border-b-[1.5px] border-r-[1.5px] border-[#C9963B]/70 rounded-br-[2px]" />

          {/* Brass Transition Sweep Line */}
          {sweepKey > 0 && (
            <div
              key={sweepKey}
              aria-hidden="true"
              className="menu-transition-sweep absolute top-0 left-3 right-3 h-[2px] origin-left pointer-events-none rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, transparent, #E5B55C, var(--echelon-accent), transparent)',
              }}
            />
          )}

          {/* Synchronized Animated Header Zone */}
          <div
            ref={headerRef}
            className="relative z-10 px-1 pb-3 border-b shrink-0"
            style={{ borderColor: palette.panelBorder }}
          >
            <div className={headerStageClass}>
              {displayedView === 'main' ? (
                <div className="flex items-center justify-between gap-3 w-full">
                  <BrandWordmark
                    accentColor={playerColor}
                    primaryColor={palette.textPrimary}
                    mutedColor={palette.textMuted}
                    variant="compact"
                  />
                  <div className="text-right shrink-0 hidden sm:block">
                    <div className="text-[11px] font-semibold" style={{ color: palette.textMuted }}>
                      Сектор #{seed}
                    </div>
                    <div className="font-mono-tabular text-[11px] font-bold">
                      {battleMode === 'observer'
                        ? `${botCount} ИИ (${observerFormat === 'team' ? 'Команды' : 'FFA'})`
                        : `${1 + botCount} баз · ${BATTLE_MODE_LABELS[battleMode]}`}{' '}
                      · {ISLAND_SHAPE_LABELS[islandShape]}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-3 min-w-0 w-full">
                  <button
                    type="button"
                    onMouseEnter={backBtnSheen.triggerSheen}
                    onFocus={backBtnSheen.triggerSheen}
                    onClick={() => stepBack(false)}
                    aria-label="Назад"
                    title="Назад (или боковая кнопка мыши)"
                    style={{
                      background: palette.isDark
                        ? 'linear-gradient(145deg, rgba(255,255,255,0.06), rgba(255,255,255,0.02))'
                        : 'linear-gradient(145deg, rgba(255,255,255,0.92), rgba(235,233,225,0.75))',
                      borderColor: 'rgba(201, 150, 59, 0.48)',
                      color: palette.textPrimary,
                      boxShadow: palette.isDark
                        ? 'inset 0 1px 0 rgba(255,255,255,0.08)'
                        : 'inset 0 1px 0 rgba(255,255,255,0.85)',
                    }}
                    className="group relative overflow-hidden w-8 h-8 rounded-lg border font-mono-tabular text-sm font-bold flex items-center justify-center shrink-0 cursor-pointer transition-[border-color,box-shadow,transform,color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#E5B55C] hover:text-[#E5B55C] hover:-translate-y-[1px] hover:shadow-[0_6px_14px_rgba(201,150,59,0.2)] active:translate-y-0 active:scale-95"
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-350"
                      style={{
                        background:
                          'radial-gradient(circle at 50% 50%, rgba(229,181,92,0.22), transparent 72%)',
                      }}
                    />
                    <TacticalSheen
                      sheenKey={backBtnSheen.sheenKey}
                      onDone={backBtnSheen.clearSheen}
                      variant="iris-glint"
                    />
                    <span className="relative z-10 transition-transform duration-300 group-hover:-translate-x-0.5">
                      &lt;
                    </span>
                  </button>
                  <div className="min-w-0 flex-1">
                    <h2 className="font-display text-xl font-bold tracking-wide leading-none truncate">
                      {submenuMeta[displayedView].title}
                    </h2>
                    {submenuMeta[displayedView].subtitle && (
                      <p className="text-[11px] mt-1 truncate" style={{ color: palette.textMuted }}>
                        {submenuMeta[displayedView].subtitle}
                      </p>
                    )}
                  </div>
                  {displayedView === 'skirmish' && (
                    <button
                      type="button"
                      data-testid="skirmish-header-settings"
                      onMouseEnter={gearSheen.triggerSheen}
                      onFocus={gearSheen.triggerSheen}
                      onClick={() => openSubmenu('settings')}
                      aria-label="Настройки"
                      title="Настройки"
                      style={{
                        background: palette.isDark
                          ? 'linear-gradient(145deg, rgba(229,181,92,0.14), rgba(24,29,39,0.9))'
                          : 'linear-gradient(145deg, rgba(255,255,255,0.92), rgba(229,181,92,0.14))',
                        borderColor: 'rgba(201, 150, 59, 0.44)',
                        color: palette.textMuted,
                        boxShadow: palette.isDark
                          ? '0 4px 10px rgba(0,0,0,0.22), inset 0 1px 0 rgba(255,255,255,0.08)'
                          : '0 4px 10px rgba(15,23,42,0.08), inset 0 1px 0 rgba(255,255,255,0.85)',
                      }}
                      className="group relative overflow-hidden w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 cursor-pointer transition-[border-color,color,box-shadow,transform] duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#E5B55C] hover:text-[#E5B55C] hover:-translate-y-[1px] hover:shadow-[0_6px_16px_rgba(201,150,59,0.24)] active:translate-y-0 active:scale-95"
                    >
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-350"
                        style={{
                          background:
                            'radial-gradient(circle at 50% 50%, rgba(229,181,92,0.28), transparent 72%)',
                        }}
                      />
                      <TacticalSheen
                        sheenKey={gearSheen.sheenKey}
                        onDone={gearSheen.clearSheen}
                        variant="iris-glint"
                      />
                      <Settings className="relative z-10 w-4 h-4 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:rotate-90 group-hover:scale-110" />
                    </button>
                  )}
                  {displayedView === 'advanced' && (
                    <button
                      type="button"
                      data-testid="advanced-reset"
                      onClick={() => {
                        soundEngine.playClick(500);
                        onResetAdvancedSettings();
                      }}
                      title="Сбросить расширенные настройки к стандартным"
                      style={{
                        backgroundColor: palette.panelSubBg,
                        borderColor: 'rgba(201, 150, 59, 0.42)',
                        color: palette.textPrimary,
                      }}
                      className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-[11px] font-semibold shrink-0 cursor-pointer transition-all duration-200 hover:border-[#E5B55C] hover:text-[#E5B55C] active:scale-95 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" style={{ color: '#C9963B' }} />
                      <span>Сбросить</span>
                    </button>
                  )}
                  <div className="hidden sm:flex flex-col items-end shrink-0">
                    <span
                      className="font-display text-[11px] font-bold tracking-[0.16em] leading-none"
                      style={{ color: palette.textPrimary }}
                    >
                      ECHELON ZERO
                    </span>
                    <span
                      className="font-display text-[9px] font-semibold tracking-[0.28em] mt-1 leading-none"
                      style={{ color: '#C9963B' }}
                    >
                      FRONTBREAK
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Synchronized Animated Submenu Content Body (scrollbar hidden while resizing/unclamped to prevent flash) */}
          <div
            className={`relative z-10 min-h-0 flex-1 overflow-x-hidden ${
              allowScroll ? 'overflow-y-auto menu-scroll-y' : 'overflow-hidden'
            } ${bodyStageClass}`}
          >
            <div ref={bodyContentRef} className="px-1.5 py-1 flex flex-col gap-3">
              {displayedView === 'main' && (
                <nav key={mainAnimKey} aria-label="Главное меню" className="flex flex-col gap-2">
                  <MenuCommandButton
                    index={0}
                    indexNum="01"
                    primary
                    label="Сражение"
                    hoverLabel="Свободный Бой"
                    sublabel="Настройка карты, сложности ИИ и высадка"
                    icon={<Swords className="w-4 h-4" />}
                    accentColor={playerColor}
                    isDark={palette.isDark}
                    panelSubBg={palette.panelSubBg}
                    panelBorder={palette.panelBorder}
                    textPrimary={palette.textPrimary}
                    textMuted={palette.textMuted}
                    onClick={() => openSubmenu('skirmish')}
                  />
                  <MenuCommandButton
                    index={1}
                    indexNum="02"
                    label="Кампания"
                    sublabel="Сюжетные операции архипелага"
                    icon={<Compass className="w-4 h-4" />}
                    accentColor={playerColor}
                    isDark={palette.isDark}
                    panelSubBg={palette.panelSubBg}
                    panelBorder={palette.panelBorder}
                    textPrimary={palette.textPrimary}
                    textMuted={palette.textMuted}
                    onClick={() => openSubmenu('campaign')}
                  />
                  <MenuCommandButton
                    index={2}
                    indexNum="03"
                    label="Полигон"
                    hoverLabel="Обучение"
                    sublabel="Отработка построений и тактики родов войск"
                    icon={<Target className="w-4 h-4" />}
                    accentColor={playerColor}
                    isDark={palette.isDark}
                    panelSubBg={palette.panelSubBg}
                    panelBorder={palette.panelBorder}
                    textPrimary={palette.textPrimary}
                    textMuted={palette.textMuted}
                    onClick={() => openSubmenu('range')}
                  />
                  <MenuCommandButton
                    index={3}
                    indexNum="04"
                    label="Арсенал"
                    hoverLabel="Справочник"
                    sublabel="Характеристики 22 юнитов и укреплений"
                    icon={<BookOpen className="w-4 h-4" />}
                    accentColor={playerColor}
                    isDark={palette.isDark}
                    panelSubBg={palette.panelSubBg}
                    panelBorder={palette.panelBorder}
                    textPrimary={palette.textPrimary}
                    textMuted={palette.textMuted}
                    onClick={() => openSubmenu('arsenal')}
                  />
                  <MenuCommandButton
                    index={4}
                    indexNum="05"
                    label="Настройки"
                    sublabel="Звук, громкость и палитра интерфейса"
                    icon={<Settings className="w-4 h-4" />}
                    accentColor={playerColor}
                    isDark={palette.isDark}
                    panelSubBg={palette.panelSubBg}
                    panelBorder={palette.panelBorder}
                    textPrimary={palette.textPrimary}
                    textMuted={palette.textMuted}
                    onClick={() => openSubmenu('settings')}
                  />

                  <div
                    className="my-0.5 h-[1px] opacity-55"
                    style={{
                      background: `linear-gradient(90deg, transparent, ${palette.panelBorder}, transparent)`,
                    }}
                  />

                  <MenuCommandButton
                    index={5}
                    indexNum="06"
                    label="Выход"
                    sublabel="Завершить командную сессию и вернуться на заставку"
                    icon={<Power className="w-4 h-4" />}
                    accentColor={playerColor}
                    isDark={palette.isDark}
                    panelSubBg={palette.panelSubBg}
                    panelBorder={palette.panelBorder}
                    textPrimary={palette.textPrimary}
                    textMuted={palette.textMuted}
                    danger
                    onClick={handleExit}
                  />
                </nav>
              )}

              {displayedView === 'skirmish' && (
                <div className="flex flex-col gap-3">
                  {/* Top Category Switcher: КЛАССИКА | ОСОБЫЕ (with one-shot smooth TacticalSheen) */}
                  <div
                    role="tablist"
                    aria-label="Режимы сражения"
                    className="relative grid grid-cols-2 gap-1.5 p-1 rounded-xl border"
                    style={{
                      background: palette.isDark
                        ? 'rgba(15, 20, 29, 0.72)'
                        : palette.panelSubBg,
                      borderColor: palette.isDark ? 'rgba(229,181,92,0.24)' : palette.panelBorder,
                    }}
                  >
                    <SkirmishTabButton
                      id="classic"
                      label="КЛАССИКА"
                      sub="Свободный бой и команды"
                      icon={<Swords className="w-4 h-4" />}
                      active={skirmishTab === 'classic'}
                      palette={palette}
                      onClick={() => {
                        if (skirmishTab !== 'classic') {
                          soundEngine.playClick(620);
                          setSkirmishTab('classic');
                        }
                      }}
                    />
                    <SkirmishTabButton
                      id="special"
                      label="ОСОБЫЕ"
                      sub="Спец. сценарии"
                      icon={<Sparkles className="w-4 h-4" />}
                      active={skirmishTab === 'special'}
                      palette={palette}
                      onClick={() => {
                        if (skirmishTab !== 'special') {
                          soundEngine.playClick(580);
                          setSkirmishTab('special');
                        }
                      }}
                    />
                  </div>

                  {skirmishTab === 'special' ? (
                    <div
                      key="skirmish-special"
                      className="menu-stage-in rounded-xl border p-6 flex flex-col items-center text-center gap-4"
                      style={{
                        background: palette.isDark
                          ? 'linear-gradient(155deg, rgba(255,255,255,0.045), rgba(201,150,59,0.06))'
                          : 'linear-gradient(155deg, rgba(255,255,255,0.82), rgba(229,181,92,0.14))',
                        borderColor: 'rgba(201, 150, 59, 0.38)',
                      }}
                    >
                      <div
                        className="w-14 h-14 rounded-2xl border flex items-center justify-center shadow-sm"
                        style={{
                          backgroundColor: palette.panelBg,
                          borderColor: '#E5B55C',
                          color: '#E5B55C',
                        }}
                      >
                        <Flag className="w-7 h-7" />
                      </div>

                      <div>
                        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C9963B]">
                          <Construction className="w-3.5 h-3.5" />
                          <span>Тактические сценарии нового поколения</span>
                        </div>
                        <h3 className="font-display text-2xl font-bold tracking-wide mt-1">
                          В разработке
                        </h3>
                        <p className="text-xs leading-relaxed mt-1.5 max-w-md" style={{ color: palette.textMuted }}>
                          В будущих обновлениях здесь появятся асимметричные режимы и особые боевые условия:
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 w-full text-left">
                        {[
                          { title: 'Захват сектора', desc: 'Удержание узловых маяков на карте', icon: <Target className="w-3.5 h-3.5" /> },
                          { title: 'Оборона рубежа', desc: 'Волны десанта и защита штаба', icon: <Shield className="w-3.5 h-3.5" /> },
                          { title: 'Операции', desc: 'Особые лимиты и погодные факторы', icon: <Compass className="w-3.5 h-3.5" /> },
                        ].map((teaser) => (
                          <div
                            key={teaser.title}
                            className="rounded-lg border p-3 flex flex-col gap-1"
                            style={{
                              backgroundColor: palette.panelBg,
                              borderColor: palette.panelBorder,
                            }}
                          >
                            <div className="flex items-center gap-1.5 text-xs font-bold" style={{ color: '#C9963B' }}>
                              {teaser.icon}
                              <span className="truncate">{teaser.title}</span>
                            </div>
                            <div className="text-[11px] leading-snug" style={{ color: palette.textMuted }}>
                              {teaser.desc}
                            </div>
                          </div>
                        ))}
                      </div>

                      <button
                        type="button"
                        onMouseEnter={specialBackSheen.triggerSheen}
                        onFocus={specialBackSheen.triggerSheen}
                        onClick={() => {
                          soundEngine.playClick(620);
                          setSkirmishTab('classic');
                        }}
                        style={{
                          backgroundColor: playerColor,
                          borderColor: 'rgba(229, 181, 92, 0.55)',
                        }}
                        className="group relative overflow-hidden px-5 py-2 rounded-xl border text-white text-xs font-bold cursor-pointer transition-[background-color,filter,transform,box-shadow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] hover:brightness-110 hover:-translate-y-[1px] active:scale-[0.98]"
                      >
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0"
                          style={{
                            background:
                              'linear-gradient(135deg, rgba(255,255,255,0.22) 0%, transparent 55%, rgba(0,0,0,0.2) 100%)',
                          }}
                        />
                        <TacticalSheen
                          sheenKey={specialBackSheen.sheenKey}
                          onDone={specialBackSheen.clearSheen}
                          tint="white"
                          variant="hero-flare"
                        />
                        <span className="relative z-10">Перейти в «Классику»</span>
                      </button>
                    </div>
                  ) : (
                    <div key="skirmish-classic" className="menu-stage-in flex flex-col gap-3">
                      {/* SECTION 1: КАРТА И УСЛОВИЯ БОЯ */}
                      <SectionSurface
                        palette={palette}
                        title="Карта и условия боя"
                        icon={<MapIcon className="w-3.5 h-3.5" />}
                        rightMeta={
                          <div className="flex items-center gap-1.5">
                            {seedEditing ? (
                              <div key="seed-edit" className="animate-seed-swap flex items-center gap-1">
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  aria-label="Сид сектора"
                                  data-testid="skirmish-seed-input"
                                  value={seedDraft}
                                  autoFocus
                                  onChange={(e) => setSeedDraft(e.target.value.replace(/[^\d]/g, '').slice(0, 9))}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') handleApplySeed();
                                    if (e.key === 'Escape') {
                                      setSeedDraft(String(seed));
                                      setSeedEditing(false);
                                    }
                                  }}
                                  style={{
                                    backgroundColor: palette.panelBg,
                                    borderColor: '#E5B55C',
                                    color: palette.textPrimary,
                                    boxShadow: '0 0 0 2px rgba(229,181,92,0.18)',
                                  }}
                                  className="w-24 px-2 py-1 rounded-md border font-mono-tabular text-xs font-bold outline-none transition-[border-color,box-shadow] duration-300"
                                />
                                <button
                                  type="button"
                                  aria-label="Применить сид"
                                  data-testid="skirmish-seed-apply"
                                  onMouseEnter={seedApplySheen.triggerSheen}
                                  onFocus={seedApplySheen.triggerSheen}
                                  onClick={handleApplySeed}
                                  style={{ backgroundColor: playerColor, borderColor: 'rgba(229,181,92,0.65)' }}
                                  className="group relative overflow-hidden w-7 h-7 rounded-md border text-white flex items-center justify-center cursor-pointer transition-[background-color,filter,transform,box-shadow] duration-500 hover:brightness-110 hover:-translate-y-[1px] active:scale-95"
                                >
                                  <TacticalSheen
                                    sheenKey={seedApplySheen.sheenKey}
                                    onDone={seedApplySheen.clearSheen}
                                    tint="white"
                                    variant="iris-glint"
                                  />
                                  <Check className="relative z-10 w-3.5 h-3.5 transition-transform duration-300 group-hover:scale-110" />
                                </button>
                                <button
                                  type="button"
                                  aria-label="Отменить ввод сида"
                                  data-testid="skirmish-seed-cancel"
                                  onMouseEnter={seedCancelSheen.triggerSheen}
                                  onFocus={seedCancelSheen.triggerSheen}
                                  onClick={() => {
                                    soundEngine.playClick(470);
                                    setSeedDraft(String(seed));
                                    setSeedEditing(false);
                                  }}
                                  style={{
                                    background: palette.isDark
                                      ? 'linear-gradient(145deg, rgba(255,255,255,0.06), rgba(255,255,255,0.02))'
                                      : 'linear-gradient(145deg, rgba(255,255,255,0.92), rgba(235,233,225,0.75))',
                                    borderColor: palette.panelBorder,
                                    color: palette.textMuted,
                                  }}
                                  className="group relative overflow-hidden w-7 h-7 rounded-md border flex items-center justify-center cursor-pointer transition-[border-color,color,transform] duration-300 hover:border-[#EF4444]/75 hover:text-[#EF4444] hover:-translate-y-[1px] active:scale-95"
                                >
                                  <TacticalSheen
                                    sheenKey={seedCancelSheen.sheenKey}
                                    onDone={seedCancelSheen.clearSheen}
                                    variant="iris-glint"
                                  />
                                  <X className="relative z-10 w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <div key="seed-view" className="animate-seed-swap flex items-center gap-1">
                                <button
                                  type="button"
                                  data-testid="skirmish-seed-copy"
                                  title="Нажмите, чтобы скопировать код сектора"
                                  onMouseEnter={seedCopySheen.triggerSheen}
                                  onFocus={seedCopySheen.triggerSheen}
                                  onClick={handleCopySeed}
                                  style={{
                                    background: palette.isDark
                                      ? 'linear-gradient(145deg, rgba(255,255,255,0.055), rgba(255,255,255,0.015))'
                                      : 'linear-gradient(145deg, rgba(255,255,255,0.92), rgba(238,236,228,0.76))',
                                    borderColor: seedCopied ? '#10B981' : palette.panelBorder,
                                    color: palette.textPrimary,
                                  }}
                                  className="group relative overflow-hidden inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-mono-tabular text-xs font-bold cursor-pointer transition-[border-color,box-shadow,transform] duration-300 hover:border-[#E5B55C] hover:-translate-y-[1px] active:scale-95"
                                >
                                  <TacticalSheen
                                    sheenKey={seedCopySheen.sheenKey}
                                    onDone={seedCopySheen.clearSheen}
                                    tint={seedCopied ? 'emerald' : 'brass'}
                                    variant="iris-glint"
                                  />
                                  <span className="relative z-10">#{seed}</span>
                                  {seedCopied ? (
                                    <span className="relative z-10 inline-flex items-center gap-0.5 text-[10px] font-sans font-semibold text-[#10B981]">
                                      <Check className="w-3 h-3" />
                                      <span>Скопировано</span>
                                    </span>
                                  ) : (
                                    <Copy className="relative z-10 w-3 h-3 opacity-65 group-hover:opacity-100 group-hover:scale-110 transition-[opacity,transform] duration-300" style={{ color: '#C9963B' }} />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  data-testid="skirmish-seed-edit"
                                  aria-label="Изменить сид вручную"
                                  title="Ввести свой сид"
                                  onMouseEnter={seedEditSheen.triggerSheen}
                                  onFocus={seedEditSheen.triggerSheen}
                                  onClick={() => {
                                    soundEngine.playClick(600);
                                    setSeedDraft(String(seed));
                                    setSeedEditing(true);
                                  }}
                                  style={{
                                    background: palette.isDark
                                      ? 'linear-gradient(145deg, rgba(255,255,255,0.055), rgba(255,255,255,0.015))'
                                      : 'linear-gradient(145deg, rgba(255,255,255,0.92), rgba(238,236,228,0.76))',
                                    borderColor: palette.panelBorder,
                                    color: palette.textMuted,
                                  }}
                                  className="group relative overflow-hidden w-7 h-7 rounded-md border flex items-center justify-center cursor-pointer transition-[border-color,color,transform,box-shadow] duration-300 hover:border-[#E5B55C] hover:text-[#E5B55C] hover:-translate-y-[1px] hover:shadow-[0_4px_12px_rgba(201,150,59,0.2)] active:scale-95"
                                >
                                  <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                                    style={{
                                      background:
                                        'radial-gradient(circle at 50% 50%, rgba(229,181,92,0.22), transparent 72%)',
                                    }}
                                  />
                                  <TacticalSheen
                                    sheenKey={seedEditSheen.sheenKey}
                                    onDone={seedEditSheen.clearSheen}
                                    variant="iris-glint"
                                  />
                                  <Pencil className="relative z-10 w-3 h-3 transition-transform duration-300 group-hover:-rotate-12 group-hover:scale-110" />
                                </button>
                              </div>
                            )}

                            <button
                              type="button"
                              data-testid="skirmish-regen-map"
                              onMouseEnter={regenSheen.triggerSheen}
                              onFocus={regenSheen.triggerSheen}
                              onClick={() => {
                                setMapRegenAnimKey((k) => k + 1);
                                onRegenerateMap();
                              }}
                              style={{
                                background: palette.isDark
                                  ? 'linear-gradient(135deg, rgba(229,181,92,0.2), rgba(28,34,46,0.92))'
                                  : 'linear-gradient(135deg, #1F242D, #111419)',
                                borderColor: 'rgba(201,150,59,0.55)',
                                color: '#F5F4EF',
                                boxShadow: '0 4px 12px rgba(0,0,0,0.2), inset 0 1px 0 rgba(255,255,255,0.12)',
                              }}
                              className="group relative overflow-hidden inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-semibold hover:border-[#E5B55C] hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.97] transition-all duration-300 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <TacticalSheen
                                sheenKey={regenSheen.sheenKey}
                                onDone={regenSheen.clearSheen}
                                tint="brass"
                                variant="razor-brass"
                              />
                              <span className="relative z-10 inline-flex items-center justify-center w-3.5 h-3.5">
                                {mapRegenAnimKey > 0 && (
                                  <span
                                    key={`map-ring-${mapRegenAnimKey}`}
                                    aria-hidden="true"
                                    className="animate-regen-ring pointer-events-none absolute -inset-1 rounded-full border border-[#E5B55C]"
                                  />
                                )}
                                <span
                                  key={`map-spin-${mapRegenAnimKey}`}
                                  className={`inline-flex ${mapRegenAnimKey > 0 ? 'animate-regen-spin' : ''}`}
                                >
                                  <RefreshCw className="w-3.5 h-3.5 text-[#E5B55C] transition-transform duration-300 group-hover:rotate-45" />
                                </span>
                              </span>
                              <span className="relative z-10">Сгенерировать</span>
                            </button>
                          </div>
                        }
                      >
                        {/* Map Size 1-5 */}
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="font-semibold flex items-center gap-1 min-w-0" style={{ color: palette.textMuted }}>
                              <span>Размер сектора:</span>
                              <span
                                key={`size-label-${mapSize}`}
                                data-testid="skirmish-size-label"
                                className="inline-block font-bold animate-text-swap"
                                style={{ color: palette.textPrimary }}
                              >
                                {sizeCfg.label}
                              </span>
                            </span>
                            <span
                              key={`size-meta-${mapSize}-${maxBots}`}
                              data-testid="skirmish-size-meta"
                              className="inline-block font-mono-tabular text-[11px] font-semibold animate-text-swap shrink-0"
                              style={{ color: palette.textMuted }}
                            >
                              {sizeCfg.width}×{sizeCfg.height} · до {maxBots} ИИ
                            </span>
                          </div>
                          <div className="grid grid-cols-7 gap-1">
                            {([1, 2, 3, 4, 5, 6, 7] as MapSizeLevel[]).map((lvl) => {
                              const active = mapSize === lvl;
                              const cfg = MAP_SIZE_CONFIGS[lvl];
                              return (
                                <LuxuryOptionButton
                                  key={lvl}
                                  palette={palette}
                                  active={active}
                                  activeMode="accent"
                                  accentColor={playerColor}
                                  sheenVariant="classic"
                                  data-testid={`skirmish-size-${lvl}`}
                                  title={`${cfg.label} (${cfg.width}×${cfg.height})`}
                                  onClick={() => {
                                    soundEngine.playClick(560 + lvl * 25);
                                    onChangeMapSize(lvl);
                                  }}
                                  className="py-2 px-1"
                                >
                                  <div className="flex flex-col items-center justify-center w-full">
                                    <span className="font-mono-tabular text-xs font-bold leading-none">
                                      {lvl}
                                    </span>
                                    <span className="text-[10px] mt-1 leading-none opacity-85 truncate max-w-full">
                                      {cfg.label.slice(0, 5)}.
                                    </span>
                                  </div>
                                </LuxuryOptionButton>
                              );
                            })}
                          </div>
                        </div>

                        {/* Terrain Template (5 options) */}
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center justify-between text-xs gap-2">
                            <span className="inline-flex items-center gap-1.5 font-semibold shrink-0" style={{ color: palette.textMuted }}>
                              <Mountain className="w-3.5 h-3.5" style={{ color: '#C9963B' }} />
                              <span>Рельеф острова</span>
                            </span>
                            <span
                              key={`terrain-desc-${terrainTemplate}-${resolvedTerrain}-${terrainDescKey}`}
                              data-testid="skirmish-terrain-desc"
                              className="text-[11px] truncate max-w-[295px] animate-text-swap"
                              style={{ color: palette.textMuted }}
                            >
                              {terrainTemplate === 'random'
                                ? `Выпало: ${TERRAIN_TEMPLATE_LABELS[resolvedTerrain]}`
                                : TERRAIN_TEMPLATE_OPTIONS.find((o) => o.id === terrainTemplate)?.hint}
                            </span>
                          </div>
                          <div className="grid grid-cols-5 gap-1.5">
                            {TERRAIN_TEMPLATE_OPTIONS.map((opt) => {
                              const active = terrainTemplate === opt.id;
                              const tplIcon =
                                opt.id === 'random' ? (
                                  <Shuffle className="w-3.5 h-3.5" />
                                ) : opt.id === 'plains' ? (
                                  <Layers className="w-3.5 h-3.5" />
                                ) : opt.id === 'ridges' ? (
                                  <Compass className="w-3.5 h-3.5" />
                                ) : opt.id === 'cliffs' ? (
                                  <Mountain className="w-3.5 h-3.5" />
                                ) : (
                                  <Waves className="w-3.5 h-3.5" />
                                );
                              return (
                                <LuxuryOptionButton
                                  key={opt.id}
                                  palette={palette}
                                  active={active}
                                  activeMode="obsidian"
                                  data-testid={`skirmish-terrain-${opt.id}`}
                                  title={opt.hint}
                                  onClick={() => {
                                    soundEngine.playClick(610);
                                    setTerrainDescKey((k) => k + 1);
                                    onChangeTerrainTemplate(opt.id);
                                  }}
                                  className="py-2 px-1"
                                >
                                  <div className="flex flex-col items-center justify-center gap-1">
                                    <span
                                      className="transition-transform duration-300 group-hover:scale-110"
                                      style={{ color: active ? '#E5B55C' : palette.textMuted }}
                                    >
                                      {tplIcon}
                                    </span>
                                    <span className="text-[10px] font-semibold leading-none whitespace-nowrap">
                                      {opt.label}
                                    </span>
                                  </div>
                                </LuxuryOptionButton>
                              );
                            })}
                          </div>
                        </div>

                        {/* Cover Density (Sleek Compact Bar) & Full-Width AI Difficulty with Tier Vibe */}
                        <div className="flex flex-col gap-2.5">
                          <div className="flex items-center justify-between gap-2.5">
                            <div className="flex items-center gap-1.5 min-w-0 shrink-0">
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold shrink-0" style={{ color: palette.textMuted }}>
                                <Trees className="w-3.5 h-3.5" style={{ color: '#059669' }} />
                                <span>Укрытия</span>
                              </span>
                              {useCustomObstacles && (
                                <span
                                  data-testid="skirmish-cover-individual"
                                  className="text-[11px] font-bold tracking-wide animate-text-swap whitespace-nowrap"
                                  style={{ color: '#C9963B' }}
                                >
                                  · Индивидуально
                                </span>
                              )}
                            </div>
                            <div className="grid grid-cols-3 gap-1.5 w-full max-w-[260px]">
                              {COVER_DENSITY_OPTIONS.map((opt) => {
                                const active = !useCustomObstacles && coverDensity === opt.id;
                                return (
                                  <LuxuryOptionButton
                                    key={opt.id}
                                    palette={palette}
                                    active={active}
                                    activeMode="obsidian"
                                    sheenVariant="iris-glint"
                                    data-testid={`skirmish-cover-${opt.id}`}
                                    onClick={() => {
                                      soundEngine.playClick(590);
                                      onChangeCoverDensity(opt.id);
                                    }}
                                    className="py-1.5 px-2 text-[11px] font-semibold whitespace-nowrap"
                                  >
                                    {opt.label}
                                  </LuxuryOptionButton>
                                );
                              })}
                            </div>
                          </div>

                          <div className="flex flex-col gap-1.5">
                            <div className="flex items-center justify-between text-xs font-semibold">
                              <span className="inline-flex items-center gap-1.5" style={{ color: palette.textMuted }}>
                                <Crosshair className="w-3.5 h-3.5 transition-colors duration-500" style={{ color: playerColor }} />
                                <span>Сложность ИИ</span>
                              </span>
                              {useCustomBots && (
                                <span
                                  data-testid="skirmish-diff-individual"
                                  className="text-[11px] font-bold tracking-wide animate-text-swap"
                                  style={{ color: '#C9963B' }}
                                >
                                  Индивидуально
                                </span>
                              )}
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                              {difficulties.map((d) => {
                                const active = !useCustomBots && difficulty === d;
                                const tierMeta = {
                                  easy: {
                                    pips: 1,
                                    accent: '#10B981',
                                    icon: <Compass className="w-3.5 h-3.5" />,
                                    activeGrad: palette.isDark
                                      ? 'linear-gradient(145deg, rgba(16,185,129,0.28) 0%, rgba(15,32,29,0.95) 100%)'
                                      : 'linear-gradient(145deg, #134E4A 0%, #0F2928 100%)',
                                    border: '#10B981',
                                    rail: '#34D399',
                                    bloom: 'rgba(16,185,129,0.22)',
                                    hoverBorder: 'hover:border-[#10B981]',
                                    shadow: '0 6px 16px rgba(16,185,129,0.24), inset 0 1px 0 rgba(167,243,208,0.28)',
                                    sheenTint: 'brass' as const,
                                    sheenVariant: 'classic' as const,
                                  },
                                  medium: {
                                    pips: 2,
                                    accent: '#60A5FA',
                                    icon: <Shield className="w-3.5 h-3.5" />,
                                    activeGrad: palette.isDark
                                      ? 'linear-gradient(145deg, rgba(59,130,246,0.28) 0%, rgba(21,30,49,0.95) 100%)'
                                      : 'linear-gradient(145deg, #1E3A5F 0%, #111827 100%)',
                                    border: '#60A5FA',
                                    rail: '#93C5FD',
                                    bloom: 'rgba(59,130,246,0.22)',
                                    hoverBorder: 'hover:border-[#60A5FA]',
                                    shadow: '0 6px 16px rgba(59,130,246,0.24), inset 0 1px 0 rgba(191,219,254,0.26)',
                                    sheenTint: 'brass' as const,
                                    sheenVariant: 'radial-prism' as const,
                                  },
                                  hard: {
                                    pips: 3,
                                    accent: '#FB923C',
                                    icon: <Swords className="w-3.5 h-3.5" />,
                                    activeGrad: palette.isDark
                                      ? 'linear-gradient(145deg, rgba(249,115,22,0.34) 0%, rgba(43,21,14,0.96) 100%)'
                                      : 'linear-gradient(145deg, #7C2D12 0%, #271009 100%)',
                                    border: '#F97316',
                                    rail: '#FDBA74',
                                    bloom: 'rgba(249,115,22,0.24)',
                                    hoverBorder: 'hover:border-[#F97316]',
                                    shadow: '0 8px 18px rgba(249,115,22,0.28), inset 0 1px 0 rgba(254,215,170,0.3)',
                                    sheenTint: 'brass' as const,
                                    sheenVariant: 'razor-brass' as const,
                                  },
                                  extreme: {
                                    pips: 4,
                                    accent: '#F87171',
                                    icon: <Skull className="w-3.5 h-3.5" />,
                                    activeGrad:
                                      'linear-gradient(145deg, rgba(185,28,28,0.92) 0%, #450A0A 52%, #140305 100%)',
                                    border: '#EF4444',
                                    rail: '#EF4444',
                                    bloom: 'rgba(239,68,68,0.28)',
                                    hoverBorder: 'hover:border-[#EF4444]',
                                    shadow:
                                      '0 8px 22px rgba(220,38,38,0.42), inset 0 1px 0 rgba(254,202,202,0.35)',
                                    sheenTint: 'crimson' as const,
                                    sheenVariant: 'razor-brass' as const,
                                  },
                                }[d];

                                return (
                                  <LuxuryOptionButton
                                    key={d}
                                    palette={palette}
                                    active={active}
                                    activeMode="obsidian"
                                    activeGradient={tierMeta.activeGrad}
                                    activeBorderColor={tierMeta.border}
                                    activeShadow={tierMeta.shadow}
                                    railColor={tierMeta.rail}
                                    hoverBloomColor={tierMeta.bloom}
                                    hoverBorderClass={tierMeta.hoverBorder}
                                    sheenTint={tierMeta.sheenTint}
                                    sheenVariant={tierMeta.sheenVariant}
                                    extraActiveOverlay={
                                      d === 'extreme' ? (
                                        <span
                                          aria-hidden="true"
                                          className="animate-extreme-aura pointer-events-none absolute inset-0"
                                          style={{
                                            background:
                                              'radial-gradient(circle at 50% 85%, rgba(239,68,68,0.38), transparent 72%)',
                                          }}
                                        />
                                      ) : undefined
                                    }
                                    data-testid={`skirmish-diff-${d}`}
                                    onClick={() => {
                                      soundEngine.playClick(
                                        d === 'extreme' ? 490 : d === 'hard' ? 560 : 600
                                      );
                                      onChangeDifficulty(d);
                                    }}
                                    className="py-2 px-1.5"
                                  >
                                    <div className="flex flex-col items-center justify-center gap-1 w-full min-w-0">
                                      <div className="flex items-center justify-center gap-1.5">
                                        <span
                                          className={`transition-transform duration-300 ${
                                            d === 'extreme'
                                              ? 'group-hover:scale-115 group-hover:-rotate-6'
                                              : 'group-hover:scale-110'
                                          }`}
                                          style={{
                                            color: active
                                              ? d === 'extreme'
                                                ? '#FCA5A5'
                                                : '#FFFFFF'
                                              : tierMeta.accent,
                                          }}
                                        >
                                          {tierMeta.icon}
                                        </span>
                                        {/* Threat Level Pips */}
                                        <span className="inline-flex items-center gap-[3px]" aria-hidden="true">
                                          {[1, 2, 3, 4].map((pip) => (
                                            <span
                                              key={pip}
                                              className="w-[4px] h-[4px] rounded-[1px] transition-all duration-300"
                                              style={{
                                                backgroundColor:
                                                  pip <= tierMeta.pips
                                                    ? active
                                                      ? d === 'extreme'
                                                        ? '#FCA5A5'
                                                        : '#FFFFFF'
                                                      : tierMeta.accent
                                                    : palette.isDark
                                                      ? 'rgba(255,255,255,0.16)'
                                                      : 'rgba(20,22,26,0.16)',
                                              }}
                                            />
                                          ))}
                                        </span>
                                      </div>
                                      <span
                                        className={`text-[11px] leading-none whitespace-nowrap ${
                                          d === 'extreme' ? 'font-bold tracking-[0.01em]' : 'font-semibold'
                                        }`}
                                        style={{
                                          color: active && d === 'extreme' ? '#FEE2E2' : undefined,
                                        }}
                                      >
                                        {DIFFICULTY_LABELS[d]}
                                      </span>
                                    </div>
                                  </LuxuryOptionButton>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      </SectionSurface>

                      {/* SECTION 2: СТОРОНА И ФОРМАТ БОЯ (Team Distribution smoothly expands & collapses below Формат боя) */}
                      <SectionSurface
                        palette={palette}
                        title="Сторона и формат боя"
                        icon={<Users className="w-3.5 h-3.5" />}
                        rightMeta={
                          <span
                            key={`mode-meta-${battleMode}`}
                            className="text-[11px] inline-block animate-text-swap"
                            style={{ color: palette.textMuted }}
                          >
                            {battleMode === 'ffa'
                              ? 'Каждый сам за себя'
                              : battleMode === 'team'
                                ? 'Союзники не атакуют друг друга'
                                : 'Бой ботов без игрока'}
                          </span>
                        }
                      >
                        {/* Player Color Swatches (Smoothly collapses in Observer mode) */}
                        <div
                          aria-hidden={battleMode === 'observer'}
                          inert={battleMode === 'observer' ? true : undefined}
                          className={`grid transition-[grid-template-rows,opacity,margin] duration-[360ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                            battleMode === 'observer'
                              ? 'grid-rows-[0fr] opacity-0 pointer-events-none -mb-2'
                              : 'grid-rows-[1fr] opacity-100'
                          }`}
                        >
                          <div className="overflow-hidden min-h-0">
                            <div className="flex items-center justify-between gap-2 py-0.5">
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold min-w-0" style={{ color: palette.textMuted }}>
                                <Palette className="w-3.5 h-3.5 transition-colors duration-500 shrink-0" style={{ color: playerColor }} />
                                <span>Цвет вашей армии</span>
                                <span
                                  key={`color-name-${playerColor}`}
                                  className="text-[11px] font-bold animate-text-swap hidden sm:inline"
                                  style={{ color: playerColor }}
                                >
                                  · {FACTION_COLORS.find((c) => c.hex === playerColor)?.name ?? ''}
                                </span>
                              </span>
                              <div className="grid grid-cols-8 gap-1.5 shrink-0">
                                {FACTION_COLORS.map((c) => {
                                  const selected = playerColor === c.hex;
                                  const isPulsing = colorPulse.id === c.id && colorPulse.key > 0;
                                  return (
                                    <button
                                      key={c.id}
                                      type="button"
                                      title={c.name}
                                      aria-label={`Цвет игрока: ${c.name}`}
                                      data-testid={`player-color-${c.id}`}
                                      onClick={() => {
                                        soundEngine.playClick(620);
                                        setColorPulse((prev) => ({ id: c.id, key: prev.key + 1 }));
                                        onChangePlayerColor(c.hex);
                                      }}
                                      style={{
                                        backgroundColor: c.hex,
                                        transform: selected ? 'scale(1.1)' : 'scale(1)',
                                        boxShadow: selected
                                          ? `0 0 0 2px ${palette.panelBg}, 0 0 0 4px #E5B55C, 0 4px 12px ${c.hex}55`
                                          : 'inset 0 1px 0 rgba(255,255,255,0.28)',
                                      }}
                                      className="relative w-5.5 h-5.5 rounded-md cursor-pointer transition-[transform,box-shadow] duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-115 active:scale-95"
                                    >
                                      {isPulsing && (
                                        <span
                                          key={`swatch-pulse-${colorPulse.key}`}
                                          aria-hidden="true"
                                          className="animate-swatch-ripple pointer-events-none absolute -inset-1 rounded-lg border-2 border-[#E5B55C]"
                                        />
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Battle Format Selector: FFA vs Командный vs Наблюдение (Gliding Obsidian+Brass Carriage) */}
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold" style={{ color: palette.textMuted }}>
                              Формат боя
                            </span>
                            <span
                              key={`fmt-badge-${battleMode}`}
                              className="inline-flex items-center gap-1.5 text-[11px] font-semibold animate-text-swap"
                              style={{
                                color:
                                  battleMode === 'team' || battleMode === 'observer'
                                    ? '#C9963B'
                                    : palette.textMuted,
                              }}
                            >
                              <span
                                className="w-1.5 h-1.5 rounded-full transition-colors duration-300"
                                style={{
                                  backgroundColor:
                                    battleMode === 'team' || battleMode === 'observer'
                                      ? '#E5B55C'
                                      : playerColor,
                                }}
                              />
                              <span>
                                {battleMode === 'ffa'
                                  ? 'Свободная схватка'
                                  : battleMode === 'team'
                                    ? 'Коалиции 1–4'
                                    : observerFormat === 'team'
                                      ? 'Наблюдение · Команды'
                                      : 'Наблюдение · FFA'}
                              </span>
                            </span>
                          </div>
                          <div
                            role="radiogroup"
                            aria-label="Формат боя"
                            className="relative rounded-xl border p-1"
                            style={{
                              background: palette.isDark
                                ? 'linear-gradient(155deg, rgba(255,255,255,0.035), rgba(0,0,0,0.22))'
                                : 'linear-gradient(155deg, rgba(226,224,215,0.65), rgba(245,244,239,0.9))',
                              borderColor: palette.isDark
                                ? 'rgba(255,255,255,0.1)'
                                : 'rgba(20,22,26,0.13)',
                              boxShadow: palette.isDark
                                ? 'inset 0 2px 6px rgba(0,0,0,0.3)'
                                : 'inset 0 2px 6px rgba(15,23,42,0.06)',
                            }}
                          >
                            <div className="relative grid grid-cols-3">
                              {/* Gliding Active Highlight Carriage */}
                              <div
                                aria-hidden="true"
                                data-testid="skirmish-format-indicator"
                                className="pointer-events-none absolute inset-y-0 left-0 w-1/3 p-[2px] transition-transform duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
                                style={{
                                  transform: `translateX(${
                                    battleMode === 'ffa'
                                      ? '0%'
                                      : battleMode === 'team'
                                        ? '100%'
                                        : '200%'
                                  })`,
                                }}
                              >
                                <div
                                  className="relative w-full h-full rounded-lg border overflow-hidden"
                                  style={{
                                    background: palette.isDark
                                      ? 'linear-gradient(145deg, rgba(229,181,92,0.26) 0%, rgba(28,34,46,0.95) 100%)'
                                      : 'linear-gradient(145deg, #1F242D 0%, #111419 100%)',
                                    borderColor: '#E5B55C',
                                    boxShadow:
                                      '0 6px 16px rgba(0, 0, 0, 0.24), inset 0 1px 0 rgba(229, 181, 92, 0.28)',
                                  }}
                                >
                                  <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-0"
                                    style={{
                                      background:
                                        'radial-gradient(circle at 50% 0%, rgba(255,255,255,0.16), transparent 72%)',
                                    }}
                                  />
                                  <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute bottom-0 left-3 right-3 h-[2px] rounded-full"
                                    style={{
                                      background:
                                        'linear-gradient(90deg, transparent, #E5B55C, transparent)',
                                    }}
                                  />
                                </div>
                              </div>

                              {(
                                [
                                  {
                                    id: 'ffa' as const,
                                    label: BATTLE_MODE_LABELS.ffa,
                                    desc: 'Все против всех',
                                    icon: <Swords className="w-3.5 h-3.5" />,
                                  },
                                  {
                                    id: 'team' as const,
                                    label: BATTLE_MODE_LABELS.team,
                                    desc: 'Команды 1–4',
                                    icon: <Users className="w-3.5 h-3.5" />,
                                  },
                                  {
                                    id: 'observer' as const,
                                    label: BATTLE_MODE_LABELS.observer,
                                    desc: 'Только ИИ без игрока',
                                    icon: <Eye className="w-3.5 h-3.5" />,
                                  },
                                ] as const
                              ).map((fmt) => {
                                const active = battleMode === fmt.id;
                                return (
                                  <div key={fmt.id} className="relative z-10 p-[2px]">
                                    <button
                                      type="button"
                                      role="radio"
                                      aria-checked={active}
                                      title={fmt.desc}
                                      data-testid={`skirmish-format-${fmt.id}`}
                                      onClick={() => {
                                        if (battleMode !== fmt.id) {
                                          soundEngine.playClick(
                                            fmt.id === 'team' ? 640 : fmt.id === 'observer' ? 680 : 580
                                          );
                                          onChangeBattleMode(fmt.id);
                                        }
                                      }}
                                      style={{
                                        color: active ? '#FFFFFF' : palette.textPrimary,
                                      }}
                                      className="group relative overflow-hidden w-full rounded-lg px-2 py-2 cursor-pointer transition-[color,transform] duration-[320ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-[1px] active:scale-[0.98]"
                                    >
                                      {!active && (
                                        <span
                                          aria-hidden="true"
                                          className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                                          style={{
                                            background:
                                              'radial-gradient(circle at 50% 0%, rgba(229,181,92,0.18), transparent 78%)',
                                          }}
                                        />
                                      )}
                                      <div className="relative z-10 flex items-center justify-center gap-1.5">
                                        <span
                                          style={{ color: active ? '#E5B55C' : palette.textMuted }}
                                          className={`shrink-0 transition-[transform,color] duration-[360ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                            fmt.id === 'ffa'
                                              ? 'group-hover:-rotate-12 group-hover:scale-110'
                                              : 'group-hover:scale-110 group-hover:-translate-y-[1px]'
                                          } ${active ? 'scale-110' : ''}`}
                                        >
                                          {fmt.icon}
                                        </span>
                                        <span className="font-display text-xs font-bold tracking-wider whitespace-nowrap">
                                          {fmt.label}
                                        </span>
                                      </div>
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>

                        {/* Smooth Expand/Collapse Accordion for Observer Sub-Format & Team Assignment Panel */}
                        {(() => {
                          const isObserverMode = battleMode === 'observer';
                          const isTeamOpen =
                            battleMode === 'team' || (isObserverMode && observerFormat === 'team');
                          const isAccordionOpen = battleMode === 'team' || isObserverMode;
                          const countsByTeam: Record<TeamId, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
                          if (!isObserverMode) {
                            countsByTeam[playerTeam] += 1;
                          }
                          for (let i = 0; i < botCount; i++) {
                            const t = botConfigs[i]?.team ?? (i % 2 === 0 ? 2 : 1);
                            countsByTeam[t] += 1;
                          }
                          const activeTeamSummary = TEAM_IDS.filter((t) => countsByTeam[t] > 0)
                            .map((t) => `К${t}: ${countsByTeam[t]}`)
                            .join(' · ');

                          const handleAutoBalance = () => {
                            soundEngine.playClick(640);
                            setBalanceAnimKey((k) => k + 1);
                            if (!isObserverMode) {
                              onChangePlayerTeam(1);
                              for (let i = 0; i < botCount; i++) {
                                const targetTeam: TeamId = i % 2 === 0 ? 2 : 1;
                                onChangeBotConfig(i, { team: targetTeam });
                              }
                            } else {
                              for (let i = 0; i < botCount; i++) {
                                const targetTeam: TeamId = i % 2 === 0 ? 1 : 2;
                                onChangeBotConfig(i, { team: targetTeam });
                              }
                            }
                          };

                          return (
                            <div
                              data-testid="skirmish-teams-accordion"
                              data-expanded={isAccordionOpen ? 'true' : 'false'}
                              aria-hidden={!isAccordionOpen}
                              inert={!isAccordionOpen ? true : undefined}
                              className={`grid transition-[grid-template-rows,opacity,transform,margin] ${
                                isAccordionOpen
                                  ? 'duration-[400ms] ease-[cubic-bezier(0.22,1,0.36,1)] grid-rows-[1fr] opacity-100 translate-y-0 scale-100 mt-0.5'
                                  : 'duration-[440ms] ease-[cubic-bezier(0.32,0.72,0,1)] grid-rows-[0fr] opacity-0 -translate-y-1.5 scale-[0.985] pointer-events-none -mt-3'
                              }`}
                            >
                              <div className="overflow-hidden min-h-0 flex flex-col gap-2">
                                {isObserverMode && (
                                  <div
                                    data-testid="observer-format-switcher"
                                    className="rounded-xl border p-2.5 flex items-center justify-between gap-2.5"
                                    style={{
                                      background: palette.isDark
                                        ? 'linear-gradient(160deg, rgba(229,181,92,0.08), rgba(15,20,29,0.72))'
                                        : 'linear-gradient(160deg, rgba(255,255,255,0.88), rgba(229,181,92,0.12))',
                                      borderColor: palette.isDark
                                        ? 'rgba(229,181,92,0.34)'
                                        : 'rgba(201,150,59,0.42)',
                                    }}
                                  >
                                    <div className="min-w-0">
                                      <div className="text-xs font-bold leading-none">
                                        Формат боя ботов
                                      </div>
                                      <div
                                        className="text-[10.5px] mt-1 truncate"
                                        style={{ color: palette.textMuted }}
                                      >
                                        {observerFormat === 'team'
                                          ? 'Сражение команд ИИ (К1–К4)'
                                          : 'Все боты сражаются друг против друга'}
                                      </div>
                                    </div>
                                    <div
                                      role="radiogroup"
                                      aria-label="Формат наблюдения"
                                      className="relative grid grid-cols-2 rounded-lg border p-0.5 shrink-0"
                                      style={{
                                        backgroundColor: palette.panelSubBg,
                                        borderColor: palette.panelBorder,
                                      }}
                                    >
                                      {(
                                        [
                                          { id: 'ffa' as const, label: 'FFA', icon: <Swords className="w-3 h-3" /> },
                                          { id: 'team' as const, label: 'Команды', icon: <Users className="w-3 h-3" /> },
                                        ] as const
                                      ).map((subFmt) => {
                                        const active = observerFormat === subFmt.id;
                                        return (
                                          <button
                                            key={subFmt.id}
                                            type="button"
                                            role="radio"
                                            aria-checked={active}
                                            data-testid={`observer-format-${subFmt.id}`}
                                            onClick={() => {
                                              if (observerFormat !== subFmt.id) {
                                                soundEngine.playClick(subFmt.id === 'team' ? 650 : 590);
                                                onChangeObserverFormat(subFmt.id);
                                              }
                                            }}
                                            style={
                                              active
                                                ? {
                                                    backgroundColor: '#14161A',
                                                    color: '#FFFFFF',
                                                    borderColor: '#E5B55C',
                                                  }
                                                : {
                                                    backgroundColor: 'transparent',
                                                    color: palette.textMuted,
                                                    borderColor: 'transparent',
                                                  }
                                            }
                                            className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md border text-[11px] font-bold cursor-pointer transition-all duration-250 whitespace-nowrap"
                                          >
                                            <span style={{ color: active ? '#E5B55C' : palette.textMuted }}>
                                              {subFmt.icon}
                                            </span>
                                            <span>{subFmt.label}</span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}

                                <div
                                  className={`grid transition-[grid-template-rows,opacity,transform] ${
                                    isTeamOpen
                                      ? 'duration-[360ms] ease-[cubic-bezier(0.22,1,0.36,1)] grid-rows-[1fr] opacity-100 translate-y-0'
                                      : 'duration-[280ms] ease-[cubic-bezier(0.32,0.72,0,1)] grid-rows-[0fr] opacity-0 -translate-y-1 pointer-events-none'
                                  }`}
                                >
                                  <div className="overflow-hidden min-h-0">
                                    <div
                                      data-testid="skirmish-teams-panel"
                                      className="rounded-xl border p-3 flex flex-col gap-2"
                                      style={{
                                        background: palette.isDark
                                          ? 'linear-gradient(160deg, rgba(229,181,92,0.08), rgba(15,20,29,0.72))'
                                          : 'linear-gradient(160deg, rgba(255,255,255,0.88), rgba(229,181,92,0.12))',
                                        borderColor: palette.isDark
                                          ? 'rgba(229,181,92,0.34)'
                                          : 'rgba(201,150,59,0.42)',
                                      }}
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="min-w-0 flex items-center gap-2">
                                          <span className="text-xs font-bold whitespace-nowrap">
                                            Распределение команд
                                          </span>
                                          <span
                                            key={`summary-${activeTeamSummary}`}
                                            className="font-mono-tabular text-[11px] font-semibold truncate animate-text-swap"
                                            style={{ color: '#C9963B' }}
                                          >
                                            {activeTeamSummary}
                                          </span>
                                        </div>
                                        <button
                                          type="button"
                                          data-testid="skirmish-teams-balance"
                                          onMouseEnter={balanceSheen.triggerSheen}
                                          onFocus={balanceSheen.triggerSheen}
                                          onClick={handleAutoBalance}
                                          style={{
                                            background: palette.isDark
                                              ? 'linear-gradient(135deg, rgba(229,181,92,0.18), rgba(28,34,46,0.92))'
                                              : 'linear-gradient(135deg, #1F242D, #111419)',
                                            borderColor: 'rgba(229,181,92,0.52)',
                                            color: '#F5F4EF',
                                            boxShadow: '0 4px 12px rgba(0,0,0,0.18), inset 0 1px 0 rgba(255,255,255,0.12)',
                                          }}
                                          className="group relative overflow-hidden inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-all duration-300 hover:border-[#E5B55C] hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.96] shrink-0 whitespace-nowrap"
                                        >
                                          <TacticalSheen
                                            sheenKey={balanceSheen.sheenKey}
                                            onDone={balanceSheen.clearSheen}
                                            tint="brass"
                                            variant="razor-brass"
                                          />
                                          <span className="relative z-10 inline-flex items-center justify-center w-3.5 h-3.5">
                                            {balanceAnimKey > 0 && (
                                              <span
                                                key={`bal-ring-${balanceAnimKey}`}
                                                aria-hidden="true"
                                                className="animate-regen-ring pointer-events-none absolute -inset-1 rounded-full border border-[#E5B55C]"
                                              />
                                            )}
                                            <span
                                              key={`bal-tilt-${balanceAnimKey}`}
                                              className={`inline-flex ${balanceAnimKey > 0 ? 'animate-balance-tilt' : ''}`}
                                            >
                                              <Scale className="w-3.5 h-3.5 text-[#E5B55C]" />
                                            </span>
                                          </span>
                                          <span className="relative z-10">Автобаланс</span>
                                        </button>
                                      </div>

                                      <div className="flex flex-col gap-1.5 overflow-y-auto max-h-[188px] pr-1 menu-scroll-y">
                                        {/* Player Row (hidden in Observer mode) */}
                                        {!isObserverMode && (
                                          <div
                                            style={{
                                              backgroundColor: palette.panelBg,
                                              borderColor: palette.panelBorder,
                                              transitionDelay: isTeamOpen ? '20ms' : '0ms',
                                            }}
                                            className={`rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-2 shrink-0 transition-[opacity,transform] duration-320 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                              isTeamOpen ? 'opacity-100 translate-x-0' : 'opacity-0 -translate-x-2'
                                            }`}
                                          >
                                            <div className="flex items-center gap-2 min-w-0">
                                              <span
                                                className="w-3 h-3 rounded-sm shrink-0 border border-white/20 transition-colors duration-500"
                                                style={{ backgroundColor: playerColor }}
                                              />
                                              <span className="text-xs font-bold truncate">Вы</span>
                                              <span className="text-[11px] truncate" style={{ color: palette.textMuted }}>
                                                Командир
                                              </span>
                                            </div>
                                            <div className="flex items-center gap-1 shrink-0">
                                              {TEAM_IDS.map((tid) => {
                                                const active = playerTeam === tid;
                                                const badgeColor = TEAM_BADGE_COLORS[tid];
                                                return (
                                                  <button
                                                    key={tid}
                                                    type="button"
                                                    data-testid={`team-assign-player-${tid}`}
                                                    aria-label={`Команда ${tid} для игрока`}
                                                    onClick={() => {
                                                      soundEngine.playClick(570 + tid * 25);
                                                      onChangePlayerTeam(tid);
                                                    }}
                                                    style={{
                                                      backgroundColor: palette.panelSubBg,
                                                      borderColor: active ? '#E5B55C' : palette.panelBorder,
                                                      color: active ? '#FFFFFF' : palette.textMuted,
                                                      boxShadow: active ? '0 2px 8px rgba(0,0,0,0.22)' : 'none',
                                                      transform: active ? 'scale(1.04)' : 'scale(1)',
                                                    }}
                                                    className="relative overflow-hidden w-7 h-6 rounded-md border font-mono-tabular text-[11px] font-bold cursor-pointer transition-[border-color,color,box-shadow,transform] duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#E5B55C] active:scale-95"
                                                  >
                                                    <span
                                                      aria-hidden="true"
                                                      className={`pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                                        active ? 'opacity-100' : 'opacity-0'
                                                      }`}
                                                      style={{ backgroundColor: badgeColor }}
                                                    />
                                                    <span className="relative z-10">К{tid}</span>
                                                  </button>
                                                );
                                              })}
                                            </div>
                                          </div>
                                        )}

                                        {/* Bot Rows */}
                                        {Array.from({ length: botCount }).map((_, idx) => {
                                          const cfg = botConfigs[idx] ?? botConfigs[0];
                                          const botTeam: TeamId = cfg?.team ?? (idx % 2 === 0 ? 2 : 1);
                                          const isAlly = !isObserverMode && botTeam === playerTeam;
                                          return (
                                            <div
                                              key={idx}
                                              style={{
                                                backgroundColor: palette.panelBg,
                                                borderColor: isAlly
                                                  ? 'rgba(16, 185, 129, 0.36)'
                                                  : palette.panelBorder,
                                                transitionDelay: isTeamOpen ? `${Math.min(220, 45 + idx * 24)}ms` : '0ms',
                                              }}
                                              className={`rounded-lg border px-2.5 py-1.5 flex items-center justify-between gap-2 shrink-0 transition-[opacity,transform,border-color] duration-320 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                                isTeamOpen ? 'opacity-100 translate-x-0' : 'opacity-0 -translate-x-2'
                                              }`}
                                            >
                                              <div className="flex items-center gap-2 min-w-0">
                                                <span
                                                  className="w-3 h-3 rounded-sm shrink-0 border border-white/20 transition-colors duration-500"
                                                  style={{ backgroundColor: cfg.color }}
                                                />
                                                <span className="text-xs font-bold truncate">
                                                  Бот {idx + 1}
                                                </span>
                                                <span
                                                  key={`ally-flag-${idx}-${isObserverMode ? botTeam : isAlly ? 'ally' : 'enemy'}`}
                                                  className="text-[11px] font-semibold truncate animate-text-swap transition-colors duration-300"
                                                  style={{
                                                    color: isObserverMode
                                                      ? TEAM_BADGE_COLORS[botTeam]
                                                      : isAlly
                                                        ? '#10B981'
                                                        : palette.textMuted,
                                                  }}
                                                >
                                                  {isObserverMode
                                                    ? `Команда ${botTeam}`
                                                    : isAlly
                                                      ? 'Союзник'
                                                      : 'Противник'}
                                                </span>
                                              </div>
                                              <div className="flex items-center gap-1 shrink-0">
                                                {TEAM_IDS.map((tid) => {
                                                  const active = botTeam === tid;
                                                  const badgeColor = TEAM_BADGE_COLORS[tid];
                                                  return (
                                                    <button
                                                      key={tid}
                                                      type="button"
                                                      data-testid={`team-assign-bot-${idx}-${tid}`}
                                                      aria-label={`Команда ${tid} для бота ${idx + 1}`}
                                                      onClick={() => {
                                                        soundEngine.playClick(570 + tid * 25);
                                                        onChangeBotConfig(idx, { team: tid });
                                                      }}
                                                      style={{
                                                        backgroundColor: palette.panelSubBg,
                                                        borderColor: active ? '#E5B55C' : palette.panelBorder,
                                                        color: active ? '#FFFFFF' : palette.textMuted,
                                                        boxShadow: active ? '0 2px 8px rgba(0,0,0,0.22)' : 'none',
                                                        transform: active ? 'scale(1.04)' : 'scale(1)',
                                                      }}
                                                      className="relative overflow-hidden w-7 h-6 rounded-md border font-mono-tabular text-[11px] font-bold cursor-pointer transition-[border-color,color,box-shadow,transform] duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#E5B55C] active:scale-95"
                                                    >
                                                      <span
                                                        aria-hidden="true"
                                                        className={`pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                                          active ? 'opacity-100' : 'opacity-0'
                                                        }`}
                                                        style={{ backgroundColor: badgeColor }}
                                                      />
                                                      <span className="relative z-10">К{tid}</span>
                                                    </button>
                                                  );
                                                })}
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })()}
                      </SectionSurface>

                      {/* SECTION 3: ПРОТИВНИКИ И ТОНКИЕ ПАРАМЕТРЫ */}
                      <SectionSurface
                        palette={palette}
                        title={`Численность ИИ: ${botCount} из ${maxBots}`}
                        icon={<Shield className="w-3.5 h-3.5" />}
                        rightMeta={
                          <button
                            type="button"
                            data-testid="skirmish-advanced-toggle"
                            onMouseEnter={advSheen.triggerSheen}
                            onFocus={advSheen.triggerSheen}
                            onClick={() => openSubmenu('advanced')}
                            style={{
                              background: palette.isDark
                                ? 'linear-gradient(135deg, rgba(229,181,92,0.16), rgba(28,34,46,0.92))'
                                : 'linear-gradient(135deg, rgba(255,255,255,0.94), rgba(229,181,92,0.16))',
                              color: palette.textPrimary,
                              borderColor: 'rgba(201, 150, 59, 0.52)',
                              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14)',
                            }}
                            className="group relative overflow-hidden inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-xs font-semibold cursor-pointer transition-all duration-300 hover:border-[#E5B55C] hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.97] whitespace-nowrap"
                          >
                            <TacticalSheen
                              sheenKey={advSheen.sheenKey}
                              onDone={advSheen.clearSheen}
                              tint="brass"
                              variant="razor-brass"
                            />
                            <SlidersHorizontal className="relative z-10 w-3.5 h-3.5" style={{ color: '#C9963B' }} />
                            <span className="relative z-10">Расширенные настройки</span>
                            <ChevronRight className="relative z-10 w-3.5 h-3.5 opacity-80 transition-transform duration-300 group-hover:translate-x-0.5" />
                          </button>
                        }
                      >
                        <div className="flex flex-col gap-1.5">
                          {/* Segmented Track with Smooth Gliding Active Carriage */}
                          <div
                            className="relative rounded-xl border p-1"
                            style={{
                              background: palette.isDark
                                ? 'linear-gradient(155deg, rgba(255,255,255,0.035), rgba(0,0,0,0.22))'
                                : 'linear-gradient(155deg, rgba(226,224,215,0.65), rgba(245,244,239,0.9))',
                              borderColor: palette.isDark
                                ? 'rgba(255,255,255,0.1)'
                                : 'rgba(20,22,26,0.13)',
                              boxShadow: palette.isDark
                                ? 'inset 0 2px 6px rgba(0,0,0,0.3)'
                                : 'inset 0 2px 6px rgba(15,23,42,0.06)',
                            }}
                          >
                            <div
                              className="relative grid"
                              style={{
                                gridTemplateColumns: `repeat(${botCounts.length}, minmax(0, 1fr))`,
                              }}
                            >
                              {/* Smoothly Gliding Active Highlight Carriage */}
                              <div
                                aria-hidden="true"
                                data-testid="skirmish-bots-indicator"
                                className="pointer-events-none absolute inset-y-0 left-0 p-[2px] transition-[transform,width] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
                                style={{
                                  width: `${100 / botCounts.length}%`,
                                  transform: `translateX(${Math.max(0, botCounts.indexOf(botCount)) * 100}%)`,
                                }}
                              >
                                <div
                                  className="relative w-full h-full rounded-lg border overflow-hidden"
                                  style={{
                                    backgroundColor: playerColor,
                                    borderColor: '#E5B55C',
                                    boxShadow:
                                      '0 6px 16px rgba(0, 0, 0, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.3)',
                                    transition:
                                      'background-color 480ms cubic-bezier(0.22, 1, 0.36, 1)',
                                  }}
                                >
                                  <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-0"
                                    style={{
                                      background:
                                        'linear-gradient(145deg, rgba(255,255,255,0.22) 0%, transparent 52%, rgba(0,0,0,0.22) 100%)',
                                    }}
                                  />
                                  <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute bottom-0 left-2 right-2 h-[2px] rounded-full"
                                    style={{
                                      background:
                                        'linear-gradient(90deg, transparent, #E5B55C, transparent)',
                                    }}
                                  />
                                </div>
                              </div>

                              {botCounts.map((count) => {
                                const active = botCount === count;
                                const isDisabled = battleMode === 'observer' && count < 2;
                                return (
                                  <div key={count} className="relative z-10 p-[2px]">
                                    <button
                                      type="button"
                                      disabled={isDisabled}
                                      title={
                                        isDisabled
                                          ? 'В режиме наблюдения нужно минимум 2 ИИ'
                                          : active
                                            ? 'Нажмите ещё раз, чтобы перемешать позиции всех баз на карте'
                                            : `Выбрать ${count} ИИ`
                                      }
                                      data-testid={`skirmish-bots-${count}`}
                                      onClick={() => {
                                        if (isDisabled) return;
                                        if (active) {
                                          soundEngine.playClick(690);
                                          setReshuffledCount(count);
                                          setReshufflePulseKey((k) => k + 1);
                                        } else {
                                          soundEngine.playClick(570 + count * 20);
                                        }
                                        onChangeBotCount(count);
                                      }}
                                      style={{
                                        color: active ? '#FFFFFF' : palette.textPrimary,
                                      }}
                                      className={`group relative overflow-hidden w-full py-2 rounded-lg font-mono-tabular font-bold transition-[color,transform,opacity] duration-320 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                                        botCounts.length >= 10
                                          ? 'px-0.5 sm:px-1 text-xs sm:text-sm'
                                          : 'px-2 text-sm'
                                      } ${
                                        isDisabled
                                          ? 'opacity-35 cursor-not-allowed'
                                          : 'cursor-pointer hover:-translate-y-[1px] active:scale-[0.97]'
                                      }`}
                                    >
                                      {!active && !isDisabled && (
                                        <span
                                          aria-hidden="true"
                                          className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                                          style={{
                                            background:
                                              'radial-gradient(circle at 50% 0%, rgba(229,181,92,0.2), transparent 78%)',
                                          }}
                                        />
                                      )}
                                      <span className="relative z-10 inline-flex items-center justify-center gap-1">
                                        {active && reshuffledCount === count && reshufflePulseKey > 0 && (
                                          <span
                                            key={`bots-pulse-${reshufflePulseKey}`}
                                            aria-hidden="true"
                                            className="animate-bot-reshuffle pointer-events-none absolute -inset-x-2 -inset-y-1 rounded-md border border-[#E5B55C]"
                                          />
                                        )}
                                        <span>{count}</span>
                                      </span>
                                    </button>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                          <div
                            className="flex items-center justify-between text-[11px]"
                            style={{ color: palette.textMuted }}
                          >
                            <span className="inline-flex items-center gap-1.5">
                              <Shuffle className="w-3 h-3" style={{ color: '#C9963B' }} />
                              <span>
                                {battleMode === 'observer'
                                  ? 'В режиме наблюдения участвуют минимум 2 ИИ · повторный клик перемешает базы'
                                  : 'Повторный клик по активному числу перемешает все базы на карте'}
                              </span>
                            </span>
                          </div>
                        </div>
                      </SectionSurface>

                      {/* Single-Team Guard Warning & Primary Start CTA */}
                      {(() => {
                        const canStart = hasAtLeastTwoTeams(
                          battleMode,
                          botCount,
                          playerTeam,
                          botConfigs,
                          observerFormat
                        );
                        return (
                          <>
                            {!canStart && (
                              <div
                                role="alert"
                                data-testid="skirmish-team-warning"
                                className="rounded-lg border px-3 py-2 flex items-center gap-2 text-xs font-semibold"
                                style={{
                                  backgroundColor: palette.isDark
                                    ? 'rgba(185, 28, 28, 0.2)'
                                    : 'rgba(254, 226, 226, 0.9)',
                                  borderColor: 'rgba(239, 68, 68, 0.55)',
                                  color: palette.isDark ? '#FCA5A5' : '#991B1B',
                                }}
                              >
                                <AlertTriangle className="w-4 h-4 shrink-0 text-[#EF4444]" />
                                <span>
                                  {battleMode === 'observer' && botCount < 2
                                    ? 'Для старта в режиме наблюдения нужно минимум 2 ИИ'
                                    : 'Для старта в командном режиме участники должны быть разделены минимум на 2 разные команды'}
                                </span>
                              </div>
                            )}

                            <button
                              type="button"
                              data-start="true"
                              disabled={!canStart}
                              aria-disabled={!canStart}
                              onMouseEnter={() => {
                                if (canStart) startSheen.triggerSheen();
                              }}
                              onFocus={() => {
                                if (canStart) startSheen.triggerSheen();
                              }}
                              onClick={() => {
                                if (canStart) handleStartBattle();
                              }}
                              style={{
                                backgroundColor: canStart ? playerColor : palette.panelSubBg,
                                borderColor: canStart
                                  ? '#E5B55C'
                                  : palette.panelBorder,
                                color: canStart ? '#FFFFFF' : palette.textMuted,
                                boxShadow: canStart
                                  ? '0 10px 26px rgba(0, 0, 0, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.24)'
                                  : 'none',
                              }}
                              className={`group relative overflow-hidden w-full py-3 px-5 rounded-xl border font-display text-lg font-semibold tracking-wider flex items-center justify-center gap-2.5 transition-[background-color,border-color,color,box-shadow,transform,filter] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] shrink-0 ${
                                canStart
                                  ? 'hover:brightness-110 hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.99] cursor-pointer'
                                  : 'opacity-65 cursor-not-allowed'
                              }`}
                            >
                              {canStart && (
                                <span
                                  aria-hidden="true"
                                  className="pointer-events-none absolute inset-0"
                                  style={{
                                    background:
                                      'linear-gradient(135deg, rgba(255,255,255,0.22) 0%, transparent 50%, rgba(0,0,0,0.22) 100%)',
                                  }}
                                />
                              )}
                              {canStart && (
                                <TacticalSheen
                                  sheenKey={startSheen.sheenKey}
                                  onDone={startSheen.clearSheen}
                                  tint="white"
                                  variant="hero-flare"
                                  widthClass="w-32"
                                />
                              )}
                              {battleMode === 'observer' ? (
                                <Eye className="relative z-10 w-5 h-5" />
                              ) : (
                                <Play className="relative z-10 w-5 h-5 fill-current" />
                              )}
                              <span className="relative z-10">
                                {battleMode === 'observer' ? 'Начать наблюдение' : 'Начать сражение'}
                              </span>
                            </button>
                          </>
                        );
                      })()}
                    </div>
                  )}
                </div>
              )}

              {displayedView === 'advanced' && (
                <AdvancedSettingsPanel
                  palette={palette}
                  playerColor={playerColor}
                  playerTeam={playerTeam}
                  battleMode={battleMode}
                  observerFormat={observerFormat}
                  difficulty={difficulty}
                  economySpeed={economySpeed}
                  fogOfWar={fogOfWar}
                  resolvedTerrain={resolvedTerrain}
                  obstacleSettings={obstacleSettings}
                  useCustomObstacles={useCustomObstacles}
                  botCount={botCount}
                  playerConfig={playerConfig}
                  botConfigs={botConfigs}
                  unitsScope={unitsScope}
                  setUnitsScope={setUnitsScope}
                  unitsTarget={unitsTarget}
                  setUnitsTarget={setUnitsTarget}
                  unitsTeamTarget={unitsTeamTarget}
                  setUnitsTeamTarget={setUnitsTeamTarget}
                  unitsCategory={unitsCategory}
                  setUnitsCategory={setUnitsCategory}
                  onChangePlayerColor={onChangePlayerColor}
                  onChangePlayerConfig={onChangePlayerConfig}
                  onChangeBotConfig={onChangeBotConfig}
                  onChangeEconomySpeed={onChangeEconomySpeed}
                  onSetEconomySpeedForTeam={onSetEconomySpeedForTeam}
                  onChangeFogOfWar={onChangeFogOfWar}
                  onChangeObstacleCount={onChangeObstacleCount}
                  onChangeObstacleSize={onChangeObstacleSize}
                  onChangeRockStyle={onChangeRockStyle}
                  onSetStartEconLevelForAll={onSetStartEconLevelForAll}
                  onSetStartEconLevelForTeam={onSetStartEconLevelForTeam}
                  onSetStartingUnitsForAll={onSetStartingUnitsForAll}
                  onSetStartingUnitsForTeam={onSetStartingUnitsForTeam}
                  onOpenModifiers={() => openSubmenu('modifiers')}
                  onDone={() => stepBack(false)}
                />
              )}

              {displayedView === 'modifiers' && (
                <ModifiersWipPanel
                  palette={palette}
                  playerColor={playerColor}
                  onBack={() => stepBack(false)}
                />
              )}

              {displayedView === 'settings' && (
                <div className="flex flex-col gap-3">
                  <SettingsContent
                    volume={volume}
                    muted={muted}
                    theme={theme}
                    playerColor={playerColor}
                    defaultAutoUpgradeHq={defaultAutoUpgradeHq}
                    batchShortageMode={batchShortageMode}
                    onChangeVolume={onChangeVolume}
                    onToggleMute={onToggleMute}
                    onChangeTheme={onChangeTheme}
                    onChangeDefaultAutoUpgradeHq={onChangeDefaultAutoUpgradeHq}
                    onChangeBatchShortageMode={onChangeBatchShortageMode}
                  />
                  <div
                    className="pt-2 border-t flex items-center justify-between text-[11px]"
                    style={{ borderColor: palette.panelBorder, color: palette.textMuted }}
                  >
                    <span>Параметры применяются мгновенно</span>
                    <button
                      type="button"
                      onClick={() => stepBack(false)}
                      style={{ backgroundColor: playerColor }}
                      className="px-3.5 py-1.5 rounded-lg text-white font-semibold text-xs cursor-pointer hover:opacity-90 transition-[background-color,opacity] duration-500"
                    >
                      Готово
                    </button>
                  </div>
                </div>
              )}

              {(displayedView === 'campaign' ||
                displayedView === 'range' ||
                displayedView === 'arsenal') && (
                <div
                  className="rounded-xl border p-6 flex flex-col items-center text-center gap-4"
                  style={{ backgroundColor: palette.panelSubBg, borderColor: palette.panelBorder }}
                >
                  <div
                    className="w-14 h-14 rounded-2xl border flex items-center justify-center"
                    style={{
                      backgroundColor: palette.panelBg,
                      borderColor: '#C9963B',
                      color: '#C9963B',
                    }}
                  >
                    {WIP_DETAILS[displayedView].icon === 'compass' && <Compass className="w-7 h-7" />}
                    {WIP_DETAILS[displayedView].icon === 'target' && <Target className="w-7 h-7" />}
                    {WIP_DETAILS[displayedView].icon === 'book' && <BookOpen className="w-7 h-7" />}
                  </div>

                  <div>
                    <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-[#C9963B] mb-1">
                      <Construction className="w-3.5 h-3.5" />
                      <span>Раздел находится на этапе проектирования</span>
                    </div>
                    <h3 className="font-display text-2xl font-bold tracking-wide">
                      В разработке
                    </h3>
                    <p className="text-xs leading-relaxed mt-2 max-w-sm" style={{ color: palette.textMuted }}>
                      {WIP_DETAILS[displayedView].summary}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => stepBack(false)}
                    style={{ backgroundColor: playerColor }}
                    className="mt-1 px-5 py-2 rounded-lg text-white text-xs font-semibold cursor-pointer hover:opacity-95 transition-[background-color,opacity] duration-500"
                  >
                    Вернуться в главное меню
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
        </div>

        {/* Top-Right Corner: Clean Compact Animated Sound Switch Slider (Single Speaker, No Text Labels) */}
        <div
          data-testid="menu-sound-wrapper"
          aria-hidden={observerMode}
          className={`shrink-0 transition-[opacity,transform,filter] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            observerMode
              ? 'opacity-0 -translate-y-3 scale-95 blur-[4px] pointer-events-none'
              : 'opacity-100 translate-y-0 scale-100 blur-0 pointer-events-auto delay-100'
          }`}
        >
          <button
            type="button"
            role="switch"
            aria-checked={isSoundEnabled}
            aria-label="Звук"
            tabIndex={observerMode ? -1 : 0}
            data-testid="menu-sound-toggle"
            data-menu-interactive={observerMode ? undefined : 'true'}
            onClick={handleToggleTopSound}
            style={{
              background: palette.isDark
                ? 'linear-gradient(145deg, rgba(24, 29, 39, 0.94), rgba(14, 18, 26, 0.9))'
                : 'linear-gradient(145deg, rgba(247, 246, 241, 0.94), rgba(232, 229, 219, 0.92))',
              borderColor: isSoundEnabled
                ? 'rgba(201, 150, 59, 0.5)'
                : palette.isDark
                  ? 'rgba(239, 68, 68, 0.38)'
                  : 'rgba(185, 28, 28, 0.35)',
              boxShadow: isSoundEnabled
                ? '0 8px 22px rgba(0,0,0,0.28), inset 0 1px 0 rgba(255,255,255,0.1)'
                : '0 8px 18px rgba(0,0,0,0.2), inset 0 1px 0 rgba(255,255,255,0.06)',
            }}
            className={`animate-menu-shell group backdrop-blur-md relative overflow-hidden w-[68px] h-[34px] rounded-full border p-[3px] flex items-center cursor-pointer transition-[border-color,box-shadow,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#E5B55C] hover:scale-[1.02] hover:shadow-[0_10px_26px_rgba(201,150,59,0.24)] active:scale-[0.96] ${
              observerMode ? 'pointer-events-none' : 'pointer-events-auto'
            }`}
          >
            {/* Smooth Warm Inner Hover Bloom */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-500 ease-out"
              style={{
                background: isSoundEnabled
                  ? 'radial-gradient(circle at 72% 50%, rgba(229,181,92,0.26), transparent 72%)'
                  : 'radial-gradient(circle at 28% 50%, rgba(239,68,68,0.22), transparent 72%)',
              }}
            />

            {/* Diagonal Specular Light Sweep on Hover */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 -left-10 w-8 -skew-x-20 -translate-x-full group-hover:translate-x-[340%] transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.28), transparent)',
              }}
            />

            {/* Minimal Left Status Indicator (live equalizer bars when ON) */}
            <span className="relative z-10 flex-1 flex items-center justify-center">
              <span
                className={`flex items-end gap-[2px] h-2.5 transition-all duration-300 ${
                  isSoundEnabled ? 'opacity-100 scale-100' : 'opacity-0 scale-75'
                }`}
                aria-hidden="true"
              >
                <span className="w-[2px] h-full rounded-full bg-[#E5B55C] origin-bottom sound-eq-bar-1" />
                <span className="w-[2px] h-full rounded-full bg-[#E5B55C] origin-bottom sound-eq-bar-2" />
                <span className="w-[2px] h-full rounded-full bg-[#E5B55C] origin-bottom sound-eq-bar-3" />
              </span>
            </span>

            {/* Minimal Right Quiet Dots (NO duplicate speaker icon when OFF) */}
            <span className="relative z-10 flex-1 flex items-center justify-center">
              <span
                className={`flex items-center gap-[3px] transition-all duration-300 ${
                  !isSoundEnabled ? 'opacity-100 scale-100' : 'opacity-0 scale-75'
                }`}
                aria-hidden="true"
              >
                <span className="w-[3px] h-[3px] rounded-full bg-[#EF4444]/55" />
                <span className="w-[3px] h-[3px] rounded-full bg-[#EF4444]/35" />
              </span>
            </span>

            {/* Sliding Circular Capsule Thumb (single speaker icon with crisp crossfade) */}
            <span
              aria-hidden="true"
              style={{
                backgroundColor: isSoundEnabled
                  ? playerColor
                  : palette.isDark
                    ? '#43171D'
                    : '#DFD9CE',
                transform: isSoundEnabled ? 'translateX(34px)' : 'translateX(0px)',
                boxShadow: isSoundEnabled
                  ? '0 2px 10px rgba(201, 150, 59, 0.45), inset 0 1px 0 rgba(255,255,255,0.28)'
                  : '0 2px 6px rgba(0, 0, 0, 0.24), inset 0 1px 0 rgba(255,255,255,0.16)',
              }}
              className="absolute left-[3px] top-[3px] w-[26px] h-[26px] rounded-full overflow-hidden flex items-center justify-center transition-[transform,background-color,box-shadow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-active:scale-95"
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-full"
                style={{
                  background: isSoundEnabled
                    ? 'linear-gradient(135deg, rgba(201,150,59,0.58) 0%, transparent 65%)'
                    : 'none',
                }}
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -inset-[2px] rounded-full border opacity-0 group-hover:opacity-100 transition-opacity duration-500 ease-out"
                style={{
                  borderColor: isSoundEnabled ? 'rgba(229,181,92,0.55)' : 'rgba(239,68,68,0.4)',
                }}
              />
              <Volume2
                className={`w-3.5 h-3.5 text-white absolute transition-all duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  isSoundEnabled
                    ? 'opacity-100 scale-100 rotate-0 group-hover:scale-110'
                    : 'opacity-0 scale-50 -rotate-12'
                }`}
              />
              <VolumeX
                className={`w-3.5 h-3.5 absolute transition-all duration-400 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  !isSoundEnabled
                    ? 'opacity-100 scale-100 rotate-0 group-hover:scale-110'
                    : 'opacity-0 scale-50 rotate-12'
                }`}
                style={{ color: palette.isDark ? '#FCA5A5' : '#B91C1C' }}
              />
            </span>
          </button>
        </div>
      </div>

      {/* Bottom Row: Left BUILD Badge (Normal Menu) & Right Observer Tactical Dock (Speed 0x-3x + Regenerate Auto-Battle) */}
      <div className="flex items-end justify-between gap-4 mt-3">
        <BuildVersionBadge
          isDark={palette.isDark}
          textPrimary={palette.textPrimary}
          playerColor={playerColor}
          hidden={observerMode}
        />

        {/* Observer Mode Bottom-Right Controls: Auto-Battle Speed Controller (hidden when inspecting static Skirmish map) */}
        <div
          data-testid="observer-speed-controls"
          data-menu-interactive={observerMode && !isSkirmishFlowView ? 'true' : undefined}
          aria-hidden={!observerMode || isSkirmishFlowView}
          style={{
            background: palette.isDark
              ? 'linear-gradient(155deg, rgba(24, 29, 39, 0.94), rgba(13, 17, 24, 0.92))'
              : 'linear-gradient(155deg, rgba(248, 247, 242, 0.95), rgba(233, 230, 220, 0.93))',
            borderColor: palette.isDark ? 'rgba(229, 181, 92, 0.34)' : 'rgba(20, 22, 26, 0.24)',
            color: palette.textPrimary,
            boxShadow: palette.isDark
              ? '0 20px 44px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.09)'
              : '0 18px 40px rgba(15,23,42,0.2), inset 0 1px 0 rgba(255,255,255,0.88)',
          }}
          className={`backdrop-blur-md relative overflow-hidden rounded-xl border px-2.5 py-2 flex items-center gap-2.5 transition-[opacity,transform,filter] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            observerMode && !isSkirmishFlowView
              ? 'opacity-100 translate-y-0 scale-100 blur-0 pointer-events-auto delay-100'
              : 'opacity-0 translate-y-4 scale-95 blur-[6px] pointer-events-none'
          }`}
        >
          {/* Inset Brass Architectural Corner Pins */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-[4px] left-[4px] w-[6px] h-[6px] border-t border-l border-[#C9963B]/75 rounded-tl-[1px]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-[4px] right-[4px] w-[6px] h-[6px] border-b border-r border-[#C9963B]/75 rounded-br-[1px]"
          />

          {/* Speed Controller Cluster */}
          <div className="relative z-10 flex items-center gap-1.5">
            <button
              type="button"
              data-testid="observer-speed-down"
              aria-label="Замедлить бой"
              tabIndex={observerMode ? 0 : -1}
              disabled={demoSpeed <= 0}
              onClick={() => {
                const next = Math.max(0, Math.round((demoSpeed - 0.5) * 2) / 2);
                soundEngine.playClick(500);
                onChangeDemoSpeed(next);
              }}
              style={{
                backgroundColor: palette.panelSubBg,
                borderColor: palette.panelBorder,
                color: palette.textPrimary,
              }}
              className="group relative overflow-hidden w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#E5B55C] hover:text-[#E5B55C] hover:shadow-[0_0_12px_rgba(201,150,59,0.22)] active:scale-90 disabled:opacity-35 disabled:pointer-events-none"
            >
              <Minus className="w-3.5 h-3.5 transition-transform duration-300 group-hover:scale-110" />
            </button>

            <div className="px-1.5 min-w-[74px] flex flex-col items-center gap-1">
              <span
                data-testid="observer-speed-value"
                className="font-mono-tabular text-sm font-bold leading-none tracking-wide transition-colors duration-300"
                style={{ color: demoSpeed <= 0 ? '#EF4444' : '#E5B55C' }}
              >
                {Number.isInteger(demoSpeed) ? `${demoSpeed}x` : `${demoSpeed.toFixed(1)}x`}
              </span>
              {/* Interactive Precision 6-Step Throttle Meter (0.5x..3x) */}
              <div className="flex items-center gap-[3px]" aria-hidden="true">
                {[0.5, 1, 1.5, 2, 2.5, 3].map((step) => {
                  const active = demoSpeed >= step - 0.01;
                  return (
                    <button
                      key={step}
                      type="button"
                      tabIndex={-1}
                      onClick={() => {
                        soundEngine.playClick(540 + step * 40);
                        onChangeDemoSpeed(demoSpeed === step && step === 0.5 ? 0 : step);
                      }}
                      className="w-[9px] h-[4px] rounded-full cursor-pointer transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:scale-y-125"
                      style={{
                        backgroundColor: active
                          ? '#E5B55C'
                          : palette.isDark
                            ? 'rgba(255,255,255,0.14)'
                            : 'rgba(20,22,26,0.16)',
                        boxShadow: active ? '0 0 6px rgba(229,181,92,0.5)' : undefined,
                      }}
                    />
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              data-testid="observer-speed-up"
              aria-label="Ускорить бой"
              tabIndex={observerMode ? 0 : -1}
              disabled={demoSpeed >= 3}
              onClick={() => {
                const next = Math.min(3, Math.round((demoSpeed + 0.5) * 2) / 2);
                soundEngine.playClick(640);
                onChangeDemoSpeed(next);
              }}
              style={{
                backgroundColor: palette.panelSubBg,
                borderColor: palette.panelBorder,
                color: palette.textPrimary,
              }}
              className="group relative overflow-hidden w-8 h-8 rounded-lg border flex items-center justify-center cursor-pointer transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#E5B55C] hover:text-[#E5B55C] hover:shadow-[0_0_12px_rgba(201,150,59,0.22)] active:scale-90 disabled:opacity-35 disabled:pointer-events-none"
            >
              <Plus className="w-3.5 h-3.5 transition-transform duration-300 group-hover:scale-110" />
            </button>
          </div>

          {/* Hairline Vertical Divider */}
          <div
            aria-hidden="true"
            className="w-[1px] h-7 opacity-65"
            style={{
              background: `linear-gradient(180deg, transparent, ${palette.panelBorder}, transparent)`,
            }}
          />

          {/* Regenerate Auto-Battle Button with Rich Spin + Sweep Animation */}
          <button
            type="button"
            data-testid="observer-regen-battle"
            aria-label="Новый автобой"
            title="Завершить текущий и запустить новый автобой"
            tabIndex={observerMode ? 0 : -1}
            onClick={() => {
              soundEngine.playClick(680);
              setRegenAnimKey((k) => k + 1);
              onRegenerateDemoBattle();
            }}
            style={{
              background: palette.isDark
                ? 'linear-gradient(135deg, rgba(229,181,92,0.14), rgba(255,255,255,0.03))'
                : 'linear-gradient(135deg, rgba(212,162,74,0.18), rgba(255,255,255,0.65))',
              borderColor: 'rgba(201, 150, 59, 0.45)',
              color: palette.textPrimary,
            }}
            className="group relative overflow-hidden h-8 px-3 rounded-lg border flex items-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-all duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#E5B55C] hover:shadow-[0_0_16px_rgba(201,150,59,0.26)] active:scale-[0.95]"
          >
            {/* Click Specular Sweep */}
            {regenAnimKey > 0 && (
              <span
                key={`sheen-${regenAnimKey}`}
                aria-hidden="true"
                className="animate-regen-sheen pointer-events-none absolute inset-y-0 left-0 w-10"
                style={{
                  background:
                    'linear-gradient(90deg, transparent, rgba(229,181,92,0.42), rgba(255,255,255,0.32), transparent)',
                }}
              />
            )}

            <span className="relative w-4 h-4 flex items-center justify-center shrink-0">
              {regenAnimKey > 0 && (
                <span
                  key={`ring-${regenAnimKey}`}
                  aria-hidden="true"
                  className="animate-regen-ring pointer-events-none absolute inset-0 rounded-full border border-[#E5B55C]"
                />
              )}
              <span
                key={`spin-${regenAnimKey}`}
                className={`inline-flex items-center justify-center ${
                  regenAnimKey > 0 ? 'animate-regen-spin' : ''
                }`}
              >
                <RefreshCw
                  className="w-3.5 h-3.5 transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:rotate-90"
                  style={{ color: '#E5B55C' }}
                />
              </span>
            </span>
            <span className="relative z-10 font-display text-xs font-semibold tracking-wider">
              Новый бой
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
