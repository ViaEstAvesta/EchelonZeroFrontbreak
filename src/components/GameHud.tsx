import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowUpCircle,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eye,
  FastForward,
  Hammer,
  Keyboard,
  LogOut,
  Pause,
  Plane,
  Play,
  Settings,
  Shield,
  Truck,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  BUILDING_LIST,
  DIFFICULTY_LABELS,
  ECONOMY_TIERS,
  FORMATION_LABELS,
  TEAM_BADGE_COLORS,
  UI_THEMES,
  UNIT_LIST,
} from '../game/catalog';
import { GameEngine } from '../game/engine';
import {
  BuildingType,
  DockTab,
  FactionId,
  FormationType,
  HudNoticeItem,
  HudSnapshot,
  HqHudInfo,
  SquadFeedback,
  TeamId,
  UnitId,
} from '../game/types';

interface GameHudProps {
  engine: GameEngine;
  hud: HudSnapshot;
  onSpawnUnit: (id: UnitId, batchFive?: boolean) => void;
  onSelectBuild: (type: BuildingType) => void;
  onSelectTab: (tab: DockTab) => void;
  onStepPage: (delta: -1 | 1) => void;
  onToggleHotkeyHints: () => void;
  onFilterSelectionBySpec: (specId: UnitId) => void;
  onUpgradeEcon: () => void;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onTogglePause: () => void;
  onToggleSpeed: () => void;
  onCenterHq: () => void;
  onFocusHq?: (faction: FactionId) => void;
  onSelectSquad: (n: number) => void;
  onAssignSquad: (n: number) => void;
  onAddToSquad?: (n: number) => void;
  onSetFormation: (f: FormationType) => void;
  onSetSpacing: (s: number) => void;
  onUnload: () => void;
  onExitToMenu?: () => void;
}

interface LadderToastState extends HudNoticeItem {
  leaving: boolean;
}

function useAnimatedNumber(target: number, durationMs = 240): number {
  const [display, setDisplay] = useState(target);
  const currentRef = useRef(target);

  useEffect(() => {
    const startVal = currentRef.current;
    if (startVal === target) return;
    if (Math.abs(target - startVal) <= 1) {
      currentRef.current = target;
      setDisplay(target);
      return;
    }

    let raf = 0;
    const startAt = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - startAt) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      const val = Math.round(startVal + (target - startVal) * eased);
      currentRef.current = val;
      setDisplay(val);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        currentRef.current = target;
        setDisplay(target);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, durationMs]);

  return display;
}

