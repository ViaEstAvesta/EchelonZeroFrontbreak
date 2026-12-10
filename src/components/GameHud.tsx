import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Anchor,
  ArrowUpCircle,
  ChevronLeft,
  ChevronRight,
  Compass,
  Crosshair,
  Eye,
  EyeOff,
  FastForward,
  Flag,
  Hammer,
  Keyboard,
  Lock,
  LogOut,
  MapPin,
  MessageSquare,
  Pause,
  Plane,
  Play,
  Radar,
  Radio,
  RefreshCw,
  Rocket,
  Route,
  Settings,
  Shield,
  Swords,
  Trash2,
  Truck,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  BUILDING_LIST,
  DIFFICULTY_LABELS,
  DOCK_PAGE_TITLES,
  ECONOMY_TIERS,
  FORMATION_LABELS,
  TEAM_BADGE_COLORS,
  UI_THEMES,
  UNIT_LIST,
  UNIT_SPECS,
} from '../game/catalog';
import { GameEngine } from '../game/engine';
import { HQ_BRANCH_LIST, HQ_BRANCH_SPECS, HQ_FINAL_SPECS } from '../game/hqTree';
import { computeProductionHeadEta } from '../game/productionQueue';
import { HQ_RALLY_MODES } from '../game/tacticalCommands';
import { TACTICAL_PING_COLORS } from '../game/teamComms';
import {
  BuildingType,
  CombatStance,
  DockTab,
  FactionId,
  FormationType,
  HqBranchId,
  HqFinalId,
  HqHudInfo,
  HqRallyMode,
  HudNoticeItem,
  HudSnapshot,
  ProductionQueueBatch,
  SquadFeedback,
  TacticalPingKind,
  TeamId,
  UnitId,
} from '../game/types';
import { UnitGlyph } from './UnitGlyph';

