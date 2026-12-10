import { useEffect, useRef, useState } from 'react';
import {
  Building2,
  ChevronRight,
  Coins,
  Compass,
  Construction,
  EyeOff,
  Layers,
  Minus,
  Mountain,
  Plane,
  Plus,
  ShieldAlert,
  Sliders,
  Swords,
  Trees,
  Truck,
  Users,
  Zap,
} from 'lucide-react';
import { soundEngine } from '../game/audio';
import {
  DEFAULT_STARTING_UNITS,
  DIFFICULTY_LABELS,
  ECONOMY_SPEED_OPTIONS,
  ECONOMY_TIERS,
  FACTION_COLORS,
  INFLUENCE_SCALE_OPTIONS,
  OBSTACLE_COUNT_LABELS,
  OBSTACLE_COUNT_OPTIONS,
  OBSTACLE_SIZE_LABELS,
  OBSTACLE_SIZE_OPTIONS,
  ROCK_STYLE_OPTIONS,
  STARTING_UNIT_PRESETS,
  TEAM_BADGE_COLORS,
  TEAM_IDS,
  TERRAIN_TEMPLATE_LABELS,
  ThemePalette,
  UNIT_LIST,
  UNIT_SPECS,
} from '../game/catalog';
import {
  BattleMode,
  BotConfig,
  Difficulty,
  EconLevel,
  EconomySpeedMultiplier,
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
  UnitCategory,
  UnitId,
} from '../game/types';
import { LuxuryOptionButton, SectionSurface, TacticalSheen, useOneShotSheen } from './MenuControls';

interface AdvancedSettingsPanelProps {
  palette: ThemePalette;
  playerColor: string;
  playerTeam: TeamId;
  battleMode: BattleMode;
  observerFormat: ObserverBattleFormat;
  difficulty: Difficulty;
  economySpeed: EconomySpeedMultiplier;
  fogOfWar: boolean;
  resolvedTerrain: Exclude<TerrainTemplate, 'random'>;
  obstacleSettings: MapObstacleSettings;
  useCustomObstacles: boolean;
  botCount: number;
  playerConfig: PlayerConfig;
  botConfigs: BotConfig[];
  unitsScope: 'participant' | 'all' | 'team';
  setUnitsScope: (s: 'participant' | 'all' | 'team') => void;
  unitsTarget: 'player' | number;
  setUnitsTarget: (t: 'player' | number) => void;
  unitsTeamTarget: TeamId;
  setUnitsTeamTarget: (t: TeamId) => void;
  unitsCategory: UnitCategory;
  setUnitsCategory: (c: UnitCategory) => void;
  onChangePlayerColor: (hex: string) => void;
  onChangePlayerConfig: (patch: Partial<PlayerConfig>) => void;
  onChangeBotConfig: (index: number, patch: Partial<BotConfig>) => void;
  onChangeEconomySpeed: (speed: EconomySpeedMultiplier) => void;
  onSetEconomySpeedForTeam: (team: TeamId, speed: EconomySpeedMultiplier) => void;
  onChangeFogOfWar: (enabled: boolean) => void;
  onChangeObstacleCount: (category: ObstacleCategoryId, count: ObstacleCountLevel) => void;
  onChangeObstacleSize: (category: ObstacleCategoryId, size: ObstacleSizeLevel) => void;
  onChangeRockStyle: (style: RockFormationStyle) => void;
  onSetStartEconLevelForAll: (level: EconLevel) => void;
  onSetStartEconLevelForTeam: (team: TeamId, level: EconLevel) => void;
  onSetStartingUnitsForAll: (units: StartingUnitsMap) => void;
  onSetStartingUnitsForTeam: (team: TeamId, units: StartingUnitsMap) => void;
  onOpenModifiers: () => void;
  onDone: () => void;
}