function useDelayedTrailPct(pct: number): number {
  const clamped = Math.max(0, Math.min(100, pct));
  const [trail, setTrail] = useState(clamped);
  const prevRef = useRef(clamped);

  useEffect(() => {
    if (clamped >= prevRef.current) {
      prevRef.current = clamped;
      setTrail(clamped);
      return;
    }
    prevRef.current = clamped;
    const timer = window.setTimeout(() => {
      setTrail(clamped);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [clamped]);

  return trail;
}

function useLadderNotices(notices: HudNoticeItem[]): LadderToastState[] {
  const [items, setItems] = useState<LadderToastState[]>(() =>
    notices.map((n) => ({ ...n, leaving: false }))
  );

  useEffect(() => {
    const liveIds = new Set(notices.map((n) => n.id));
    let removedAny = false;

    setItems((prev) => {
      const next: LadderToastState[] = [];
      for (const item of prev) {
        if (liveIds.has(item.id)) {
          const fresh = notices.find((n) => n.id === item.id)!;
          next.push({ ...fresh, leaving: false });
        } else {
          removedAny = true;
          next.push({ ...item, leaving: true });
        }
      }
      for (const n of notices) {
        if (!next.some((it) => it.id === n.id)) {
          next.push({ ...n, leaving: false });
        }
      }
      return next.slice(-5);
    });

    if (!removedAny) return;
    const cleanup = window.setTimeout(() => {
      setItems((prev) => prev.filter((it) => !it.leaving));
    }, 240);
    return () => window.clearTimeout(cleanup);
  }, [notices]);

  return items;
}

function DualHpBar({
  hp,
  maxHp,
  color,
  trackColor,
  heightClass = 'h-1.5',
}: {
  hp: number;
  maxHp: number;
  color: string;
  trackColor: string;
  heightClass?: string;
}) {
  const pct = maxHp > 0 ? Math.max(0, Math.min(100, (hp / maxHp) * 100)) : 0;
  const trailPct = useDelayedTrailPct(pct);

  return (
    <div
      className={`relative ${heightClass} w-full rounded-sm overflow-hidden`}
      style={{ backgroundColor: trackColor }}
    >
      <div
        className="absolute inset-y-0 left-0 rounded-sm transition-all duration-700 ease-out"
        style={{
          width: `${trailPct}%`,
          backgroundColor: 'rgba(245, 158, 11, 0.55)',
        }}
      />
      <div
        className="relative h-full rounded-sm transition-all duration-200 ease-out"
        style={{
          width: `${pct}%`,
          backgroundColor: color,
        }}
      />
    </div>
  );
}

export function GameHud({
  engine,
  hud,
  onSpawnUnit,
  onSelectBuild,
  onSelectTab,
  onStepPage,
  onToggleHotkeyHints,
  onFilterSelectionBySpec,
  onUpgradeEcon,
  onToggleMute,
  onOpenSettings,
  onTogglePause,
  onToggleSpeed,
  onCenterHq,
  onFocusHq,
  onSelectSquad,
  onAssignSquad,
  onAddToSquad,
  onSetFormation,
  onSetSpacing,
  onUnload,
  onExitToMenu,
}: GameHudProps) {
  const [expiredSquadNonce, setExpiredSquadNonce] = useState<number>(-1);
  const [expiredDockNonce, setExpiredDockNonce] = useState<number>(-1);
  const [expiredHqNonce, setExpiredHqNonce] = useState<number>(-1);
  const [spendPulseNonce, setSpendPulseNonce] = useState(0);
  const [speedAnimNonce, setSpeedAnimNonce] = useState(0);
  const [showSpeedBanner, setShowSpeedBanner] = useState(false);
  const [hqAttackUntil, setHqAttackUntil] = useState<Record<string, number>>({});
  const [pageDir, setPageDir] = useState<'next' | 'prev'>('next');
  const [tabIndicator, setTabIndicator] = useState<{ left: number; width: number }>({
    left: 2,
    width: 72,
  });

  const minimapRef = useRef<HTMLCanvasElement | null>(null);
  const minimapTerrainCacheRef = useRef<{
    canvas: HTMLCanvasElement;
    mapRef: unknown;
    seed: number;
    theme: string;
    w: number;
    h: number;
  } | null>(null);
  const minimapDragActiveRef = useRef(false);
  const dockContainerRef = useRef<HTMLDivElement | null>(null);
  const wheelCooldownRef = useRef(0);
  const tabStripRef = useRef<HTMLDivElement | null>(null);
  const tabBtnRefs = useRef<Record<DockTab, HTMLButtonElement | null>>({
    infantry: null,
    vehicle: null,
    air: null,
    build: null,
  });
  const prevGoldRef = useRef(hud.gold);
  const prevSpeedRef = useRef(hud.gameSpeed);
  const prevHqHpRef = useRef<Record<string, number>>({});
  const prevTabPageRef = useRef<{ tab: DockTab; page: number }>({
    tab: hud.dockTab,
    page: hud.dockPage,
  });
  const lastPagedRef = useRef<{ page: number; total: number }>({ page: 0, total: 2 });

  const palette = UI_THEMES[hud.theme] ?? UI_THEMES.light;
  const tab = hud.dockTab;
  const showHints = hud.showHotkeyHints;
  const animatedGold = useAnimatedNumber(hud.gold, 220);
  const ladderNotices = useLadderNotices(hud.notices);

  // Track gold spending pulse
  useEffect(() => {
    if (hud.gold < prevGoldRef.current) {
      setSpendPulseNonce((n) => n + 1);
    }
    prevGoldRef.current = hud.gold;
  }, [hud.gold]);

  // Track HQ damage alerts
  useEffect(() => {
    const now = performance.now();
    const newlyHit: string[] = [];
    for (const h of hud.hqs) {
      const prev = prevHqHpRef.current[h.id];
      if (prev !== undefined && h.hp < prev && !h.destroyed) {
        newlyHit.push(h.id);
      }
      prevHqHpRef.current[h.id] = h.hp;
    }
    if (newlyHit.length === 0) return;
    setHqAttackUntil((prev) => {
      const next = { ...prev };
      for (const id of newlyHit) next[id] = now + 720;
      return next;
    });
    const timer = window.setTimeout(() => {
      const t = performance.now();
      setHqAttackUntil((prev) => {
        const next: Record<string, number> = {};
        for (const [k, exp] of Object.entries(prev)) {
          if (exp > t) next[k] = exp;
        }
        return next;
      });
    }, 740);
    return () => window.clearTimeout(timer);
  }, [hud.hqs]);

  // Track directional page slide for production grid
  useEffect(() => {
    const prev = prevTabPageRef.current;
    if (prev.tab === hud.dockTab && prev.page !== hud.dockPage) {
      setPageDir(hud.dockPage > prev.page ? 'next' : 'prev');
    } else if (prev.tab !== hud.dockTab) {
      setPageDir('next');
    }
    prevTabPageRef.current = { tab: hud.dockTab, page: hud.dockPage };
  }, [hud.dockTab, hud.dockPage]);

  // Measure sliding active indicator in tab strip
  useLayoutEffect(() => {
    const updateIndicator = () => {
      const strip = tabStripRef.current;
      const activeBtn = tabBtnRefs.current[tab];
      if (!strip || !activeBtn) return;
      setTabIndicator({
        left: activeBtn.offsetLeft,
        width: activeBtn.offsetWidth,
      });
    };
    updateIndicator();

    const strip = tabStripRef.current;
    if (!strip || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateIndicator);
    ro.observe(strip);
    for (const btn of Object.values(tabBtnRefs.current)) {
      if (btn) ro.observe(btn);
    }
    return () => ro.disconnect();
  }, [tab, showHints]);

  // Track speed transitions for tactile pulse + floating indicator
  useEffect(() => {
    if (hud.gameSpeed !== prevSpeedRef.current) {
      prevSpeedRef.current = hud.gameSpeed;
      setSpeedAnimNonce((n) => n + 1);
      if (hud.gameSpeed > 0 && hud.phase === 'playing') {
        setShowSpeedBanner(true);
        const timer = window.setTimeout(() => setShowSpeedBanner(false), 950);
        return () => window.clearTimeout(timer);
      } else {
        setShowSpeedBanner(false);
      }
    }
  }, [hud.gameSpeed, hud.phase]);

  const lastSquadFb = hud.lastSquadFeedback;
  const lastSquadNonce = lastSquadFb?.nonce ?? -1;
  const activeSquadAnim: SquadFeedback | null =
    lastSquadFb && lastSquadFb.nonce !== expiredSquadNonce ? lastSquadFb : null;

  useEffect(() => {
    if (lastSquadNonce < 0) return;
    const timer = window.setTimeout(() => {
      setExpiredSquadNonce(lastSquadNonce);
    }, 560);
    return () => window.clearTimeout(timer);
  }, [lastSquadNonce]);

  const lastDockFb = hud.lastDockFeedback;
  const lastDockNonce = lastDockFb?.nonce ?? -1;
  const activeDockAnim =
    lastDockFb && lastDockFb.nonce !== expiredDockNonce ? lastDockFb : null;

  useEffect(() => {
    if (lastDockNonce < 0) return;
    const dur = lastDockFb?.isBatch ? 580 : 380;
    const timer = window.setTimeout(() => {
      setExpiredDockNonce(lastDockNonce);
    }, dur);
    return () => window.clearTimeout(timer);
  }, [lastDockNonce, lastDockFb?.isBatch]);

  const lastHqFb = hud.lastHqFeedback;
  const lastHqNonce = lastHqFb?.nonce ?? -1;
  const activeHqAnim =
    lastHqFb && lastHqFb.nonce !== expiredHqNonce ? lastHqFb : null;

  useEffect(() => {
    if (lastHqNonce < 0) return;
    const dur = lastHqFb?.kind === 'focus' ? 620 : 450;
    const timer = window.setTimeout(() => {
      setExpiredHqNonce(lastHqNonce);
    }, dur);
    return () => window.clearTimeout(timer);
  }, [lastHqNonce, lastHqFb?.kind]);

  useEffect(() => {
    const canvas = minimapRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;

    const getTerrainLayer = (mw: number, mh: number, sx: number, sy: number) => {
      const cache = minimapTerrainCacheRef.current;
      if (
        cache &&
        cache.mapRef === engine.map &&
        cache.seed === engine.map.seed &&
        cache.theme === hud.theme &&
        cache.w === mw &&
        cache.h === mh
      ) {
        return cache.canvas;
      }

      const off = cache?.canvas ?? document.createElement('canvas');
      off.width = mw;
      off.height = mh;
      const tctx = off.getContext('2d');
      if (tctx) {
        tctx.fillStyle = palette.ocean;
        tctx.fillRect(0, 0, mw, mh);

        const landList =
          engine.map.landPolygons && engine.map.landPolygons.length > 0
            ? engine.map.landPolygons
            : [engine.map.islandPolygon];
        for (const poly of landList) {
          tctx.beginPath();
          poly.forEach((pt, idx) => {
            if (idx === 0) tctx.moveTo(pt.x * sx, pt.y * sy);
            else tctx.lineTo(pt.x * sx, pt.y * sy);
          });
          tctx.closePath();
          tctx.fillStyle = palette.land;
          tctx.fill();
          tctx.strokeStyle = palette.coastStroke;
          tctx.lineWidth = 1;
          tctx.stroke();
        }

        for (const ford of engine.map.fordPolygons ?? []) {
          tctx.beginPath();
          ford.forEach((pt, idx) => {
            if (idx === 0) tctx.moveTo(pt.x * sx, pt.y * sy);
            else tctx.lineTo(pt.x * sx, pt.y * sy);
          });
          tctx.closePath();
          tctx.fillStyle = palette.isDark ? '#2E3440' : '#E7DFCE';
          tctx.fill();
        }

        for (const obs of engine.map.obstacles) {
          tctx.fillStyle =
            obs.type === 'boulder'
              ? '#111827'
              : obs.type === 'plateau'
                ? palette.plateauFill
                : obs.type === 'tree'
                  ? '#334155'
                  : '#94A3B8';
          tctx.beginPath();
          tctx.arc(obs.x * sx, obs.y * sy, Math.max(1.5, obs.radius * sx), 0, Math.PI * 2);
          tctx.fill();
        }
      }

      minimapTerrainCacheRef.current = {
        canvas: off,
        mapRef: engine.map,
        seed: engine.map.seed,
        theme: hud.theme,
        w: mw,
        h: mh,
      };
      return off;
    };

    const drawMinimap = () => {
      const mw = canvas.width;
      const mh = canvas.height;
      const sx = mw / engine.map.width;
      const sy = mh / engine.map.height;

      const terrain = getTerrainLayer(mw, mh, sx, sy);
      ctx.drawImage(terrain, 0, 0);

      for (const b of engine.buildings) {
        if (b.hp <= 0) continue;
        ctx.fillStyle = b.isRuin ? '#71717A' : engine.getFactionColor(b.faction);
        ctx.fillRect(b.x * sx - 1.5, b.y * sy - 1.5, 3, 3);
      }

      const isTeam = engine.isTeamBattle();
      const isNeutralObserver = engine.battleMode === 'observer';
      for (const u of engine.units) {
        if (u.hp <= 0 || u.boardedInId) continue;
        const ux = u.x * sx;
        const uy = u.y * sy;
        if (
          isTeam &&
          !isNeutralObserver &&
          u.faction !== 'player' &&
          !engine.isHostile('player', u.faction)
        ) {
          ctx.strokeStyle = '#10B981';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.arc(ux, uy, 3, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = engine.getFactionColor(u.faction);
        ctx.beginPath();
        ctx.arc(ux, uy, 2, 0, Math.PI * 2);
        ctx.fill();
      }

      for (const hq of engine.hqs) {
        if (hq.destroyed) continue;
        ctx.fillStyle = hq.color;
        ctx.fillRect(hq.x * sx - 3.5, hq.y * sy - 3.5, 7, 7);
        ctx.strokeStyle = isTeam
          ? isNeutralObserver
            ? TEAM_BADGE_COLORS[hq.team ?? 1]
            : !engine.isHostile('player', hq.faction)
              ? '#10B981'
              : '#EF4444'
          : '#FFFFFF';
        ctx.lineWidth = isTeam ? 1.4 : 0.8;
        ctx.strokeRect(hq.x * sx - 3.5, hq.y * sy - 3.5, 7, 7);
      }

      const vw = (engine.viewport.width / engine.camera.zoom) * sx;
      const vh = (engine.viewport.height / engine.camera.zoom) * sy;
      const vx = engine.camera.x * sx - vw / 2;
      const vy = engine.camera.y * sy - vh / 2;
      ctx.strokeStyle = palette.textPrimary;
      ctx.lineWidth = 1.25;
      ctx.strokeRect(vx, vy, vw, vh);

      rafId = requestAnimationFrame(drawMinimap);
    };

    rafId = requestAnimationFrame(drawMinimap);
    return () => cancelAnimationFrame(rafId);
  }, [engine, palette, hud.theme]);

  const panCameraFromMinimapPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const rx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ry = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    engine.jumpCameraTo(rx * engine.map.width, ry * engine.map.height);
  };

  const slotKeys = ['Z', 'X', 'C', 'V', 'B', 'N'] as const;
  const allCategoryUnits = tab === 'build' ? [] : UNIT_LIST.filter((u) => u.category === tab);
  const totalPages = tab === 'build' ? 1 : Math.max(1, Math.ceil(allCategoryUnits.length / 6));
  const safePage = Math.max(0, Math.min(totalPages - 1, hud.dockPage));
  if (totalPages > 1) {
    lastPagedRef.current = { page: safePage, total: totalPages };
  }
  const shownPagination = totalPages > 1 ? { page: safePage, total: totalPages } : lastPagedRef.current;
  const visibleUnits = allCategoryUnits.slice(safePage * 6, safePage * 6 + 6);
  const formationKeys: FormationType[] = ['line', 'column', 'wedge', 'dispersed', 'current'];
  const squadNums = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const selectedSquadSet = new Set<number>();
  if (hud.selectedUnitIds.length > 0) {
    const selSet = new Set(hud.selectedUnitIds);
    for (const u of engine.units) {
      if (u.squadId !== null && selSet.has(u.id)) {
        selectedSquadSet.add(u.squadId);
      }
    }
  }
  const botHqs = hud.hqs.filter((h) => h.faction !== 'player');
  const isObserverMode = hud.battleMode === 'observer' || hud.spectatingAfterDefeat;
  const isObserverTeamMode = hud.battleMode === 'observer' && hud.observerFormat === 'team';
  const isTeamMode = hud.battleMode === 'team' || isObserverTeamMode;
  const isTacticalSpeedPause = hud.phase === 'playing' && hud.gameSpeed <= 0;

  // Non-passive mouse wheel over the bottom unit dock turns pages on multi-page tabs without zooming the map
  useEffect(() => {
    const el = dockContainerRef.current;
    if (!el || isObserverMode) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (Math.abs(e.deltaY) < 2 && Math.abs(e.deltaX) < 2) return;
      const now = performance.now();
      if (now - wheelCooldownRef.current < 85) return;
      if (totalPages > 1) {
        wheelCooldownRef.current = now;
        const delta = (e.deltaY !== 0 ? e.deltaY : e.deltaX) > 0 ? 1 : -1;
        onStepPage(delta);
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [isObserverMode, totalPages, onStepPage]);

  const teamGroups: { team: TeamId; isAlly: boolean; members: HqHudInfo[] }[] = (() => {
    if (!isTeamMode) return [];
    const map = new Map<TeamId, HqHudInfo[]>();
    for (const h of hud.hqs) {
      const list = map.get(h.team) ?? [];
      list.push(h);
      map.set(h.team, list);
    }
    return Array.from(map.entries())
      .sort(([a], [b]) => {
        if (!isObserverTeamMode) {
          if (a === hud.playerTeam) return -1;
          if (b === hud.playerTeam) return 1;
        }
        return a - b;
      })
      .map(([team, members]) => ({
        team,
        isAlly: !isObserverTeamMode && team === hud.playerTeam,
        members,
      }));
  })();

  const formatTime = (sec: number) => {
    const s = Math.floor(sec);
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  const panelStyle = {
    backgroundColor: palette.panelBg,
    borderColor: palette.panelBorder,
    color: palette.textPrimary,
  };

  const subBtnStyle = {
    backgroundColor: palette.panelSubBg,
    color: palette.textPrimary,
  };

  const renderKeyCap = (
    label: string,
    variant: 'surface' | 'onDark' = 'surface',
    collapsible = false
  ) => {
    if (!showHints && !collapsible) return null;
    const style =
      variant === 'onDark'
        ? {
            backgroundColor: 'rgba(255, 255, 255, 0.14)',
            borderColor: 'rgba(255, 255, 255, 0.28)',
            color: '#F8FAFC',
          }
        : palette.isDark
          ? {
              backgroundColor: 'rgba(9, 13, 20, 0.58)',
              borderColor: 'rgba(148, 163, 184, 0.28)',
              color: '#CBD5E1',
            }
          : {
              backgroundColor: 'rgba(255, 255, 255, 0.82)',
              borderColor: 'rgba(20, 22, 26, 0.18)',
              color: '#334155',
            };
    return (
      <kbd
        data-testid={showHints ? 'hud-hotkey-badge' : undefined}
        aria-hidden={!showHints}
        style={style}
        className={`inline-flex items-center justify-center font-mono-tabular text-[8.5px] font-bold leading-none rounded-[4px] border shadow-[inset_0_-1px_0_rgba(0,0,0,0.16)] shrink-0 pointer-events-none transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] origin-center ${
          showHints
            ? 'opacity-100 scale-100 px-1 py-[2px] min-w-[15px] max-w-[24px]'
            : 'opacity-0 scale-75 px-0 py-0 min-w-0 max-w-0 border-0 overflow-hidden'
        }`}
      >
        {label}
      </kbd>
    );
  };

  const renderFormationBar = () => (
    <div
      className="pt-1.5 border-t flex flex-col gap-1.5"
      style={{ borderColor: palette.panelBorder }}
    >
      <div className="flex items-center justify-between text-[10.5px] font-semibold">
        <span>Построение отряда</span>
        <span className="font-mono-tabular" style={{ color: palette.textMuted }}>
          Интервал: {hud.formationSpacing}
        </span>
      </div>
      <div className="flex items-center gap-1">
        {formationKeys.map((f, idx) => {
          const active = hud.activeFormation === f;
          return (
            <button
              key={f}
              type="button"
              data-testid={`formation-btn-${f}`}
              onClick={(e) => {
                e.currentTarget.blur();
                onSetFormation(f);
              }}
              title={`${FORMATION_LABELS[f]} [F${idx + 1}] — повторное нажатие перестроит на месте`}
              style={
                active
                  ? {
                      backgroundColor: hud.playerColor,
                      color: '#FFFFFF',
                      boxShadow: `0 2px 8px -2px ${hud.playerColor}66`,
                    }
                  : { backgroundColor: palette.panelSubBg, color: palette.textPrimary }
              }
              className="flex-auto h-[26px] px-1 xl:px-1.5 rounded text-[9.5px] xl:text-[10.5px] font-semibold transition-all duration-150 active:scale-[0.96] cursor-pointer whitespace-nowrap flex items-center justify-center gap-0.5"
            >
              <span>{FORMATION_LABELS[f]}</span>
              {renderKeyCap(`F${idx + 1}`, active ? 'onDark' : 'surface', true)}
            </button>
          );
        })}
      </div>
      <input
        type="range"
        min={24}
        max={68}
        step={4}
        value={hud.formationSpacing}
        aria-label="Плотность построения"
        onChange={(e) => onSetSpacing(Number(e.target.value))}
        style={{ accentColor: hud.playerColor }}
        className="w-full h-1.5 cursor-pointer"
      />
    </div>
  );

  const goldCapPct =
    hud.maxGold > 0 ? Math.max(0, Math.min(100, (animatedGold / hud.maxGold) * 100)) : 0;
  const isGoldMax = hud.maxGold > 0 && hud.gold >= hud.maxGold;
  const isAnyPauseActive = hud.phase === 'paused' || isTacticalSpeedPause;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-2.5 sm:p-3">
      {/* Subtle Tactical Frame (always mounted for smooth enter/exit transitions) */}
      <div
        data-testid="hud-pause-frame"
        aria-hidden={!isAnyPauseActive}
        className={`pointer-events-none fixed inset-2 z-10 rounded-xl border transition-[opacity,transform] duration-[260ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
          isAnyPauseActive ? 'opacity-100 scale-100' : 'opacity-0 scale-[1.005]'
        }`}
        style={{
          borderColor: 'rgba(201, 150, 59, 0.38)',
          boxShadow: 'inset 0 0 28px rgba(201, 150, 59, 0.09)',
        }}
      >
        <div
          className={`absolute top-1.5 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded bg-[#14161A]/88 text-[#F6D68F] border border-[#C9963B]/48 font-mono-tabular text-[10px] font-bold tracking-wider shadow-sm transition-[opacity,transform] duration-[240ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
            isTacticalSpeedPause ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2'
          }`}
        >
          ТАКТИЧЕСКАЯ ПАУЗА · SPACE
        </div>
      </div>

      {/* Transient Speed Change Cue (Tab / Speed toggle) */}
      {showSpeedBanner && speedAnimNonce > 0 && hud.gameSpeed > 0 && hud.phase === 'playing' && (
        <div
          key={`spd-banner-${speedAnimNonce}`}
          data-testid="hud-speed-banner"
          className="hud-speed-banner pointer-events-none fixed top-[98px] left-1/2 z-20 px-3 py-1 rounded-md bg-[#14161A]/88 text-[#F8FAFC] border border-[#C9963B]/45 font-mono-tabular text-[11px] font-bold tracking-wider shadow-md backdrop-blur-sm"
        >
          СКОРОСТЬ · {hud.gameSpeed}x
        </div>
      )}

      {/* === TOP PERIMETER CLUSTER (Centered middle track on desktop; shrinks cleanly on 4:3) === */}
      <div className="grid grid-cols-[minmax(min-content,1fr)_minmax(0,auto)_minmax(min-content,1fr)] items-start gap-2">
        {/* Economy & Gold (or Observer Spectator Badge) */}
        {isObserverMode ? (
          <div
            data-testid="observer-top-badge"
            style={panelStyle}
            className="hud-enter-top-1 pointer-events-auto justify-self-start flex items-center gap-2.5 border rounded-lg px-3 py-2 shadow-sm shrink-0"
          >
            <div
              className="w-8 h-8 rounded-md flex items-center justify-center shrink-0"
              style={{
                backgroundColor: palette.panelSubBg,
                color: palette.textPrimary,
              }}
            >
              <Eye className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold leading-none whitespace-nowrap">
                <span>
                  {hud.spectatingAfterDefeat
                    ? 'Досмотр сражения'
                    : isObserverTeamMode
                      ? 'Наблюдение · Команды'
                      : 'Режим наблюдения'}
                </span>
                {hud.economySpeed !== 1 && (
                  <span className="font-mono-tabular font-bold" style={{ color: '#D97706' }}>
                    · {hud.economySpeed}x
                  </span>
                )}
              </div>
              <div
                className="text-[11px] font-mono-tabular mt-1 leading-none whitespace-nowrap"
                style={{ color: palette.textMuted }}
              >
                {botHqs.filter((b) => !b.destroyed).length}/{botHqs.length} штабов ·{' '}
                {botHqs.reduce((sum, b) => sum + b.aliveUnits, 0)} ед.
              </div>
            </div>
          </div>
        ) : (
          <div
            style={panelStyle}
            className="hud-enter-top-1 pointer-events-auto justify-self-start flex items-center gap-2.5 border rounded-lg px-3 py-2 shadow-sm shrink-0"
          >
            <div className="min-w-[106px]">
              <div
                className="flex items-center gap-1 text-[10.5px] font-semibold leading-none whitespace-nowrap"
                style={{ color: palette.textMuted }}
              >
                <span>Золото</span>
                <span className="font-mono-tabular">· Ур.{hud.econLevel + 1}/6</span>
                {hud.economySpeed !== 1 && (
                  <span className="font-mono-tabular font-bold" style={{ color: '#D97706' }}>
                    · {hud.economySpeed}x
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-1 mt-1">
                <span
                  key={spendPulseNonce}
                  data-testid="hud-gold-value"
                  className={`font-mono-tabular text-lg sm:text-xl font-bold leading-none ${
                    spendPulseNonce > 0 ? 'hud-gold-spend' : ''
                  }`}
                >
                  {animatedGold}
                </span>
                <span
                  className="font-mono-tabular text-[11px] transition-colors duration-300"
                  style={{ color: isGoldMax ? '#D97706' : palette.textMuted }}
                >
                  /{hud.maxGold}
                </span>
                <span className="font-mono-tabular text-[11px] font-bold text-[#D97706] ml-0.5 whitespace-nowrap">
                  +{hud.incomePerSec} з/с
                </span>
              </div>
              {/* Gold cap fill bar (shimmer & soft golden aura when capped at maxGold) */}
              <div
                data-testid="hud-gold-bar"
                data-maxed={isGoldMax ? 'true' : 'false'}
                className="relative h-1.5 w-full rounded-full overflow-hidden mt-1.5 transition-shadow duration-300"
                style={{
                  backgroundColor: palette.panelSubBg,
                  boxShadow: isGoldMax ? '0 0 11px rgba(251, 191, 36, 0.55)' : undefined,
                }}
              >
                <div
                  className="relative h-full rounded-full overflow-hidden transition-all duration-300 ease-out"
                  style={{
                    width: `${goldCapPct}%`,
                    background: isGoldMax
                      ? 'linear-gradient(90deg, #D97706, #FBBF24, #F59E0B)'
                      : goldCapPct >= 90
                        ? 'linear-gradient(90deg, #D97706, #FBBF24)'
                        : 'linear-gradient(90deg, #B45309, #D97706)',
                  }}
                >
                  {isGoldMax && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-[#FEF3C7]/90 to-transparent hud-gold-max-sheen"
                    />
                  )}
                </div>
              </div>
            </div>

            {(() => {
              const nextTier = ECONOMY_TIERS[hud.econLevel + 1];
              const nextIncome = nextTier
                ? Math.round(nextTier.income * hud.economySpeed * 100) / 100
                : hud.incomePerSec;
              const upgradeReady =
                !hud.playerHqDestroyed &&
                hud.nextUpgradeCost !== null &&
                hud.gold >= hud.nextUpgradeCost;
              return (
                <button
                  type="button"
                  data-testid="hud-upgrade-hq-btn"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onUpgradeEcon();
                  }}
                  disabled={
                    hud.playerHqDestroyed ||
                    hud.nextUpgradeCost === null ||
                    hud.gold < hud.nextUpgradeCost
                  }
                  title={
                    hud.playerHqDestroyed
                      ? 'Штаб разрушен'
                      : hud.nextUpgradeCost === null
                        ? 'Максимальный 6 уровень штаба'
                        : `Улучшить до ур. ${hud.econLevel + 2}: +${nextIncome} з/с, лимит ${nextTier?.maxGold ?? hud.maxGold} з`
                  }
                  style={
                    upgradeReady
                      ? {
                          backgroundColor: hud.playerColor,
                          color: '#FFFFFF',
                          boxShadow: `0 3px 12px -3px ${hud.playerColor}99`,
                        }
                      : { backgroundColor: palette.panelSubBg, color: palette.textMuted }
                  }
                  className={`relative overflow-hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-[11px] font-semibold transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed ${
                    upgradeReady ? 'hover:-translate-y-[1px] active:scale-[0.98]' : ''
                  }`}
                >
                  {upgradeReady && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent hud-upgrade-sheen"
                    />
                  )}
                  <ArrowUpCircle className="w-3.5 h-3.5 relative z-10 shrink-0" />
                  {hud.playerHqDestroyed ? (
                    <span className="relative z-10">Штаб пал</span>
                  ) : hud.nextUpgradeCost === null ? (
                    <span className="relative z-10">Макс. {hud.incomePerSec} з/с</span>
                  ) : (
                    <span className="relative z-10">
                      <span className="hidden xl:inline">
                        Ур.{hud.econLevel + 2} (+{nextIncome} з/с · {nextTier?.maxGold}) ·{' '}
                        {hud.nextUpgradeCost} з
                      </span>
                      <span className="xl:hidden">
                        Ур.{hud.econLevel + 2} · {hud.nextUpgradeCost} з
                      </span>
                    </span>
                  )}
                </button>
              );
            })()}
          </div>
        )}

        {/* Center: HQ Status & Multi-Bot FFA / Team Cluster (compacts strictly inside center track!) */}
        <div
          data-testid="hud-hq-cluster"
          style={panelStyle}
          className="hud-enter-top-2 pointer-events-auto min-w-0 justify-self-center max-w-full max-h-[114px] flex items-center gap-2 sm:gap-2.5 border rounded-lg px-2.5 py-2 shadow-sm overflow-hidden"
        >
          {isTeamMode ? (
            <>
              <div
                className="text-center pr-2 border-r shrink-0"
                style={{ borderColor: palette.panelBorder }}
              >
                <div className="font-mono-tabular text-xs sm:text-sm font-bold leading-tight">
                  {formatTime(hud.stats.elapsedSec)}
                </div>
                <div
                  className="text-[9.5px] font-semibold whitespace-nowrap"
                  style={{ color: isObserverTeamMode ? '#C9963B' : '#10B981' }}
                >
                  Команды ({teamGroups.length})
                </div>
                <div className="text-[9px] whitespace-nowrap hidden xl:block" style={{ color: palette.textMuted }}>
                  {hud.useCustomBots
                    ? `${hud.botCount} ИИ · Индив.`
                    : `${hud.botCount} ИИ · ${DIFFICULTY_LABELS[hud.difficulty]}`}
                </div>
              </div>

              <div className="flex items-start gap-1.5 min-w-0 overflow-x-auto hud-scroll-y">
                {teamGroups.map((grp) => {
                  const teamAccent = isObserverTeamMode
                    ? TEAM_BADGE_COLORS[grp.team]
                    : grp.isAlly
                      ? '#10B981'
                      : '#EF4444';
                  const memberGridCols =
                    grp.members.length >= 5 && teamGroups.length <= 2
                      ? 'grid-cols-2 xl:grid-cols-3'
                      : grp.members.length >= 3
                        ? 'grid-cols-2'
                        : 'grid-cols-1';
                  const memberWidthClass =
                    hud.hqs.length >= 8 ? 'w-[58px] xl:w-[68px]' : 'w-[66px] xl:w-[82px]';
                  return (
                    <div
                      key={grp.team}
                      className="rounded-md px-1.5 py-1 border flex flex-col gap-1 shrink-0"
                      style={{
                        backgroundColor: palette.panelSubBg,
                        borderColor: isObserverTeamMode
                          ? `${teamAccent}66`
                          : grp.isAlly
                            ? 'rgba(16, 185, 129, 0.45)'
                            : 'rgba(239, 68, 68, 0.35)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-1.5 text-[9.5px] font-bold leading-none">
                        <span style={{ color: teamAccent }}>
                          {isObserverTeamMode
                            ? `Команда ${grp.team}`
                            : `К${grp.team} · ${grp.isAlly ? 'Союз' : 'Враг'}`}
                        </span>
                        <span className="font-mono-tabular text-[9px]" style={{ color: palette.textMuted }}>
                          {grp.members.filter((m) => !m.destroyed || m.aliveUnits > 0).length}/
                          {grp.members.length}
                        </span>
                      </div>
                      <div
                        className={`grid gap-x-1.5 gap-y-1 max-h-[72px] overflow-y-auto hud-scroll-y pr-0.5 ${memberGridCols}`}
                      >
                        {grp.members.map((m) => {
                          const eliminated = m.destroyed && m.aliveUnits === 0;
                          const label = m.faction === 'player' ? 'Вы' : m.name;
                          const statusText = !m.destroyed
                            ? String(m.hp)
                            : m.aliveUnits > 0
                              ? `${m.aliveUnits}`
                              : 'ПАЛ';
                          const underAttack = Boolean(hqAttackUntil[m.id]);
                          const content = (
                            <>
                              <div
                                className="flex justify-between gap-1 text-[9.5px] font-bold leading-tight"
                                style={{ color: m.color }}
                              >
                                <span className="truncate">{label}</span>
                                <span
                                  className="font-mono-tabular shrink-0"
                                  style={{
                                    color: m.destroyed && m.aliveUnits > 0 ? '#D97706' : m.color,
                                  }}
                                >
                                  {statusText}
                                </span>
                              </div>
                              <DualHpBar
                                hp={m.hp}
                                maxHp={m.maxHp}
                                color={m.color}
                                trackColor={palette.panelBg}
                                heightClass="h-1 mt-0.5"
                              />
                            </>
                          );
                          if (isObserverMode) {
                            return (
                              <button
                                key={m.id}
                                type="button"
                                onClick={(e) => {
                                  e.currentTarget.blur();
                                  onFocusHq?.(m.faction);
                                }}
                                title={`Навести камеру на ${m.name}`}
                                className={`${memberWidthClass} text-left cursor-pointer hover:opacity-85 rounded px-0.5 transition-opacity duration-500 ${
                                  eliminated ? 'opacity-40 grayscale-[45%]' : ''
                                } ${underAttack ? 'hud-hq-attack' : ''}`}
                              >
                                {content}
                              </button>
                            );
                          }
                          return (
                            <div
                              key={m.id}
                              className={`${memberWidthClass} rounded px-0.5 transition-opacity duration-500 ${
                                eliminated ? 'opacity-40 grayscale-[45%]' : ''
                              } ${underAttack ? 'hud-hq-attack' : ''}`}
                            >
                              {content}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : isObserverMode ? (
            <>
              <div
                className="text-center pr-2 border-r shrink-0"
                style={{ borderColor: palette.panelBorder }}
              >
                <div className="font-mono-tabular text-xs sm:text-sm font-bold">
                  {formatTime(hud.stats.elapsedSec)}
                </div>
                <div className="text-[9.5px] whitespace-nowrap" style={{ color: palette.textMuted }}>
                  {hud.useCustomBots
                    ? `${hud.botCount} ИИ · Индив.`
                    : `${hud.botCount} ИИ · ${DIFFICULTY_LABELS[hud.difficulty]}`}
                </div>
              </div>

              <div
                className={`grid gap-x-2 gap-y-1 min-w-0 max-h-[78px] overflow-y-auto hud-scroll-y pr-0.5 ${
                  botHqs.length <= 2
                    ? 'grid-cols-2'
                    : botHqs.length <= 4
                      ? 'grid-cols-2'
                      : botHqs.length <= 6
                        ? 'grid-cols-3'
                        : 'grid-cols-3 xl:grid-cols-4'
                }`}
              >
                {botHqs.map((bhq) => {
                  const underAttack = Boolean(hqAttackUntil[bhq.id]);
                  return (
                    <button
                      key={bhq.id}
                      type="button"
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onFocusHq?.(bhq.faction);
                      }}
                      title={`Навести камеру на ${bhq.name}`}
                      className={`text-left cursor-pointer hover:opacity-85 transition-opacity duration-500 rounded px-0.5 ${
                        botHqs.length >= 7
                          ? 'w-[62px] xl:w-[74px]'
                          : botHqs.length >= 5
                            ? 'w-16 xl:w-22'
                            : 'w-20 xl:w-24'
                      } ${bhq.destroyed ? 'opacity-40 grayscale-[45%]' : ''} ${
                        underAttack ? 'hud-hq-attack' : ''
                      }`}
                    >
                      <div
                        className="flex justify-between text-[9.5px] font-bold"
                        style={{ color: bhq.color }}
                      >
                        <span className="truncate">{bhq.name}</span>
                        <span className="font-mono-tabular">
                          {bhq.destroyed ? 'ПАЛ' : bhq.hp}
                        </span>
                      </div>
                      <DualHpBar
                        hp={bhq.hp}
                        maxHp={bhq.maxHp}
                        color={bhq.color}
                        trackColor={palette.panelSubBg}
                        heightClass="h-1.5 mt-0.5"
                      />
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              <div
                className={`w-20 xl:w-26 shrink-0 rounded px-0.5 transition-opacity duration-500 ${
                  hud.playerHqDestroyed ? 'opacity-50' : ''
                } ${hqAttackUntil['hq_player'] ? 'hud-hq-attack' : ''}`}
              >
                <div
                  className="flex justify-between text-[10.5px] font-bold"
                  style={{ color: hud.playerColor }}
                >
                  <span className="truncate">Ваш штаб</span>
                  <span className="font-mono-tabular">{hud.playerHqHp}</span>
                </div>
                <DualHpBar
                  hp={hud.playerHqHp}
                  maxHp={hud.playerHqMaxHp}
                  color={hud.playerColor}
                  trackColor={palette.panelSubBg}
                  heightClass="h-2 mt-1"
                />
              </div>

              <div
                className="text-center px-2 border-x shrink-0"
                style={{ borderColor: palette.panelBorder }}
              >
                <div className="font-mono-tabular text-xs sm:text-sm font-bold">
                  {formatTime(hud.stats.elapsedSec)}
                </div>
                <div className="text-[9.5px] whitespace-nowrap" style={{ color: palette.textMuted }}>
                  {hud.useCustomBots
                    ? `${hud.botCount} ИИ · Индив.`
                    : `${hud.botCount} ИИ · ${DIFFICULTY_LABELS[hud.difficulty]}`}
                </div>
              </div>

              <div
                className={`grid gap-x-2 gap-y-1 min-w-0 max-h-[78px] overflow-y-auto hud-scroll-y pr-0.5 ${
                  botHqs.length <= 1
                    ? 'grid-cols-1'
                    : botHqs.length <= 4
                      ? 'grid-cols-2'
                      : botHqs.length <= 6
                        ? 'grid-cols-3'
                        : 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4'
                }`}
              >
                {botHqs.map((bhq) => {
                  const underAttack = Boolean(hqAttackUntil[bhq.id]);
                  return (
                    <div
                      key={bhq.id}
                      className={`rounded px-0.5 transition-opacity duration-500 ${
                        botHqs.length >= 7
                          ? 'w-[60px] xl:w-[72px]'
                          : botHqs.length >= 5
                            ? 'w-16 xl:w-20'
                            : 'w-18 xl:w-24'
                      } ${bhq.destroyed ? 'opacity-40 grayscale-[45%]' : ''} ${
                        underAttack ? 'hud-hq-attack' : ''
                      }`}
                    >
                      <div
                        className="flex justify-between text-[9.5px] font-bold"
                        style={{ color: bhq.color }}
                      >
                        <span className="truncate">{bhq.name}</span>
                        <span className="font-mono-tabular">
                          {bhq.destroyed ? 'ПАЛ' : bhq.hp}
                        </span>
                      </div>
                      <DualHpBar
                        hp={bhq.hp}
                        maxHp={bhq.maxHp}
                        color={bhq.color}
                        trackColor={palette.panelSubBg}
                        heightClass="h-1.5 mt-0.5"
                      />
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Right: Utility Buttons + Minimap + Notification Ladder strictly locked top-right */}
        <div
          data-testid="hud-top-right"
          className="hud-enter-top-3 relative shrink-0 justify-self-end flex items-start gap-1.5 sm:gap-2"
        >
          <div
            style={panelStyle}
            className="pointer-events-auto flex items-center gap-1 border rounded-lg p-1 sm:p-1.5 shadow-sm"
          >
            <button
              key={activeHqAnim ? `hq-btn-${activeHqAnim.nonce}` : 'hq-btn-idle'}
              type="button"
              data-testid="hud-hq-action-btn"
              data-hq-anim={activeHqAnim?.kind ?? ''}
              onClick={(e) => {
                e.currentTarget.blur();
                onCenterHq();
              }}
              aria-label={isObserverMode ? 'Обзор карты' : 'Штаб / Центр на штабе'}
              title={
                isObserverMode
                  ? 'Обзор всего острова'
                  : 'Штаб [G] — 1× выбрать, 2× перенести камеру к штабу'
              }
              style={
                !isObserverMode && (hud.selectedHqFaction === 'player' || activeHqAnim)
                  ? {
                      backgroundColor:
                        activeHqAnim?.kind === 'focus'
                          ? 'rgba(245, 158, 11, 0.24)'
                          : 'rgba(201, 150, 59, 0.16)',
                      color: '#D97706',
                      border: '1px solid rgba(201, 150, 59, 0.58)',
                    }
                  : subBtnStyle
              }
              className={`relative w-7 h-7 sm:w-8 sm:h-8 rounded-md hover:brightness-95 active:scale-95 transition-all flex items-center justify-center cursor-pointer overflow-visible ${
                activeHqAnim?.kind === 'focus'
                  ? 'hud-hq-btn-focus'
                  : activeHqAnim?.kind === 'select'
                    ? 'hud-hq-btn-select'
                    : ''
              }`}
            >
              {activeHqAnim?.kind === 'focus' && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-md border-2 border-[#FBBF24] hud-hq-focus-ring"
                />
              )}
              <Crosshair
                className={`w-3.5 h-3.5 sm:w-4 sm:h-4 transition-transform duration-200 ${
                  activeHqAnim?.kind === 'focus' ? 'scale-110' : ''
                }`}
              />
            </button>
            <button
              type="button"
              data-testid="hud-speed-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleSpeed();
              }}
              aria-label="Скорость игры"
              title="Скорость симуляции [Tab] · Пауза [Space]"
              style={
                hud.gameSpeed <= 0
                  ? {
                      backgroundColor: 'rgba(217, 119, 6, 0.2)',
                      color: '#D97706',
                      border: '1px solid rgba(217, 119, 6, 0.6)',
                    }
                  : hud.gameSpeed !== 1
                    ? {
                        backgroundColor: 'rgba(201, 150, 59, 0.14)',
                        color: palette.textPrimary,
                        border: '1px solid rgba(201, 150, 59, 0.42)',
                      }
                    : subBtnStyle
              }
              className="h-7 sm:h-8 px-1.5 sm:px-2 rounded-md hover:brightness-95 active:scale-95 transition-all duration-200 flex items-center gap-1 font-mono-tabular text-[11px] sm:text-xs font-bold cursor-pointer overflow-hidden"
            >
              <span
                key={`spd-${speedAnimNonce}-${hud.gameSpeed}`}
                className={`inline-flex items-center gap-1 ${
                  speedAnimNonce > 0 ? 'hud-speed-pop' : ''
                }`}
              >
                {hud.gameSpeed <= 0 ? (
                  <Pause className="w-3.5 h-3.5" />
                ) : (
                  <FastForward className="w-3.5 h-3.5" />
                )}
                <span>{hud.gameSpeed <= 0 ? '0x' : `${hud.gameSpeed}x`}</span>
              </span>
            </button>
            {!isObserverMode && (
              <button
                type="button"
                data-testid="hud-hotkeys-toggle"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleHotkeyHints();
                }}
                aria-label={showHints ? 'Скрыть подсказки клавиш' : 'Показать подсказки клавиш'}
                aria-pressed={showHints}
                title={
                  showHints
                    ? 'Подсказки горячих клавиш: ВКЛ (нажмите, чтобы скрыть)'
                    : 'Подсказки горячих клавиш: ВЫКЛ (нажмите, чтобы показать)'
                }
                style={
                  showHints
                    ? {
                        backgroundColor: 'rgba(201, 150, 59, 0.16)',
                        color: '#C9963B',
                        border: '1px solid rgba(201, 150, 59, 0.48)',
                      }
                    : { ...subBtnStyle, opacity: 0.72 }
                }
                className="w-7 h-7 sm:w-8 sm:h-8 rounded-md hover:brightness-95 active:scale-95 flex items-center justify-center cursor-pointer transition-all"
              >
                <Keyboard className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              aria-label={hud.muted ? 'Включить звук' : 'Выключить звук'}
              title="Звук [M]"
              style={subBtnStyle}
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-md hover:brightness-95 active:scale-95 transition-all flex items-center justify-center cursor-pointer"
            >
              {hud.muted || hud.volume === 0 ? (
                <VolumeX className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenSettings();
              }}
              aria-label="Настройки"
              title="Настройки звука и темы"
              style={subBtnStyle}
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-md hover:brightness-95 active:scale-95 transition-all flex items-center justify-center cursor-pointer"
            >
              <Settings className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
            <button
              type="button"
              data-testid="hud-pause-btn"
              onClick={(e) => {
                e.currentTarget.blur();
                onTogglePause();
              }}
              aria-label={hud.phase === 'paused' ? 'Продолжить' : 'Пауза'}
              title="Пауза [P / Esc]"
              style={
                hud.phase === 'paused'
                  ? {
                      backgroundColor: hud.playerColor,
                      color: '#FFFFFF',
                      boxShadow: `0 0 12px -2px ${hud.playerColor}`,
                    }
                  : undefined
              }
              className={`w-7 h-7 sm:w-8 sm:h-8 rounded-md active:scale-95 transition-all duration-200 flex items-center justify-center cursor-pointer ${
                hud.phase === 'paused' ? '' : 'bg-[#14161A] hover:bg-[#2A2E38] text-white'
              }`}
            >
              {hud.phase === 'paused' ? (
                <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current transition-transform duration-200 scale-100" />
              ) : (
                <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4 transition-transform duration-200 scale-100" />
              )}
            </button>
            {isObserverMode && onExitToMenu && (
              <button
                type="button"
                data-testid="observer-exit-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onExitToMenu();
                }}
                aria-label="Выйти в меню"
                title="Выйти в главное меню"
                style={subBtnStyle}
                className="h-7 sm:h-8 px-2 rounded-md hover:brightness-95 active:scale-95 transition-all flex items-center gap-1 text-[11px] font-semibold cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Выход</span>
              </button>
            )}
          </div>

          <div
            data-testid="hud-minimap-box"
            style={panelStyle}
            className="pointer-events-auto border rounded-lg p-1 shadow-sm hidden md:block shrink-0"
          >
            <canvas
              ref={minimapRef}
              data-testid="hud-minimap-canvas"
              width={168}
              height={112}
              onPointerDown={(e) => {
                minimapDragActiveRef.current = true;
                e.currentTarget.setPointerCapture?.(e.pointerId);
                panCameraFromMinimapPointer(e);
              }}
              onPointerMove={(e) => {
                if (!minimapDragActiveRef.current) return;
                panCameraFromMinimapPointer(e);
              }}
              onPointerUp={(e) => {
                minimapDragActiveRef.current = false;
                if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              }}
              onPointerCancel={() => {
                minimapDragActiveRef.current = false;
              }}
              className="rounded cursor-crosshair block w-[136px] h-[90px] xl:w-[168px] xl:h-[112px] touch-none"
            />
            {isTeamMode && (
              <div
                className="flex items-center justify-between gap-1.5 px-1 pt-1 text-[9px] font-semibold"
                style={{ color: palette.textMuted }}
              >
                {isObserverTeamMode ? (
                  <div className="flex items-center gap-2 flex-wrap">
                    {teamGroups.map((grp) => (
                      <span key={grp.team} className="inline-flex items-center gap-1">
                        <span
                          className="w-1.5 h-1.5 rounded-full"
                          style={{ backgroundColor: TEAM_BADGE_COLORS[grp.team] }}
                        />
                        <span>К{grp.team}</span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                      <span>К{hud.playerTeam} Союз</span>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#EF4444]" />
                      <span>Враги</span>
                    </span>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Notification Ladder anchored directly UNDER Minimap (click-through!) */}
          <div
            data-testid="hud-notice-ladder"
            aria-live="polite"
            className="pointer-events-none absolute top-full right-0 mt-2 w-[260px] sm:w-[292px] flex flex-col items-end z-20"
          >
            {ladderNotices.map((n) => {
              const isCritical = n.tone === 'critical';
              const isMilestone = n.tone === 'milestone';
              const isWarning = n.tone === 'warning';
              const toneStyle = isCritical
                ? {
                    backgroundColor: palette.isDark
                      ? 'rgba(38, 14, 18, 0.94)'
                      : 'rgba(127, 29, 29, 0.95)',
                    borderColor: 'rgba(248, 113, 113, 0.65)',
                    color: '#FEF2F2',
                    boxShadow: '0 6px 20px -4px rgba(220, 38, 38, 0.45)',
                  }
                : isMilestone
                  ? {
                      backgroundColor: palette.isDark
                        ? 'rgba(24, 22, 16, 0.94)'
                        : 'rgba(20, 22, 26, 0.93)',
                      borderColor: 'rgba(229, 180, 84, 0.68)',
                      color: '#FEF3C7',
                      boxShadow: '0 6px 18px -4px rgba(201, 150, 59, 0.35)',
                    }
                  : isWarning
                    ? {
                        backgroundColor: palette.isDark
                          ? 'rgba(28, 20, 12, 0.92)'
                          : 'rgba(20, 22, 26, 0.92)',
                        borderColor: 'rgba(245, 158, 11, 0.5)',
                        color: '#FDE68A',
                      }
                    : {
                        backgroundColor: palette.isDark
                          ? 'rgba(16, 22, 34, 0.9)'
                          : 'rgba(20, 22, 26, 0.88)',
                        borderColor: 'rgba(148, 163, 184, 0.25)',
                        color: '#F5F4EF',
                      };
              return (
                <div
                  key={n.id}
                  data-testid="hud-notice-item"
                  data-tone={n.tone}
                  data-leaving={n.leaving ? 'true' : 'false'}
                  className={`pointer-events-none grid w-full justify-items-end transition-[grid-template-rows,opacity,transform,margin] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                    n.leaving
                      ? 'grid-rows-[0fr] opacity-0 -translate-y-2 mb-0'
                      : 'grid-rows-[1fr] opacity-100 translate-y-0 mb-1.5'
                  }`}
                >
                  <div className="overflow-hidden min-h-0 max-w-full">
                    <div
                      style={toneStyle}
                      className="hud-notice-in pointer-events-none px-3 py-1.5 rounded-lg border text-[11.5px] font-semibold shadow-md backdrop-blur-sm text-right leading-snug"
                    >
                      {n.text}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* === BOTTOM UNIFIED COMMAND DOCK & SMART INSPECTOR === */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-end justify-between gap-2.5">
        {isObserverMode ? (
          <div
            data-testid="observer-hud-dock"
            style={panelStyle}
            className="hud-enter-bottom-1 pointer-events-auto flex-1 min-w-0 border rounded-xl p-2.5 shadow-md flex flex-col gap-2 max-w-[780px]"
          >
            <div
              className="flex items-center justify-between gap-2 pb-1.5 border-b"
              style={{ borderColor: palette.panelBorder }}
            >
              <div className="flex items-center gap-2 text-xs font-bold">
                <Eye className="w-3.5 h-3.5 text-[#C9963B]" />
                <span>Камера наблюдения</span>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onCenterHq();
                }}
                style={subBtnStyle}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold hover:opacity-85 cursor-pointer whitespace-nowrap"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>Обзор острова</span>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 max-h-[108px] overflow-y-auto hud-scroll-y pr-0.5">
              {botHqs.map((bhq) => {
                const isSelectedHq = hud.selectedHqFaction === bhq.faction;
                return (
                  <button
                    key={bhq.id}
                    type="button"
                    data-testid={`observer-focus-${bhq.faction}`}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onFocusHq?.(bhq.faction);
                    }}
                    style={{
                      backgroundColor: isSelectedHq ? palette.panelBg : palette.panelSubBg,
                      borderColor: isSelectedHq ? bhq.color : palette.panelBorder,
                      color: palette.textPrimary,
                    }}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-all hover:opacity-90 ${
                      bhq.destroyed ? 'opacity-45' : ''
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-sm shrink-0"
                      style={{ backgroundColor: bhq.color }}
                    />
                    <span className="whitespace-nowrap">{bhq.name}</span>
                    {isObserverTeamMode && (
                      <span
                        className="font-mono-tabular text-[10px] font-bold"
                        style={{ color: TEAM_BADGE_COLORS[bhq.team] }}
                      >
                        К{bhq.team}
                      </span>
                    )}
                    <span
                      className="font-mono-tabular text-[11px]"
                      style={{ color: palette.textMuted }}
                    >
                      {bhq.destroyed ? 'ПАЛ' : `${bhq.aliveUnits} ед.`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          /* Left: Production & Construction Dock + Squads 1-9 */
          <div
            ref={dockContainerRef}
            data-testid="hud-command-dock"
            style={panelStyle}
            className="hud-enter-bottom-1 pointer-events-auto flex-1 min-w-0 border rounded-xl p-2 sm:p-2.5 shadow-md flex flex-col gap-2 max-w-[960px]"
          >
            {/* Row 1: Category Tabs + Pagination + Squads 1-9 (never wraps Squads underneath!) */}
            <div
              data-testid="dock-header-row"
              className="flex items-center justify-between gap-1.5 pb-1.5 border-b flex-nowrap min-w-0"
              style={{ borderColor: palette.panelBorder }}
            >
              <div className="flex items-center gap-1.5 min-w-0 shrink-0">
                <div
                  ref={tabStripRef}
                  className="relative flex items-center gap-0.5 p-0.5 rounded-lg shrink-0"
                  style={{ backgroundColor: palette.panelSubBg }}
                >
                  {/* Sliding Active Indicator */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0.5 bottom-0.5 left-0 rounded-md transition-all duration-[250ms] ease-[cubic-bezier(0.16,1,0.3,1)] shadow-sm"
                    style={{
                      transform: `translate3d(${tabIndicator.left}px, 0, 0)`,
                      width: `${tabIndicator.width}px`,
                      backgroundColor: tab === 'build' ? hud.playerColor : '#14161A',
                    }}
                  />
                  <button
                    ref={(el) => {
                      tabBtnRefs.current.infantry = el;
                    }}
                    type="button"
                    data-testid="dock-tab-infantry"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectTab('infantry');
                    }}
                    title="Пехота [Q]"
                    style={{ color: tab === 'infantry' ? '#FFFFFF' : palette.textMuted }}
                    className="relative z-10 inline-flex items-center gap-0.5 xl:gap-1 px-1 xl:px-2 py-1 rounded-md text-[10.5px] xl:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Users className="w-3.5 h-3.5 shrink-0 hidden xl:inline-block" />
                    <span>
                      Пехота<span className="hidden 2xl:inline"> (6)</span>
                    </span>
                    {renderKeyCap('Q', tab === 'infantry' ? 'onDark' : 'surface', true)}
                  </button>
                  <button
                    ref={(el) => {
                      tabBtnRefs.current.vehicle = el;
                    }}
                    type="button"
                    data-testid="dock-tab-vehicle"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectTab('vehicle');
                    }}
                    title="Техника [E] — повторное нажатие перелистывает страницу"
                    style={{ color: tab === 'vehicle' ? '#FFFFFF' : palette.textMuted }}
                    className="relative z-10 inline-flex items-center gap-0.5 xl:gap-1 px-1 xl:px-2 py-1 rounded-md text-[10.5px] xl:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Truck className="w-3.5 h-3.5 shrink-0 hidden xl:inline-block" />
                    <span>
                      Техника<span className="hidden 2xl:inline"> (8)</span>
                    </span>
                    {renderKeyCap('E', tab === 'vehicle' ? 'onDark' : 'surface', true)}
                  </button>
                  <button
                    ref={(el) => {
                      tabBtnRefs.current.air = el;
                    }}
                    type="button"
                    data-testid="dock-tab-air"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectTab('air');
                    }}
                    title="ВВС [R] — повторное нажатие перелистывает страницу"
                    style={{ color: tab === 'air' ? '#FFFFFF' : palette.textMuted }}
                    className="relative z-10 inline-flex items-center gap-0.5 xl:gap-1 px-1 xl:px-2 py-1 rounded-md text-[10.5px] xl:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Plane className="w-3.5 h-3.5 shrink-0 hidden xl:inline-block" />
                    <span>
                      ВВС<span className="hidden 2xl:inline"> (8)</span>
                    </span>
                    {renderKeyCap('R', tab === 'air' ? 'onDark' : 'surface', true)}
                  </button>
                  <button
                    ref={(el) => {
                      tabBtnRefs.current.build = el;
                    }}
                    type="button"
                    data-testid="dock-tab-build"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSelectTab('build');
                    }}
                    title="Стройка [F]"
                    style={{ color: tab === 'build' ? '#FFFFFF' : palette.textMuted }}
                    className="relative z-10 inline-flex items-center gap-0.5 xl:gap-1 px-1 xl:px-2 py-1 rounded-md text-[10.5px] xl:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Hammer className="w-3.5 h-3.5 shrink-0 hidden xl:inline-block" />
                    <span>
                      Стройка<span className="hidden 2xl:inline"> (6)</span>
                    </span>
                    {renderKeyCap('F', tab === 'build' ? 'onDark' : 'surface', true)}
                  </button>
                </div>

                <div
                  aria-hidden={totalPages <= 1}
                  className={`grid transition-[grid-template-columns,opacity,margin] duration-[240ms] ease-[cubic-bezier(0.16,1,0.3,1)] shrink-0 ${
                    totalPages > 1
                      ? 'grid-cols-[1fr] opacity-100 ml-0'
                      : 'grid-cols-[0fr] opacity-0 -ml-1.5 pointer-events-none'
                  }`}
                >
                  <div className="overflow-hidden min-w-0">
                    <div
                      data-testid="dock-pagination"
                      className="inline-flex items-center gap-0.5 p-0.5 rounded-lg border shrink-0 whitespace-nowrap"
                      style={{
                        backgroundColor: palette.panelSubBg,
                        borderColor: palette.panelBorder,
                      }}
                    >
                      <button
                        type="button"
                        data-testid="dock-page-prev"
                        tabIndex={totalPages > 1 ? 0 : -1}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onStepPage(-1);
                        }}
                        title="Предыдущая страница [Mouse4]"
                        style={{ color: palette.textPrimary }}
                        className="inline-flex items-center gap-0.5 px-1 py-1 rounded-md hover:opacity-80 active:scale-95 transition-all cursor-pointer"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        {renderKeyCap('M4', 'surface', true)}
                      </button>
                      <span
                        data-testid="dock-page-indicator"
                        className="font-mono-tabular text-[10.5px] font-bold px-1 whitespace-nowrap inline-flex items-center overflow-hidden"
                        style={{ color: palette.textPrimary }}
                      >
                        <span
                          key={`${tab}-${shownPagination.page}`}
                          className={`inline-block ${
                            pageDir === 'prev' ? 'hud-page-num-prev' : 'hud-page-num-next'
                          }`}
                        >
                          {shownPagination.page + 1}
                        </span>
                        <span>/{shownPagination.total}</span>
                      </span>
                      <button
                        type="button"
                        data-testid="dock-page-next"
                        tabIndex={totalPages > 1 ? 0 : -1}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onStepPage(1);
                        }}
                        title="Следующая страница [Mouse5]"
                        style={{ color: palette.textPrimary }}
                        className="inline-flex items-center gap-0.5 px-1 py-1 rounded-md hover:opacity-80 active:scale-95 transition-all cursor-pointer"
                      >
                        {renderKeyCap('M5', 'surface', true)}
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div data-testid="dock-squads-bar" className="flex items-center gap-0.5 xl:gap-1 shrink-0">
                <span
                  className="text-[11px] font-semibold mr-0.5 hidden 2xl:inline"
                  style={{ color: palette.textMuted }}
                >
                  Отряды:
                </span>
                {squadNums.map((num) => {
                  const count = hud.squadCounts[num] ?? 0;
                  const isActiveSquad = selectedSquadSet.has(num);
                  const isAnimating = activeSquadAnim?.squadNum === num;
                  const animKind = isAnimating ? activeSquadAnim.kind : undefined;
                  const animClass =
                    animKind === 'formed'
                      ? 'squad-anim-formed'
                      : animKind === 'existing'
                        ? 'squad-anim-existing'
                        : animKind === 'empty'
                          ? 'squad-anim-empty'
                          : '';
                  return (
                    <button
                      key={num}
                      type="button"
                      data-testid={`squad-btn-${num}`}
                      data-squad-anim={animKind ?? ''}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        if (e.ctrlKey || e.metaKey) onAssignSquad(num);
                        else if (e.shiftKey) (onAddToSquad ?? onAssignSquad)(num);
                        else onSelectSquad(num);
                      }}
                      title={
                        count > 0
                          ? `Отряд ${num} (${count} ед.) — [${num}] выбрать (2× камера), Ctrl+${num} перезаписать, Shift+${num} добавить`
                          : `Отряд ${num} пуст — [${num}] или Ctrl+${num} создать из выделенных`
                      }
                      className="relative h-7 min-w-[20px] xl:min-w-[28px] p-0 bg-transparent border-0 cursor-pointer overflow-visible group"
                    >
                      <span
                        key={isAnimating ? `anim-${activeSquadAnim.nonce}` : 'idle'}
                        style={
                          count > 0
                            ? {
                                backgroundColor: '#14161A',
                                color: '#FFFFFF',
                                borderColor:
                                  animKind === 'formed'
                                    ? '#E5B454'
                                    : isActiveSquad
                                      ? hud.playerColor
                                      : '#14161A',
                              }
                            : {
                                backgroundColor: palette.panelSubBg,
                                color: palette.textMuted,
                                borderColor:
                                  animKind === 'empty'
                                    ? 'rgba(239, 68, 68, 0.75)'
                                    : palette.panelBorder,
                              }
                        }
                        className={`relative h-7 min-w-[20px] xl:min-w-[28px] px-0.5 xl:px-1.5 rounded border font-mono-tabular text-[10px] xl:text-[11px] font-bold transition-colors flex items-center justify-center gap-0.5 overflow-hidden group-hover:brightness-110 ${animClass}`}
                      >
                        <span className="relative z-10">{num}</span>
                        {count > 0 && (
                          <span
                            className="relative z-10 text-[8.5px] xl:text-[9px]"
                            style={{
                              color: animKind === 'formed' ? '#FCD34D' : '#93C5FD',
                            }}
                          >
                            ·{count}
                          </span>
                        )}
                        {animKind === 'formed' && (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-[#FDE68A]/70 to-transparent squad-sweep-formed"
                          />
                        )}
                        {animKind === 'empty' && (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 bg-[#EF4444]/30 squad-flash-empty"
                          />
                        )}
                      </span>
                      {animKind === 'existing' && (
                        <span
                          key={`ring-ex-${activeSquadAnim!.nonce}`}
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 rounded border-2 border-[#60A5FA] squad-ring-existing"
                        />
                      )}
                      {animKind === 'formed' && (
                        <span
                          key={`ring-fm-${activeSquadAnim!.nonce}`}
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 rounded border-2 border-[#E5B454] squad-ring-formed"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Post-HQ Destruction Tactical Banner in Team Mode */}
            {hud.playerHqDestroyed && (
              <div
                className="rounded-md px-2.5 py-1 text-[11px] font-semibold flex items-center justify-between gap-2 border"
                style={{
                  backgroundColor: 'rgba(217, 119, 6, 0.14)',
                  borderColor: 'rgba(217, 119, 6, 0.4)',
                  color: palette.textPrimary,
                }}
              >
                <span>
                  {hud.playerUnitCount > 0
                    ? 'Ваш штаб разрушен — наём недоступен. Командуйте оставшимися войсками!'
                    : 'Ваш штаб разрушен — наблюдение за боем союзников.'}
                </span>
                <span className="font-mono-tabular text-[10px] shrink-0">
                  В строю: {hud.playerUnitCount}
                </span>
              </div>
            )}

            {/* Row 2: Units or Buildings Grid (6 fixed-height slots: Z X C V B N) */}
            <div
              key={`${tab}-${safePage}`}
              className={pageDir === 'prev' ? 'hud-page-prev' : 'hud-page-next'}
            >
              {tab !== 'build' ? (
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {visibleUnits.map((u, idx) => {
                    const canAfford = !hud.playerHqDestroyed && hud.gold >= u.cost;
                    const keyLabel = slotKeys[idx];
                    const isSlotAnim =
                      activeDockAnim &&
                      activeDockAnim.tab === tab &&
                      activeDockAnim.page === safePage &&
                      activeDockAnim.slotIdx === idx;
                    const isBatchBuy = Boolean(
                      isSlotAnim && activeDockAnim.kind === 'buy' && activeDockAnim.isBatch
                    );
                    const cardAnimClass = isSlotAnim
                      ? activeDockAnim.kind === 'buy'
                        ? activeDockAnim.isBatch
                          ? 'hud-card-batch-buy'
                          : 'hud-card-buy'
                        : 'hud-card-nogold'
                      : '';
                    return (
                      <button
                        key={isSlotAnim ? `${u.id}-${activeDockAnim.nonce}` : u.id}
                        type="button"
                        data-testid={`dock-slot-${idx}`}
                        disabled={hud.playerHqDestroyed}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onSpawnUnit(u.id, e.shiftKey);
                        }}
                        title={
                          hud.playerHqDestroyed
                            ? 'Найм невозможен: штаб разрушен'
                            : `${u.name} (${u.cost} з) [${keyLabel}] — нанять 1, [Shift+${keyLabel}] ×5 · ${u.role}. Силён: ${u.strengths}. Слаб: ${u.weaknesses}`
                        }
                        style={{
                          backgroundColor: canAfford ? palette.panelBg : palette.panelSubBg,
                          borderColor: isBatchBuy ? '#F59E0B' : palette.panelBorder,
                          color: palette.textPrimary,
                        }}
                        className={`relative overflow-visible min-h-[52px] flex flex-col items-start justify-between p-2 rounded-lg border text-left transition-all duration-150 ${cardAnimClass} ${
                          hud.playerHqDestroyed
                            ? 'opacity-45 cursor-not-allowed'
                            : canAfford
                              ? 'hover:-translate-y-[1px] hover:shadow-sm active:scale-[0.97] cursor-pointer'
                              : 'opacity-65 hover:opacity-80 active:scale-[0.98] cursor-pointer'
                        }`}
                      >
                        {isBatchBuy && (
                          <span
                            data-testid="dock-batch-pop"
                            className="hud-batch-pop pointer-events-none absolute -top-3 right-1 z-20 px-1.5 py-0.5 rounded-md bg-[#14161A] text-[#FCD34D] border border-[#F59E0B]/70 font-mono-tabular text-[10px] font-extrabold leading-none shadow-md"
                          >
                            +{activeDockAnim?.count ?? 5}
                          </span>
                        )}
                        <div className="w-full flex items-center justify-between gap-1">
                          <span className="text-[11px] font-bold truncate">{u.shortName}</span>
                          <span
                            className={`font-mono-tabular text-[11px] font-bold ${
                              canAfford ? 'text-[#D97706]' : 'text-[#EF4444]/75'
                            }`}
                          >
                            {u.cost}
                          </span>
                        </div>
                        <div className="w-full flex items-center justify-between gap-1 mt-1 min-h-[16px]">
                          <span
                            className="text-[10px] truncate"
                            style={{ color: palette.textMuted }}
                          >
                            {u.category === 'infantry'
                              ? u.canRepair
                                ? 'Огнемёт/Рем'
                                : u.damageType === 'aa'
                                  ? 'ПВО'
                                  : u.damageType === 'ap'
                                    ? 'Бронебой'
                                    : 'Стрелковый'
                              : u.transportCapacity
                                ? `Десант (${u.transportCapacity})`
                                : u.subType === 'plane'
                                  ? 'Самолёт'
                                  : u.subType === 'attack_heli'
                                    ? 'Вертолёт'
                                    : u.subType === 'car'
                                      ? 'Машина'
                                      : 'Танк'}
                          </span>
                          {keyLabel && renderKeyCap(keyLabel, 'surface', false)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {BUILDING_LIST.map((b, idx) => {
                    const active = hud.buildMode === b.id;
                    const canAfford = !hud.playerHqDestroyed && hud.gold >= b.cost;
                    const keyLabel = slotKeys[idx];
                    return (
                      <button
                        key={b.id}
                        type="button"
                        data-testid={`dock-slot-${idx}`}
                        disabled={hud.playerHqDestroyed}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onSelectBuild(b.id);
                        }}
                        title={
                          hud.playerHqDestroyed
                            ? 'Строительство невозможно: штаб разрушен'
                            : `${b.name} (${b.cost} з) [${keyLabel}]: ${b.description}`
                        }
                        style={
                          active
                            ? {
                                backgroundColor: hud.playerColor,
                                color: '#FFFFFF',
                                borderColor: hud.playerColor,
                                boxShadow: `0 4px 12px -3px ${hud.playerColor}77`,
                              }
                            : {
                                backgroundColor: canAfford ? palette.panelBg : palette.panelSubBg,
                                color: palette.textPrimary,
                                borderColor: palette.panelBorder,
                              }
                        }
                        className={`min-h-[52px] flex flex-col items-start justify-between p-2 rounded-lg border text-left transition-all duration-150 ${
                          hud.playerHqDestroyed
                            ? 'opacity-45 cursor-not-allowed'
                            : !active && !canAfford
                              ? 'opacity-65 cursor-pointer'
                              : 'hover:-translate-y-[1px] active:scale-[0.97] cursor-pointer'
                        }`}
                      >
                        <div className="w-full flex items-center justify-between gap-1">
                          <span className="text-[11px] font-bold truncate">{b.shortName}</span>
                          <span
                            className={`font-mono-tabular text-[11px] font-bold ${
                              active ? 'text-white' : canAfford ? 'text-[#D97706]' : 'text-[#EF4444]/75'
                            }`}
                          >
                            {b.cost}
                          </span>
                        </div>
                        <div className="w-full flex items-center justify-between gap-1 mt-1 min-h-[16px]">
                          <span
                            className="text-[10px] truncate"
                            style={{ color: active ? 'rgba(255,255,255,0.9)' : palette.textMuted }}
                          >
                            {b.garrisonCapacity > 0
                              ? `Гарнизон: ${b.garrisonCapacity}`
                              : b.repairsVehicles
                                ? 'Ремонт техники'
                                : b.attackDamage > 0
                                  ? 'Зенитная турель'
                                  : b.blocksVehicles
                                    ? 'Барьер техники'
                                    : 'Укрытие пехоты'}
                          </span>
                          {keyLabel && renderKeyCap(keyLabel, active ? 'onDark' : 'surface', false)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Right: Smart Compact Inspector & Formation Panel (never bloats even for 100+ units) */}
        <div
          data-testid="hud-inspector"
          style={panelStyle}
          className="hud-enter-bottom-2 pointer-events-auto w-full lg:w-[384px] xl:w-[432px] shrink-0 max-h-[276px] border rounded-xl p-2.5 sm:p-3 shadow-md flex flex-col gap-2 overflow-hidden"
        >
          {hud.selectedSummary ? (
            <div
              key={`${hud.selectedSummary.kind ?? 'sel'}-${hud.selectedSummary.title}`}
              className="hud-inspector-swap flex flex-col gap-1.5 min-h-0"
            >
              {/* Header + Live HP */}
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-bold leading-tight">
                    <span className="truncate">{hud.selectedSummary.title}</span>
                    {hud.selectedSummary.kind === 'unit' &&
                      hud.selectedSummary.squadId !== null &&
                      hud.selectedSummary.squadId !== undefined && (
                        <span
                          data-testid="inspector-squad-tag"
                          className="font-mono-tabular text-[11px] font-bold shrink-0"
                          style={{ color: '#C9963B' }}
                        >
                          · Отряд #{hud.selectedSummary.squadId}
                        </span>
                      )}
                  </div>
                  <div
                    className="text-[10.5px] leading-snug mt-0.5"
                    style={{ color: palette.textMuted }}
                  >
                    {hud.selectedSummary.subtitle}
                  </div>
                </div>
                <div
                  className="font-mono-tabular text-xs font-bold shrink-0"
                  style={{ color: hud.playerColor }}
                >
                  HP {hud.selectedSummary.hp}/{hud.selectedSummary.maxHp}
                </div>
              </div>

              {/* Smooth Dual-Layer HP Bar */}
              <DualHpBar
                hp={hud.selectedSummary.hp}
                maxHp={hud.selectedSummary.maxHp}
                color={hud.playerColor}
                trackColor={palette.panelSubBg}
                heightClass="h-1.5"
              />

              {/* State 3: Multi-Unit Grouped Composition Chips (clickable to isolate type!) */}
              {hud.selectedSummary.kind === 'group' &&
                hud.selectedSummary.unitGroups &&
                hud.selectedSummary.unitGroups.length > 0 && (
                  <div
                    data-testid="inspector-group-chips"
                    className="grid grid-cols-2 sm:grid-cols-3 gap-1 max-h-[92px] overflow-y-auto hud-scroll-y pr-0.5 py-0.5"
                  >
                    {hud.selectedSummary.unitGroups.map((grp) => {
                      const canIsolate = hud.selectedSummary!.unitGroups!.length > 1;
                      const avgHpPct =
                        grp.maxHp > 0 ? Math.max(0, Math.min(100, (grp.hp / grp.maxHp) * 100)) : 0;
                      return (
                        <button
                          key={grp.specId}
                          type="button"
                          data-testid={`inspector-group-${grp.specId}`}
                          disabled={!canIsolate}
                          onClick={(e) => {
                            e.currentTarget.blur();
                            onFilterSelectionBySpec(grp.specId);
                          }}
                          title={
                            canIsolate
                              ? `${grp.name} (${grp.count} ед.) — нажмите, чтобы выделить только этот тип`
                              : `${grp.name} (${grp.count} ед.)`
                          }
                          style={{
                            backgroundColor: palette.panelSubBg,
                            borderColor: palette.panelBorder,
                            color: palette.textPrimary,
                          }}
                          className={`flex flex-col gap-1 px-2 py-1 rounded-md border text-left transition-all duration-150 ${
                            canIsolate
                              ? 'hover:brightness-105 active:scale-[0.97] cursor-pointer'
                              : 'cursor-default'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 text-[10.5px] font-bold leading-none w-full">
                            <span className="truncate">{grp.shortName}</span>
                            <span
                              className="font-mono-tabular shrink-0"
                              style={{ color: hud.playerColor }}
                            >
                              ×{grp.count}
                            </span>
                          </div>
                          <div
                            className="h-1 w-full rounded-sm overflow-hidden"
                            style={{ backgroundColor: palette.panelBg }}
                          >
                            <div
                              className="h-full rounded-sm transition-all duration-200"
                              style={{
                                width: `${avgHpPct}%`,
                                backgroundColor:
                                  avgHpPct > 50 ? '#10B981' : avgHpPct > 25 ? '#F59E0B' : '#EF4444',
                              }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

              {/* State 2: Compact Unit / Building / HQ Stats */}
              {(hud.selectedSummary.damage !== undefined ||
                hud.selectedSummary.armorClassLabel ||
                hud.selectedSummary.passengersCap ||
                hud.selectedSummary.garrisonCap) && (
                <div
                  className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[10.5px] pt-1 border-t"
                  style={{ borderColor: palette.panelBorder }}
                >
                  {hud.selectedSummary.damage !== undefined && (
                    <span>
                      Урон:{' '}
                      <strong className="font-mono-tabular">
                        {hud.selectedSummary.damage}
                      </strong>{' '}
                      <span style={{ color: palette.textMuted }}>
                        ({hud.selectedSummary.damageTypeLabel})
                      </span>
                    </span>
                  )}
                  {hud.selectedSummary.range !== undefined && (
                    <span>
                      Дальн.:{' '}
                      <strong className="font-mono-tabular">{hud.selectedSummary.range}</strong>
                    </span>
                  )}
                  {hud.selectedSummary.speed !== undefined && (
                    <span>
                      Скор.:{' '}
                      <strong className="font-mono-tabular">{hud.selectedSummary.speed}</strong>
                    </span>
                  )}
                  {hud.selectedSummary.armorClassLabel && (
                    <span>
                      Броня: <strong>{hud.selectedSummary.armorClassLabel}</strong>
                    </span>
                  )}
                  {hud.selectedSummary.inCover && (
                    <span className="text-[#10B981] font-semibold">В укрытии</span>
                  )}
                  {hud.selectedSummary.onPlateau && (
                    <span style={{ color: hud.playerColor }} className="font-semibold">
                      Высота (+20%)
                    </span>
                  )}
                  {hud.selectedSummary.passengersCap !== undefined && (
                    <span>
                      Десант:{' '}
                      <strong className="font-mono-tabular">
                        {hud.selectedSummary.passengersCount}/{hud.selectedSummary.passengersCap}
                      </strong>
                    </span>
                  )}
                  {hud.selectedSummary.garrisonCap !== undefined &&
                    hud.selectedSummary.garrisonCap > 0 && (
                      <span>
                        Гарнизон:{' '}
                        <strong className="font-mono-tabular">
                          {hud.selectedSummary.garrisonCount}/{hud.selectedSummary.garrisonCap}
                        </strong>
                      </span>
                    )}
                </div>
              )}

              {hud.selectedSummary.strengths && (
                <div className="text-[10px] leading-tight truncate" style={{ color: palette.textMuted }}>
                  <span className="text-[#10B981] font-semibold">+</span>{' '}
                  {hud.selectedSummary.strengths} ·{' '}
                  <span className="text-[#EF4444] font-semibold">−</span>{' '}
                  {hud.selectedSummary.weaknesses}
                </div>
              )}

              {hud.selectedSummary.canUnload && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onUnload();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 py-1 px-2.5 rounded-md bg-[#14161A] text-white text-[11px] font-semibold hover:bg-[#2A2E38] active:scale-[0.98] transition-all cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Высадить десант / гарнизон</span>
                  {renderKeyCap('U', 'onDark')}
                </button>
              )}

              {!isObserverMode && hud.selectedUnitIds.length > 0 && renderFormationBar()}
            </div>
          ) : isObserverMode ? (
            <div className="text-xs py-0.5" style={{ color: palette.textMuted }}>
              <div
                className="font-bold mb-0.5 flex items-center gap-1.5"
                style={{ color: palette.textPrimary }}
              >
                <Eye className="w-3.5 h-3.5 text-[#C9963B]" />
                <span>
                  {hud.spectatingAfterDefeat ? 'Досмотр сражения' : 'Наблюдение за сражением'} ({hud.enemyUnitCount} ед. в бою)
                </span>
              </div>
              <div className="text-[11px] leading-snug">
                Перетаскивание мышью или WASD — камера, колесо — масштаб, клик по юниту или штабу — инспекция.
              </div>
            </div>
          ) : (
            /* State 1: Empty Selection -> Compact Hint + Formations Bar F1-F5 */
            <div data-testid="inspector-empty-state" className="flex flex-col gap-2">
              <div className="text-xs">
                <div
                  className="font-bold mb-0.5 flex items-center gap-1.5"
                  style={{ color: palette.textPrimary }}
                >
                  <Shield className="w-3.5 h-3.5" style={{ color: hud.playerColor }} />
                  <span>Управление войсками ({hud.playerUnitCount} в строю)</span>
                </div>
                <div className="text-[11px] leading-snug" style={{ color: palette.textMuted }}>
                  ЛКМ — выбор или рамка · ПКМ — движение, атака или погрузка · удержание ПКМ — поворот строя.
                </div>
              </div>
              {renderFormationBar()}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