interface GameHudProps {
  engine: GameEngine;
  hud: HudSnapshot;
  onSpawnUnit: (id: UnitId, batchFive?: boolean) => void;
  onCancelQueueItem: (batchId: number, wholeBatch?: boolean) => void;
  onSetUnitAutoSquad: (specId: UnitId, squadNum: number | null) => void;
  onSelectBuild: (type: BuildingType) => void;
  onSelectTab: (tab: DockTab) => void;
  onStepPage: (delta: -1 | 1) => void;
  onToggleHotkeyHints: () => void;
  onFilterSelectionBySpec: (specId: UnitId) => void;
  onUpgradeEcon: () => void;
  onToggleAutoUpgrade: () => void;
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
  onSetStance: (stance: CombatStance) => void;
  onTogglePatrol: () => void;
  onTogglePingMode: (kind: TacticalPingKind) => void;
  onSetHqRallyMode: (mode: HqRallyMode) => void;
  onClearHqRallyPoints: (mode?: HqRallyMode) => void;
  onUnload: () => void;
  onSelectHqBranch?: (branch: HqBranchId) => void;
  onSelectHqFinal?: (finalId: HqFinalId) => void;
  onTriggerAbility?: () => void;
  onCancelAbilityAim?: () => void;
  onExitToMenu?: () => void;
  chatHistoryOpen: boolean;
  onToggleChatHistory: () => void;
  onCloseChatHistory: () => void;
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
  onCancelQueueItem,
  onSetUnitAutoSquad,
  onSelectBuild,
  onSelectTab,
  onStepPage,
  onToggleHotkeyHints,
  onFilterSelectionBySpec,
  onUpgradeEcon,
  onToggleAutoUpgrade,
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
  onSetStance,
  onTogglePatrol,
  onTogglePingMode,
  onSetHqRallyMode,
  onClearHqRallyPoints,
  onUnload,
  onSelectHqBranch,
  onSelectHqFinal,
  onTriggerAbility,
  onCancelAbilityAim,
  onExitToMenu,
  chatHistoryOpen,
  onToggleChatHistory,
  onCloseChatHistory,
}: GameHudProps) {
  const [expiredSquadNonce, setExpiredSquadNonce] = useState<number>(-1);
  const [expiredDockNonce, setExpiredDockNonce] = useState<number>(-1);
  const [expiredHqNonce, setExpiredHqNonce] = useState<number>(-1);
  const [expiredHotkeyNonce, setExpiredHotkeyNonce] = useState<number>(-1);
  const [expiredAutoNonce, setExpiredAutoNonce] = useState<number>(-1);
  const [expiredPatrolNonce, setExpiredPatrolNonce] = useState<number>(-1);
  const [spendPulseNonce, setSpendPulseNonce] = useState(0);
  const [speedAnimNonce, setSpeedAnimNonce] = useState(0);
  const [showSpeedBanner, setShowSpeedBanner] = useState(false);
  const [hqAttackUntil, setHqAttackUntil] = useState<Record<string, number>>({});
  const [offscreenAlertKey, setOffscreenAlertKey] = useState(0);
  const [showOffscreenAlert, setShowOffscreenAlert] = useState(false);
  const [chatMounted, setChatMounted] = useState(chatHistoryOpen);
  const [chatLeaving, setChatLeaving] = useState(false);
  const [chatFilter, setChatFilter] = useState<'all' | 'radio' | 'alert'>('all');
  const [seenChatCount, setSeenChatCount] = useState<number>(() => hud.chatHistory.length);
  const [pageDir, setPageDir] = useState<'next' | 'prev'>('next');
  const [autoSquadMenu, setAutoSquadMenu] = useState<{
    specId: UnitId;
    anchorRect: { left: number; right: number; top: number; bottom: number; width: number };
    leaving: boolean;
  } | null>(null);
  const [queueMounted, setQueueMounted] = useState<boolean>(
    () => hud.productionQueue.length > 0 && !hud.playerHqDestroyed
  );
  const [displayedQueue, setDisplayedQueue] = useState<ProductionQueueBatch[]>(
    () => hud.productionQueue
  );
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
  const autoSquadBtnRefs = useRef<Partial<Record<UnitId, HTMLButtonElement | null>>>({});
  const autoSquadCloseTimerRef = useRef<number | null>(null);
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
  const prevOffscreenAlertRef = useRef<number>(hud.playerHqOffscreenAlertNonce);
  const offscreenAlertTimerRef = useRef<number | null>(null);
  const chatLeaveTimerRef = useRef<number | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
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

  // Offscreen Player HQ double warning flash
  useEffect(() => {
    const seq = hud.playerHqOffscreenAlertNonce;
    if (seq === 0) {
      prevOffscreenAlertRef.current = 0;
      setShowOffscreenAlert(false);
      return;
    }
    if (seq > prevOffscreenAlertRef.current) {
      prevOffscreenAlertRef.current = seq;
      if (offscreenAlertTimerRef.current !== null) {
        window.clearTimeout(offscreenAlertTimerRef.current);
      }
      setOffscreenAlertKey((k) => k + 1);
      setShowOffscreenAlert(true);
      offscreenAlertTimerRef.current = window.setTimeout(() => {
        offscreenAlertTimerRef.current = null;
        setShowOffscreenAlert(false);
      }, 920);
    }
  }, [hud.playerHqOffscreenAlertNonce]);

  useEffect(() => {
    return () => {
      if (offscreenAlertTimerRef.current !== null) {
        window.clearTimeout(offscreenAlertTimerRef.current);
      }
      if (chatLeaveTimerRef.current !== null) {
        window.clearTimeout(chatLeaveTimerRef.current);
      }
    };
  }, []);

  // Chat/Radio History drawer mount/leave transitions & unread counter sync
  useEffect(() => {
    if (chatLeaveTimerRef.current !== null) {
      window.clearTimeout(chatLeaveTimerRef.current);
      chatLeaveTimerRef.current = null;
    }
    if (chatHistoryOpen) {
      setChatMounted(true);
      setChatLeaving(false);
      setSeenChatCount(hud.chatHistory.length);
    } else if (chatMounted) {
      setChatLeaving(true);
      chatLeaveTimerRef.current = window.setTimeout(() => {
        chatLeaveTimerRef.current = null;
        setChatMounted(false);
        setChatLeaving(false);
      }, 185);
    }
  }, [chatHistoryOpen, chatMounted, hud.chatHistory.length]);

  useEffect(() => {
    if (hud.chatHistory.length < seenChatCount) {
      setSeenChatCount(hud.chatHistory.length);
    } else if (chatHistoryOpen) {
      setSeenChatCount(hud.chatHistory.length);
    }
  }, [hud.chatHistory.length, chatHistoryOpen, seenChatCount]);

  useEffect(() => {
    if (!chatHistoryOpen || !chatMounted) return;
    const el = chatScrollRef.current;
    if (!el) return;
    const raf = requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
    return () => cancelAnimationFrame(raf);
  }, [chatHistoryOpen, chatMounted, hud.chatHistory.length, chatFilter]);

  const unreadChatCount = chatHistoryOpen ? 0 : Math.max(0, hud.chatHistory.length - seenChatCount);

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

  const lastHotkeyFb = hud.lastHotkeyHintsFeedback;
  const lastHotkeyNonce = lastHotkeyFb?.nonce ?? -1;
  const activeHotkeyAnim =
    lastHotkeyFb && lastHotkeyFb.nonce !== expiredHotkeyNonce ? lastHotkeyFb : null;

  useEffect(() => {
    if (lastHotkeyNonce < 0) return;
    const timer = window.setTimeout(() => {
      setExpiredHotkeyNonce(lastHotkeyNonce);
    }, 480);
    return () => window.clearTimeout(timer);
  }, [lastHotkeyNonce]);

  const lastPatrolFb = hud.lastPatrolFeedback;
  const lastPatrolNonce = lastPatrolFb?.nonce ?? -1;
  const activePatrolAnim =
    lastPatrolFb && lastPatrolFb.nonce !== expiredPatrolNonce ? lastPatrolFb : null;

  useEffect(() => {
    if (lastPatrolNonce < 0) return;
    const timer = window.setTimeout(() => {
      setExpiredPatrolNonce(lastPatrolNonce);
    }, 420);
    return () => window.clearTimeout(timer);
  }, [lastPatrolNonce]);

  const lastAutoFb = hud.lastAutoUpgradeFeedback;
  const lastAutoNonce = lastAutoFb?.nonce ?? -1;
  const activeAutoAnim =
    lastAutoFb && lastAutoFb.nonce !== expiredAutoNonce ? lastAutoFb : null;

  useEffect(() => {
    if (lastAutoNonce < 0) return;
    const timer = window.setTimeout(() => {
      setExpiredAutoNonce(lastAutoNonce);
    }, 480);
    return () => window.clearTimeout(timer);
  }, [lastAutoNonce]);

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

      for (const pz of engine.proxyZones) {
        const px = pz.x * sx;
        const py = pz.y * sy;
        const pr = Math.max(4, pz.radius * sx);
        ctx.save();
        ctx.strokeStyle = pz.sourceKind === 'orbital' ? '#2DD4BF' : '#22D3EE';
        ctx.globalAlpha = 0.72;
        ctx.lineWidth = 1;
        ctx.setLineDash([2.5, 2]);
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const isTeam = engine.isTeamBattle();
      const isNeutralObserver = engine.battleMode === 'observer';
      for (const u of engine.units) {
        if (u.hp <= 0 || u.boardedInId) continue;
        if (engine.isUnitStealthedFromViewer(u)) continue;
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
        if (hq.faction === 'player' && engine.playerHqUnderAttackTimer > 0) {
          const pulse = (performance.now() * 0.0028) % 1;
          ctx.save();
          ctx.beginPath();
          ctx.arc(hq.x * sx, hq.y * sy, 5 + pulse * 11, 0, Math.PI * 2);
          ctx.strokeStyle = '#EF4444';
          ctx.globalAlpha = (1 - pulse) * 0.95;
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(hq.x * sx, hq.y * sy, 5.2, 0, Math.PI * 2);
          ctx.strokeStyle = '#EF4444';
          ctx.globalAlpha = 0.65 + 0.35 * Math.sin(performance.now() * 0.018);
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.restore();
        }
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

      if (engine.phase === 'playing' && engine.activePing) {
        const ping = engine.activePing;
        const px = ping.x * sx;
        const py = ping.y * sy;
        const pColor = ping.senderColor ?? TACTICAL_PING_COLORS[ping.kind];
        const pulse = (performance.now() * 0.0016) % 1;
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, 3.5 + pulse * 10, 0, Math.PI * 2);
        ctx.strokeStyle = pColor;
        ctx.globalAlpha = (1 - pulse) * 0.9;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.globalAlpha = 1;
        ctx.fillStyle = pColor;
        ctx.beginPath();
        ctx.arc(px, py, 3.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 0.9;
        ctx.stroke();
        ctx.restore();
      }

      if (engine.phase === 'playing' && engine.pendingNukes.length > 0) {
        const t = performance.now();
        for (const nk of engine.pendingNukes) {
          if (nk.aborted) continue;
          const nx = nk.x * sx;
          const ny = nk.y * sy;
          const pulse = (t * 0.0024) % 1;
          ctx.save();
          ctx.beginPath();
          ctx.arc(nx, ny, 4 + pulse * 13, 0, Math.PI * 2);
          ctx.strokeStyle = '#EF4444';
          ctx.globalAlpha = (1 - pulse) * 0.95;
          ctx.lineWidth = 1.8;
          ctx.stroke();

          ctx.globalAlpha = 0.65 + 0.35 * Math.sin(t * 0.02);
          ctx.strokeStyle = '#FACC15';
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.moveTo(nx - 5, ny);
          ctx.lineTo(nx + 5, ny);
          ctx.moveTo(nx, ny - 5);
          ctx.lineTo(nx, ny + 5);
          ctx.stroke();

          ctx.fillStyle = '#EF4444';
          ctx.beginPath();
          ctx.arc(nx, ny, 2.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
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
  const totalPages =
    tab === 'build'
      ? Math.max(1, Math.ceil(BUILDING_LIST.length / 6))
      : Math.max(1, Math.ceil(allCategoryUnits.length / 6));
  const safePage = Math.max(0, Math.min(totalPages - 1, hud.dockPage));
  if (totalPages > 1) {
    lastPagedRef.current = { page: safePage, total: totalPages };
  }
  const shownPagination = totalPages > 1 ? { page: safePage, total: totalPages } : lastPagedRef.current;
  const visibleUnits = allCategoryUnits.slice(safePage * 6, safePage * 6 + 6);
  const visibleBuildings = BUILDING_LIST.slice(safePage * 6, safePage * 6 + 6);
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

  const hasActiveQueue =
    !isObserverMode && !hud.playerHqDestroyed && hud.productionQueue.length > 0;

  useEffect(() => {
    if (hasActiveQueue) {
      setDisplayedQueue(hud.productionQueue);
      setQueueMounted(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setQueueMounted(false);
    }, 230);
    return () => window.clearTimeout(timer);
  }, [hasActiveQueue, hud.productionQueue]);

  const closeAutoSquadMenu = useCallback((immediate = false) => {
    if (autoSquadCloseTimerRef.current !== null) {
      window.clearTimeout(autoSquadCloseTimerRef.current);
      autoSquadCloseTimerRef.current = null;
    }
    if (immediate) {
      setAutoSquadMenu(null);
      return;
    }
    setAutoSquadMenu((prev) => (prev && !prev.leaving ? { ...prev, leaving: true } : prev));
    autoSquadCloseTimerRef.current = window.setTimeout(() => {
      autoSquadCloseTimerRef.current = null;
      setAutoSquadMenu(null);
    }, 165);
  }, []);

  const openAutoSquadForBtn = useCallback(
    (specId: UnitId, btnEl: HTMLButtonElement | null) => {
      if (autoSquadCloseTimerRef.current !== null) {
        window.clearTimeout(autoSquadCloseTimerRef.current);
        autoSquadCloseTimerRef.current = null;
      }
      if (!btnEl) return;
      const r = btnEl.getBoundingClientRect();
      setAutoSquadMenu({
        specId,
        anchorRect: {
          left: r.left,
          right: r.right,
          top: r.top,
          bottom: r.bottom,
          width: r.width,
        },
        leaving: false,
      });
    },
    []
  );

  useEffect(() => {
    return () => {
      if (autoSquadCloseTimerRef.current !== null) {
        window.clearTimeout(autoSquadCloseTimerRef.current);
      }
    };
  }, []);

  const activeAutoSpecId = autoSquadMenu && !autoSquadMenu.leaving ? autoSquadMenu.specId : null;

  // Close auto-squad popover on outside click, Escape, or direct number input 1-9 / 0
  useEffect(() => {
    if (!activeAutoSpecId) return;
    if (hud.dockTab === 'build' || hud.playerHqDestroyed || isObserverMode) {
      closeAutoSquadMenu(true);
      return;
    }
    const syncRect = () => {
      const btn = autoSquadBtnRefs.current[activeAutoSpecId];
      if (!btn) return;
      const r = btn.getBoundingClientRect();
      setAutoSquadMenu((prev) =>
        prev && prev.specId === activeAutoSpecId
          ? {
              ...prev,
              anchorRect: {
                left: r.left,
                right: r.right,
                top: r.top,
                bottom: r.bottom,
                width: r.width,
              },
            }
          : prev
      );
    };
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && target.closest('[data-autosquad-root="1"]')) return;
      closeAutoSquadMenu();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        closeAutoSquadMenu();
        return;
      }
      if (e.code === 'Digit0' || e.code === 'Numpad0' || e.code === 'Backspace' || e.code === 'Delete') {
        e.preventDefault();
        onSetUnitAutoSquad(activeAutoSpecId, null);
        closeAutoSquadMenu();
        return;
      }
      const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code);
      if (m) {
        e.preventDefault();
        onSetUnitAutoSquad(activeAutoSpecId, Number(m[1]));
        closeAutoSquadMenu();
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', syncRect);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', syncRect);
    };
  }, [
    activeAutoSpecId,
    hud.dockTab,
    hud.playerHqDestroyed,
    isObserverMode,
    onSetUnitAutoSquad,
    closeAutoSquadMenu,
  ]);

  // Non-passive mouse wheel over the bottom unit dock turns pages or cycles auto-squad badge
  useEffect(() => {
    const el = dockContainerRef.current;
    if (!el || isObserverMode) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (Math.abs(e.deltaY) < 2 && Math.abs(e.deltaX) < 2) return;
      const now = performance.now();
      if (now - wheelCooldownRef.current < 85) return;
      const badge = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-autosquad-spec]');
      if (badge?.dataset.autosquadSpec) {
        wheelCooldownRef.current = now;
        const delta: -1 | 1 = (e.deltaY !== 0 ? e.deltaY : e.deltaX) > 0 ? 1 : -1;
        engine.cycleUnitAutoSquad(badge.dataset.autosquadSpec as UnitId, delta);
        return;
      }
      if (totalPages > 1) {
        wheelCooldownRef.current = now;
        const delta = (e.deltaY !== 0 ? e.deltaY : e.deltaX) > 0 ? 1 : -1;
        onStepPage(delta);
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [isObserverMode, totalPages, onStepPage, engine]);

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

  const stanceItems: {
    id: CombatStance;
    label: string;
    title: string;
    color: string;
    Icon: typeof Swords;
  }[] = [
    {
      id: 'aggressive',
      label: 'Натиск',
      title: 'Натиск — активно преследует атакующих и замеченных врагов до зачистки',
      color: '#DC2626',
      Icon: Swords,
    },
    {
      id: 'defensive',
      label: 'Оборона',
      title: 'Оборона — держит позицию, подтягивается на ответный огонь и возвращается в строй',
      color: hud.playerColor,
      Icon: Shield,
    },
    {
      id: 'hold',
      label: 'Держать',
      title: 'Держать позицию — не сходит с места даже под обстрелом, бьёт только в радиусе',
      color: '#D97706',
      Icon: Lock,
    },
  ];

  const renderTacticalBehaviorBar = () => {
    const curStance = hud.selectedSummary?.stance;
    const isPatrolling = Boolean(hud.selectedSummary?.isPatrolling);
    const patrolCount = hud.selectedSummary?.patrolWaypointsCount ?? 0;
    const isPatrolActive = hud.patrolMode;

    return (
      <div
        data-testid="inspector-tactical-bar"
        className="pt-1.5 border-t flex items-center gap-1.5"
        style={{ borderColor: palette.panelBorder }}
      >
        <div
          role="group"
          aria-label="Боевая стойка"
          className="flex-1 min-w-0 flex items-center gap-0.5 p-0.5 rounded-md border"
          style={{
            backgroundColor: palette.panelSubBg,
            borderColor: palette.panelBorder,
          }}
        >
          {stanceItems.map((item) => {
            const active = curStance === item.id;
            const Icon = item.Icon;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`stance-btn-${item.id}`}
                aria-pressed={active}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSetStance(item.id);
                }}
                title={item.title}
                style={
                  active
                    ? {
                        backgroundColor: item.color,
                        color: '#FFFFFF',
                        boxShadow: `0 2px 8px -2px ${item.color}70`,
                      }
                    : {
                        backgroundColor: 'transparent',
                        color: palette.textMuted,
                      }
                }
                className={`flex-1 min-w-0 h-[23px] px-1 rounded-[4px] text-[9.5px] xl:text-[10px] font-semibold transition-all duration-150 active:scale-[0.96] cursor-pointer flex items-center justify-center gap-0.5 whitespace-nowrap ${
                  active ? '' : 'hover:opacity-90'
                }`}
              >
                <Icon className="w-3 h-3 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>

        <button
          key={activePatrolAnim ? `patrol-${activePatrolAnim.nonce}` : 'patrol-idle'}
          type="button"
          data-testid="patrol-mode-btn"
          aria-pressed={isPatrolActive}
          onClick={(e) => {
            e.currentTarget.blur();
            onTogglePatrol();
          }}
          title={
            isPatrolActive
              ? 'Режим патрулирования активен — ЛКМ по карте для маршрута (ПКМ / Esc — отмена)'
              : isPatrolling
                ? `Маршрут патруля (${patrolCount} тчк.) — нажмите [T] для нового маршрута`
                : 'Задать маршрут патрулирования [T] (2 клика или Ctrl+клик до 48 точек)'
          }
          style={
            isPatrolActive
              ? {
                  backgroundColor: '#0891B2',
                  borderColor: '#22D3EE',
                  color: '#FFFFFF',
                }
              : isPatrolling
                ? {
                    backgroundColor: palette.isDark
                      ? 'rgba(8, 145, 178, 0.24)'
                      : 'rgba(8, 145, 178, 0.12)',
                    borderColor: palette.isDark
                      ? 'rgba(34, 211, 238, 0.55)'
                      : 'rgba(8, 145, 178, 0.45)',
                    color: palette.isDark ? '#67E8F9' : '#0E7490',
                  }
                : {
                    backgroundColor: palette.panelSubBg,
                    borderColor: palette.panelBorder,
                    color: palette.textPrimary,
                  }
          }
          className={`relative h-[27px] px-2 rounded-md border text-[10px] xl:text-[10.5px] font-semibold transition-all duration-150 active:scale-[0.96] cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0 overflow-hidden ${
            isPatrolActive ? 'hud-patrol-active' : ''
          } ${activePatrolAnim ? 'hud-patrol-engage' : ''}`}
        >
          <Route className="w-3.5 h-3.5 shrink-0" />
          <span>
            {isPatrolActive
              ? hud.patrolDraftCount > 0
                ? `Тчк ${hud.patrolDraftCount + 1}`
                : 'Точки...'
              : 'Патруль'}
          </span>
          {!isPatrolActive && isPatrolling && (
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: palette.isDark ? '#22D3EE' : '#0891B2' }}
            />
          )}
          {renderKeyCap('T', isPatrolActive ? 'onDark' : 'surface', true)}
        </button>
      </div>
    );
  };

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
                {(() => {
                  const botSpeeds = Array.from({ length: engine.botCount }).map(
                    (_, i) => engine.botConfigs[i]?.economySpeed ?? hud.economySpeed
                  );
                  const uniformBotSpeed =
                    botSpeeds.length > 0 && botSpeeds.every((s) => s === botSpeeds[0])
                      ? botSpeeds[0]
                      : null;
                  if (uniformBotSpeed === null) {
                    return (
                      <span className="font-mono-tabular font-bold" style={{ color: '#D97706' }}>
                        · Смеш. темп
                      </span>
                    );
                  }
                  return uniformBotSpeed !== 1 ? (
                    <span className="font-mono-tabular font-bold" style={{ color: '#D97706' }}>
                      · {uniformBotSpeed}x
                    </span>
                  ) : null;
                })()}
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
            className="hud-enter-top-1 pointer-events-auto justify-self-start flex items-center gap-2 xl:gap-2.5 border rounded-lg px-2.5 xl:px-3 py-2 shadow-sm shrink-0"
          >
            <div className="min-w-[92px] xl:min-w-[106px]">
              <div
                className="flex items-center gap-1 text-[10.5px] font-semibold leading-none whitespace-nowrap"
                style={{ color: palette.textMuted }}
              >
                <span>Золото</span>
                <span className="font-mono-tabular">· Ур.{hud.econLevel + 1}/6</span>
                {(hud.playerEconomySpeed ?? hud.economySpeed) !== 1 && (
                  <span
                    data-testid="hud-player-econ-speed"
                    className="font-mono-tabular font-bold"
                    style={{ color: '#D97706' }}
                  >
                    · {hud.playerEconomySpeed ?? hud.economySpeed}x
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
              const playerEconSpeed = hud.playerEconomySpeed ?? hud.economySpeed;
              const nextTier = ECONOMY_TIERS[hud.econLevel + 1];
              const nextIncome = nextTier
                ? Math.round(nextTier.income * playerEconSpeed * 100) / 100
                : hud.incomePerSec;
              const upgradeReady =
                !hud.playerHqDestroyed &&
                hud.nextUpgradeCost !== null &&
                hud.gold >= hud.nextUpgradeCost;
              const isMaxHq = hud.nextUpgradeCost === null || hud.econLevel >= 5;
              const autoBtnDisabled = hud.playerHqDestroyed || isMaxHq;
              const autoBtnActive = !autoBtnDisabled && hud.autoUpgradeHq;
              return (
                <div className="flex items-center gap-1.5 shrink-0">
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

                  <button
                    key={activeAutoAnim ? `auto-btn-${activeAutoAnim.nonce}` : 'auto-btn-idle'}
                    type="button"
                    data-testid="hud-auto-upgrade-btn"
                    data-auto-active={autoBtnActive ? 'true' : 'false'}
                    data-auto-anim={activeAutoAnim ? (activeAutoAnim.enabled ? 'on' : 'off') : ''}
                    disabled={autoBtnDisabled}
                    aria-pressed={autoBtnActive}
                    aria-label={
                      autoBtnActive
                        ? 'Выключить автоулучшение штаба'
                        : 'Включить автоулучшение штаба'
                    }
                    title={
                      hud.playerHqDestroyed
                        ? 'Автоулучшение недоступно: штаб разрушен'
                        : isMaxHq
                          ? 'Автоулучшение штаба [M]: достигнут максимальный 6 уровень'
                          : autoBtnActive
                            ? 'Автоулучшение штаба [M]: ВКЛ — повышает уровень автоматически при накоплении золота'
                            : 'Автоулучшение штаба [M]: ВЫКЛ — нажмите или клавишу M для автоулучшения'
                    }
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onToggleAutoUpgrade();
                    }}
                    style={
                      autoBtnDisabled
                        ? {
                            backgroundColor: palette.panelSubBg,
                            color: palette.textMuted,
                            border: `1px solid ${palette.panelBorder}`,
                            opacity: 0.45,
                          }
                        : autoBtnActive
                          ? {
                              backgroundColor: 'rgba(201, 150, 59, 0.2)',
                              color: palette.isDark ? '#FDE68A' : '#92400E',
                              border: '1px solid rgba(229, 181, 92, 0.85)',
                              boxShadow: '0 0 12px -2px rgba(201, 150, 59, 0.45)',
                            }
                          : {
                              backgroundColor: palette.panelSubBg,
                              color: palette.textMuted,
                              border: `1px solid ${palette.panelBorder}`,
                            }
                    }
                    className={`relative overflow-visible inline-flex items-center gap-1 px-2 py-1.5 rounded-md text-[10.5px] font-semibold whitespace-nowrap shrink-0 transition-all duration-200 ${
                      autoBtnDisabled
                        ? 'cursor-not-allowed'
                        : 'cursor-pointer hover:brightness-105 active:scale-[0.96]'
                    } ${
                      activeAutoAnim
                        ? activeAutoAnim.enabled
                          ? 'hud-hotkey-btn-on'
                          : 'hud-hotkey-btn-off'
                        : ''
                    }`}
                  >
                    {activeAutoAnim?.enabled && (
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-md border-2 border-[#E5B55C] hud-utility-ring"
                      />
                    )}
                    <RefreshCw
                      className={`w-3 h-3 shrink-0 transition-transform duration-300 ${
                        autoBtnActive ? 'hud-auto-orbit text-[#D97706]' : ''
                      }`}
                    />
                    <span>Авто</span>
                    {!autoBtnDisabled && renderKeyCap('M', 'surface', true)}
                  </button>
                </div>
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

        {/* Right: Utility Buttons + Tactical Pings + Minimap + Notification Ladder strictly locked top-right */}
        <div
          data-testid="hud-top-right"
          className="hud-enter-top-3 relative shrink-0 justify-self-end flex items-start gap-1.5 sm:gap-2"
        >
          <div className="flex flex-col items-end gap-1.5">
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
                  key={activeHotkeyAnim ? `hk-btn-${activeHotkeyAnim.nonce}` : 'hk-btn-idle'}
                  type="button"
                  data-testid="hud-hotkeys-toggle"
                  data-hotkey-anim={
                    activeHotkeyAnim ? (activeHotkeyAnim.enabled ? 'on' : 'off') : ''
                  }
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onToggleHotkeyHints();
                  }}
                  aria-label={showHints ? 'Скрыть подсказки клавиш' : 'Показать подсказки клавиш'}
                  aria-pressed={showHints}
                  title={
                    showHints
                      ? 'Подсказки горячих клавиш [H]: ВКЛ (нажмите или H, чтобы скрыть)'
                      : 'Подсказки горячих клавиш [H]: ВЫКЛ (нажмите или H, чтобы показать)'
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
                  className={`relative w-7 h-7 sm:w-8 sm:h-8 rounded-md hover:brightness-95 active:scale-95 flex items-center justify-center cursor-pointer transition-all overflow-visible ${
                    activeHotkeyAnim
                      ? activeHotkeyAnim.enabled
                        ? 'hud-hotkey-btn-on'
                        : 'hud-hotkey-btn-off'
                      : ''
                  }`}
                >
                  {activeHotkeyAnim?.enabled && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 rounded-md border-2 border-[#E5B55C] hud-utility-ring"
                    />
                  )}
                  <Keyboard className="w-3.5 h-3.5 sm:w-4 sm:h-4 transition-transform duration-200" />
                </button>
              )}
              <button
                type="button"
                data-testid="hud-chat-toggle"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleChatHistory();
                }}
                aria-label="Журнал радио и уведомлений"
                aria-pressed={chatHistoryOpen}
                title="Журнал радио и важных событий [Enter]"
                style={
                  chatHistoryOpen
                    ? {
                        backgroundColor: 'rgba(201, 150, 59, 0.18)',
                        color: '#E5B55C',
                        border: '1px solid rgba(201, 150, 59, 0.52)',
                      }
                    : subBtnStyle
                }
                className="relative w-7 h-7 sm:w-8 sm:h-8 rounded-md hover:brightness-95 active:scale-95 transition-all flex items-center justify-center cursor-pointer overflow-visible"
              >
                <MessageSquare className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                {unreadChatCount > 0 && (
                  <span
                    data-testid="hud-chat-unread"
                    className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-0.5 rounded-full bg-[#EF4444] text-white font-mono-tabular text-[9px] font-bold leading-[14px] text-center shadow-sm"
                  >
                    {unreadChatCount > 9 ? '9+' : unreadChatCount}
                  </span>
                )}
                {showHints && !chatHistoryOpen && unreadChatCount === 0 && (
                  <span className="pointer-events-none absolute -bottom-1 -right-1 px-1 rounded-[3px] bg-[#14161A]/90 text-[#F6D68F] font-mono-tabular text-[7.5px] font-bold leading-[11px] border border-[#C9963B]/45">
                    ↵
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMute();
                }}
                aria-label={hud.muted ? 'Включить звук' : 'Выключить звук'}
                title="Звук"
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

            {hud.canPingAllies && !isObserverMode && (
              <div
                data-testid="hud-ping-strip"
                style={panelStyle}
                className="pointer-events-auto flex items-center gap-1 border rounded-lg p-1 shadow-sm"
              >
                <span
                  title="Быстрый контекстный сигнал союзникам: Alt + ЛКМ по карте или миникарте"
                  className="hidden sm:inline-flex items-center gap-1 pl-1 pr-0.5 text-[10px] font-bold tracking-wide"
                  style={{ color: palette.textMuted }}
                >
                  <Radio className="w-3 h-3" />
                  <span className="hidden xl:inline">Связь</span>
                </span>
                {(
                  [
                    {
                      kind: 'attack' as const,
                      label: 'Атака',
                      Icon: Swords,
                      title:
                        'Сигнал «Атака цели / сектора» — нажмите и кликните по карте или миникарте (быстро: Alt+ЛКМ по врагу)',
                    },
                    {
                      kind: 'defend' as const,
                      label: 'Защита',
                      Icon: Shield,
                      title:
                        'Сигнал «Защита / Нужна помощь» — нажмите и кликните по карте или миникарте (быстро: Alt+ЛКМ по своим)',
                    },
                    {
                      kind: 'rally' as const,
                      label: 'Сбор',
                      Icon: Flag,
                      title:
                        'Сигнал «Точка сбора» — нажмите и кликните по карте или миникарте (быстро: Alt+ЛКМ по земле)',
                    },
                  ] as const
                ).map(({ kind, label, Icon, title }) => {
                  const active = hud.pingMode === kind;
                  const accent = TACTICAL_PING_COLORS[kind];
                  return (
                    <button
                      key={kind}
                      type="button"
                      data-testid={`ping-btn-${kind}`}
                      aria-pressed={active}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onTogglePingMode(kind);
                      }}
                      title={title}
                      style={
                        active
                          ? {
                              backgroundColor: accent,
                              color: '#FFFFFF',
                              borderColor: accent,
                              boxShadow: `0 0 12px -2px ${accent}`,
                            }
                          : {
                              ...subBtnStyle,
                              borderColor: palette.panelBorder,
                            }
                      }
                      className={`h-6 sm:h-7 px-1.5 sm:px-2 rounded-md border text-[10.5px] font-semibold hover:brightness-105 active:scale-95 transition-all flex items-center gap-1 cursor-pointer ${
                        active ? 'hud-ping-active' : ''
                      }`}
                    >
                      <Icon
                        className="w-3 h-3 shrink-0"
                        style={{ color: active ? '#FFFFFF' : accent }}
                      />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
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
              onContextMenu={(e) => e.preventDefault()}
              onPointerDown={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                if (
                  hud.canPingAllies &&
                  !isObserverMode &&
                  e.button === 0 &&
                  (e.altKey || hud.pingMode !== null) &&
                  rect.width > 0 &&
                  rect.height > 0
                ) {
                  e.stopPropagation();
                  e.preventDefault();
                  minimapDragActiveRef.current = false;
                  const rx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                  const ry = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
                  engine.issueTacticalPingAt(
                    rx * engine.map.width,
                    ry * engine.map.height,
                    hud.pingMode ?? undefined
                  );
                  return;
                }
                if (e.button === 2 && hud.pingMode) {
                  e.stopPropagation();
                  e.preventDefault();
                  engine.cancelPingMode();
                  return;
                }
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
            {hud.activeNukes && hud.activeNukes.length > 0 && (
              <div className="flex flex-col gap-0.5 pt-1">
                {hud.activeNukes.map((nk, i) => (
                  <button
                    key={`${nk.faction}-${i}`}
                    type="button"
                    data-testid="minimap-nuke-alert"
                    onClick={() => engine.jumpCameraTo(nk.x, nk.y)}
                    title="Нажмите, чтобы перейти к зоне наведения ТЯО"
                    className="w-full px-1.5 py-0.5 rounded bg-[#7F1D1D] border border-[#EF4444]/85 text-[#FEF2F2] flex items-center justify-between gap-1 text-[9.5px] font-bold hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer animate-pulse"
                  >
                    <span className="inline-flex items-center gap-1 truncate">
                      <AlertTriangle className="w-2.5 h-2.5 text-[#FACC15] shrink-0" />
                      <span>УДАР ТЯО</span>
                    </span>
                    <span className="font-mono-tabular text-[#FDE047] shrink-0">
                      {nk.countdown.toFixed(1)}с
                    </span>
                  </button>
                ))}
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
                      style={{
                        ...toneStyle,
                        ...(n.accentColor
                          ? {
                              borderRightWidth: '3px',
                              borderRightColor: n.accentColor,
                            }
                          : {}),
                      }}
                      className="hud-notice-in pointer-events-none px-3 py-1.5 rounded-lg border text-[11.5px] font-semibold shadow-md backdrop-blur-sm text-right leading-snug"
                    >
                      {n.senderName && (
                        <div className="flex items-center justify-end gap-1.5 mb-0.5 text-[10px] font-bold tracking-wide opacity-90">
                          <Radio className="w-2.5 h-2.5 shrink-0" />
                          <span>{n.senderName}</span>
                          {n.senderTeam !== undefined && (
                            <span
                              className="font-mono-tabular px-1 rounded-[3px] text-[9px] font-bold leading-[13px]"
                              style={{
                                backgroundColor: `${TEAM_BADGE_COLORS[n.senderTeam]}26`,
                                color: TEAM_BADGE_COLORS[n.senderTeam],
                                border: `1px solid ${TEAM_BADGE_COLORS[n.senderTeam]}66`,
                              }}
                            >
                              К{n.senderTeam}
                            </span>
                          )}
                          {n.accentColor && (
                            <span
                              className="w-2 h-2 rounded-[2px] shrink-0 ring-1 ring-white/40"
                              style={{ backgroundColor: n.accentColor }}
                            />
                          )}
                        </div>
                      )}
                      <div>{n.text}</div>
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
          /* Left Column: Animated Production Queue Strip + Production & Construction Dock */
          <div className="flex flex-col gap-1.5 flex-1 min-w-0 max-w-[960px] pointer-events-none">
            {queueMounted && (() => {
              const queueItems = hasActiveQueue ? hud.productionQueue : displayedQueue;
              const headEta = computeProductionHeadEta(
                queueItems,
                hud.goldExact,
                hud.incomePerSec,
                hud.gameSpeed
              );
              const totalQueued = queueItems.reduce((acc, q) => acc + q.count, 0);
              const etaLabel = !headEta
                ? ''
                : hud.gameSpeed <= 0
                  ? 'Пауза'
                  : headEta.etaRealSec === null
                    ? '—'
                    : headEta.etaRealSec <= 0.1
                      ? '0с'
                      : headEta.etaRealSec < 10
                        ? `${headEta.etaRealSec.toFixed(1)}с`
                        : `${Math.ceil(headEta.etaRealSec)}с`;

              return (
                <div
                  data-testid="hud-production-queue-wrap"
                  className={`grid transition-[grid-template-rows,opacity,transform] duration-[220ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    hasActiveQueue
                      ? 'grid-rows-[1fr] opacity-100 translate-y-0'
                      : 'grid-rows-[0fr] opacity-0 translate-y-2 pointer-events-none'
                  }`}
                >
                  <div className="overflow-hidden min-h-0">
                    <div
                      data-testid="hud-production-queue"
                      style={panelStyle}
                      className="pointer-events-auto border rounded-xl px-2.5 py-1.5 shadow-md backdrop-blur-sm flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <div className="hidden sm:flex items-center gap-1.5 shrink-0 pr-1.5 border-r" style={{ borderColor: palette.panelBorder }}>
                          <span className="text-[10.5px] font-bold tracking-wide" style={{ color: palette.textMuted }}>
                            Очередь
                          </span>
                          <span
                            className="font-mono-tabular text-[10.5px] font-extrabold px-1 py-0.5 rounded"
                            style={{ backgroundColor: palette.panelSubBg, color: palette.textPrimary }}
                          >
                            {totalQueued}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 overflow-x-auto hud-scroll-x py-0.5 min-w-0 flex-1">
                          {queueItems.map((batch, qIdx) => {
                            const qSpec = UNIT_SPECS[batch.specId];
                            const isHead = qIdx === 0;
                            const autoSq = hud.unitAutoSquad[batch.specId];
                            return (
                              <button
                                key={batch.id}
                                type="button"
                                data-testid={`queue-batch-${qIdx}`}
                                data-spec-id={batch.specId}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  onCancelQueueItem(batch.id, e.ctrlKey || e.metaKey);
                                }}
                                onClick={(e) => e.currentTarget.blur()}
                                title={`${qSpec.name} (×${batch.count})${
                                  isHead && etaLabel ? ` · Следующий через ${etaLabel}` : ''
                                } · ПКМ — убрать 1 · Ctrl+ПКМ — убрать всю группу`}
                                style={{
                                  backgroundColor: palette.panelSubBg,
                                  borderColor: isHead ? '#E5B55C' : palette.panelBorder,
                                  color: palette.textPrimary,
                                  boxShadow: isHead
                                    ? '0 2px 10px -2px rgba(229, 181, 92, 0.35)'
                                    : undefined,
                                }}
                                className="hud-queue-chip-in relative h-[34px] shrink-0 rounded-lg border px-1.5 flex items-center gap-1 cursor-pointer hover:brightness-105 active:scale-95 transition-all overflow-hidden"
                              >
                                <UnitGlyph
                                  specId={batch.specId}
                                  accentColor={hud.playerColor}
                                  bodyColor={palette.unitBodyLight}
                                  size={20}
                                  className="shrink-0"
                                />
                                <span
                                  className="font-mono-tabular text-[10.5px] font-extrabold leading-none"
                                  style={{ color: isHead ? '#D97706' : palette.textPrimary }}
                                >
                                  ×{batch.count}
                                </span>
                                {isHead && headEta && (
                                  <span
                                    data-testid="queue-head-eta"
                                    className="font-mono-tabular text-[10px] font-bold px-1 py-0.5 rounded leading-none"
                                    style={{
                                      backgroundColor: palette.panelBg,
                                      color: palette.isDark ? '#FCD34D' : '#B45309',
                                    }}
                                  >
                                    {etaLabel}
                                  </span>
                                )}
                                {autoSq !== undefined && (
                                  <span
                                    className="font-mono-tabular text-[8.5px] font-extrabold px-1 rounded leading-tight"
                                    style={{
                                      backgroundColor: '#14161A',
                                      color: '#FCD34D',
                                    }}
                                  >
                                    #{autoSq}
                                  </span>
                                )}
                                {isHead && headEta && (
                                  <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px]"
                                    style={{ backgroundColor: palette.panelBorder }}
                                  >
                                    <span
                                      data-testid="queue-head-progress"
                                      className="block h-full origin-left transition-transform duration-200 ease-linear"
                                      style={{
                                        backgroundColor: '#E5B55C',
                                        transform: `scaleX(${headEta.progress})`,
                                      }}
                                    />
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div
                        className="hidden md:flex items-center text-[10px] font-medium whitespace-nowrap shrink-0"
                        style={{ color: palette.textMuted }}
                      >
                        ПКМ −1 · Ctrl+ПКМ отмена
                      </div>
                    </div>
                  </div>
                </div>
              );
            })()}

            <div
              ref={dockContainerRef}
              data-testid="hud-command-dock"
              style={panelStyle}
              className="hud-enter-bottom-1 pointer-events-auto w-full border rounded-xl p-2 sm:p-2.5 shadow-md flex flex-col gap-2"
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
                      Пехота<span className="hidden 2xl:inline"> (12)</span>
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
                      Техника<span className="hidden 2xl:inline"> (12)</span>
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
                      ВВС<span className="hidden 2xl:inline"> (12)</span>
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
                    title="Стройка [F] — повторное нажатие перелистывает страницу"
                    style={{ color: tab === 'build' ? '#FFFFFF' : palette.textMuted }}
                    className="relative z-10 inline-flex items-center gap-0.5 xl:gap-1 px-1 xl:px-2 py-1 rounded-md text-[10.5px] xl:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Hammer className="w-3.5 h-3.5 shrink-0 hidden xl:inline-block" />
                    <span>
                      Стройка<span className="hidden 2xl:inline"> (12)</span>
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
                        title="Следующая страница [Shift / Mouse5]"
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

            {/* Row 2: Subclass Header + Units or Buildings Grid (6 fixed-height slots: Z X C V B N) */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2 px-0.5 text-[10px] font-semibold">
                <span
                  data-testid="dock-page-subtitle"
                  className="truncate tracking-wide uppercase"
                  style={{ color: palette.textMuted }}
                >
                  {DOCK_PAGE_TITLES[tab]?.[safePage] ?? DOCK_PAGE_TITLES[tab]?.[0]}
                </span>
                <span className="font-mono-tabular shrink-0" style={{ color: palette.textMuted }}>
                  Штаб Ур. {hud.econLevel + 1}/6
                </span>
              </div>

              <div
                key={`${tab}-${safePage}`}
                className={pageDir === 'prev' ? 'hud-page-prev' : 'hud-page-next'}
              >
                {tab !== 'build' ? (
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                    {visibleUnits.map((u, idx) => {
                      const reqLevel = u.requiredEconLevel ?? 0;
                      const levelLocked = hud.econLevel < reqLevel;
                      const canAfford = !hud.playerHqDestroyed && !levelLocked && hud.gold >= u.cost;
                      const keyLabel = slotKeys[idx];
                      const isSlotAnim =
                        activeDockAnim &&
                        activeDockAnim.tab === tab &&
                        activeDockAnim.page === safePage &&
                        activeDockAnim.slotIdx === idx;
                      const isBatchBuy = Boolean(
                        isSlotAnim && activeDockAnim.kind === 'buy' && activeDockAnim.isBatch
                      );
                      const queuedCount = isSlotAnim ? activeDockAnim.queuedCount ?? 0 : 0;
                      const cardAnimClass = isSlotAnim
                        ? activeDockAnim.kind === 'buy'
                          ? activeDockAnim.isBatch
                            ? 'hud-card-batch-buy'
                            : 'hud-card-buy'
                          : queuedCount > 0
                            ? 'hud-card-queued'
                            : 'hud-card-nogold'
                        : '';
                      const assignedSquad = hud.unitAutoSquad[u.id] ?? null;
                      const isAutoMenuOpen = activeAutoSpecId === u.id;
                      const roleTag = u.isSignaler
                        ? 'Связной'
                        : u.isStealth
                          ? 'Скрытный'
                          : u.requiresDeploy
                            ? 'Осадная'
                            : u.healAuraRadius
                              ? 'Лечение'
                              : u.canRepair
                                ? 'Ремонт'
                                : u.transportCapacity
                                  ? `Десант (${u.transportCapacity})`
                                  : u.damageType === 'thermal'
                                    ? 'Термобар'
                                    : u.damageType === 'aa'
                                      ? 'ПВО'
                                      : u.damageType === 'explosive' && u.arcing
                                        ? 'Арт/Фугас'
                                        : u.damageType === 'ap'
                                          ? 'ПТ/Броня'
                                          : u.subType === 'plane'
                                            ? 'Самолёт'
                                            : u.subType === 'attack_heli'
                                              ? 'Вертолёт'
                                              : u.subType === 'car'
                                                ? 'Разведка'
                                                : u.subType === 'tank'
                                                  ? 'Танк'
                                                  : 'Стрелковый';
                      return (
                        <div
                          key={isSlotAnim ? `${u.id}-${activeDockAnim.nonce}` : u.id}
                          data-autosquad-root={isAutoMenuOpen ? '1' : undefined}
                          className={`relative rounded-lg hud-unit-card-shell ${cardAnimClass} ${
                            hud.playerHqDestroyed ? 'is-disabled' : ''
                          }`}
                        >
                          <button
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
                                : levelLocked
                                  ? `${u.name} (${u.cost} з) — требуется штаб ур. ${reqLevel + 1}`
                                  : `${u.name} (${u.cost} з) [${keyLabel}] — нанять 1 (при нехватке золота — в очередь), [Shift+${keyLabel}] ×5 · ${u.role}. Силён: ${u.strengths}. Слаб: ${u.weaknesses}`
                            }
                            style={{
                              backgroundColor: canAfford ? palette.panelBg : palette.panelSubBg,
                              borderColor: isBatchBuy
                                ? '#F59E0B'
                                : queuedCount > 0
                                  ? '#E5B55C'
                                  : palette.panelBorder,
                              color: palette.textPrimary,
                            }}
                            className={`relative w-full overflow-visible min-h-[54px] flex flex-col items-start justify-between p-2 rounded-lg border text-left transition-[background-color,border-color,box-shadow,opacity] duration-150 ${
                              hud.playerHqDestroyed
                                ? 'opacity-45 cursor-not-allowed'
                                : levelLocked
                                  ? 'opacity-55 hover:opacity-75 cursor-pointer'
                                  : canAfford
                                    ? 'cursor-pointer'
                                    : 'opacity-75 hover:opacity-95 cursor-pointer'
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
                            {queuedCount > 0 && (
                              <span
                                data-testid="dock-queued-pop"
                                className="hud-batch-pop pointer-events-none absolute -top-3 left-1 z-20 px-1.5 py-0.5 rounded-md bg-[#14161A] text-[#FDE68A] border border-[#E5B55C]/75 font-mono-tabular text-[9.5px] font-extrabold leading-none shadow-md"
                              >
                                +{queuedCount} оч.
                              </span>
                            )}
                            <div className="w-full flex items-center justify-between gap-1">
                              <span className="text-[11px] font-bold truncate">{u.shortName}</span>
                              {levelLocked ? (
                                <span
                                  data-testid={`dock-lock-${u.id}`}
                                  className="inline-flex items-center gap-0.5 font-mono-tabular text-[10px] font-bold text-[#F59E0B] shrink-0"
                                >
                                  <Lock className="w-2.5 h-2.5" />
                                  <span>Ур.{reqLevel + 1}</span>
                                </span>
                              ) : (
                                <span
                                  className={`font-mono-tabular text-[11px] font-bold ${
                                    canAfford ? 'text-[#D97706]' : 'text-[#EF4444]/85'
                                  }`}
                                >
                                  {u.cost}
                                </span>
                              )}
                            </div>
                            <div className="w-full flex items-center justify-between gap-1 mt-1 min-h-[17px] pr-[26px]">
                              <span
                                className="text-[10px] truncate"
                                style={{ color: palette.textMuted }}
                              >
                                {roleTag}
                              </span>
                              {keyLabel && renderKeyCap(keyLabel, 'surface', false)}
                            </div>
                          </button>

                          {/* Compact Auto-Squad Tag Badge (bottom-right of unit card, aligned with Z..N cap) */}
                          <button
                            ref={(el) => {
                              autoSquadBtnRefs.current[u.id] = el;
                            }}
                            type="button"
                            data-testid={`unit-autosquad-${u.id}`}
                            data-autosquad-badge="1"
                            data-autosquad-root="1"
                            data-autosquad-spec={u.id}
                            disabled={hud.playerHqDestroyed}
                            onClick={(e) => {
                              e.stopPropagation();
                              e.currentTarget.blur();
                              if (isAutoMenuOpen) {
                                closeAutoSquadMenu();
                              } else {
                                openAutoSquadForBtn(u.id, e.currentTarget);
                              }
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              onSetUnitAutoSquad(u.id, null);
                              if (isAutoMenuOpen) closeAutoSquadMenu();
                            }}
                            title={`Авто-отряд для «${u.shortName}»: ${
                              assignedSquad ? `#${assignedSquad}` : 'не задан'
                            } · ЛКМ — выбрать (— или 1–9) · ПКМ — сбросить · Колесо — сменить`}
                            style={
                              assignedSquad !== null
                                ? {
                                    backgroundColor: '#14161A',
                                    borderColor: isAutoMenuOpen ? hud.playerColor : '#E5B55C',
                                    color: '#FCD34D',
                                    boxShadow: isAutoMenuOpen
                                      ? `0 0 0 1.5px ${hud.playerColor}80`
                                      : undefined,
                                  }
                                : {
                                    backgroundColor: palette.panelSubBg,
                                    borderColor: isAutoMenuOpen
                                      ? hud.playerColor
                                      : palette.panelBorder,
                                    color: palette.textMuted,
                                    boxShadow: isAutoMenuOpen
                                      ? `0 0 0 1.5px ${hud.playerColor}66`
                                      : undefined,
                                  }
                            }
                            className={`hud-autosquad-btn absolute bottom-[6px] right-[6px] z-10 h-[17px] min-w-[22px] px-1 rounded border font-mono-tabular text-[9.5px] font-extrabold leading-none flex items-center justify-center ${
                              hud.playerHqDestroyed
                                ? 'opacity-40 cursor-not-allowed'
                                : 'cursor-pointer'
                            }`}
                          >
                            <span key={assignedSquad ?? 'none'} className="hud-autosquad-pop">
                              {assignedSquad !== null ? `#${assignedSquad}` : '—'}
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                    {visibleBuildings.map((b, idx) => {
                      const active = hud.buildMode === b.id;
                      const reqLevel = b.requiredEconLevel ?? 0;
                      const levelLocked = hud.econLevel < reqLevel;
                      const builtCount = hud.buildingCounts?.[b.id] ?? 0;
                      const atLimit = b.maxPerFaction !== undefined && builtCount >= b.maxPerFaction;
                      const canAfford = !hud.playerHqDestroyed && !levelLocked && !atLimit && hud.gold >= b.cost;
                      const keyLabel = slotKeys[idx];
                      const roleTag =
                        b.garrisonCapacity > 0
                          ? `Гарнизон: ${b.garrisonCapacity}`
                          : b.id === 'extractor'
                            ? '+1.5 з/с · Взрыв'
                            : b.id === 'relay_post'
                              ? 'Сфера влияния'
                              : b.id === 'radar_station'
                                ? 'РЛС · 425px'
                                : b.repairsVehicles
                                  ? 'Рембаза'
                                  : b.id === 'artillery_pos'
                                    ? 'Гаубица · 560'
                                    : b.id === 'pro_station'
                                      ? 'Купол ПРО'
                                      : b.id === 'missile_silo'
                                        ? `ПКР · ${b.launchCost ?? 40}з`
                                        : b.id === 'nuke_silo'
                                          ? `ТЯО · ${b.launchCost ?? 120}з`
                                          : b.attackType === 'aa'
                                            ? 'ПВО-башня'
                                            : b.attackType === 'ap'
                                              ? 'ПТ-пушка'
                                              : b.attackDamage > 0
                                                ? 'Пулемёт ДОТ'
                                                : 'Укрепление';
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
                              : levelLocked
                                ? `${b.name} (${b.cost} з) — требуется штаб ур. ${reqLevel + 1}`
                                : atLimit
                                  ? `${b.name} — достигнут лимит (${builtCount}/${b.maxPerFaction})`
                                  : `${b.name} (${b.cost} з, ${b.buildTime}с) [${keyLabel}]: ${b.description}`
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
                                  borderColor: atLimit ? 'rgba(239, 68, 68, 0.45)' : palette.panelBorder,
                                }
                          }
                          className={`min-h-[54px] flex flex-col items-start justify-between p-2 rounded-lg border text-left transition-all duration-150 ${
                            hud.playerHqDestroyed
                              ? 'opacity-45 cursor-not-allowed'
                              : levelLocked || atLimit
                                ? 'opacity-55 hover:opacity-75 cursor-pointer'
                                : !active && !canAfford
                                  ? 'opacity-65 cursor-pointer'
                                  : 'hover:-translate-y-[1px] active:scale-[0.97] cursor-pointer'
                          }`}
                        >
                          <div className="w-full flex items-center justify-between gap-1">
                            <span className="text-[11px] font-bold truncate">{b.shortName}</span>
                            {levelLocked ? (
                              <span
                                data-testid={`dock-lock-${b.id}`}
                                className="inline-flex items-center gap-0.5 font-mono-tabular text-[10px] font-bold text-[#F59E0B] shrink-0"
                              >
                                <Lock className="w-2.5 h-2.5" />
                                <span>Ур.{reqLevel + 1}</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 shrink-0">
                                {b.maxPerFaction !== undefined && (
                                  <span
                                    data-testid={`dock-limit-${b.id}`}
                                    className="font-mono-tabular text-[9px] font-bold px-1 rounded"
                                    style={{
                                      backgroundColor: active
                                        ? 'rgba(255,255,255,0.2)'
                                        : atLimit
                                          ? 'rgba(239,68,68,0.18)'
                                          : palette.panelSubBg,
                                      color: active ? '#FFFFFF' : atLimit ? '#EF4444' : palette.textMuted,
                                    }}
                                  >
                                    {builtCount}/{b.maxPerFaction}
                                  </span>
                                )}
                                <span
                                  className={`font-mono-tabular text-[11px] font-bold ${
                                    active ? 'text-white' : canAfford ? 'text-[#D97706]' : 'text-[#EF4444]/75'
                                  }`}
                                >
                                  {b.cost}
                                </span>
                              </span>
                            )}
                          </div>
                          <div className="w-full flex items-center justify-between gap-1 mt-1 min-h-[16px]">
                            <span
                              className="text-[10px] truncate"
                              style={{ color: active ? 'rgba(255,255,255,0.9)' : palette.textMuted }}
                            >
                              {roleTag}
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
            </div>
          </div>
        )}

        {/* Right Column: Compact Bottom-Right Patrol Guidance + Smart Inspector (never bloats or obscures center) */}
        <div className="flex flex-col items-end gap-1.5 w-full lg:w-[384px] xl:w-[432px] shrink-0">
          {!isObserverMode && hud.patrolMode && hud.phase === 'playing' && (
            <div
              data-testid="hud-patrol-banner"
              style={{
                backgroundColor: palette.isDark
                  ? 'rgba(11, 25, 36, 0.94)'
                  : 'rgba(240, 253, 255, 0.96)',
                borderColor: palette.isDark
                  ? 'rgba(34, 211, 238, 0.55)'
                  : 'rgba(8, 145, 178, 0.45)',
                color: palette.textPrimary,
              }}
              className="hud-notice-in pointer-events-auto w-full px-2.5 py-1.5 rounded-lg border shadow-md backdrop-blur-sm flex items-center justify-between gap-1.5 text-[10.5px] font-semibold"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <Route
                  className="w-3.5 h-3.5 shrink-0"
                  style={{ color: palette.isDark ? '#22D3EE' : '#0891B2' }}
                />
                <span className="truncate">
                  Патруль ({hud.patrolDraftCount}/48): ЛКМ — старт · Ctrl — цепочка
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {hud.patrolDraftCount >= 2 && (
                  <button
                    type="button"
                    data-testid="patrol-commit-btn"
                    onClick={(e) => {
                      e.currentTarget.blur();
                      engine.commitPatrolDraft();
                    }}
                    className="px-2 py-0.5 rounded bg-[#0891B2] text-white text-[10px] font-bold hover:brightness-110 active:scale-95 transition-all cursor-pointer"
                  >
                    Старт ({hud.patrolDraftCount})
                  </button>
                )}
                <button
                  type="button"
                  data-testid="patrol-cancel-btn"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    engine.cancelPatrolMode();
                  }}
                  style={{
                    backgroundColor: palette.panelSubBg,
                    color: palette.textMuted,
                    borderColor: palette.panelBorder,
                  }}
                  className="px-2 py-0.5 rounded border text-[10px] font-semibold hover:opacity-90 active:scale-95 transition-all cursor-pointer"
                >
                  Отмена
                </button>
              </div>
            </div>
          )}

          {!isObserverMode && hud.abilityAimMode && hud.phase === 'playing' && (() => {
            const isStrikeMode =
              hud.abilityAimMode === 'tactical_missile' ||
              hud.abilityAimMode === 'silo_missile' ||
              hud.abilityAimMode === 'silo_nuke';
            const isNukeMode = hud.abilityAimMode === 'silo_nuke';
            return (
              <div
                data-testid="hud-ability-aim-banner"
                style={{
                  backgroundColor: isStrikeMode
                    ? palette.isDark
                      ? 'rgba(46, 16, 18, 0.94)'
                      : 'rgba(254, 242, 242, 0.96)'
                    : palette.isDark
                      ? 'rgba(11, 28, 36, 0.94)'
                      : 'rgba(240, 253, 250, 0.96)',
                  borderColor: isNukeMode
                    ? 'rgba(250, 204, 21, 0.78)'
                    : isStrikeMode
                      ? 'rgba(239, 68, 68, 0.65)'
                      : 'rgba(20, 184, 166, 0.6)',
                  color: palette.textPrimary,
                }}
                className="hud-notice-in pointer-events-auto w-full px-2.5 py-1.5 rounded-lg border shadow-md backdrop-blur-sm flex items-center justify-between gap-1.5 text-[10.5px] font-semibold"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {isNukeMode ? (
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-[#FACC15]" />
                  ) : isStrikeMode ? (
                    <Rocket className="w-3.5 h-3.5 shrink-0 text-[#EF4444]" />
                  ) : (
                    <Radar className="w-3.5 h-3.5 shrink-0 text-[#14B8A6]" />
                  )}
                  <span className="truncate">
                    {hud.abilityAimMode === 'silo_nuke'
                      ? 'ТЯО: кликните ЛКМ СТРОГО внутри активной Прокси-зоны'
                      : hud.abilityAimMode === 'silo_missile'
                        ? 'ПКР: кликните ЛКМ по цели (920px или Прокси-зона)'
                        : hud.abilityAimMode === 'tactical_missile'
                          ? 'Кликните ЛКМ по цели для удара ракетой'
                          : hud.abilityAimMode === 'orbital'
                            ? 'ЛКМ по карте: Орбитальный скан (15с)'
                            : 'ЛКМ по карте: развернуть Прокси-зону'}
                  </span>
                </div>
                <button
                  type="button"
                  data-testid="ability-aim-cancel-btn"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onCancelAbilityAim?.();
                  }}
                  style={{
                    backgroundColor: palette.panelSubBg,
                    color: palette.textMuted,
                    borderColor: palette.panelBorder,
                  }}
                  className="px-2 py-0.5 rounded border text-[10px] font-semibold hover:opacity-90 active:scale-95 transition-all cursor-pointer shrink-0"
                >
                  Отмена
                </button>
              </div>
            );
          })()}

          <div
            data-testid="hud-inspector"
            style={panelStyle}
            className="hud-enter-bottom-2 pointer-events-auto w-full max-h-[372px] border rounded-xl p-2.5 sm:p-3 shadow-md flex flex-col gap-1.5 overflow-hidden"
          >
          {hud.selectedSummary ? (
            <div
              key={`${hud.selectedSummary.kind ?? 'sel'}-${hud.selectedSummary.title}`}
              className="hud-inspector-swap flex flex-col gap-1.5 min-h-0 overflow-y-auto hud-scroll-y pr-0.5"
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

              {/* Construction Progress Bar (Buildings under construction) */}
              {hud.selectedSummary.underConstruction && (
                <div
                  data-testid="inspector-build-progress"
                  className="flex flex-col gap-1 pt-0.5"
                >
                  <div className="flex items-center justify-between text-[10px] font-semibold">
                    <span className="text-[#F59E0B] flex items-center gap-1">
                      <Hammer className="w-3 h-3" />
                      <span>Возведение объекта</span>
                    </span>
                    <span className="font-mono-tabular text-[#F59E0B]">
                      {Math.round((hud.selectedSummary.buildProgress ?? 0) * 100)}%
                    </span>
                  </div>
                  <div
                    className="h-1.5 w-full rounded-sm overflow-hidden"
                    style={{ backgroundColor: palette.panelSubBg }}
                  >
                    <div
                      className="h-full rounded-sm transition-all duration-200"
                      style={{
                        width: `${Math.round((hud.selectedSummary.buildProgress ?? 0) * 100)}%`,
                        backgroundColor: '#F59E0B',
                      }}
                    />
                  </div>
                </div>
              )}

              {/* State 3: Multi-Unit Grouped Composition Chips (clickable to isolate type!) */}
              {hud.selectedSummary.kind === 'group' &&
                hud.selectedSummary.unitGroups &&
                hud.selectedSummary.unitGroups.length > 0 && (
                  <div
                    data-testid="inspector-group-chips"
                    className="grid grid-cols-2 sm:grid-cols-3 gap-1 max-h-[78px] overflow-y-auto hud-scroll-y pr-0.5 py-0.5"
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
                hud.selectedSummary.skyAltitudeLabel ||
                hud.selectedSummary.isStealth ||
                hud.selectedSummary.hqTerritoryRadius !== undefined ||
                hud.selectedSummary.passengersCap ||
                hud.selectedSummary.cargoLabel ||
                hud.selectedSummary.radarBoosted ||
                hud.selectedSummary.ewJammed ||
                hud.selectedSummary.siloCooldown !== undefined ||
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
                  {hud.selectedSummary.skyAltitudeLabel && (
                    <span
                      data-testid="inspector-sky-altitude"
                      className="font-semibold"
                      style={{ color: palette.isDark ? '#67E8F9' : '#0284C7' }}
                    >
                      Эшелон: {hud.selectedSummary.skyAltitudeLabel}
                    </span>
                  )}
                  {hud.selectedSummary.isStealth && (
                    <span
                      data-testid="inspector-stealth-status"
                      className="inline-flex items-center gap-1 font-semibold"
                      style={{
                        color: hud.selectedSummary.stealthRevealed ? '#EF4444' : '#38BDF8',
                      }}
                    >
                      {hud.selectedSummary.stealthRevealed ? (
                        <Eye className="w-3 h-3" />
                      ) : (
                        <EyeOff className="w-3 h-3" />
                      )}
                      <span>
                        {hud.selectedSummary.stealthRevealed ? 'Раскрыт!' : 'Скрыт в тени'}
                      </span>
                    </span>
                  )}
                  {hud.selectedSummary.hqTerritoryRadius !== undefined && (
                    <span>
                      Сфера:{' '}
                      <strong className="font-mono-tabular">
                        {hud.selectedSummary.hqTerritoryRadius}px
                      </strong>
                    </span>
                  )}
                  {hud.selectedSummary.inCover && (() => {
                    const pct = Math.round((hud.selectedSummary.coverBonus ?? 0.25) * 100);
                    const kind = hud.selectedSummary.coverKind;
                    const label =
                      kind === 'bunker'
                        ? `Блиндаж (-${pct}%)`
                        : kind === 'forest'
                          ? `Лес (-${pct}%)`
                          : kind === 'crater'
                            ? `Кратер (-${pct}%)`
                            : kind === 'ruins'
                              ? `Руины (-${pct}%)`
                              : kind === 'rubble'
                                ? `Камни (-${pct}%)`
                                : `Укрытие (-${pct}%)`;
                    const tip =
                      kind === 'bunker'
                        ? `Гарнизон укрепления: входящий урон снижен на ${pct}%`
                        : kind === 'forest'
                          ? `Лесной массив: пехота получает -${pct}% прямого урона (выжигается огнём и тяжёлыми снарядами)`
                          : kind === 'crater'
                            ? `Крупная воронка: пехота получает -${pct}% урона от пуль и прямого огня`
                            : kind === 'ruins'
                              ? `Руины строения: пехота получает -${pct}% защиты от прямого огня`
                              : `Каменная россыпь: пехота получает -${pct}% защиты от прямого огня`;
                    return (
                      <span
                        data-testid="inspector-cover-badge"
                        title={tip}
                        className="text-[#10B981] font-semibold cursor-help"
                      >
                        {label}
                      </span>
                    );
                  })()}
                  {hud.selectedSummary.inForest && !hud.selectedSummary.inCover && (
                    <span
                      data-testid="inspector-forest-slow"
                      title="Лесной массив: техника движется через лес с замедлением 40%"
                      className="font-semibold cursor-help"
                      style={{ color: palette.isDark ? '#FBBF24' : '#B45309' }}
                    >
                      Сквозь лес (-40% скор.)
                    </span>
                  )}
                  {hud.selectedSummary.inShallows && (
                    <span
                      data-testid="inspector-shallows-slow"
                      title="Мелководье / брод: наземные подразделения замедляются на 25%"
                      className="font-semibold cursor-help"
                      style={{ color: palette.isDark ? '#38BDF8' : '#0284C7' }}
                    >
                      Брод (-25% скор.)
                    </span>
                  )}
                  {hud.selectedSummary.onPlateau && (
                    <span
                      title="Возвышенность: +20% к дальности стрельбы и +18% к урону сверху вниз"
                      style={{ color: hud.playerColor }}
                      className="font-semibold cursor-help"
                    >
                      Высота (+20%)
                    </span>
                  )}
                  {hud.selectedSummary.radarBoosted && (
                    <span
                      data-testid="inspector-radar-boost"
                      className="font-semibold"
                      style={{ color: palette.isDark ? '#22D3EE' : '#0891B2' }}
                    >
                      РЛС (+22%)
                    </span>
                  )}
                  {hud.selectedSummary.ewJammed && (
                    <span
                      data-testid="inspector-ew-jammed"
                      className="font-semibold"
                      style={{ color: palette.isDark ? '#C084FC' : '#7E22CE' }}
                    >
                      Помехи РЭБ
                    </span>
                  )}
                  {hud.selectedSummary.cargoLabel ? (
                    <span data-testid="inspector-cargo-label">
                      Десант: <strong className="font-mono-tabular">{hud.selectedSummary.cargoLabel}</strong>
                    </span>
                  ) : hud.selectedSummary.passengersCap !== undefined ? (
                    <span>
                      Десант:{' '}
                      <strong className="font-mono-tabular">
                        {hud.selectedSummary.passengersCount}/{hud.selectedSummary.passengersCap}
                      </strong>
                    </span>
                  ) : null}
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

              {/* Multi-Weapon Readouts with Live Cooldowns */}
              {hud.selectedSummary.weapons && hud.selectedSummary.weapons.length > 0 && (
                <div
                  data-testid="inspector-weapons"
                  className="grid grid-cols-1 sm:grid-cols-2 gap-1 pt-1 border-t"
                  style={{ borderColor: palette.panelBorder }}
                >
                  {hud.selectedSummary.weapons.map((w) => {
                    const ready = w.cooldownLeft <= 0.05;
                    const ratio =
                      w.reloadTime > 0
                        ? Math.max(0, Math.min(1, 1 - w.cooldownLeft / w.reloadTime))
                        : 1;
                    return (
                      <div
                        key={w.id}
                        style={{
                          backgroundColor: palette.panelSubBg,
                          borderColor: palette.panelBorder,
                        }}
                        className="rounded-md border px-2 py-1 flex flex-col gap-0.5"
                      >
                        <div className="flex items-center justify-between gap-1 text-[10px] font-bold leading-tight">
                          <span className="truncate">{w.name}</span>
                          <span
                            className="font-mono-tabular shrink-0"
                            style={{ color: ready ? '#10B981' : '#F59E0B' }}
                          >
                            {ready ? 'Готов' : `${w.cooldownLeft.toFixed(1)}с`}
                          </span>
                        </div>
                        <div
                          className="flex items-center justify-between text-[9.5px] font-mono-tabular"
                          style={{ color: palette.textMuted }}
                        >
                          <span>
                            {w.damage} ур. · {w.damageTypeLabel}
                          </span>
                          <span>{w.range}px</span>
                        </div>
                        <div
                          className="h-1 w-full rounded-sm overflow-hidden"
                          style={{ backgroundColor: palette.panelBg }}
                        >
                          <div
                            className="h-full rounded-sm transition-all duration-150"
                            style={{
                              width: `${Math.round(ratio * 100)}%`,
                              backgroundColor: ready ? '#10B981' : '#F59E0B',
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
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

              {/* Active Unit Abilities: Signaler Proxy [K] & Howitzer Deploy/Pack [K] */}
              {!isObserverMode &&
                (hud.selectedSummary.kind === 'unit' || hud.selectedSummary.kind === 'group') &&
                (hud.selectedSummary.faction === 'player' || hud.selectedSummary.kind === 'group') && (
                  <>
                    {hud.selectedSummary.isSignaler && (
                      <button
                        type="button"
                        data-testid="inspector-proxy-btn"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onTriggerAbility?.();
                        }}
                        style={
                          hud.abilityAimMode === 'proxy'
                            ? {
                                backgroundColor: '#0891B2',
                                borderColor: '#22D3EE',
                                color: '#FFFFFF',
                              }
                            : (hud.selectedSummary.proxyCooldown ?? 0) > 0
                              ? {
                                  backgroundColor: palette.panelSubBg,
                                  borderColor: palette.panelBorder,
                                  color: palette.textMuted,
                                }
                              : {
                                  backgroundColor: '#0E7490',
                                  borderColor: '#06B6D4',
                                  color: '#FFFFFF',
                                }
                        }
                        className="inline-flex items-center justify-between gap-2 py-1 px-2.5 rounded-md border text-[10.5px] font-semibold hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Radar className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {hud.abilityAimMode === 'proxy'
                              ? 'Клик по карте для Прокси...'
                              : (hud.selectedSummary.proxyCooldown ?? 0) > 0
                                ? `Прокси на КД (${hud.selectedSummary.proxyCooldown}с)`
                                : 'Развернуть Прокси-зону'}
                          </span>
                        </span>
                        {renderKeyCap('K', hud.abilityAimMode === 'proxy' || (hud.selectedSummary.proxyCooldown ?? 0) <= 0 ? 'onDark' : 'surface', true)}
                      </button>
                    )}

                    {hud.selectedSummary.requiresDeploy && (
                      <button
                        type="button"
                        data-testid="inspector-deploy-btn"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onTriggerAbility?.();
                        }}
                        style={
                          hud.selectedSummary.deployState === 'deployed'
                            ? {
                                backgroundColor: '#D97706',
                                borderColor: '#FBBF24',
                                color: '#FFFFFF',
                              }
                            : {
                                backgroundColor: '#14161A',
                                borderColor: '#F59E0B',
                                color: '#FDE68A',
                              }
                        }
                        className="inline-flex items-center justify-between gap-2 py-1 px-2.5 rounded-md border text-[10.5px] font-semibold hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Anchor className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {hud.selectedSummary.deployState === 'deployed'
                              ? 'Развёрнута · Свернуть на марш'
                              : hud.selectedSummary.deployState === 'deploying'
                                ? `Раскладывание (${Math.round((hud.selectedSummary.deployProgress ?? 0) * 100)}%)`
                                : hud.selectedSummary.deployState === 'packing'
                                  ? 'Сворачивание опор...'
                                  : 'Походный строй · Развернуть опоры'}
                          </span>
                        </span>
                        {renderKeyCap('K', 'onDark', true)}
                      </button>
                    )}
                  </>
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

              {/* Building Silo Launch Controls [K] (Missile Silo & Nuke Silo) */}
              {!isObserverMode &&
                hud.selectedSummary.kind === 'building' &&
                hud.selectedSummary.faction === 'player' &&
                !hud.selectedSummary.underConstruction &&
                (hud.selectedSummary.buildingType === 'missile_silo' ||
                  hud.selectedSummary.buildingType === 'nuke_silo') && (() => {
                  const isNuke = hud.selectedSummary.buildingType === 'nuke_silo';
                  const cd = hud.selectedSummary.siloCooldown ?? 0;
                  const cost = hud.selectedSummary.launchCost ?? (isNuke ? 120 : 40);
                  const aimingThis =
                    hud.abilityAimMode === (isNuke ? 'silo_nuke' : 'silo_missile');
                  const hasGold = hud.gold >= cost;
                  const ready = cd <= 0 && hasGold && (!isNuke || Boolean(hud.selectedSummary.canFireSiloNow));
                  return (
                    <div className="flex flex-col gap-1">
                      <button
                        type="button"
                        data-testid="inspector-silo-launch-btn"
                        onClick={(e) => {
                          e.currentTarget.blur();
                          onTriggerAbility?.();
                        }}
                        style={
                          aimingThis
                            ? {
                                backgroundColor: isNuke ? '#DC2626' : '#EA580C',
                                borderColor: '#FACC15',
                                color: '#FFFFFF',
                              }
                            : ready
                              ? {
                                  backgroundColor: isNuke ? '#B91C1C' : '#C2410C',
                                  borderColor: isNuke ? '#F87171' : '#FB923C',
                                  color: '#FFFFFF',
                                }
                              : {
                                  backgroundColor: palette.panelSubBg,
                                  borderColor: palette.panelBorder,
                                  color: palette.textMuted,
                                }
                        }
                        className="inline-flex items-center justify-between gap-2 py-1 px-2.5 rounded-md border text-[10.5px] font-semibold hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Rocket className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {aimingThis
                              ? 'Укажите цель на карте...'
                              : cd > 0
                                ? `Перезарядка шахты (${Math.ceil(cd)}с)`
                                : !hasGold
                                  ? `Нужно ${cost} з для пуска`
                                  : isNuke
                                    ? `ПУСК ТЯО (${cost} з)`
                                    : `Запуск ПКР (${cost} з)`}
                          </span>
                        </span>
                        {renderKeyCap('K', aimingThis || ready ? 'onDark' : 'surface', true)}
                      </button>
                      {isNuke && cd <= 0 && hasGold && !hud.selectedSummary.canFireSiloNow && (
                        <div className="text-[10px] font-semibold text-[#F59E0B]">
                          Для пуска ТЯО нужна активная Прокси-зона (Связник [K] или Орбитальный скан)
                        </div>
                      )}
                    </div>
                  );
                })()}

              {/* HQ Roof Specialization Tree & Active Ability [K] */}
              {!isObserverMode &&
                hud.selectedSummary.kind === 'hq' &&
                hud.selectedHqFaction === 'player' &&
                !hud.playerHqDestroyed && (() => {
                  const econLvl = hud.selectedSummary.econLevel ?? hud.econLevel;
                  const branchId = hud.selectedSummary.hqBranch ?? null;
                  const finalId = hud.selectedSummary.hqFinal ?? null;
                  const branchSpec = branchId ? HQ_BRANCH_SPECS[branchId] : null;
                  const finalSpec = finalId ? HQ_FINAL_SPECS[finalId] : null;
                  const cd = hud.selectedSummary.hqSpecialCooldown ?? 0;

                  return (
                    <div
                      data-testid="hq-specialization-panel"
                      className="pt-1.5 border-t flex flex-col gap-1.5"
                      style={{ borderColor: palette.panelBorder }}
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className="inline-flex items-center gap-1 font-bold">
                          <Compass className="w-3 h-3 text-[#C9963B]" />
                          <span>Крыша штаба</span>
                        </span>
                        <span className="font-mono-tabular" style={{ color: palette.textMuted }}>
                          {finalSpec
                            ? finalSpec.name
                            : branchSpec
                              ? `${branchSpec.name} · Финал с 5 ур.`
                              : econLvl >= 2
                                ? 'Выберите ветку (1 раз)'
                                : 'Ветка откроется на 3 ур.'}
                        </span>
                      </div>

                      {!branchId && econLvl >= 2 && (
                        <div className="grid grid-cols-3 gap-1">
                          {HQ_BRANCH_LIST.map((b) => (
                            <button
                              key={b.id}
                              type="button"
                              data-testid={`hq-branch-${b.id}`}
                              onClick={(e) => {
                                e.currentTarget.blur();
                                onSelectHqBranch?.(b.id);
                              }}
                              title={`${b.name}: ${b.detail}`}
                              style={{
                                backgroundColor: palette.panelSubBg,
                                borderColor: `${b.accent}70`,
                                color: palette.textPrimary,
                              }}
                              className="p-1.5 rounded-md border text-left hover:brightness-110 active:scale-[0.97] transition-all cursor-pointer flex flex-col gap-0.5"
                            >
                              <span
                                className="text-[10px] font-bold leading-tight truncate"
                                style={{ color: b.accent }}
                              >
                                {b.shortName}
                              </span>
                              <span
                                className="text-[8.5px] leading-tight line-clamp-2"
                                style={{ color: palette.textMuted }}
                              >
                                {b.summary}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}

                      {branchId && !finalId && econLvl >= 4 && branchSpec && (
                        <div className="grid grid-cols-2 gap-1">
                          {branchSpec.finals.map((fid) => {
                            const fSpec = HQ_FINAL_SPECS[fid];
                            return (
                              <button
                                key={fid}
                                type="button"
                                data-testid={`hq-final-${fid}`}
                                onClick={(e) => {
                                  e.currentTarget.blur();
                                  onSelectHqFinal?.(fid);
                                }}
                                title={`${fSpec.name}: ${fSpec.detail}`}
                                style={{
                                  backgroundColor: palette.panelSubBg,
                                  borderColor: `${fSpec.accent}75`,
                                  color: palette.textPrimary,
                                }}
                                className="p-1.5 rounded-md border text-left hover:brightness-110 active:scale-[0.97] transition-all cursor-pointer flex flex-col gap-0.5"
                              >
                                <span
                                  className="text-[10px] font-bold leading-tight truncate"
                                  style={{ color: fSpec.accent }}
                                >
                                  {fSpec.name}
                                </span>
                                <span
                                  className="text-[8.5px] leading-tight line-clamp-2"
                                  style={{ color: palette.textMuted }}
                                >
                                  {fSpec.summary}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {finalSpec && (
                        <div className="flex flex-col gap-1">
                          <div
                            className="px-2 py-1 rounded-md border text-[10px] leading-snug"
                            style={{
                              backgroundColor: palette.panelSubBg,
                              borderColor: `${finalSpec.accent}66`,
                            }}
                          >
                            <span className="font-bold" style={{ color: finalSpec.accent }}>
                              {finalSpec.name}:{' '}
                            </span>
                            <span style={{ color: palette.textMuted }}>{finalSpec.summary}</span>
                          </div>
                          {finalSpec.activeAbilityName && (
                            <button
                              type="button"
                              data-testid="hq-active-ability-btn"
                              onClick={(e) => {
                                e.currentTarget.blur();
                                onTriggerAbility?.();
                              }}
                              title={finalSpec.activeAbilityHint}
                              style={
                                hud.abilityAimMode === 'tactical_missile' ||
                                hud.abilityAimMode === 'orbital'
                                  ? {
                                      backgroundColor: finalSpec.accent,
                                      borderColor: '#FFFFFF',
                                      color: '#FFFFFF',
                                    }
                                  : cd > 0
                                    ? {
                                        backgroundColor: palette.panelSubBg,
                                        borderColor: palette.panelBorder,
                                        color: palette.textMuted,
                                      }
                                    : {
                                        backgroundColor: finalSpec.accent,
                                        borderColor: finalSpec.accent,
                                        color: '#FFFFFF',
                                      }
                              }
                              className="inline-flex items-center justify-between gap-2 py-1 px-2.5 rounded-md border text-[10.5px] font-semibold hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer"
                            >
                              <span className="inline-flex items-center gap-1.5">
                                <Zap className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {hud.abilityAimMode === 'tactical_missile' ||
                                  hud.abilityAimMode === 'orbital'
                                    ? 'Укажите цель на карте...'
                                    : cd > 0
                                      ? `${finalSpec.activeAbilityName} (${cd}с)`
                                      : finalSpec.activeAbilityName}
                                </span>
                              </span>
                              {renderKeyCap('K', cd <= 0 ? 'onDark' : 'surface', true)}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}

              {!isObserverMode &&
                hud.selectedSummary.kind === 'hq' &&
                hud.selectedHqFaction === 'player' &&
                !hud.playerHqDestroyed && (() => {
                  const totalRallyPts =
                    hud.playerRallyPoints.all.length +
                    hud.playerRallyPoints.infantry.length +
                    hud.playerRallyPoints.vehicle.length +
                    hud.playerRallyPoints.air.length;
                  const activeModeCount = hud.playerRallyPoints[hud.hqRallyMode]?.length ?? 0;
                  return (
                    <div
                      data-testid="hq-rally-panel"
                      className="pt-1.5 border-t flex flex-col gap-1.5"
                      style={{ borderColor: palette.panelBorder }}
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span
                          className="inline-flex items-center gap-1 font-bold"
                          style={{ color: palette.textPrimary }}
                        >
                          <MapPin className="w-3 h-3 text-[#F59E0B]" />
                          <span>Точки спавна</span>
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span
                            className="hidden sm:inline truncate"
                            style={{ color: palette.textMuted }}
                          >
                            ПКМ — 1 · Ctrl+ПКМ — до 10
                          </span>
                          {totalRallyPts > 0 && (
                            <button
                              type="button"
                              data-testid="hq-rally-clear-btn"
                              onClick={(e) => {
                                e.currentTarget.blur();
                                if (e.ctrlKey || e.metaKey || activeModeCount === 0) {
                                  onClearHqRallyPoints();
                                } else {
                                  onClearHqRallyPoints(hud.hqRallyMode);
                                }
                              }}
                              title="Сбросить точки активной категории (Ctrl+клик — сбросить все)"
                              style={{
                                backgroundColor: palette.panelSubBg,
                                borderColor: palette.panelBorder,
                                color: palette.textMuted,
                              }}
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border text-[9.5px] font-semibold hover:brightness-110 active:scale-95 transition-all cursor-pointer"
                            >
                              <Trash2 className="w-2.5 h-2.5" />
                              <span>{activeModeCount > 0 ? 'Сброс' : 'Сброс все'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        {HQ_RALLY_MODES.map((m) => {
                          const active = hud.hqRallyMode === m.id;
                          const cnt = hud.playerRallyPoints[m.id]?.length ?? 0;
                          const shortLabel = m.id === 'all' ? 'Все' : m.label;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              data-testid={`hq-rally-btn-${m.id}`}
                              aria-pressed={active}
                              onClick={(e) => {
                                e.currentTarget.blur();
                                onSetHqRallyMode(m.id);
                              }}
                              title={`${m.label} [${m.hotkey}] — ПКМ по карте ставит точку спавна (Ctrl+ПКМ до 10 точек)`}
                              style={
                                active
                                  ? {
                                      backgroundColor: m.color,
                                      borderColor: m.color,
                                      color: '#FFFFFF',
                                      boxShadow: `0 2px 10px -2px ${m.color}70`,
                                    }
                                  : {
                                      backgroundColor: palette.panelSubBg,
                                      borderColor:
                                        cnt > 0 ? `${m.color}70` : palette.panelBorder,
                                      color: palette.textPrimary,
                                    }
                              }
                              className="h-[26px] px-1 rounded-md border text-[9.5px] xl:text-[10px] font-semibold transition-all duration-150 hover:brightness-105 active:scale-[0.96] cursor-pointer flex items-center justify-center gap-1 whitespace-nowrap min-w-0"
                            >
                              {!active && (
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ backgroundColor: m.color }}
                                />
                              )}
                              <span className="truncate">{shortLabel}</span>
                              {cnt > 0 && (
                                <span
                                  data-testid={`hq-rally-count-${m.id}`}
                                  className="font-mono-tabular text-[9px] font-extrabold shrink-0"
                                  style={{
                                    color: active ? '#FFFFFF' : m.color,
                                  }}
                                >
                                  ×{cnt}
                                </span>
                              )}
                              {renderKeyCap(m.hotkey, active ? 'onDark' : 'surface', true)}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}

              {!isObserverMode &&
                hud.selectedUnitIds.length > 0 &&
                (hud.selectedSummary.kind === 'unit' || hud.selectedSummary.kind === 'group') &&
                renderTacticalBehaviorBar()}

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

      {/* Portal Auto-Squad Popover: strictly above all HUD layers (tabs, production queue, squads) */}
      {autoSquadMenu &&
        !isObserverMode &&
        !hud.playerHqDestroyed &&
        typeof document !== 'undefined' &&
        createPortal(
          (() => {
            const spec = UNIT_SPECS[autoSquadMenu.specId];
            const assignedSquad = hud.unitAutoSquad[autoSquadMenu.specId] ?? null;
            const popoverW = 148;
            const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
            const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
            const clampedLeft = Math.max(
              10,
              Math.min(vw - popoverW - 10, autoSquadMenu.anchorRect.right - popoverW)
            );
            const bottomPx = Math.max(12, vh - autoSquadMenu.anchorRect.top + 8);
            return (
              <div
                data-testid="autosquad-popover"
                data-open={autoSquadMenu.leaving ? 'false' : 'true'}
                data-autosquad-root="1"
                style={{
                  position: 'fixed',
                  left: `${clampedLeft}px`,
                  bottom: `${bottomPx}px`,
                  width: `${popoverW}px`,
                  zIndex: 80,
                  backgroundColor: palette.panelBg,
                  borderColor: palette.panelBorder,
                  color: palette.textPrimary,
                }}
                className={`p-1.5 rounded-xl border shadow-2xl pointer-events-auto backdrop-blur-md ${
                  autoSquadMenu.leaving ? 'hud-popover-leave pointer-events-none' : 'hud-popover-enter'
                }`}
              >
                <div
                  className="text-[9.5px] font-bold mb-1 px-0.5 flex items-center justify-between"
                  style={{ color: palette.textMuted }}
                >
                  <span className="truncate">Отряд: {spec.shortName}</span>
                  <span>0–9</span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  <button
                    type="button"
                    data-testid="autosquad-opt-none"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSetUnitAutoSquad(autoSquadMenu.specId, null);
                      closeAutoSquadMenu();
                    }}
                    style={
                      assignedSquad === null
                        ? {
                            backgroundColor: hud.playerColor,
                            borderColor: hud.playerColor,
                            color: '#FFFFFF',
                          }
                        : {
                            backgroundColor: palette.panelSubBg,
                            borderColor: palette.panelBorder,
                            color: palette.textPrimary,
                          }
                    }
                    className="h-6 rounded border font-mono-tabular text-[10.5px] font-bold cursor-pointer hover:brightness-110 active:scale-95 transition-all"
                  >
                    —
                  </button>
                  {squadNums.map((num) => {
                    const isSel = assignedSquad === num;
                    return (
                      <button
                        key={num}
                        type="button"
                        data-testid={`autosquad-opt-${num}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSetUnitAutoSquad(autoSquadMenu.specId, num);
                          closeAutoSquadMenu();
                        }}
                        style={
                          isSel
                            ? {
                                backgroundColor: '#14161A',
                                borderColor: '#E5B55C',
                                color: '#FCD34D',
                              }
                            : {
                                backgroundColor: palette.panelSubBg,
                                borderColor: palette.panelBorder,
                                color: palette.textPrimary,
                              }
                        }
                        className="h-6 rounded border font-mono-tabular text-[10.5px] font-bold cursor-pointer hover:brightness-110 active:scale-95 transition-all"
                      >
                        {num}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })(),
          document.body
        )}

      {/* === OFFSCREEN PLAYER HQ DOUBLE RED WARNING TRIANGLE === */}
      {showOffscreenAlert && !isObserverMode && !hud.playerHqDestroyed && (
        <div
          key={`hq-offscreen-${offscreenAlertKey}`}
          data-testid="hq-offscreen-alert"
          aria-live="assertive"
          className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center"
        >
          <div className="hq-offscreen-alert-flash flex flex-col items-center gap-1.5">
            <div
              className="w-16 h-16 rounded-2xl border-2 flex items-center justify-center backdrop-blur-sm"
              style={{
                backgroundColor: 'rgba(127, 29, 29, 0.78)',
                borderColor: '#EF4444',
                boxShadow: '0 0 32px rgba(239, 68, 68, 0.72), inset 0 1px 0 rgba(255,255,255,0.2)',
              }}
            >
              <AlertTriangle className="w-9 h-9 text-[#FCA5A5]" strokeWidth={2.3} />
            </div>
            <span className="px-2.5 py-0.5 rounded-md bg-[#7F1D1D]/92 border border-[#EF4444]/85 text-[#FEE2E2] font-display text-xs font-bold tracking-[0.14em] uppercase shadow-lg">
              Штаб под атакой
            </span>
          </div>
        </div>
      )}

      {/* === CHAT / RADIO & IMPORTANT NOTICES HISTORY MODAL (ENTER) === */}
      {chatMounted && (
        <div
          data-testid="hud-chat-backdrop"
          onClick={onCloseChatHistory}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          onWheel={(e) => e.stopPropagation()}
          className={`fixed inset-0 z-40 pointer-events-auto flex items-center justify-center p-4 bg-black/45 backdrop-blur-[3px] ${
            chatLeaving ? 'modal-backdrop-leave' : 'modal-backdrop-enter'
          }`}
        >
          <div
            data-testid="hud-chat-history"
            role="dialog"
            aria-label="Журнал радио и важных событий"
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              backgroundColor: palette.panelBg,
              borderColor: 'rgba(201, 150, 59, 0.45)',
              color: palette.textPrimary,
              boxShadow: palette.isDark
                ? '0 24px 64px rgba(0, 0, 0, 0.68), inset 0 1px 0 rgba(255,255,255,0.08)'
                : '0 24px 64px rgba(15, 23, 42, 0.24), inset 0 1px 0 rgba(255,255,255,0.9)',
            }}
            className={`w-full max-w-[560px] max-h-[68vh] rounded-2xl border flex flex-col overflow-hidden backdrop-blur-md ${
              chatLeaving ? 'chat-drawer-leave' : 'chat-drawer-enter'
            }`}
          >
            {/* Header */}
            <div
              className="px-4 py-3 border-b flex items-center justify-between gap-3 shrink-0"
              style={{ borderColor: palette.panelBorder }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: palette.panelSubBg,
                    borderColor: 'rgba(201, 150, 59, 0.45)',
                    color: '#C9963B',
                  }}
                >
                  <Radio className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-sm sm:text-[15px] font-bold tracking-wider uppercase truncate">
                    Журнал связи и событий
                  </div>
                  <div className="text-[11px] truncate" style={{ color: palette.textMuted }}>
                    Радиопереговоры, тактические пинги и тревоги
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span
                  className="hidden sm:inline-block px-1.5 py-0.5 rounded border font-mono-tabular text-[10px] font-bold"
                  style={{
                    backgroundColor: palette.panelSubBg,
                    borderColor: palette.panelBorder,
                    color: palette.textMuted,
                  }}
                >
                  Enter / Esc
                </span>
                <button
                  type="button"
                  data-testid="hud-chat-close"
                  onClick={onCloseChatHistory}
                  aria-label="Закрыть журнал"
                  style={{
                    backgroundColor: palette.panelSubBg,
                    borderColor: palette.panelBorder,
                    color: palette.textPrimary,
                  }}
                  className="w-7 h-7 rounded-lg border flex items-center justify-center cursor-pointer hover:brightness-110 active:scale-95 transition-all"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Filter Strip */}
            <div
              className="px-4 py-2 border-b flex items-center justify-between gap-2 shrink-0"
              style={{
                backgroundColor: palette.panelSubBg,
                borderColor: palette.panelBorder,
              }}
            >
              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'Все' },
                    { id: 'radio', label: 'Радио' },
                    { id: 'alert', label: 'Тревоги' },
                  ] as const
                ).map((f) => {
                  const active = chatFilter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      data-testid={`hud-chat-filter-${f.id}`}
                      onClick={() => setChatFilter(f.id)}
                      style={
                        active
                          ? {
                              backgroundColor: hud.playerColor,
                              borderColor: '#E5B55C',
                              color: '#FFFFFF',
                            }
                          : {
                              backgroundColor: palette.panelBg,
                              borderColor: palette.panelBorder,
                              color: palette.textMuted,
                            }
                      }
                      className="px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer transition-all hover:brightness-105 active:scale-95"
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
              <span className="font-mono-tabular text-[11px]" style={{ color: palette.textMuted }}>
                {(() => {
                  const filteredCount =
                    chatFilter === 'all'
                      ? hud.chatHistory.length
                      : hud.chatHistory.filter((e) => e.category === chatFilter).length;
                  return `Записей: ${filteredCount}`;
                })()}
              </span>
            </div>

            {/* Scrollable History List */}
            <div
              ref={chatScrollRef}
              className="flex-1 min-h-[180px] overflow-y-auto hud-scroll-y px-4 py-3 flex flex-col gap-2"
            >
              {(() => {
                const entries =
                  chatFilter === 'all'
                    ? hud.chatHistory
                    : hud.chatHistory.filter((e) => e.category === chatFilter);
                if (entries.length === 0) {
                  return (
                    <div
                      className="my-auto py-8 text-center text-xs"
                      style={{ color: palette.textMuted }}
                    >
                      Пока нет записей выбранной категории
                    </div>
                  );
                }
                return entries.map((entry) => {
                  const mins = Math.floor(entry.elapsedSec / 60);
                  const secs = Math.floor(entry.elapsedSec % 60);
                  const stamp = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
                  const isAlert = entry.tone === 'critical' || entry.category === 'alert';
                  const isMilestone = entry.tone === 'milestone';
                  const borderLeftColor =
                    entry.accentColor ??
                    (isAlert ? '#EF4444' : isMilestone ? '#F59E0B' : palette.panelBorder);
                  return (
                    <div
                      key={entry.id}
                      data-testid="hud-chat-entry"
                      style={{
                        backgroundColor: isAlert
                          ? palette.isDark
                            ? 'rgba(127, 29, 29, 0.25)'
                            : 'rgba(254, 226, 226, 0.72)'
                          : palette.panelSubBg,
                        borderColor: isAlert ? 'rgba(239, 68, 68, 0.45)' : palette.panelBorder,
                        borderLeftWidth: '3px',
                        borderLeftColor,
                      }}
                      className="rounded-lg border px-3 py-2 flex flex-col gap-0.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2 text-[10.5px]">
                        <div className="flex items-center gap-1.5 min-w-0 font-bold">
                          {isAlert ? (
                            <AlertTriangle className="w-3 h-3 text-[#EF4444] shrink-0" />
                          ) : (
                            <Radio className="w-3 h-3 shrink-0 opacity-75" style={{ color: entry.accentColor }} />
                          )}
                          <span className="truncate">
                            {entry.senderName ?? (isAlert ? 'Штабная тревога' : 'Командование')}
                          </span>
                          {entry.senderTeam !== undefined && (
                            <span
                              className="font-mono-tabular px-1 rounded-[3px] text-[9px] font-bold leading-[13px] shrink-0"
                              style={{
                                backgroundColor: `${TEAM_BADGE_COLORS[entry.senderTeam]}26`,
                                color: TEAM_BADGE_COLORS[entry.senderTeam],
                                border: `1px solid ${TEAM_BADGE_COLORS[entry.senderTeam]}66`,
                              }}
                            >
                              К{entry.senderTeam}
                            </span>
                          )}
                        </div>
                        <span
                          className="font-mono-tabular text-[10px] shrink-0"
                          style={{ color: palette.textMuted }}
                        >
                          {stamp}
                        </span>
                      </div>
                      <div className="leading-snug text-[12px] font-medium">{entry.text}</div>
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
