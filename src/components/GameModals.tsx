import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Clock,
  Coins,
  Crosshair,
  Crown,
  Eye,
  Home,
  Maximize2,
  Plane,
  Play,
  RotateCcw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Swords,
  Trophy,
  Truck,
  Users,
} from 'lucide-react';
import { DIFFICULTY_LABELS, TEAM_BADGE_COLORS, UI_THEMES, UNIT_SPECS } from '../game/catalog';
import { FactionMatchStats, GameStats, HqHudInfo, UiTheme, UnitCategory } from '../game/types';

export function useModalPresence(open: boolean, exitMs = 220) {
  const [mounted, setMounted] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      return;
    }
    if (!mounted) return;
    setClosing(true);
    const timer = window.setTimeout(() => {
      setMounted(false);
      setClosing(false);
    }, exitMs);
    return () => window.clearTimeout(timer);
  }, [open, mounted, exitMs]);

  return { mounted, closing };
}

interface PauseModalProps {
  open: boolean;
  theme: UiTheme;
  playerColor: string;
  onResume: () => void;
  onOpenSettings: () => void;
  onRestart: () => void;
  onMenu: () => void;
}

export function PauseModal({
  open,
  theme,
  playerColor,
  onResume,
  onOpenSettings,
  onRestart,
  onMenu,
}: PauseModalProps) {
  const palette = UI_THEMES[theme];
  const { mounted, closing } = useModalPresence(open, 220);
  const backdropDownRef = useRef(false);

  if (!mounted) return null;

  return (
    <div
      data-testid="pause-modal-backdrop"
      onMouseDown={(e) => {
        backdropDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropDownRef.current && e.target === e.currentTarget && !closing) {
          onResume();
        }
        backdropDownRef.current = false;
      }}
      className={`fixed inset-0 z-30 flex items-center justify-center bg-[#090D16]/52 backdrop-blur-[2px] p-4 ${
        closing ? 'modal-backdrop-leave pointer-events-none' : 'modal-backdrop-enter'
      }`}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Пауза"
        data-testid="pause-modal-dialog"
        style={{
          backgroundColor: palette.panelBg,
          borderColor: palette.panelBorder,
          color: palette.textPrimary,
        }}
        className={`w-full max-w-sm border rounded-xl p-6 shadow-2xl flex flex-col gap-4 ${
          closing ? 'modal-dialog-leave' : 'modal-dialog-enter'
        }`}
      >
        <div>
          <h2 className="font-display text-2xl font-bold">ПАУЗА</h2>
          <p className="text-xs mt-1" style={{ color: palette.textMuted }}>
            Боевые действия приостановлены · клик вне окна или Esc — продолжить.
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={onResume}
            style={{ backgroundColor: playerColor }}
            className="w-full py-2.5 px-4 rounded-lg hover:brightness-110 active:scale-[0.98] transition-all text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Продолжить сражение</span>
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            style={{ backgroundColor: palette.panelSubBg, color: palette.textPrimary }}
            className="w-full py-2.5 px-4 rounded-lg hover:brightness-95 active:scale-[0.98] transition-all text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Settings className="w-4 h-4" />
            <span>Настройки звука и темы</span>
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="w-full py-2.5 px-4 rounded-lg bg-[#14161A] hover:bg-[#2A2E38] active:scale-[0.98] transition-all text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Начать заново на этой карте</span>
          </button>
          <button
            type="button"
            onClick={onMenu}
            style={{ backgroundColor: palette.panelSubBg, color: palette.textPrimary }}
            className="w-full py-2.5 px-4 rounded-lg hover:brightness-95 active:scale-[0.98] transition-all text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Home className="w-4 h-4" />
            <span>Выйти в меню</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function useCountUp(
  target: number,
  active: boolean,
  durationMs = 760,
  delayMs = 120
): number {
  const [val, setVal] = useState(0);
  const completedOnceRef = useRef(false);

  useEffect(() => {
    if (!active) {
      completedOnceRef.current = false;
      setVal(0);
      return;
    }
    if (completedOnceRef.current) {
      setVal(target);
      return;
    }
    if (target <= 0) {
      setVal(0);
      completedOnceRef.current = true;
      return;
    }

    let rafId = 0;
    let delayTimerId = 0;
    let intervalId = 0;
    let cancelled = false;
    const startAt = Date.now() + delayMs;

    const advance = () => {
      if (cancelled) return true;
      const elapsed = Date.now() - startAt;
      if (elapsed <= 0) return false;
      const p = Math.min(1, elapsed / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      setVal(Math.round(target * eased));
      if (p >= 1) {
        setVal(target);
        completedOnceRef.current = true;
        return true;
      }
      return false;
    };

    const tick = () => {
      if (advance()) {
        window.clearInterval(intervalId);
        return;
      }
      rafId = requestAnimationFrame(tick);
    };

    delayTimerId = window.setTimeout(() => {
      if (cancelled) return;
      rafId = requestAnimationFrame(tick);
      intervalId = window.setInterval(() => {
        if (advance()) {
          window.clearInterval(intervalId);
        }
      }, 32);
    }, 16);

    return () => {
      cancelled = true;
      window.clearTimeout(delayTimerId);
      window.clearInterval(intervalId);
      cancelAnimationFrame(rafId);
    };
  }, [target, active, durationMs, delayMs]);

  return val;
}

const BRANCH_LABELS: Record<UnitCategory, string> = {
  infantry: 'Пехота',
  vehicle: 'Бронетехника',
  air: 'Авиация',
};

function computeTacticalVerdict(params: {
  isObserver: boolean;
  isVictory: boolean;
  elapsedSec: number;
  kills: number;
  losses: number;
  damageDealt: number;
}): { title: string; grade: string } {
  const { isObserver, isVictory, elapsedSec, kills, losses, damageDealt } = params;
  const kd = losses > 0 ? kills / losses : kills > 0 ? kills + 1 : 1;

  if (isObserver) {
    if (kd >= 2.2) return { title: 'Безоговорочный перевес', grade: 'Блиц-итог' };
    if (elapsedSec >= 300) return { title: 'Война на истощение', grade: 'Затяжной бой' };
    return { title: 'Тактическое превосходство', grade: 'Итог ИИ' };
  }

  if (isVictory) {
    if (losses === 0 && kills > 0) {
      return { title: 'Безупречный разгром', grade: 'Ранг S+' };
    }
    if (elapsedSec <= 150 && losses <= 3) {
      return { title: 'Молниеносный прорыв', grade: 'Ранг S+' };
    }
    if (kd >= 2.4) {
      return { title: 'Железное превосходство', grade: 'Ранг S' };
    }
    if (losses <= Math.max(4, kills * 0.7)) {
      return { title: 'Уверенный триумф', grade: 'Ранг A' };
    }
    return { title: 'Волевая победа', grade: 'Ранг B+' };
  }

  if (kd >= 1.25 || damageDealt >= 1800) {
    return { title: 'Ожесточённый отпор', grade: 'Сопротивление' };
  }
  if (kills >= 8) {
    return { title: 'Стойкая оборона', grade: 'Рубеж' };
  }
  if (elapsedSec < 120) {
    return { title: 'Быстрый прорыв врага', grade: 'Разгром' };
  }
  return { title: 'Позиции утрачены', grade: 'Поражение' };
}

interface GameOverModalProps {
  open: boolean;
  inspecting: boolean;
  stats: GameStats;
  hqs?: HqHudInfo[];
  theme: UiTheme;
  playerColor: string;
  onToggleInspect: (inspecting: boolean) => void;
  onSpectateMatch?: () => void;
  onPlayAgain: () => void;
  onMenu: () => void;
}

export function GameOverModal({
  open,
  inspecting,
  stats,
  hqs,
  theme,
  playerColor,
  onToggleInspect,
  onSpectateMatch,
  onPlayAgain,
  onMenu,
}: GameOverModalProps) {
  const palette = UI_THEMES[theme];
  const { mounted, closing } = useModalPresence(open, 240);
  const [inspectLeaving, setInspectLeaving] = useState(false);

  // Reset inspect exit flag cleanly when modal closes or switches mode
  useEffect(() => {
    if (!open) {
      setInspectLeaving(false);
    }
  }, [open]);

  const showBar = open && inspecting;
  const showFullDialog = open && !inspecting;
  const { mounted: dialogMounted, closing: dialogClosing } = useModalPresence(showFullDialog, 220);

  const isObserver = stats.battleMode === 'observer';
  const isObserverTeam = isObserver && stats.observerFormat === 'team';
  const isVictory = stats.winner === 'player';
  const isTeam = stats.battleMode === 'team' || isObserverTeam;

  // Fallback faction list when minimal mock stats are supplied in tests
  const participants: FactionMatchStats[] = useMemo(() => {
    if (stats.factions && stats.factions.length > 0) {
      return stats.factions;
    }
    return (hqs ?? []).map((h) => ({
      faction: h.faction,
      name: h.faction === 'player' ? 'Вы' : h.name,
      color: h.color,
      team: h.team,
      isPlayer: h.faction === 'player',
      survived: !h.destroyed,
      hqDestroyed: h.destroyed,
      eliminatedAtSec: h.destroyed ? stats.elapsedSec : null,
      unitsDestroyed: h.faction === 'player' ? stats.enemyUnitsDestroyed : 0,
      unitsLost: h.faction === 'player' ? stats.playerUnitsLost : 0,
      damageDealt: h.faction === 'player' ? stats.damageDealt ?? 0 : 0,
      goldEarned: h.faction === 'player' ? stats.goldEarned ?? 0 : 0,
      goldSpent: h.faction === 'player' ? stats.goldSpent : 0,
      peakEconLevel: h.faction === 'player' ? stats.peakEconLevel ?? 0 : 0,
      aliveUnitsAtEnd: h.aliveUnits,
      primaryCategory: h.faction === 'player' ? stats.primaryCategory ?? null : null,
      topSpecId: h.faction === 'player' ? stats.topSpecId ?? null : null,
      topSpecCount: h.faction === 'player' ? stats.topSpecCount ?? 0 : 0,
      difficulty: h.difficulty,
    }));
  }, [stats, hqs]);

  const winnerRow = useMemo(
    () =>
      participants.find((p) => p.faction === stats.winner) ??
      participants.find((p) => p.survived) ??
      participants[0] ??
      null,
    [participants, stats.winner]
  );

  // Personal summary picks Player in FFA/Team, or Winning Bot in Observer
  const focusFaction = useMemo(
    () =>
      isObserver
        ? winnerRow
        : participants.find((p) => p.isPlayer) ?? null,
    [isObserver, winnerRow, participants]
  );

  const summaryKills = isObserver
    ? focusFaction?.unitsDestroyed ?? 0
    : stats.enemyUnitsDestroyed;
  const summaryLosses = isObserver
    ? focusFaction?.unitsLost ?? 0
    : stats.playerUnitsLost;
  const summaryDamage = Math.round(
    isObserver ? focusFaction?.damageDealt ?? 0 : stats.damageDealt ?? 0
  );
  const summaryGoldEarned = Math.round(
    isObserver ? focusFaction?.goldEarned ?? 0 : stats.goldEarned ?? 0
  );
  const summaryGoldSpent = Math.round(
    isObserver ? focusFaction?.goldSpent ?? 0 : stats.goldSpent ?? 0
  );
  const summaryPeakEcon = isObserver
    ? focusFaction?.peakEconLevel ?? 0
    : stats.peakEconLevel ?? 0;
  const summaryCategory = isObserver
    ? focusFaction?.primaryCategory ?? null
    : stats.primaryCategory ?? null;
  const summaryTopSpecId = isObserver
    ? focusFaction?.topSpecId ?? null
    : stats.topSpecId ?? null;
  const summaryTopSpecCount = isObserver
    ? focusFaction?.topSpecCount ?? 0
    : stats.topSpecCount ?? 0;

  const animTimeSec = useCountUp(Math.round(stats.elapsedSec), mounted && !closing, 680, 90);
  const animKills = useCountUp(summaryKills, mounted && !closing, 740, 140);
  const animLosses = useCountUp(summaryLosses, mounted && !closing, 740, 160);
  const animDamage = useCountUp(summaryDamage, mounted && !closing, 820, 180);
  const animGoldEarned = useCountUp(summaryGoldEarned, mounted && !closing, 820, 200);
  const animGoldSpent = useCountUp(summaryGoldSpent, mounted && !closing, 820, 220);

  // Sort participants: Winner / Winning team / Surviving first, then by damage & kills
  const sortedParticipants = useMemo(() => {
    const score = (p: FactionMatchStats) =>
      p.damageDealt + p.unitsDestroyed * 120 + (p.survived ? 400 : 0) - p.unitsLost * 35;
    return [...participants].sort((a, b) => {
      const aWin = isTeam
        ? stats.winningTeam !== null &&
          stats.winningTeam !== undefined &&
          a.team === stats.winningTeam
        : a.faction === stats.winner;
      const bWin = isTeam
        ? stats.winningTeam !== null &&
          stats.winningTeam !== undefined &&
          b.team === stats.winningTeam
        : b.faction === stats.winner;
      if (aWin !== bWin) return aWin ? -1 : 1;
      if (a.survived !== b.survived) return a.survived ? -1 : 1;
      return score(b) - score(a);
    });
  }, [participants, isTeam, stats.winningTeam, stats.winner]);

  const mvpFaction = useMemo(() => {
    if (sortedParticipants.length === 0) return null;
    let best: FactionMatchStats | null = null;
    let bestScore = -Infinity;
    for (const p of sortedParticipants) {
      const hasImpact = p.damageDealt > 0 || p.unitsDestroyed > 0 || p.survived;
      if (!hasImpact) continue;
      const sc =
        p.damageDealt + p.unitsDestroyed * 140 + (p.survived ? 320 : 0) - p.unitsLost * 35;
      if (sc > bestScore) {
        bestScore = sc;
        best = p;
      }
    }
    return best?.faction ?? null;
  }, [sortedParticipants]);

  const maxDamage = useMemo(
    () => Math.max(1, ...sortedParticipants.map((p) => p.damageDealt)),
    [sortedParticipants]
  );

  if (!mounted) return null;

  const winnerHq = isObserver ? hqs?.find((h) => h.faction === stats.winner) ?? null : null;
  const observerWinnerLabel = winnerHq
    ? winnerHq.name
    : stats.winner?.startsWith('bot_')
      ? `Бот ${Number(stats.winner.replace('bot_', '')) + 1}`
      : null;

  const accentColor = isObserverTeam && stats.winningTeam
    ? TEAM_BADGE_COLORS[stats.winningTeam]
    : isObserver
      ? winnerHq?.color ?? '#C9963B'
      : isVictory
        ? playerColor
        : '#DC2626';

  const isMatchOngoing = Boolean(stats.matchOngoing && !isObserver);

  const resultSubtitle = isObserverTeam
    ? stats.winningTeam
      ? `Команда ${stats.winningTeam} одержала победу в симуляции ИИ`
      : 'Симуляция командного боя ИИ завершена'
    : isObserver
      ? 'Симуляция боя ИИ завершена'
      : isMatchOngoing && !isVictory
        ? isTeam
          ? 'Ваш штаб пал · Бой союзников продолжается'
          : 'Ваш штаб разрушен · Сражение ботов продолжается'
        : isTeam
          ? isVictory
            ? `Команда ${stats.winningTeam ?? stats.playerTeam ?? 1} разгромила всех противников`
            : stats.winningTeam
              ? `Победила Команда ${stats.winningTeam} · Ваша команда (${stats.playerTeam ?? 1}) выбыла`
              : 'Все союзные силы уничтожены'
          : isVictory
            ? 'Все вражеские штабы уничтожены'
            : 'Союзный штаб разрушен';

  const resultTitle = isObserverTeam && stats.winningTeam
    ? `ПОБЕДИЛА КОМАНДА ${stats.winningTeam}`
    : isObserver
      ? observerWinnerLabel
        ? `ПОБЕДИЛ ${observerWinnerLabel.toUpperCase()}`
        : 'БОЙ ЗАВЕРШЁН'
      : isTeam && stats.winningTeam
        ? isVictory
          ? `ПОБЕДА · КОМАНДА ${stats.winningTeam}`
          : 'ПОРАЖЕНИЕ КОМАНДЫ'
        : isVictory
          ? 'ПОБЕДА'
          : 'ПОРАЖЕНИЕ';

  const verdict = computeTacticalVerdict({
    isObserver,
    isVictory,
    elapsedSec: stats.elapsedSec,
    kills: summaryKills,
    losses: summaryLosses,
    damageDealt: summaryDamage,
  });

  const kdLabel =
    summaryLosses > 0
      ? (summaryKills / summaryLosses).toFixed(2)
      : summaryKills > 0
        ? `${summaryKills}.0`
        : '—';

  const branchLabel = summaryCategory ? BRANCH_LABELS[summaryCategory] : 'Штабная оборона';
  const topSpecName = summaryTopSpecId ? UNIT_SPECS[summaryTopSpecId]?.shortName : null;
  const BranchIcon =
    summaryCategory === 'air'
      ? Plane
      : summaryCategory === 'vehicle'
        ? Truck
        : Users;

  const backdropGradient = isObserver
    ? `radial-gradient(ellipse at 50% 24%, ${accentColor}33 0%, rgba(9, 13, 22, 0.80) 68%)`
    : isVictory
      ? `radial-gradient(ellipse at 50% 24%, rgba(201, 150, 59, 0.24) 0%, rgba(9, 13, 22, 0.78) 68%)`
      : `radial-gradient(ellipse at 50% 24%, rgba(220, 38, 38, 0.22) 0%, rgba(9, 13, 22, 0.85) 68%)`;

  const handleEnterInspect = () => {
    setInspectLeaving(false);
    onToggleInspect(true);
  };

  const handleReturnFromInspect = () => {
    setInspectLeaving(true);
    window.setTimeout(() => {
      setInspectLeaving(false);
      onToggleInspect(false);
    }, 180);
  };

  const modeLabel =
    stats.battleMode === 'team'
      ? 'Командный бой'
      : stats.battleMode === 'observer'
        ? isObserverTeam
          ? 'Наблюдение · Команды'
          : 'Наблюдение · FFA'
        : 'Каждый за себя';

  return (
    <>
      {/* Full Summary Backdrop & Dialog */}
      {(dialogMounted || (!inspecting && mounted)) && (
        <div
          data-testid="gameover-modal-backdrop"
          style={{ background: backdropGradient }}
          className={`fixed inset-0 z-30 flex items-center justify-center backdrop-blur-[3px] p-3 sm:p-4 ${
            closing || dialogClosing
              ? 'gameover-backdrop-leave pointer-events-none'
              : 'gameover-backdrop-enter'
          }`}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={isObserver ? 'Итоги наблюдения' : isVictory ? 'Победа' : 'Поражение'}
            data-testid="gameover-modal-dialog"
            data-outcome={isObserver ? 'observer' : isVictory ? 'victory' : 'defeat'}
            style={{
              backgroundColor: palette.panelBg,
              borderColor: isObserver
                ? `${accentColor}66`
                : isVictory
                  ? 'rgba(201, 150, 59, 0.52)'
                  : 'rgba(220, 38, 38, 0.48)',
              color: palette.textPrimary,
              boxShadow: isVictory
                ? '0 24px 64px -12px rgba(0, 0, 0, 0.55), 0 0 42px -12px rgba(201, 150, 59, 0.28)'
                : isObserver
                  ? `0 24px 64px -12px rgba(0, 0, 0, 0.55), 0 0 38px -12px ${accentColor}38`
                  : '0 24px 64px -12px rgba(0, 0, 0, 0.65), 0 0 40px -12px rgba(220, 38, 38, 0.25)',
            }}
            className={`relative w-full max-w-[780px] max-h-[calc(100vh-24px)] border rounded-2xl overflow-hidden flex flex-col ${
              closing || dialogClosing ? 'gameover-panel-leave' : 'gameover-panel-enter'
            }`}
          >
            {/* Top Atmospheric Accent Bar */}
            <div
              className="h-1 w-full shrink-0"
              style={{
                background: isVictory
                  ? `linear-gradient(90deg, transparent 0%, #C9963B 30%, ${playerColor} 65%, transparent 100%)`
                  : isObserver
                    ? `linear-gradient(90deg, transparent 0%, ${accentColor} 50%, transparent 100%)`
                    : 'linear-gradient(90deg, transparent 0%, #991B1B 25%, #EF4444 50%, #991B1B 75%, transparent 100%)',
              }}
            />

            <div className="p-4 sm:p-5 flex flex-col gap-3 sm:gap-3.5 min-h-0 overflow-y-auto hud-scroll-y">
              {/* Layer 1: Crest + Title + Tactical Verdict */}
              <div
                className="gameover-layer-1 flex items-center justify-between gap-3 pb-3 border-b shrink-0"
                style={{ borderColor: palette.panelBorder }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="gameover-crest-pop w-11 h-11 sm:w-12 sm:h-12 rounded-xl border flex items-center justify-center shrink-0 shadow-sm"
                    style={{
                      background: isVictory
                        ? 'linear-gradient(135deg, rgba(201, 150, 59, 0.22), rgba(201, 150, 59, 0.06))'
                        : isObserver
                          ? `linear-gradient(135deg, ${accentColor}2A, ${accentColor}0C)`
                          : 'linear-gradient(135deg, rgba(220, 38, 38, 0.22), rgba(220, 38, 38, 0.06))',
                      borderColor: isVictory
                        ? 'rgba(201, 150, 59, 0.55)'
                        : isObserver
                          ? `${accentColor}66`
                          : 'rgba(220, 38, 38, 0.5)',
                      color: isVictory ? '#D97706' : accentColor,
                    }}
                  >
                    {isObserver ? (
                      <Crown className="w-6 h-6" />
                    ) : isVictory ? (
                      <Trophy className="w-6 h-6" />
                    ) : (
                      <ShieldAlert className="w-6 h-6" />
                    )}
                  </div>

                  <div className="min-w-0">
                    <div
                      className="text-[11px] font-semibold tracking-wide truncate"
                      style={{
                        color: isVictory ? '#D97706' : isObserver ? accentColor : '#EF4444',
                      }}
                    >
                      {resultSubtitle}
                    </div>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold leading-none mt-0.5 tracking-wide truncate">
                      {resultTitle}
                    </h2>
                  </div>
                </div>

                {/* Tactical Match Rank / Assessment */}
                <div
                  data-testid="gameover-verdict"
                  className="text-right shrink-0 pl-3 border-l"
                  style={{ borderColor: palette.panelBorder }}
                >
                  <div
                    className="inline-flex items-center gap-1.5 text-[11px] font-bold"
                    style={{
                      color: isVictory ? '#C9963B' : isObserver ? accentColor : palette.textMuted,
                    }}
                  >
                    <Award className="w-3.5 h-3.5 shrink-0" />
                    <span>{verdict.grade}</span>
                  </div>
                  <div className="text-xs sm:text-sm font-bold leading-tight mt-0.5 whitespace-nowrap">
                    {verdict.title}
                  </div>
                </div>
              </div>

              {/* Layer 2: Personal Summary (4 compact metrics with animated count-up) */}
              <div className="gameover-layer-2 flex flex-col gap-1.5 shrink-0">
                <div className="flex items-center justify-between text-[11px] font-semibold">
                  <span style={{ color: palette.textMuted }}>
                    {isObserver ? `Сводка победителя (${focusFaction?.name ?? 'ИИ'})` : 'Личная сводка'}
                  </span>
                  <span style={{ color: palette.textMuted }}>{modeLabel}</span>
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                  {/* Card 1: Match Duration */}
                  <div
                    className="rounded-xl border px-3 py-2.5 flex flex-col justify-between gap-1"
                    style={{
                      backgroundColor: palette.panelSubBg,
                      borderColor: palette.panelBorder,
                    }}
                  >
                    <div
                      className="flex items-center gap-1.5 text-[11px] font-semibold"
                      style={{ color: palette.textMuted }}
                    >
                      <Clock className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
                      <span>Длительность</span>
                    </div>
                    <div
                      data-testid="gameover-stat-time"
                      className="font-mono-tabular text-lg font-bold leading-tight"
                    >
                      {formatClock(animTimeSec)}
                    </div>
                    <div className="text-[10.5px] truncate" style={{ color: palette.textMuted }}>
                      {isObserver
                        ? `Участников ИИ: ${participants.length}`
                        : `Построек: ${stats.buildingsBuilt}`}
                    </div>
                  </div>

                  {/* Card 2: Kills / Losses / Damage */}
                  <div
                    className="rounded-xl border px-3 py-2.5 flex flex-col justify-between gap-1"
                    style={{
                      backgroundColor: palette.panelSubBg,
                      borderColor: palette.panelBorder,
                    }}
                  >
                    <div
                      className="flex items-center justify-between gap-1 text-[11px] font-semibold"
                      style={{ color: palette.textMuted }}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Swords className="w-3.5 h-3.5 shrink-0" style={{ color: playerColor }} />
                        <span>Размен (У/П)</span>
                      </span>
                      <span className="font-mono-tabular text-[10px]" style={{ color: accentColor }}>
                        {kdLabel}
                      </span>
                    </div>
                    <div
                      data-testid="gameover-stat-kd"
                      className="font-mono-tabular text-lg font-bold leading-tight flex items-baseline gap-1"
                    >
                      <span style={{ color: isObserver ? accentColor : playerColor }}>
                        {animKills}
                      </span>
                      <span className="text-xs font-normal" style={{ color: palette.textMuted }}>
                        /
                      </span>
                      <span className="text-[#DC2626]">{animLosses}</span>
                    </div>
                    <div
                      data-testid="gameover-stat-damage"
                      className="text-[10.5px] font-mono-tabular truncate"
                      style={{ color: palette.textMuted }}
                    >
                      Урон: <strong style={{ color: palette.textPrimary }}>{animDamage.toLocaleString('ru-RU')}</strong>
                    </div>
                  </div>

                  {/* Card 3: Economy Earned / Spent / Peak HQ */}
                  <div
                    className="rounded-xl border px-3 py-2.5 flex flex-col justify-between gap-1"
                    style={{
                      backgroundColor: palette.panelSubBg,
                      borderColor: palette.panelBorder,
                    }}
                  >
                    <div
                      className="flex items-center gap-1.5 text-[11px] font-semibold"
                      style={{ color: palette.textMuted }}
                    >
                      <Coins className="w-3.5 h-3.5 shrink-0 text-[#D97706]" />
                      <span>Экономика</span>
                    </div>
                    <div
                      data-testid="gameover-stat-econ"
                      className="font-mono-tabular text-base sm:text-lg font-bold leading-tight truncate"
                    >
                      <span className="text-[#D97706]">+{animGoldEarned}</span>
                      <span className="text-xs font-normal mx-1" style={{ color: palette.textMuted }}>
                        /
                      </span>
                      <span>−{animGoldSpent}</span>
                    </div>
                    <div className="text-[10.5px] font-mono-tabular truncate" style={{ color: palette.textMuted }}>
                      Пик штаба: <strong style={{ color: palette.textPrimary }}>Ур. {summaryPeakEcon + 1}/6</strong>
                    </div>
                  </div>

                  {/* Card 4: Primary Branch */}
                  <div
                    className="rounded-xl border px-3 py-2.5 flex flex-col justify-between gap-1"
                    style={{
                      backgroundColor: palette.panelSubBg,
                      borderColor: palette.panelBorder,
                    }}
                  >
                    <div
                      className="flex items-center gap-1.5 text-[11px] font-semibold"
                      style={{ color: palette.textMuted }}
                    >
                      <BranchIcon className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
                      <span>Основной род</span>
                    </div>
                    <div
                      data-testid="gameover-stat-branch"
                      className="text-base sm:text-lg font-bold leading-tight truncate"
                    >
                      {branchLabel}
                    </div>
                    <div className="text-[10.5px] truncate" style={{ color: palette.textMuted }}>
                      {topSpecName
                        ? `${topSpecName} · ×${summaryTopSpecCount}`
                        : `Обучено: ${stats.playerUnitsSpawned}`}
                    </div>
                  </div>
                </div>
              </div>

              {/* Layer 3: Full Participant & Team Scoreboard */}
              <div className="gameover-layer-3 flex flex-col gap-1.5 min-h-0">
                <div className="flex items-center justify-between text-[11px] font-semibold">
                  <span style={{ color: palette.textMuted }}>
                    Участники сражения ({sortedParticipants.length})
                  </span>
                  <span style={{ color: palette.textMuted }}>
                    Сравнение боевого вклада
                  </span>
                </div>

                <div
                  data-testid="gameover-scoreboard"
                  className="rounded-xl border overflow-hidden"
                  style={{
                    backgroundColor: palette.panelSubBg,
                    borderColor: palette.panelBorder,
                  }}
                >
                  <div
                    className="grid grid-cols-[minmax(108px,1.35fr)_minmax(86px,1.05fr)_56px_minmax(104px,1.3fr)] items-center gap-2 px-3 py-1.5 text-[10px] font-semibold border-b"
                    style={{
                      borderColor: palette.panelBorder,
                      color: palette.textMuted,
                      backgroundColor: palette.isDark
                        ? 'rgba(255,255,255,0.025)'
                        : 'rgba(20,22,26,0.03)',
                    }}
                  >
                    <span>Участник</span>
                    <span>Статус</span>
                    <span className="text-center">У / П</span>
                    <span className="text-right">Урон и вклад</span>
                  </div>

                  <div className="divide-y max-h-[260px] overflow-y-auto hud-scroll-y" style={{ borderColor: palette.panelBorder }}>
                    {sortedParticipants.map((p) => {
                      const isMvp = mvpFaction === p.faction;
                      const isWinnerRow = isTeam
                        ? stats.winningTeam !== null &&
                          stats.winningTeam !== undefined &&
                          p.team === stats.winningTeam
                        : p.faction === stats.winner;
                      const dmgPct = Math.max(
                        p.damageDealt > 0 ? 5 : 0,
                        Math.round((p.damageDealt / maxDamage) * 100)
                      );
                      const statusText = p.survived
                        ? isWinnerRow
                          ? 'Победитель'
                          : 'Выжил'
                        : p.eliminatedAtSec !== null
                          ? `Пал · ${formatClock(p.eliminatedAtSec)}`
                          : 'Разгромлен';
                      const compactRow = sortedParticipants.length >= 8;

                      return (
                        <div
                          key={p.faction}
                          data-testid={`gameover-row-${p.faction}`}
                          style={{
                            backgroundColor: p.isPlayer
                              ? palette.isDark
                                ? 'rgba(255, 255, 255, 0.035)'
                                : 'rgba(20, 22, 26, 0.035)'
                              : undefined,
                            borderColor: palette.panelBorder,
                          }}
                          className={`grid grid-cols-[minmax(108px,1.35fr)_minmax(86px,1.05fr)_56px_minmax(104px,1.3fr)] items-center gap-2 px-3 ${
                            compactRow ? 'py-1' : 'py-1.5'
                          } text-xs ${!p.survived ? 'opacity-80' : ''}`}
                        >
                          {/* Participant + Color + Team / Diff + MVP */}
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-sm shrink-0 shadow-xs"
                              style={{ backgroundColor: p.color }}
                            />
                            <div className="min-w-0 flex items-center gap-1.5">
                              <span
                                className={`truncate ${
                                  p.isPlayer ? 'font-bold' : 'font-semibold'
                                }`}
                              >
                                {p.name}
                              </span>
                              {isTeam ? (
                                <span
                                  className="font-mono-tabular text-[10px] font-bold shrink-0"
                                  style={{
                                    color: isObserverTeam
                                      ? TEAM_BADGE_COLORS[p.team]
                                      : p.team === stats.playerTeam
                                        ? '#10B981'
                                        : palette.textMuted,
                                  }}
                                >
                                  К{p.team}
                                </span>
                              ) : (
                                p.difficulty && (
                                  <span
                                    className="text-[10px] shrink-0 hidden sm:inline"
                                    style={{ color: palette.textMuted }}
                                  >
                                    · {DIFFICULTY_LABELS[p.difficulty]}
                                  </span>
                                )
                              )}
                              {isMvp && (
                                <span
                                  data-testid="gameover-mvp-badge"
                                  className="inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded bg-[#C9963B]/18 border border-[#C9963B]/55 text-[#C9963B] font-mono-tabular text-[9px] font-extrabold leading-none shrink-0"
                                >
                                  MVP
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Status */}
                          <div className="flex items-center gap-1 text-[11px] font-semibold min-w-0 truncate">
                            {p.survived ? (
                              <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[#10B981]" />
                            ) : (
                              <Crosshair className="w-3.5 h-3.5 shrink-0 text-[#DC2626]/80" />
                            )}
                            <span
                              className="font-mono-tabular truncate"
                              style={{
                                color: p.survived ? '#10B981' : palette.textMuted,
                              }}
                            >
                              {statusText}
                            </span>
                          </div>

                          {/* Kills / Losses */}
                          <div className="font-mono-tabular text-[11px] font-bold text-center whitespace-nowrap">
                            <span>{p.unitsDestroyed}</span>
                            <span className="mx-0.5 font-normal" style={{ color: palette.textMuted }}>
                              /
                            </span>
                            <span style={{ color: p.unitsLost > 0 ? '#EF4444' : palette.textMuted }}>
                              {p.unitsLost}
                            </span>
                          </div>

                          {/* Damage Dealt + Visual Bar */}
                          <div className="flex flex-col gap-0.5 min-w-0">
                            <div className="flex items-center justify-between text-[10.5px] font-mono-tabular leading-none">
                              <span className="text-[9.5px]" style={{ color: palette.textMuted }}>
                                Ур.{p.peakEconLevel + 1}
                              </span>
                              <span className="font-bold">
                                {p.damageDealt.toLocaleString('ru-RU')}
                              </span>
                            </div>
                            <div
                              className="h-1.5 w-full rounded-full overflow-hidden"
                              style={{ backgroundColor: palette.panelBg }}
                            >
                              <div
                                className="gameover-dmg-bar h-full rounded-full"
                                style={{
                                  width: `${dmgPct}%`,
                                  backgroundColor: p.color,
                                }}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Layer 4: Actions Bar */}
              <div className="gameover-layer-4 flex flex-wrap items-center gap-2 pt-1 shrink-0">
                {isMatchOngoing && onSpectateMatch && (
                  <button
                    type="button"
                    data-testid="gameover-spectate-btn"
                    onClick={onSpectateMatch}
                    style={{
                      backgroundColor: '#C9963B',
                      boxShadow: '0 8px 22px -6px rgba(201, 150, 59, 0.55)',
                    }}
                    className="group relative overflow-hidden py-2.5 px-4 rounded-xl hover:brightness-110 hover:-translate-y-0.5 active:scale-[0.97] transition-all duration-200 text-[#111419] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Eye className="w-4 h-4 transition-transform duration-200 group-hover:scale-110" />
                    <span>Досмотреть бой</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="gameover-inspect-btn"
                  onClick={handleEnterInspect}
                  style={{
                    backgroundColor: palette.panelSubBg,
                    borderColor: palette.panelBorder,
                    color: palette.textPrimary,
                  }}
                  className="group py-2.5 px-3.5 rounded-xl border hover:border-[#C9963B]/55 hover:-translate-y-0.5 active:scale-[0.97] transition-all duration-200 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <Eye className="w-4 h-4 transition-transform duration-200 group-hover:scale-110" />
                  <span>Осмотреть поле боя</span>
                </button>

                <button
                  type="button"
                  data-testid="gameover-play-again-btn"
                  data-start="true"
                  onClick={onPlayAgain}
                  style={{
                    backgroundColor: accentColor,
                    boxShadow: `0 8px 22px -6px ${accentColor}88`,
                  }}
                  className="group relative overflow-hidden flex-1 min-w-[140px] py-2.5 px-4 rounded-xl hover:brightness-110 hover:-translate-y-0.5 active:scale-[0.97] transition-all duration-200 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 bg-gradient-to-r from-transparent via-white/30 to-transparent -skew-x-12 transition-transform duration-500 ease-out group-hover:translate-x-[420%]"
                  />
                  <RotateCcw className="w-4 h-4 relative z-10 transition-transform duration-300 group-hover:-rotate-90" />
                  <span className="relative z-10">
                    {isObserver ? 'Смотреть новый бой' : 'Играть снова'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="gameover-menu-btn"
                  onClick={onMenu}
                  style={{
                    backgroundColor: palette.panelSubBg,
                    borderColor: palette.panelBorder,
                    color: palette.textPrimary,
                  }}
                  className="group py-2.5 px-4 rounded-xl border hover:brightness-95 hover:-translate-y-0.5 active:scale-[0.97] transition-all duration-200 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <Home className="w-4 h-4 transition-transform duration-200 group-hover:-translate-x-0.5" />
                  <span>В меню</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Compact Battlefield Inspection Bar */}
      {showBar && (
        <div
          data-testid="gameover-inspect-bar"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 pointer-events-none px-3 w-full max-w-[680px] flex justify-center"
        >
          <div
            style={{
              backgroundColor: palette.panelBg,
              borderColor: isVictory ? 'rgba(201, 150, 59, 0.55)' : palette.panelBorder,
              color: palette.textPrimary,
            }}
            className={`pointer-events-auto flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 border rounded-xl px-3.5 py-2 shadow-2xl backdrop-blur-md ${
              inspectLeaving ? 'gameover-inspect-out' : 'gameover-inspect-in'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: accentColor }}
              />
              <div className="min-w-0">
                <div className="text-xs font-bold leading-none truncate">
                  {resultTitle} · <span className="font-mono-tabular">{formatClock(stats.elapsedSec)}</span>
                </div>
                <div className="text-[10px] mt-0.5 whitespace-nowrap" style={{ color: palette.textMuted }}>
                  Перетаскивание / WASD — камера · Колесо — масштаб · Esc — итоги
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="gameover-restore-btn"
                onClick={handleReturnFromInspect}
                style={{
                  backgroundColor: accentColor,
                }}
                className="group py-1.5 px-3 rounded-lg hover:brightness-110 hover:-translate-y-0.5 active:scale-[0.97] transition-all duration-200 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Maximize2 className="w-3.5 h-3.5 transition-transform duration-200 group-hover:scale-110" />
                <span>Вернуться к итогам</span>
              </button>
              <button
                type="button"
                onClick={onPlayAgain}
                title={isObserver ? 'Смотреть новый бой' : 'Играть снова'}
                style={{
                  backgroundColor: palette.panelSubBg,
                  color: palette.textPrimary,
                }}
                className="p-1.5 rounded-lg hover:brightness-95 active:scale-95 transition-all cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onMenu}
                title="В меню"
                style={{
                  backgroundColor: palette.panelSubBg,
                  color: palette.textPrimary,
                }}
                className="p-1.5 rounded-lg hover:brightness-95 active:scale-95 transition-all cursor-pointer"
              >
                <Home className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