export function AdvancedSettingsPanel({
  palette,
  playerColor,
  playerTeam,
  battleMode,
  observerFormat,
  difficulty,
  economySpeed,
  fogOfWar,
  resolvedTerrain,
  obstacleSettings,
  useCustomObstacles,
  botCount,
  playerConfig,
  botConfigs,
  unitsScope,
  setUnitsScope,
  unitsTarget,
  setUnitsTarget,
  unitsTeamTarget,
  setUnitsTeamTarget,
  unitsCategory,
  setUnitsCategory,
  onChangePlayerColor,
  onChangePlayerConfig,
  onChangeBotConfig,
  onChangeEconomySpeed,
  onSetEconomySpeedForTeam,
  onChangeFogOfWar,
  onChangeObstacleCount,
  onChangeObstacleSize,
  onChangeRockStyle,
  onSetStartEconLevelForAll,
  onSetStartEconLevelForTeam,
  onSetStartingUnitsForAll,
  onSetStartingUnitsForTeam,
  onOpenModifiers,
  onDone,
}: AdvancedSettingsPanelProps) {
  const unitsEditorRef = useRef<HTMLDivElement | null>(null);
  const modifiersSheen = useOneShotSheen();
  const doneSheen = useOneShotSheen();
  const [econScope, setEconScope] = useState<'participant' | 'all' | 'team'>('all');
  const [econTarget, setEconTarget] = useState<'player' | number>('player');
  const [econTeamTarget, setEconTeamTarget] = useState<TeamId>(1);
  const difficulties: Difficulty[] = ['easy', 'medium', 'hard', 'extreme'];

  const isTeamFormat =
    battleMode === 'team' || (battleMode === 'observer' && observerFormat === 'team');

  useEffect(() => {
    if (battleMode === 'observer') {
      if (econTarget === 'player' || (typeof econTarget === 'number' && econTarget >= botCount)) {
        setEconTarget(0);
      }
    } else if (typeof econTarget === 'number' && econTarget >= botCount) {
      setEconTarget('player');
    }
  }, [battleMode, botCount, econTarget]);

  useEffect(() => {
    if (!isTeamFormat && econScope === 'team') {
      setEconScope('participant');
    }
  }, [isTeamFormat, econScope]);

  const activeRosterMap: StartingUnitsMap =
    unitsScope === 'participant'
      ? unitsTarget === 'player' && battleMode !== 'observer'
        ? playerConfig.startingUnits
        : botConfigs[typeof unitsTarget === 'number' ? unitsTarget : 0]?.startingUnits ??
          DEFAULT_STARTING_UNITS
      : unitsScope === 'all'
        ? (battleMode === 'observer'
            ? botConfigs[0]?.startingUnits ?? DEFAULT_STARTING_UNITS
            : playerConfig.startingUnits)
        : (() => {
            if (battleMode !== 'observer' && playerTeam === unitsTeamTarget) {
              return playerConfig.startingUnits;
            }
            for (let i = 0; i < botCount; i++) {
              const t = botConfigs[i]?.team ?? (i % 2 === 0 ? 2 : 1);
              if (t === unitsTeamTarget) {
                return botConfigs[i]?.startingUnits ?? DEFAULT_STARTING_UNITS;
              }
            }
            return DEFAULT_STARTING_UNITS;
          })();

  const totalUnitsSelected = Object.values(activeRosterMap).reduce(
    (acc, cnt) => acc + Math.max(0, cnt ?? 0),
    0
  );

  // Smooth exit animation state for roster chips dropped to 0
  const targetScopeKey = `${unitsScope}:${
    unitsScope === 'participant' ? unitsTarget : unitsScope === 'team' ? unitsTeamTarget : 'all'
  }`;
  const prevTargetScopeRef = useRef<string>(targetScopeKey);
  const prevRosterRef = useRef<StartingUnitsMap>(activeRosterMap);
  const exitTimersRef = useRef<Record<string, number>>({});
  const [exitingChips, setExitingChips] = useState<Record<string, number>>({});
  const [chipOrder, setChipOrder] = useState<UnitId[]>(() =>
    Object.entries(activeRosterMap)
      .filter(([, c]) => (c ?? 0) > 0)
      .map(([id]) => id as UnitId)
  );

  useEffect(() => {
    if (prevTargetScopeRef.current !== targetScopeKey) {
      prevTargetScopeRef.current = targetScopeKey;
      prevRosterRef.current = activeRosterMap;
      for (const id of Object.values(exitTimersRef.current)) {
        window.clearTimeout(id);
      }
      exitTimersRef.current = {};
      setExitingChips({});
      setChipOrder(
        Object.entries(activeRosterMap)
          .filter(([, c]) => (c ?? 0) > 0)
          .map(([id]) => id as UnitId)
      );
      return;
    }

    const prevMap = prevRosterRef.current;
    prevRosterRef.current = activeRosterMap;

    const activeIds = Object.entries(activeRosterMap)
      .filter(([, c]) => (c ?? 0) > 0)
      .map(([id]) => id as UnitId);

    const newlyExited: Record<string, number> = {};
    for (const [id, prevCnt] of Object.entries(prevMap)) {
      if ((prevCnt ?? 0) > 0 && (activeRosterMap[id as UnitId] ?? 0) <= 0) {
        newlyExited[id] = prevCnt ?? 1;
      }
    }

    // Cancel exit timers for any units that became active again
    const revivedIds: string[] = [];
    for (const id of activeIds) {
      if (exitTimersRef.current[id]) {
        window.clearTimeout(exitTimersRef.current[id]);
        delete exitTimersRef.current[id];
        revivedIds.push(id);
      }
    }

    if (revivedIds.length > 0 || Object.keys(newlyExited).length > 0) {
      setExitingChips((prev) => {
        const next = { ...prev, ...newlyExited };
        for (const id of revivedIds) delete next[id];
        return next;
      });
    }

    for (const id of Object.keys(newlyExited)) {
      if (exitTimersRef.current[id]) window.clearTimeout(exitTimersRef.current[id]);
      exitTimersRef.current[id] = window.setTimeout(() => {
        delete exitTimersRef.current[id];
        setExitingChips((prev) => {
          if (!(id in prev)) return prev;
          const next = { ...prev };
          delete next[id];
          return next;
        });
        setChipOrder((prevOrder) =>
          prevOrder.filter((uid) => (prevRosterRef.current[uid] ?? 0) > 0 || uid !== id)
        );
      }, 270);
    }

    setChipOrder((prevOrder) => {
      const merged = prevOrder.filter(
        (id) => (activeRosterMap[id] ?? 0) > 0 || id in newlyExited || id in exitTimersRef.current
      );
      for (const id of activeIds) {
        if (!merged.includes(id)) merged.push(id);
      }
      return merged;
    });
  }, [activeRosterMap, targetScopeKey]);

  useEffect(() => {
    return () => {
      for (const id of Object.values(exitTimersRef.current)) {
        window.clearTimeout(id);
      }
    };
  }, []);

  const scopedEconLevels: EconLevel[] = (() => {
    const levels: EconLevel[] = [];
    if (unitsScope === 'participant') {
      if (unitsTarget === 'player' && battleMode !== 'observer') {
        levels.push(playerConfig.startEconLevel);
      } else {
        const botIdx = typeof unitsTarget === 'number' ? unitsTarget : 0;
        levels.push(botConfigs[botIdx]?.startEconLevel ?? 0);
      }
    } else if (unitsScope === 'all') {
      if (battleMode !== 'observer') {
        levels.push(playerConfig.startEconLevel);
      }
      for (let i = 0; i < botCount; i++) {
        levels.push(botConfigs[i]?.startEconLevel ?? 0);
      }
    } else {
      if (battleMode !== 'observer' && playerTeam === unitsTeamTarget) {
        levels.push(playerConfig.startEconLevel);
      }
      for (let i = 0; i < botCount; i++) {
        const t = botConfigs[i]?.team ?? (i % 2 === 0 ? 2 : 1);
        if (t === unitsTeamTarget) {
          levels.push(botConfigs[i]?.startEconLevel ?? 0);
        }
      }
    }
    return levels;
  })();

  const uniformScopedEconLevel: EconLevel | null =
    scopedEconLevels.length > 0 && scopedEconLevels.every((lvl) => lvl === scopedEconLevels[0])
      ? scopedEconLevels[0]
      : null;

  const scopedEconSummary =
    scopedEconLevels.length === 0
      ? 'Нет участников'
      : uniformScopedEconLevel !== null
        ? `Ур. ${uniformScopedEconLevel + 1}`
        : `Разная (Ур. ${Math.min(...scopedEconLevels) + 1}–${Math.max(...scopedEconLevels) + 1})`;

  const applyScopedEconLevel = (level: EconLevel) => {
    soundEngine.playClick(560 + level * 25);
    if (unitsScope === 'all') {
      onSetStartEconLevelForAll(level);
    } else if (unitsScope === 'team') {
      onSetStartEconLevelForTeam(unitsTeamTarget, level);
    } else if (unitsTarget === 'player' && battleMode !== 'observer') {
      onChangePlayerConfig({ startEconLevel: level });
    } else {
      const botIdx = typeof unitsTarget === 'number' ? unitsTarget : 0;
      onChangeBotConfig(botIdx, { startEconLevel: level });
    }
  };

  const applyUnitsMap = (next: StartingUnitsMap) => {
    const clean: StartingUnitsMap = {};
    for (const [k, v] of Object.entries(next)) {
      if (typeof v === 'number' && v > 0) {
        clean[k as UnitId] = Math.min(12, Math.floor(v));
      }
    }
    if (unitsScope === 'all') {
      onSetStartingUnitsForAll(clean);
    } else if (unitsScope === 'team') {
      onSetStartingUnitsForTeam(unitsTeamTarget, clean);
    } else if (unitsTarget === 'player' && battleMode !== 'observer') {
      onChangePlayerConfig({ startingUnits: clean });
    } else {
      const botIdx = typeof unitsTarget === 'number' ? unitsTarget : 0;
      onChangeBotConfig(botIdx, { startingUnits: clean });
    }
  };

  const adjustUnitCount = (unitId: UnitId, delta: number) => {
    const cur = activeRosterMap[unitId] ?? 0;
    if (delta > 0 && totalUnitsSelected >= 12) return;
    const nextVal = Math.max(0, Math.min(12, cur + delta));
    soundEngine.playClick(delta > 0 ? 630 : 520);
    applyUnitsMap({ ...activeRosterMap, [unitId]: nextVal });
  };

  const summarizeUnits = (map?: StartingUnitsMap) => {
    const entries = Object.entries(map ?? {}).filter(([, c]) => (c ?? 0) > 0);
    if (entries.length === 0) return 'Без юнитов';
    return entries
      .map(([id, c]) => `${UNIT_SPECS[id as UnitId]?.shortName ?? id} ×${c}`)
      .join(' · ');
  };

  const stepInfluence = (cur: number, dir: -1 | 1) => {
    const opts = INFLUENCE_SCALE_OPTIONS.map((o) => o.value);
    let nearest = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < opts.length; i++) {
      const diff = Math.abs(opts[i] - cur);
      if (diff < bestDiff) {
        bestDiff = diff;
        nearest = i;
      }
    }
    const nextIdx = Math.max(0, Math.min(opts.length - 1, nearest + dir));
    return opts[nextIdx];
  };

  const renderParticipantCard = (keyId: 'player' | number) => {
    const isPlayer = keyId === 'player';
    const botCfg = !isPlayer ? botConfigs[keyId] ?? botConfigs[0] : null;
    const accent = isPlayer ? playerColor : botCfg?.color ?? '#DC2626';
    const teamId: TeamId = isPlayer
      ? playerTeam
      : botCfg?.team ?? (keyId % 2 === 0 ? 2 : 1);
    const influence = isPlayer ? playerConfig.influenceScale : botCfg?.influenceScale ?? 1;
    const startGold = isPlayer ? playerConfig.startGold : botCfg?.startGold ?? null;
    const startEcon = isPlayer ? playerConfig.startEconLevel : botCfg?.startEconLevel ?? 0;
    const participantEconSpeed = isPlayer
      ? (playerConfig.economySpeed ?? economySpeed)
      : (botCfg?.economySpeed ?? economySpeed);
    const unitsMap = isPlayer
      ? playerConfig.startingUnits
      : botCfg?.startingUnits ?? DEFAULT_STARTING_UNITS;
    const cardSlug = isPlayer ? 'player' : `bot-${keyId}`;
    const influencePct = Math.round(influence * 100);
    const isFocusedForUnits = unitsScope === 'participant' && unitsTarget === keyId;

    const defaultGoldNum = isPlayer
      ? 35
      : (() => {
          const d = botCfg?.difficulty ?? difficulty;
          return d === 'easy' ? 35 : d === 'medium' ? 45 : d === 'hard' ? 60 : 80;
        })();
    const defaultGoldLabel = `Авто (${defaultGoldNum})`;

    return (
      <div
        key={cardSlug}
        data-testid={`adv-participant-${cardSlug}`}
        style={{
          background: palette.isDark
            ? 'linear-gradient(155deg, rgba(20, 25, 34, 0.92), rgba(14, 18, 25, 0.88))'
            : 'linear-gradient(155deg, rgba(255, 255, 255, 0.95), rgba(242, 240, 232, 0.9))',
          borderColor: isFocusedForUnits ? '#E5B55C' : palette.panelBorder,
          boxShadow: isFocusedForUnits
            ? '0 8px 22px rgba(201, 150, 59, 0.16), inset 0 1px 0 rgba(255,255,255,0.12)'
            : palette.isDark
              ? 'inset 0 1px 0 rgba(255,255,255,0.05)'
              : 'inset 0 1px 0 rgba(255,255,255,0.85)',
        }}
        className="rounded-xl border p-3 flex flex-col gap-2.5 transition-all duration-300"
      >
        {/* Row Header: Participant Name + Team Indicator + Econ Tempo + Color Swatches */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <span
              className="w-3.5 h-3.5 rounded-[4px] shrink-0 border border-white/25 shadow-sm transition-colors duration-500"
              style={{ backgroundColor: accent }}
            />
            <span className="font-display text-[15px] font-semibold tracking-wide whitespace-nowrap">
              {isPlayer ? 'Вы (Игрок)' : `Бот ${keyId + 1}`}
            </span>
            {isTeamFormat && (
              <span
                className="font-mono-tabular text-[11px] font-bold shrink-0"
                style={{ color: TEAM_BADGE_COLORS[teamId] }}
              >
                · Команда {teamId}
              </span>
            )}
            <span
              className="font-mono-tabular text-[10.5px] font-bold px-1.5 py-0.5 rounded border shrink-0"
              style={{
                backgroundColor: palette.panelSubBg,
                borderColor: participantEconSpeed !== 1 ? 'rgba(201, 150, 59, 0.45)' : palette.panelBorder,
                color: participantEconSpeed !== 1 ? '#D97706' : palette.textMuted,
              }}
            >
              Темп {Number.isInteger(participantEconSpeed) ? `${participantEconSpeed}.0x` : `${participantEconSpeed}x`}
            </span>
          </div>

          <div className="grid grid-cols-8 gap-1 shrink-0">
            {FACTION_COLORS.map((c) => {
              const selected = accent === c.hex;
              return (
                <button
                  key={c.id}
                  type="button"
                  title={c.name}
                  aria-label={`Цвет ${isPlayer ? 'игрока' : `бота ${keyId + 1}`}: ${c.name}`}
                  data-testid={`adv-${cardSlug}-color-${c.id}`}
                  onClick={() => {
                    soundEngine.playClick(600);
                    if (isPlayer) onChangePlayerColor(c.hex);
                    else onChangeBotConfig(keyId, { color: c.hex });
                  }}
                  style={{
                    backgroundColor: c.hex,
                    boxShadow: selected
                      ? `0 0 0 2px ${palette.panelBg}, 0 0 0 3.5px #E5B55C`
                      : 'inset 0 1px 0 rgba(255,255,255,0.28)',
                  }}
                  className="w-4.5 h-4.5 rounded-[4px] cursor-pointer transition-transform duration-200 hover:scale-115 active:scale-95"
                />
              );
            })}
          </div>
        </div>

        {/* Bot Difficulty & Team Selector */}
        {!isPlayer && botCfg && (
          <div className="flex flex-col gap-1.5">
            <div className="grid grid-cols-4 gap-1.5">
              {difficulties.map((d) => {
                const active = botCfg.difficulty === d;
                return (
                  <LuxuryOptionButton
                    key={d}
                    palette={palette}
                    active={active}
                    activeMode="accent"
                    accentColor={accent}
                    data-testid={`adv-${cardSlug}-diff-${d}`}
                    onClick={() => {
                      soundEngine.playClick(610);
                      onChangeBotConfig(keyId, { difficulty: d });
                    }}
                    className="py-1.5 px-1.5 text-[11px] font-semibold"
                  >
                    <span className="truncate">{DIFFICULTY_LABELS[d]}</span>
                  </LuxuryOptionButton>
                );
              })}
            </div>
            {isTeamFormat && (
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <span className="text-[11px] font-semibold" style={{ color: palette.textMuted }}>
                  Команда участника
                </span>
                <div className="flex items-center gap-1">
                  {TEAM_IDS.map((tid) => {
                    const active = teamId === tid;
                    const badgeColor = TEAM_BADGE_COLORS[tid];
                    return (
                      <button
                        key={tid}
                        type="button"
                        data-testid={`adv-${cardSlug}-team-${tid}`}
                        onClick={() => {
                          soundEngine.playClick(570 + tid * 25);
                          onChangeBotConfig(keyId, { team: tid });
                        }}
                        style={{
                          backgroundColor: active ? badgeColor : palette.panelSubBg,
                          borderColor: active ? '#E5B55C' : palette.panelBorder,
                          color: active ? '#FFFFFF' : palette.textMuted,
                        }}
                        className="w-7 h-6 rounded-md border font-mono-tabular text-[11px] font-bold cursor-pointer transition-all hover:border-[#E5B55C] active:scale-95"
                      >
                        К{tid}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 3-Column Metrics: Influence · Starting Capital · Starting HQ Level */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          {/* Influence Sphere */}
          <div
            className="sm:col-span-4 rounded-lg border px-2.5 py-2 flex flex-col gap-1.5"
            style={{
              backgroundColor: palette.panelSubBg,
              borderColor: palette.panelBorder,
            }}
          >
            <div
              className="flex items-center justify-between text-[11px] font-semibold"
              style={{ color: palette.textMuted }}
            >
              <span className="inline-flex items-center gap-1.5">
                <Compass className="w-3.5 h-3.5 text-[#C9963B]" />
                <span>Влияние</span>
              </span>
              <span className="font-mono-tabular font-bold" style={{ color: palette.textPrimary }}>
                {influencePct}%
              </span>
            </div>
            <div className="flex items-center justify-between gap-1.5">
              <LuxuryOptionButton
                palette={palette}
                aria-label="Уменьшить влияние"
                data-testid={`adv-${cardSlug}-influence-dec`}
                disabled={influence <= INFLUENCE_SCALE_OPTIONS[0].value}
                onClick={() => {
                  const next = stepInfluence(influence, -1);
                  soundEngine.playClick(540);
                  if (isPlayer) onChangePlayerConfig({ influenceScale: next });
                  else onChangeBotConfig(keyId, { influenceScale: next });
                }}
                className="w-7 h-6.5 shrink-0"
              >
                <Minus className="w-3 h-3" />
              </LuxuryOptionButton>
              <div
                className="flex-1 h-1.5 rounded-full overflow-hidden mx-0.5"
                style={{ backgroundColor: palette.panelBg }}
              >
                <div
                  className="h-full rounded-full transition-[width,background-color] duration-450 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  style={{
                    width: `${Math.min(100, Math.max(15, ((influence - 0.5) / 1.35) * 100))}%`,
                    backgroundColor: accent,
                  }}
                />
              </div>
              <LuxuryOptionButton
                palette={palette}
                aria-label="Увеличить влияние"
                data-testid={`adv-${cardSlug}-influence-inc`}
                disabled={
                  influence >= INFLUENCE_SCALE_OPTIONS[INFLUENCE_SCALE_OPTIONS.length - 1].value
                }
                onClick={() => {
                  const next = stepInfluence(influence, 1);
                  soundEngine.playClick(620);
                  if (isPlayer) onChangePlayerConfig({ influenceScale: next });
                  else onChangeBotConfig(keyId, { influenceScale: next });
                }}
                className="w-7 h-6.5 shrink-0"
              >
                <Plus className="w-3 h-3" />
              </LuxuryOptionButton>
            </div>
          </div>

          {/* Starting Capital */}
          <div
            className="sm:col-span-4 rounded-lg border px-2.5 py-2 flex flex-col gap-1.5"
            style={{
              backgroundColor: palette.panelSubBg,
              borderColor: palette.panelBorder,
            }}
          >
            <div
              className="flex items-center justify-between text-[11px] font-semibold"
              style={{ color: palette.textMuted }}
            >
              <span className="inline-flex items-center gap-1.5">
                <Coins className="w-3.5 h-3.5 text-[#C9963B]" />
                <span>Капитал</span>
              </span>
              <button
                type="button"
                data-testid={`adv-${cardSlug}-gold-auto`}
                onClick={() => {
                  soundEngine.playClick(570);
                  const nextGold = startGold === null ? 100 : null;
                  if (isPlayer) onChangePlayerConfig({ startGold: nextGold });
                  else onChangeBotConfig(keyId, { startGold: nextGold });
                }}
                style={{
                  color: startGold === null ? '#C9963B' : palette.textMuted,
                }}
                className="text-[11px] font-bold cursor-pointer hover:text-[#E5B55C] transition-colors whitespace-nowrap"
              >
                {startGold === null ? defaultGoldLabel : 'Авто'}
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <LuxuryOptionButton
                palette={palette}
                aria-label="Уменьшить капитал"
                data-testid={`adv-${cardSlug}-gold-dec`}
                onClick={() => {
                  const base = startGold ?? defaultGoldNum;
                  const next = Math.max(0, base - 25);
                  soundEngine.playClick(540);
                  if (isPlayer) onChangePlayerConfig({ startGold: next });
                  else onChangeBotConfig(keyId, { startGold: next });
                }}
                className="w-7 h-6.5 shrink-0"
              >
                <Minus className="w-3 h-3" />
              </LuxuryOptionButton>
              <input
                type="text"
                inputMode="numeric"
                aria-label={`Стартовый капитал ${isPlayer ? 'игрока' : `бота ${keyId + 1}`}`}
                data-testid={`adv-${cardSlug}-gold-input`}
                value={startGold === null ? '' : String(startGold)}
                placeholder={String(defaultGoldNum)}
                onChange={(e) => {
                  const clean = e.target.value.replace(/[^\d]/g, '').slice(0, 3);
                  const nextGold =
                    clean === '' ? null : Math.max(0, Math.min(999, Number(clean)));
                  if (isPlayer) onChangePlayerConfig({ startGold: nextGold });
                  else onChangeBotConfig(keyId, { startGold: nextGold });
                }}
                style={{
                  backgroundColor: palette.panelBg,
                  borderColor: startGold !== null ? '#E5B55C' : palette.panelBorder,
                  color: palette.textPrimary,
                }}
                className="min-w-0 flex-1 h-6.5 px-1.5 rounded-md border font-mono-tabular text-xs font-bold text-center outline-none transition-colors focus:border-[#E5B55C]"
              />
              <LuxuryOptionButton
                palette={palette}
                aria-label="Увеличить капитал"
                data-testid={`adv-${cardSlug}-gold-inc`}
                onClick={() => {
                  const base = startGold ?? defaultGoldNum;
                  const next = Math.min(999, base + 25);
                  soundEngine.playClick(620);
                  if (isPlayer) onChangePlayerConfig({ startGold: next });
                  else onChangeBotConfig(keyId, { startGold: next });
                }}
                className="w-7 h-6.5 shrink-0"
              >
                <Plus className="w-3 h-3" />
              </LuxuryOptionButton>
            </div>
          </div>

          {/* Starting HQ Level (1-6) */}
          <div
            className="sm:col-span-4 rounded-lg border px-2.5 py-2 flex flex-col gap-1.5"
            style={{
              backgroundColor: palette.panelSubBg,
              borderColor: palette.panelBorder,
            }}
          >
            <div
              className="flex items-center justify-between text-[11px] font-semibold"
              style={{ color: palette.textMuted }}
            >
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-[#C9963B]" />
                <span>Развитость</span>
              </span>
              <span className="font-mono-tabular font-bold" style={{ color: palette.textPrimary }}>
                Ур. {startEcon + 1}
              </span>
            </div>
            <div className="grid grid-cols-6 gap-1">
              {ECONOMY_TIERS.map((tier) => {
                const active = startEcon === tier.level;
                return (
                  <LuxuryOptionButton
                    key={tier.level}
                    palette={palette}
                    active={active}
                    activeMode="accent"
                    accentColor={accent}
                    title={`Штаб Ур.${tier.level + 1}: доход +${tier.income}/с, лимит ${tier.maxGold}`}
                    data-testid={`adv-${cardSlug}-econ-${tier.level}`}
                    onClick={() => {
                      soundEngine.playClick(560 + tier.level * 25);
                      if (isPlayer) onChangePlayerConfig({ startEconLevel: tier.level });
                      else onChangeBotConfig(keyId, { startEconLevel: tier.level });
                    }}
                    className="h-6.5 font-mono-tabular text-[11px] font-bold"
                  >
                    {tier.level + 1}
                  </LuxuryOptionButton>
                );
              })}
            </div>
          </div>
        </div>

        {/* Starting Units Summary Action Strip */}
        <LuxuryOptionButton
          palette={palette}
          active={isFocusedForUnits}
          data-testid={`adv-${cardSlug}-units-btn`}
          onClick={() => {
            soundEngine.playClick(600);
            setUnitsScope('participant');
            setUnitsTarget(keyId);
            unitsEditorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }}
          className="px-3 py-1.5 text-[11px]"
        >
          <span className="w-full flex items-center justify-between gap-2">
            <span className="truncate text-left">
              <span
                className="font-semibold"
                style={{ color: isFocusedForUnits ? 'rgba(255,255,255,0.75)' : palette.textMuted }}
              >
                Стартовый отряд:{' '}
              </span>
              <span className="font-semibold">{summarizeUnits(unitsMap)}</span>
            </span>
            <span
              className="font-semibold shrink-0 whitespace-nowrap"
              style={{ color: '#E5B55C' }}
            >
              Выбрать состав →
            </span>
          </span>
        </LuxuryOptionButton>
      </div>
    );
  };

  const filteredCatalog = UNIT_LIST.filter((u) => u.category === unitsCategory);
  const rosterEntries = Object.entries(activeRosterMap).filter(([, c]) => (c ?? 0) > 0);
  const visibleRosterIds = chipOrder.filter(
    (id) => (activeRosterMap[id] ?? 0) > 0 || id in exitingChips
  );
  const scopedEconSpeeds: EconomySpeedMultiplier[] = (() => {
    const out: EconomySpeedMultiplier[] = [];
    if (econScope === 'participant') {
      if (econTarget === 'player' && battleMode !== 'observer') {
        out.push(playerConfig.economySpeed ?? economySpeed);
      } else {
        const botIdx = typeof econTarget === 'number' ? econTarget : 0;
        out.push(botConfigs[botIdx]?.economySpeed ?? economySpeed);
      }
    } else if (econScope === 'all') {
      if (battleMode !== 'observer') {
        out.push(playerConfig.economySpeed ?? economySpeed);
      }
      for (let i = 0; i < botCount; i++) {
        out.push(botConfigs[i]?.economySpeed ?? economySpeed);
      }
    } else {
      if (battleMode !== 'observer' && playerTeam === econTeamTarget) {
        out.push(playerConfig.economySpeed ?? economySpeed);
      }
      for (let i = 0; i < botCount; i++) {
        const t = botConfigs[i]?.team ?? (i % 2 === 0 ? 2 : 1);
        if (t === econTeamTarget) {
          out.push(botConfigs[i]?.economySpeed ?? economySpeed);
        }
      }
    }
    return out;
  })();

  const uniformScopedEconSpeed: EconomySpeedMultiplier | null =
    scopedEconSpeeds.length > 0 && scopedEconSpeeds.every((s) => s === scopedEconSpeeds[0])
      ? scopedEconSpeeds[0]
      : null;

  const formatEconSpeed = (spd: number) => (Number.isInteger(spd) ? `${spd}.0x` : `${spd}x`);

  const scopedEconSpeedMeta =
    scopedEconSpeeds.length === 0
      ? 'Нет участников'
      : uniformScopedEconSpeed !== null
        ? `Множитель ${formatEconSpeed(uniformScopedEconSpeed)}`
        : `Разный (${formatEconSpeed(Math.min(...scopedEconSpeeds))}–${formatEconSpeed(Math.max(...scopedEconSpeeds))})`;

  const applyScopedEconSpeed = (spd: EconomySpeedMultiplier) => {
    soundEngine.playClick(580 + spd * 35);
    if (econScope === 'all') {
      onChangeEconomySpeed(spd);
    } else if (econScope === 'team') {
      onSetEconomySpeedForTeam(econTeamTarget, spd);
    } else if (econTarget === 'player' && battleMode !== 'observer') {
      onChangePlayerConfig({ economySpeed: spd });
    } else {
      const botIdx = typeof econTarget === 'number' ? econTarget : 0;
      onChangeBotConfig(botIdx, { economySpeed: spd });
    }
  };

  const activeCarriageSpeed = uniformScopedEconSpeed ?? economySpeed;
  const econSpeedIdx = Math.max(0, ECONOMY_SPEED_OPTIONS.indexOf(activeCarriageSpeed));
  const econCols = 5;
  const econGapPx = 6;
  const econRows = Math.max(1, Math.ceil(ECONOMY_SPEED_OPTIONS.length / econCols));
  const econCol = econSpeedIdx % econCols;
  const econRow = Math.floor(econSpeedIdx / econCols);

  return (
    <div key="menu-advanced" className="menu-stage-in flex flex-col gap-3.5">
      {/* 1. Темп экономики (Scoped: All / Teams / Participant + 2D Gliding Track) */}
      <SectionSurface
        palette={palette}
        title="Темп экономики"
        icon={
          <span key={`econ-zap-${uniformScopedEconSpeed ?? 'mixed'}`} className="inline-flex animate-econ-zap">
            <Zap className="w-3.5 h-3.5" />
          </span>
        }
        rightMeta={
          <div className="flex items-center gap-2 flex-wrap justify-end">
            <div
              className="flex items-center gap-0.5 p-0.5 rounded-lg border"
              style={{ backgroundColor: palette.panelBg, borderColor: palette.panelBorder }}
            >
              <button
                type="button"
                data-testid="econ-scope-participant"
                onClick={() => {
                  soundEngine.playClick(590);
                  setEconScope('participant');
                }}
                style={
                  econScope === 'participant'
                    ? { backgroundColor: playerColor, color: '#FFFFFF' }
                    : { backgroundColor: 'transparent', color: palette.textMuted }
                }
                className="px-2 py-0.5 rounded-md text-[10.5px] font-semibold cursor-pointer whitespace-nowrap transition-[background-color,color] duration-300"
              >
                Участник
              </button>
              <button
                type="button"
                data-testid="econ-scope-all"
                onClick={() => {
                  soundEngine.playClick(610);
                  setEconScope('all');
                }}
                style={
                  econScope === 'all'
                    ? { backgroundColor: playerColor, color: '#FFFFFF' }
                    : { backgroundColor: 'transparent', color: palette.textMuted }
                }
                className="px-2 py-0.5 rounded-md text-[10.5px] font-semibold cursor-pointer whitespace-nowrap transition-[background-color,color] duration-300"
              >
                Для всех
              </button>
              {isTeamFormat && (
                <button
                  type="button"
                  data-testid="econ-scope-team"
                  onClick={() => {
                    soundEngine.playClick(620);
                    setEconScope('team');
                  }}
                  style={
                    econScope === 'team'
                      ? { backgroundColor: playerColor, color: '#FFFFFF' }
                      : { backgroundColor: 'transparent', color: palette.textMuted }
                  }
                  className="px-2 py-0.5 rounded-md text-[10.5px] font-semibold cursor-pointer whitespace-nowrap transition-[background-color,color] duration-300"
                >
                  По командам
                </button>
              )}
            </div>
            <span
              key={`econ-meta-${scopedEconSpeedMeta}`}
              data-testid="econ-speed-meta"
              className="inline-flex items-center gap-1.5 font-mono-tabular text-xs font-bold text-[#C9963B] animate-text-swap whitespace-nowrap"
            >
              <span>{scopedEconSpeedMeta}</span>
            </span>
          </div>
        }
      >
        {econScope === 'participant' && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                ...(battleMode !== 'observer'
                  ? [{ id: 'player' as const, label: 'Вы', color: playerColor, testId: 'econ-target-player' }]
                  : []),
                ...Array.from({ length: botCount }).map((_, idx) => ({
                  id: idx as number,
                  label: `Бот ${idx + 1}`,
                  color: botConfigs[idx]?.color ?? '#DC2626',
                  testId: `econ-target-bot-${idx}`,
                })),
              ] as const
            ).map((entry) => {
              const active = econTarget === entry.id;
              const c = entry.color;
              return (
                <button
                  key={entry.testId}
                  type="button"
                  data-testid={entry.testId}
                  onClick={() => {
                    soundEngine.playClick(600);
                    setEconTarget(entry.id);
                  }}
                  style={{
                    backgroundColor: active ? c : palette.panelBg,
                    borderColor: active ? '#E5B55C' : `${c}70`,
                    color: active ? '#FFFFFF' : palette.textPrimary,
                    boxShadow: active ? `0 0 14px ${c}55` : undefined,
                  }}
                  className="rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer transition-all hover:brightness-105 active:scale-95 whitespace-nowrap"
                >
                  {entry.label}
                </button>
              );
            })}
          </div>
        )}

        {econScope === 'team' && isTeamFormat && (
          <div className="grid grid-cols-4 gap-1.5">
            {TEAM_IDS.map((tid) => {
              const active = econTeamTarget === tid;
              const c = TEAM_BADGE_COLORS[tid];
              return (
                <button
                  key={tid}
                  type="button"
                  data-testid={`econ-team-target-${tid}`}
                  onClick={() => {
                    soundEngine.playClick(600);
                    setEconTeamTarget(tid);
                  }}
                  style={{
                    backgroundColor: active ? c : palette.panelBg,
                    borderColor: active ? '#E5B55C' : `${c}75`,
                    color: active ? '#FFFFFF' : palette.textPrimary,
                    boxShadow: active ? `0 0 14px ${c}55` : undefined,
                  }}
                  className="rounded-lg border py-1 px-2 font-mono-tabular text-[11px] font-bold cursor-pointer transition-all hover:brightness-105 active:scale-95"
                >
                  Команда {tid}
                </button>
              );
            })}
          </div>
        )}

        <div
          className="relative rounded-xl border p-1.5"
          style={{
            background: palette.isDark
              ? 'linear-gradient(155deg, rgba(255,255,255,0.035), rgba(0,0,0,0.22))'
              : 'linear-gradient(155deg, rgba(226,224,215,0.65), rgba(245,244,239,0.9))',
            borderColor: palette.isDark ? 'rgba(255,255,255,0.1)' : 'rgba(20,22,26,0.13)',
            boxShadow: palette.isDark
              ? 'inset 0 2px 6px rgba(0,0,0,0.3)'
              : 'inset 0 2px 6px rgba(15,23,42,0.06)',
          }}
        >
          <div className="relative grid grid-cols-5 gap-1.5">
            {/* 2D Gliding Active Highlight Carriage */}
            <div
              aria-hidden="true"
              data-testid="econ-speed-indicator"
              className={`pointer-events-none absolute top-0 left-0 z-10 transition-[transform,opacity] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                uniformScopedEconSpeed !== null ? 'opacity-100' : 'opacity-0'
              }`}
              style={{
                width: `calc((100% - ${(econCols - 1) * econGapPx}px) / ${econCols})`,
                height: `calc((100% - ${(econRows - 1) * econGapPx}px) / ${econRows})`,
                transform: `translate3d(calc(${econCol * 100}% + ${econCol * econGapPx}px), calc(${econRow * 100}% + ${econRow * econGapPx}px), 0)`,
              }}
            >
              <div
                className="relative w-full h-full rounded-lg border overflow-hidden"
                style={{
                  backgroundColor: playerColor,
                  borderColor: '#E5B55C',
                  boxShadow:
                    '0 6px 16px rgba(0, 0, 0, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.32)',
                  transition: 'background-color 480ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(145deg, rgba(255,255,255,0.24) 0%, transparent 52%, rgba(0,0,0,0.22) 100%)',
                  }}
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-0 left-2 right-2 h-[2px] rounded-full"
                  style={{
                    background: 'linear-gradient(90deg, transparent, #E5B55C, transparent)',
                  }}
                />
              </div>
            </div>

            {ECONOMY_SPEED_OPTIONS.map((spd) => {
              const active = uniformScopedEconSpeed === spd;
              const label = Number.isInteger(spd) ? `${spd}.0x` : `${spd}x`;
              return (
                <div key={spd} className="relative">
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-0 z-0 rounded-lg border transition-opacity duration-300 ${
                      active ? 'opacity-0' : 'opacity-100'
                    }`}
                    style={{
                      background: palette.isDark
                        ? 'linear-gradient(155deg, rgba(255,255,255,0.045), rgba(255,255,255,0.015))'
                        : 'linear-gradient(155deg, rgba(255,255,255,0.88), rgba(235,233,225,0.72))',
                      borderColor: palette.isDark ? 'rgba(255,255,255,0.1)' : 'rgba(20,22,26,0.12)',
                      boxShadow: palette.isDark
                        ? 'inset 0 1px 0 rgba(255,255,255,0.06)'
                        : 'inset 0 1px 0 rgba(255,255,255,0.85)',
                    }}
                  />
                  <button
                    type="button"
                    data-testid={`econ-speed-${spd}`}
                    disabled={scopedEconSpeeds.length === 0}
                    onClick={() => applyScopedEconSpeed(spd)}
                    style={{
                      color: active ? '#FFFFFF' : palette.textPrimary,
                    }}
                    className={`group relative z-20 overflow-hidden w-full py-2 px-2 rounded-lg font-mono-tabular text-xs font-bold cursor-pointer disabled:opacity-40 transition-[color,transform] duration-[320ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-[1px] active:scale-[0.97] ${
                      active ? 'scale-[1.03]' : ''
                    }`}
                  >
                    {!active && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                        style={{
                          background:
                            'radial-gradient(circle at 50% 0%, rgba(229,181,92,0.22), transparent 78%)',
                        }}
                      />
                    )}
                    <span className="relative z-10 whitespace-nowrap">{label}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </SectionSurface>

      {/* 2. Правила видимости и Модификаторы */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div
          className="rounded-xl border px-3.5 py-3 flex items-center justify-between gap-3 transition-colors"
          style={{
            background: palette.isDark
              ? 'linear-gradient(155deg, rgba(255,255,255,0.04), rgba(255,255,255,0.015))'
              : 'linear-gradient(155deg, rgba(255,255,255,0.75), rgba(235,233,225,0.62))',
            borderColor: fogOfWar ? '#E5B55C' : palette.panelBorder,
            boxShadow: palette.isDark
              ? 'inset 0 1px 0 rgba(255,255,255,0.06)'
              : 'inset 0 1px 0 rgba(255,255,255,0.8)',
          }}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[13px] font-bold">
              <EyeOff className="w-4 h-4 text-[#C9963B] shrink-0" />
              <span className="truncate">Туман войны</span>
            </div>
            <div className="text-[11px] mt-0.5 truncate" style={{ color: '#C9963B' }}>
              Скоро · В разработке
            </div>
          </div>
          <LuxuryOptionButton
            palette={palette}
            active={fogOfWar}
            activeMode="accent"
            accentColor={playerColor}
            role="switch"
            aria-checked={fogOfWar}
            data-testid="advanced-fog-toggle"
            onClick={() => {
              soundEngine.playClick(fogOfWar ? 520 : 640);
              onChangeFogOfWar(!fogOfWar);
            }}
            className="px-3 py-1.5 font-mono-tabular text-xs font-bold shrink-0"
          >
            {fogOfWar ? 'ВКЛ' : 'ВЫКЛ'}
          </LuxuryOptionButton>
        </div>

        <button
          type="button"
          data-testid="advanced-modifiers-btn"
          onMouseEnter={modifiersSheen.triggerSheen}
          onFocus={modifiersSheen.triggerSheen}
          onClick={onOpenModifiers}
          style={{
            background: palette.isDark
              ? 'linear-gradient(145deg, rgba(229,181,92,0.14), rgba(255,255,255,0.025))'
              : 'linear-gradient(145deg, rgba(255,255,255,0.85), rgba(229,181,92,0.14))',
            borderColor: 'rgba(201, 150, 59, 0.44)',
            color: palette.textPrimary,
            boxShadow: palette.isDark
              ? 'inset 0 1px 0 rgba(255,255,255,0.08)'
              : 'inset 0 1px 0 rgba(255,255,255,0.85)',
          }}
          className="group relative overflow-hidden rounded-xl border px-3.5 py-3 flex items-center justify-between gap-2.5 cursor-pointer transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-[#E5B55C] hover:-translate-y-[1px] hover:shadow-[0_10px_24px_rgba(201,150,59,0.18)] active:scale-[0.985]"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-400"
            style={{
              background: 'radial-gradient(circle at 80% 50%, rgba(229,181,92,0.22), transparent 72%)',
            }}
          />
          <TacticalSheen sheenKey={modifiersSheen.sheenKey} onDone={modifiersSheen.clearSheen} variant="razor-brass" />
          <div className="relative z-10 min-w-0 text-left">
            <div className="flex items-center gap-2 text-[13px] font-bold">
              <Sliders className="w-4 h-4 text-[#C9963B] shrink-0 transition-transform duration-300 group-hover:rotate-12" />
              <span className="truncate">Модификаторы</span>
            </div>
            <div className="text-[11px] mt-0.5 truncate" style={{ color: palette.textMuted }}>
              Особые условия боя · В разработке
            </div>
          </div>
          <ChevronRight className="relative z-10 w-4 h-4 shrink-0 text-[#C9963B] transition-transform duration-300 group-hover:translate-x-1" />
        </button>
      </div>

      {/* 2.5 Препятствия карты (Количество, размер массивов, характер скал) */}
      <SectionSurface
        palette={palette}
        testId="advanced-obstacles"
        title="Препятствия карты"
        icon={<Mountain className="w-3.5 h-3.5" />}
        rightMeta={
          <span
            data-testid="advanced-obstacles-mode"
            className="font-mono-tabular text-[11px] font-bold whitespace-nowrap"
            style={{ color: useCustomObstacles ? '#C9963B' : palette.textMuted }}
          >
            {useCustomObstacles
              ? 'Индивидуально'
              : `Пресет: ${OBSTACLE_COUNT_LABELS[obstacleSettings.rocks.count]}`}
          </span>
        }
      >
        {/* Характер скал */}
        <div
          className={`rounded-lg border px-2.5 py-2 flex flex-col gap-1.5 transition-opacity duration-300 ${
            obstacleSettings.rocks.count === 'none' ? 'opacity-55' : 'opacity-100'
          }`}
          style={{
            backgroundColor: palette.panelBg,
            borderColor: palette.panelBorder,
          }}
        >
          <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
            <span style={{ color: palette.textMuted }}>Характер скал</span>
            <span
              data-testid="adv-rock-style-meta"
              className="text-[10.5px] font-bold whitespace-nowrap"
              style={{ color: obstacleSettings.rockStyleCustom ? '#C9963B' : palette.textMuted }}
            >
              {obstacleSettings.rockStyleCustom
                ? 'Выбран вручную'
                : `Авто · ${TERRAIN_TEMPLATE_LABELS[resolvedTerrain]}`}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {ROCK_STYLE_OPTIONS.map((opt) => {
              const active = obstacleSettings.rockStyle === opt.id;
              return (
                <LuxuryOptionButton
                  key={opt.id}
                  palette={palette}
                  active={active}
                  activeMode="accent"
                  accentColor={playerColor}
                  data-testid={`adv-rock-style-${opt.id}`}
                  onClick={() => {
                    soundEngine.playClick(605);
                    onChangeRockStyle(opt.id);
                  }}
                  className="py-1 px-2 text-[11px] font-semibold whitespace-nowrap"
                >
                  {opt.label}
                </LuxuryOptionButton>
              );
            })}
          </div>
        </div>

        {/* Три категории препятствий */}
        <div className="flex flex-col gap-2">
          {(
            [
              {
                id: 'rocks' as const,
                title: 'Скалы',
                hint: 'Непроходимые гряды и валуны',
                icon: <Mountain className="w-3.5 h-3.5 text-[#94A3B8]" />,
              },
              {
                id: 'forests' as const,
                title: 'Лесные массивы',
                hint: 'Укрытие пехоты, замедление техники',
                icon: <Trees className="w-3.5 h-3.5 text-[#10B981]" />,
              },
              {
                id: 'rubble' as const,
                title: 'Руины и россыпи',
                hint: 'Бетонные обломки и каменистые поля',
                icon: <Layers className="w-3.5 h-3.5 text-[#C9963B]" />,
              },
            ] as const
          ).map((cat) => {
            const cfg = obstacleSettings[cat.id];
            const isOff = cfg.count === 'none';
            return (
              <div
                key={cat.id}
                data-testid={`adv-obs-card-${cat.id}`}
                style={{
                  backgroundColor: palette.panelBg,
                  borderColor: isOff
                    ? palette.panelBorder
                    : cfg.count === 'max' || cfg.size === 'giant'
                      ? 'rgba(201, 150, 59, 0.42)'
                      : palette.panelBorder,
                }}
                className="rounded-lg border px-2.5 py-2 flex flex-col gap-1.5 transition-colors duration-300"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="shrink-0">{cat.icon}</span>
                    <span className="text-xs font-bold whitespace-nowrap">{cat.title}</span>
                    <span
                      className="hidden sm:inline text-[10.5px] truncate"
                      style={{ color: palette.textMuted }}
                    >
                      · {cat.hint}
                    </span>
                  </div>
                  <span
                    data-testid={`adv-obs-summary-${cat.id}`}
                    className="font-mono-tabular text-[10.5px] font-bold shrink-0 whitespace-nowrap"
                    style={{ color: isOff ? palette.textMuted : '#C9963B' }}
                  >
                    {isOff
                      ? 'Выкл'
                      : `${OBSTACLE_COUNT_LABELS[cfg.count]} · ${OBSTACLE_SIZE_LABELS[cfg.size]}`}
                  </span>
                </div>

                {/* Количество */}
                <div className="flex items-center gap-2">
                  <span
                    className="w-[50px] shrink-0 text-[10.5px] font-semibold whitespace-nowrap"
                    style={{ color: palette.textMuted }}
                  >
                    Кол-во
                  </span>
                  <div className="grid grid-cols-5 gap-1 flex-1">
                    {OBSTACLE_COUNT_OPTIONS.map((opt) => {
                      const active = cfg.count === opt.id;
                      return (
                        <LuxuryOptionButton
                          key={opt.id}
                          palette={palette}
                          active={active}
                          activeMode={opt.id === 'none' ? 'obsidian' : 'accent'}
                          accentColor={playerColor}
                          data-testid={`adv-obs-${cat.id}-count-${opt.id}`}
                          onClick={() => {
                            soundEngine.playClick(opt.id === 'none' ? 500 : 600);
                            onChangeObstacleCount(cat.id, opt.id);
                          }}
                          className="py-1 px-1 text-[10.5px] font-semibold whitespace-nowrap"
                        >
                          {opt.label}
                        </LuxuryOptionButton>
                      );
                    })}
                  </div>
                </div>

                {/* Размер массивов */}
                <div
                  className={`flex items-center gap-2 transition-opacity duration-250 ${
                    isOff ? 'opacity-45' : 'opacity-100'
                  }`}
                >
                  <span
                    className="w-[50px] shrink-0 text-[10.5px] font-semibold whitespace-nowrap"
                    style={{ color: palette.textMuted }}
                  >
                    Размер
                  </span>
                  <div className="grid grid-cols-4 gap-1 flex-1">
                    {OBSTACLE_SIZE_OPTIONS.map((opt) => {
                      const active = cfg.size === opt.id;
                      return (
                        <LuxuryOptionButton
                          key={opt.id}
                          palette={palette}
                          active={active && !isOff}
                          activeMode="obsidian"
                          disabled={isOff}
                          data-testid={`adv-obs-${cat.id}-size-${opt.id}`}
                          onClick={() => {
                            soundEngine.playClick(615);
                            onChangeObstacleSize(cat.id, opt.id);
                          }}
                          className="py-1 px-1.5 text-[10.5px] font-semibold whitespace-nowrap"
                        >
                          {opt.label}
                        </LuxuryOptionButton>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </SectionSurface>

      {/* 3. Участники сражения */}
      <SectionSurface
        palette={palette}
        title="Участники сражения"
        icon={<Users className="w-3.5 h-3.5" />}
        rightMeta={
          <span className="font-mono-tabular text-[11px] font-semibold" style={{ color: palette.textMuted }}>
            {battleMode === 'observer' ? `${botCount} ИИ · Наблюдение` : `Вы + ${botCount} ИИ`}
          </span>
        }
      >
        <div className="flex flex-col gap-2.5 max-h-[305px] overflow-y-auto pr-1 menu-scroll-y">
          {battleMode !== 'observer' && renderParticipantCard('player')}
          {Array.from({ length: botCount }).map((_, idx) => renderParticipantCard(idx))}
        </div>
      </SectionSurface>

      {/* 4. Конфигуратор стартовой развитости и юнитов */}
      <div ref={unitsEditorRef}>
        <SectionSurface
          palette={palette}
          testId="advanced-starting-units"
          title={`Стартовая развитость и юниты · ${totalUnitsSelected}/12`}
          icon={<Swords className="w-3.5 h-3.5" />}
          rightMeta={
            <div
              className="flex items-center gap-1 p-0.5 rounded-lg border"
              style={{ backgroundColor: palette.panelBg, borderColor: palette.panelBorder }}
            >
              <button
                type="button"
                data-testid="units-scope-participant"
                onClick={() => {
                  soundEngine.playClick(590);
                  setUnitsScope('participant');
                }}
                style={
                  unitsScope === 'participant'
                    ? { backgroundColor: playerColor, color: '#FFFFFF' }
                    : { backgroundColor: 'transparent', color: palette.textMuted }
                }
                className="px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-[background-color,color] duration-350 ease-[cubic-bezier(0.22,1,0.36,1)]"
              >
                Участник
              </button>
              <button
                type="button"
                data-testid="units-scope-all"
                onClick={() => {
                  soundEngine.playClick(610);
                  setUnitsScope('all');
                }}
                style={
                  unitsScope === 'all'
                    ? { backgroundColor: playerColor, color: '#FFFFFF' }
                    : { backgroundColor: 'transparent', color: palette.textMuted }
                }
                className="px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-[background-color,color] duration-350 ease-[cubic-bezier(0.22,1,0.36,1)]"
              >
                Для всех
              </button>
              {isTeamFormat && (
                <button
                  type="button"
                  data-testid="units-scope-team"
                  onClick={() => {
                    soundEngine.playClick(620);
                    setUnitsScope('team');
                  }}
                  style={
                    unitsScope === 'team'
                      ? { backgroundColor: playerColor, color: '#FFFFFF' }
                      : { backgroundColor: 'transparent', color: palette.textMuted }
                  }
                  className="px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-[background-color,color] duration-350 ease-[cubic-bezier(0.22,1,0.36,1)]"
                >
                  По командам
                </button>
              )}
            </div>
          }
        >
          {/* Target Selector (Always Muted-Tinted by Faction Color -> Smoothly Brightens + Colored Outer Glow on Active) */}
          {unitsScope === 'participant' && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  ...(battleMode !== 'observer'
                    ? [{ id: 'player' as const, label: 'Вы', color: playerColor, testId: 'units-target-player' }]
                    : []),
                  ...Array.from({ length: botCount }).map((_, idx) => ({
                    id: idx as number,
                    label: `Бот ${idx + 1}`,
                    color: botConfigs[idx]?.color ?? '#DC2626',
                    testId: `units-target-bot-${idx}`,
                  })),
                ] as const
              ).map((entry) => {
                const active = unitsTarget === entry.id;
                const c = entry.color;
                return (
                  <button
                    key={entry.testId}
                    type="button"
                    data-testid={entry.testId}
                    data-faction-color={c}
                    onClick={() => {
                      soundEngine.playClick(600);
                      setUnitsTarget(entry.id);
                    }}
                    style={{
                      background: palette.isDark
                        ? `linear-gradient(145deg, ${c}40 0%, ${c}22 62%, rgba(18, 22, 30, 0.92) 100%)`
                        : `linear-gradient(145deg, ${c}34 0%, ${c}1B 65%, rgba(247, 246, 241, 0.95) 100%)`,
                      borderColor: active ? '#E5B55C' : `${c}80`,
                      color: active ? '#FFFFFF' : palette.isDark ? '#F3F4F6' : '#14161A',
                      boxShadow: active
                        ? `0 0 18px ${c}75, 0 6px 14px ${c}46, inset 0 1px 0 rgba(255,255,255,0.34)`
                        : `0 0 0px ${c}00, 0 0 0px ${c}00, inset 0 1px 0 rgba(255,255,255,${palette.isDark ? '0.08' : '0.65'})`,
                    }}
                    className={`group relative overflow-hidden rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer transition-[border-color,box-shadow,transform,color] duration-[340ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-[1px] active:scale-[0.97] ${
                      active ? 'scale-[1.03]' : ''
                    }`}
                  >
                    {/* Smoothly crossfaded bright faction fill on selection */}
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-[340ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        active ? 'opacity-100' : 'opacity-0'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                    {/* Specular wash when active / colored hover bloom when inactive */}
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-[340ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        active ? 'opacity-100' : 'opacity-0 group-hover:opacity-75'
                      }`}
                      style={{
                        background: active
                          ? 'linear-gradient(145deg, rgba(255,255,255,0.22) 0%, transparent 55%, rgba(0,0,0,0.2) 100%)'
                          : `radial-gradient(circle at 50% 0%, ${c}4D, transparent 78%)`,
                      }}
                    />
                    {/* Bottom color accent bar (muted faction tint when inactive, crisp brass when active) */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-0 left-2 right-2 h-[2px] rounded-full transition-[background-color,opacity] duration-[340ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
                      style={{
                        backgroundColor: active ? '#E5B55C' : c,
                        opacity: active ? 0.95 : 0.72,
                      }}
                    />
                    <span className="relative z-10 whitespace-nowrap">{entry.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          {unitsScope === 'team' && isTeamFormat && (
            <div className="grid grid-cols-4 gap-1.5">
              {TEAM_IDS.map((tid) => {
                const active = unitsTeamTarget === tid;
                const c = TEAM_BADGE_COLORS[tid];
                return (
                  <button
                    key={tid}
                    type="button"
                    data-testid={`units-target-team-${tid}`}
                    data-team-color={c}
                    onClick={() => {
                      soundEngine.playClick(600);
                      setUnitsTeamTarget(tid);
                    }}
                    style={{
                      background: palette.isDark
                        ? `linear-gradient(145deg, ${c}3C 0%, ${c}1E 65%, rgba(18, 22, 30, 0.92) 100%)`
                        : `linear-gradient(145deg, ${c}30 0%, ${c}18 68%, rgba(247, 246, 241, 0.95) 100%)`,
                      borderColor: active ? '#E5B55C' : `${c}7E`,
                      color: active ? '#FFFFFF' : palette.isDark ? '#F3F4F6' : '#14161A',
                      boxShadow: active
                        ? `0 0 18px ${c}70, 0 6px 14px ${c}42, inset 0 1px 0 rgba(255,255,255,0.34)`
                        : `0 0 0px ${c}00, 0 0 0px ${c}00, inset 0 1px 0 rgba(255,255,255,${palette.isDark ? '0.08' : '0.65'})`,
                    }}
                    className={`group relative overflow-hidden rounded-lg border py-1.5 px-2 font-mono-tabular text-xs font-bold cursor-pointer transition-[border-color,box-shadow,transform,color] duration-[340ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-[1px] active:scale-[0.97] ${
                      active ? 'scale-[1.02]' : ''
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-[340ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        active ? 'opacity-100' : 'opacity-0'
                      }`}
                      style={{ backgroundColor: c }}
                    />
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-[340ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        active ? 'opacity-100' : 'opacity-0 group-hover:opacity-75'
                      }`}
                      style={{
                        background: active
                          ? 'linear-gradient(145deg, rgba(255,255,255,0.2) 0%, transparent 55%, rgba(0,0,0,0.2) 100%)'
                          : `radial-gradient(circle at 50% 0%, ${c}44, transparent 78%)`,
                      }}
                    />
                    <span className="relative z-10">Команда {tid}</span>
                  </button>
                );
              })}
            </div>
          )}

          {unitsScope === 'all' && (
            <div className="text-[11px] font-semibold animate-text-swap" style={{ color: '#C9963B' }}>
              Выбранная развитость и состав сразу применяются ко всем участникам матча
            </div>
          )}

          {/* Starting HQ Development Level (1-6) in active Scope */}
          <div
            data-testid="scoped-econ-panel"
            className="rounded-lg border px-3 py-2 flex flex-col gap-1.5"
            style={{
              backgroundColor: palette.panelBg,
              borderColor: palette.panelBorder,
            }}
          >
            <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1.5" style={{ color: palette.textMuted }}>
                <Building2 className="w-3.5 h-3.5 text-[#C9963B]" />
                <span>Развитость штаба (уровень экономики)</span>
              </span>
              <span
                data-testid="scoped-econ-summary"
                className="font-mono-tabular font-bold"
                style={{ color: uniformScopedEconLevel !== null ? palette.textPrimary : '#C9963B' }}
              >
                {scopedEconSummary}
              </span>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {ECONOMY_TIERS.map((tier) => {
                const active = uniformScopedEconLevel === tier.level;
                return (
                  <LuxuryOptionButton
                    key={tier.level}
                    palette={palette}
                    active={active}
                    activeMode="accent"
                    accentColor={playerColor}
                    disabled={scopedEconLevels.length === 0}
                    title={`Штаб Ур.${tier.level + 1}: доход +${tier.income}/с, лимит ${tier.maxGold}`}
                    data-testid={`scoped-econ-level-${tier.level}`}
                    onClick={() => applyScopedEconLevel(tier.level)}
                    className="h-7 font-mono-tabular text-[11px] font-bold"
                  >
                    Ур. {tier.level + 1}
                  </LuxuryOptionButton>
                );
              })}
            </div>
          </div>

          {/* Presets */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {STARTING_UNIT_PRESETS.map((preset) => (
              <LuxuryOptionButton
                key={preset.id}
                palette={palette}
                data-testid={`units-preset-${preset.id}`}
                onClick={() => {
                  soundEngine.playClick(600);
                  applyUnitsMap(preset.units);
                }}
                className="py-1.5 px-2 text-[11px] font-semibold"
              >
                <span className="truncate">{preset.label}</span>
              </LuxuryOptionButton>
            ))}
          </div>

          {/* Current Roster Chips (Smooth Slide-Shrink Removal & Pop Count Updates) */}
          <div
            data-testid="units-roster-tray"
            className="rounded-lg border px-2.5 pt-2.5 pb-1 flex flex-wrap min-h-[46px] items-center"
            style={{ backgroundColor: palette.panelBg, borderColor: palette.panelBorder }}
          >
            {visibleRosterIds.length === 0 && rosterEntries.length === 0 ? (
              <span className="text-xs pb-1.5 animate-text-swap" style={{ color: palette.textMuted }}>
                Стартовый отряд пуст — выберите подразделения ниже
              </span>
            ) : (
              visibleRosterIds.map((id) => {
                const liveCount = activeRosterMap[id] ?? 0;
                const isExiting = liveCount <= 0 && id in exitingChips;
                const displayCount = isExiting ? 0 : liveCount;
                const spec = UNIT_SPECS[id];
                return (
                  <div
                    key={id}
                    data-testid={`roster-chip-${id}`}
                    data-exiting={isExiting ? 'true' : 'false'}
                    style={{
                      backgroundColor: palette.panelSubBg,
                      borderColor: isExiting ? 'transparent' : palette.panelBorder,
                    }}
                    className={`inline-flex items-center rounded-md text-xs font-semibold overflow-hidden whitespace-nowrap transition-[max-width,opacity,transform,padding,margin,border-color] duration-[260ms] ease-[cubic-bezier(0.32,0.72,0,1)] ${
                      isExiting
                        ? 'max-w-0 opacity-0 scale-75 px-0 py-1 mr-0 mb-1.5 border-0 pointer-events-none'
                        : 'max-w-[200px] opacity-100 scale-100 px-2.5 py-1 mr-1.5 mb-1.5 border gap-1.5 animate-chip-enter'
                    }`}
                  >
                    <span>{spec?.shortName ?? id}</span>
                    <button
                      type="button"
                      data-testid={`roster-dec-${id}`}
                      aria-label={`Убрать ${spec?.name ?? id}`}
                      disabled={isExiting}
                      onClick={() => adjustUnitCount(id, -1)}
                      className="w-4.5 h-4.5 rounded flex items-center justify-center hover:text-[#EF4444] cursor-pointer transition-colors"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span
                      key={`${id}-cnt-${displayCount}`}
                      data-testid={`roster-count-${id}`}
                      className="font-mono-tabular font-bold text-[#C9963B] inline-block min-w-[22px] text-center animate-count-pop"
                    >
                      ×{displayCount}
                    </span>
                    <button
                      type="button"
                      data-testid={`roster-inc-${id}`}
                      aria-label={`Добавить ${spec?.name ?? id}`}
                      disabled={isExiting || totalUnitsSelected >= 12}
                      onClick={() => adjustUnitCount(id, 1)}
                      className="w-4.5 h-4.5 rounded flex items-center justify-center hover:text-[#10B981] cursor-pointer disabled:opacity-35 transition-colors"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {/* Category Filter & Catalog */}
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'infantry' as const, label: 'Пехота', icon: <ShieldAlert className="w-3.5 h-3.5" /> },
                  { id: 'vehicle' as const, label: 'Техника', icon: <Truck className="w-3.5 h-3.5" /> },
                  { id: 'air' as const, label: 'ВВС', icon: <Plane className="w-3.5 h-3.5" /> },
                ] as const
              ).map((cat) => (
                <LuxuryOptionButton
                  key={cat.id}
                  palette={palette}
                  active={unitsCategory === cat.id}
                  data-testid={`units-cat-${cat.id}`}
                  onClick={() => setUnitsCategory(cat.id)}
                  className="py-1.5 px-2 text-xs font-semibold"
                >
                  <span className="inline-flex items-center gap-1.5">
                    {cat.icon}
                    <span>{cat.label}</span>
                  </span>
                </LuxuryOptionButton>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {filteredCatalog.map((u) => {
                const count = activeRosterMap[u.id] ?? 0;
                return (
                  <LuxuryOptionButton
                    key={u.id}
                    palette={palette}
                    active={count > 0}
                    data-testid={`units-add-${u.id}`}
                    disabled={totalUnitsSelected >= 12}
                    onClick={() => adjustUnitCount(u.id, 1)}
                    className="px-2.5 py-1.5 text-[11px] font-semibold"
                  >
                    <span className="w-full flex items-center justify-between gap-1.5">
                      <span className="truncate">{u.shortName}</span>
                      <span
                        key={`${u.id}-cat-cnt-${count}`}
                        className="font-mono-tabular font-bold text-[#E5B55C] shrink-0 inline-block animate-count-pop"
                      >
                        {count > 0 ? `×${count}` : '+'}
                      </span>
                    </span>
                  </LuxuryOptionButton>
                );
              })}
            </div>
          </div>
        </SectionSurface>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between gap-3 pt-1">
        <span className="text-xs" style={{ color: palette.textMuted }}>
          Изменения применяются к матчу автоматически
        </span>
        <button
          type="button"
          data-testid="advanced-done"
          onMouseEnter={doneSheen.triggerSheen}
          onFocus={doneSheen.triggerSheen}
          onClick={onDone}
          style={{
            backgroundColor: playerColor,
            borderColor: 'rgba(229, 181, 92, 0.55)',
          }}
          className="group relative overflow-hidden px-5 py-2 rounded-xl border text-white text-xs font-bold tracking-wide cursor-pointer shadow-md transition-[background-color,filter,transform,box-shadow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] hover:brightness-110 hover:-translate-y-[1px] active:scale-[0.98] whitespace-nowrap"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(135deg, rgba(255,255,255,0.22) 0%, transparent 55%, rgba(0,0,0,0.2) 100%)',
            }}
          />
          <TacticalSheen sheenKey={doneSheen.sheenKey} onDone={doneSheen.clearSheen} tint="white" variant="hero-flare" />
          <span className="relative z-10">Назад в «Классику»</span>
        </button>
      </div>
    </div>
  );
}

interface ModifiersWipPanelProps {
  palette: ThemePalette;
  playerColor: string;
  onBack: () => void;
}

export function ModifiersWipPanel({ palette, playerColor, onBack }: ModifiersWipPanelProps) {
  const backSheen = useOneShotSheen();
  return (
    <div
      key="menu-modifiers"
      className="menu-stage-in rounded-xl border p-6 flex flex-col items-center text-center gap-4"
      style={{
        background: palette.isDark
          ? 'linear-gradient(155deg, rgba(255,255,255,0.045), rgba(201,150,59,0.06))'
          : 'linear-gradient(155deg, rgba(255,255,255,0.82), rgba(229,181,92,0.14))',
        borderColor: 'rgba(201, 150, 59, 0.38)',
        boxShadow: palette.isDark
          ? 'inset 0 1px 0 rgba(255,255,255,0.06)'
          : 'inset 0 1px 0 rgba(255,255,255,0.85)',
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
        <Sliders className="w-7 h-7" />
      </div>

      <div>
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C9963B]">
          <Construction className="w-3.5 h-3.5" />
          <span>Тактические модификаторы сражения</span>
        </div>
        <h3
          data-testid="modifiers-wip-heading"
          className="font-display text-2xl font-bold tracking-wide mt-1"
        >
          В разработке
        </h3>
        <p className="text-xs leading-relaxed mt-1.5 max-w-md" style={{ color: palette.textMuted }}>
          В будущих обновлениях здесь появятся гибкие мутаторы правил, погодные условия и ограничения родов войск:
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 w-full text-left">
        {[
          { title: 'Рода войск', desc: 'Только пехота, бронетанковый штурм или без авиации' },
          { title: 'Ускоренный бой', desc: 'Повышенный урон и динамика столкновений' },
          { title: 'Режим осады', desc: 'Усиленные штабы и прочные полевые укрепления' },
        ].map((teaser) => (
          <div
            key={teaser.title}
            className="rounded-lg border p-3 flex flex-col gap-1"
            style={{
              backgroundColor: palette.panelBg,
              borderColor: palette.panelBorder,
            }}
          >
            <div className="text-xs font-bold" style={{ color: '#C9963B' }}>
              {teaser.title}
            </div>
            <div className="text-[11px] leading-snug" style={{ color: palette.textMuted }}>
              {teaser.desc}
            </div>
          </div>
        ))}
      </div>

      <button
        type="button"
        data-testid="modifiers-back-btn"
        onMouseEnter={backSheen.triggerSheen}
        onFocus={backSheen.triggerSheen}
        onClick={onBack}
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
        <TacticalSheen sheenKey={backSheen.sheenKey} onDone={backSheen.clearSheen} tint="white" variant="hero-flare" />
        <span className="relative z-10">Назад в расширенные настройки</span>
      </button>
    </div>
  );
}
