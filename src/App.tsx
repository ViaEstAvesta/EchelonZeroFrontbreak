import { useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { GameOverModal, PauseModal } from './components/GameModals';
import { IntroSplash } from './components/IntroSplash';
import { SettingsModal } from './components/SettingsModal';
import { MenuView, TitleScreen } from './components/TitleScreen';
import { soundEngine } from './game/audio';
import { UI_THEMES } from './game/catalog';
import { GameEngine } from './game/engine';
import { renderGameCanvas } from './game/renderer';
import {
  BatchShortageMode,
  BattleMode,
  BotConfig,
  BuildingType,
  CoverDensity,
  Difficulty,
  DockTab,
  EconLevel,
  EconomySpeedMultiplier,
  FormationType,
  HqBranchId,
  HqFinalId,
  HqRallyMode,
  HudSnapshot,
  MapSizeLevel,
  ObserverBattleFormat,
  ObstacleCategoryId,
  ObstacleCountLevel,
  ObstacleSizeLevel,
  PlayerConfig,
  RockFormationStyle,
  StartingUnitsMap,
  TacticalPingKind,
  TeamId,
  TerrainTemplate,
  UiTheme,
  UnitId,
} from './game/types';

export default function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const bgDemoEngineRef = useRef<GameEngine | null>(null);

  if (!engineRef.current) {
    engineRef.current = new GameEngine();
  }
  if (!bgDemoEngineRef.current) {
    bgDemoEngineRef.current = new GameEngine();
  }
  const engine = engineRef.current;

  const [hud, setHud] = useState<HudSnapshot>(() => engine.getHudSnapshot());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsOpenRef = useRef(settingsOpen);
  settingsOpenRef.current = settingsOpen;
  const [showIntro, setShowIntro] = useState(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('autostart') !== '1';
  });
  const showIntroRef = useRef(showIntro);
  showIntroRef.current = showIntro;
  const [menuView, setMenuView] = useState<MenuView>('main');
  const menuViewRef = useRef<MenuView>('main');
  menuViewRef.current = menuView;
  const [skirmishFlowActive, setSkirmishFlowActive] = useState(false);
  const skirmishFlowRef = useRef(false);
  skirmishFlowRef.current = skirmishFlowActive;
  const [observerMode, setObserverMode] = useState(false);
  const observerModeRef = useRef(observerMode);
  observerModeRef.current = observerMode;
  const [demoSpeed, setDemoSpeed] = useState<number>(1);
  const [canvasBlink, setCanvasBlink] = useState(false);
  const canvasBlinkRef = useRef(false);
  const previewActiveRef = useRef(false);
  const wantsPreviewRef = useRef(false);
  const blinkTimersRef = useRef<number[]>([]);
  const [inspectingGameOver, setInspectingGameOver] = useState(false);
  const inspectingGameOverRef = useRef(inspectingGameOver);
  inspectingGameOverRef.current = inspectingGameOver;
  const [sceneTransition, setSceneTransition] = useState<'none' | 'restart' | 'menu'>('none');
  const [sceneCurtainVisible, setSceneCurtainVisible] = useState(false);
  const sceneTransitionActiveRef = useRef(false);
  const sceneTransitionTimersRef = useRef<number[]>([]);
  const [chatHistoryOpen, setChatHistoryOpen] = useState(false);
  const chatHistoryOpenRef = useRef(chatHistoryOpen);
  chatHistoryOpenRef.current = chatHistoryOpen;

  // Sync body background/text with active theme
  useEffect(() => {
    const pal = UI_THEMES[hud.theme] ?? UI_THEMES.light;
    document.body.style.backgroundColor = pal.ocean;
    document.body.style.color = pal.textPrimary;
  }, [hud.theme]);

  // Mount simulation loop, ResizeObserver, and keyboard/window listeners once
  useEffect(() => {
    const eng = engineRef.current!;
    const bgDemo = bgDemoEngineRef.current!;
    eng.setHudListener((snap) => setHud(snap));

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      eng.startGame();
    } else {
      document.body.dataset.state = 'title';
      bgDemo.theme = eng.theme;
      bgDemo.startBackgroundDemoBattle();
    }

    const updateSize = () => {
      const box = containerRef.current?.getBoundingClientRect();
      if (box && box.width > 0 && box.height > 0) {
        eng.viewport.width = box.width;
        eng.viewport.height = box.height;
        bgDemo.viewport.width = box.width;
        bgDemo.viewport.height = box.height;
      }
    };
    updateSize();

    const ro = new ResizeObserver(updateSize);
    if (containerRef.current) ro.observe(containerRef.current);

    let rafId = 0;
    let timerId: number | null = null;
    let lastTime = performance.now();
    let lastDrawnTheme = eng.theme;
    let lastDrawnSeed = eng.map.seed;
    let renderedPausedOnce = false;
    const isWebdriver = typeof navigator !== 'undefined' && navigator.webdriver;

    const frame = (now: number) => {
      const dt = (now - lastTime) / 1000;
      lastTime = now;

      let activeRenderEngine = eng;
      if (eng.phase === 'title') {
        if (!bgDemo.isBackgroundDemo) {
          bgDemo.startBackgroundDemoBattle();
        }
        bgDemo.theme = eng.theme;
        if (!canvasBlinkRef.current && previewActiveRef.current !== wantsPreviewRef.current) {
          previewActiveRef.current = wantsPreviewRef.current;
        }
        if (previewActiveRef.current) {
          eng.update(dt);
          activeRenderEngine = eng;
        } else {
          bgDemo.update(dt);
          activeRenderEngine = bgDemo;
        }
      } else {
        eng.update(dt);
      }

      const isStaticPhase = eng.phase === 'paused';
      const themeOrMapChanged =
        lastDrawnTheme !== activeRenderEngine.theme ||
        lastDrawnSeed !== activeRenderEngine.map.seed;
      if (!isStaticPhase || !renderedPausedOnce || themeOrMapChanged) {
        const canvas = canvasRef.current;
        if (canvas) {
          const ctx = canvas.getContext('2d');
          if (ctx) {
            renderGameCanvas(ctx, activeRenderEngine, now / 1000);
          }
        }
        renderedPausedOnce = isStaticPhase;
        lastDrawnTheme = activeRenderEngine.theme;
        lastDrawnSeed = activeRenderEngine.map.seed;
      }

      if (isWebdriver) {
        timerId = window.setTimeout(() => {
          rafId = requestAnimationFrame(frame);
        }, isStaticPhase ? 250 : 90);
      } else {
        rafId = requestAnimationFrame(frame);
      }
    };
    rafId = requestAnimationFrame(frame);

    const categoryByKey: Record<string, DockTab> = {
      KeyQ: 'infantry',
      KeyE: 'vehicle',
      KeyR: 'air',
      KeyF: 'build',
    };

    const rallyModeByKey: Record<string, HqRallyMode> = {
      KeyF: 'all',
      KeyQ: 'infantry',
      KeyE: 'vehicle',
      KeyR: 'air',
    };

    const slotByKey: Record<string, number> = {
      KeyZ: 0,
      KeyX: 1,
      KeyC: 2,
      KeyV: 3,
      KeyB: 4,
      KeyN: 5,
    };

    const formationByFKey: Record<string, FormationType> = {
      F1: 'line',
      F2: 'column',
      F3: 'wedge',
      F4: 'dispersed',
      F5: 'current',
    };

    const parseSquadHotkey = (e: KeyboardEvent): number | null => {
      const digitMatch = /^Digit([1-9])$/.exec(e.code);
      if (digitMatch) return Number(digitMatch[1]);
      const numpadMatch = /^Numpad([1-9])$/.exec(e.code);
      if (numpadMatch) {
        const numLockOn =
          typeof e.getModifierState === 'function' ? e.getModifierState('NumLock') : false;
        if (numLockOn || /^[1-9]$/.test(e.key)) {
          return Number(numpadMatch[1]);
        }
      }
      return null;
    };

    let shiftTap = { active: false, code: '' as string, downAt: 0, dirtied: false };
    const markShiftDirty = () => {
      if (shiftTap.active) {
        shiftTap.dirtied = true;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (showIntroRef.current) return;
      if (eng.phase === 'title') {
        if (observerModeRef.current) {
          if (
            e.code === 'KeyW' ||
            e.code === 'KeyS' ||
            e.code === 'KeyA' ||
            e.code === 'KeyD' ||
            e.code === 'ArrowUp' ||
            e.code === 'ArrowDown' ||
            e.code === 'ArrowLeft' ||
            e.code === 'ArrowRight' ||
            e.code === 'Space'
          ) {
            if (e.code.startsWith('Arrow') || e.code === 'Space') {
              e.preventDefault();
            }
            const observed = skirmishFlowRef.current ? eng : bgDemo;
            observed.keysHeld.add(e.code);
          }
          return;
        }
        if ((e.code === 'Enter' || e.code === 'Space') && menuViewRef.current === 'skirmish') {
          if (document.activeElement?.tagName === 'INPUT') return;
          e.preventDefault();
          if (!eng.canStartMatch()) {
            eng.showNotice(
              eng.battleMode === 'observer' && eng.botCount < 2
                ? 'В режиме наблюдения нужно минимум 2 ИИ'
                : 'В командном режиме нужно минимум 2 разные команды'
            );
            return;
          }
          (document.activeElement as HTMLElement | null)?.blur?.();
          eng.startGame();
        }
        return;
      }

      if (eng.phase === 'playing' || eng.phase === 'paused') {
        // Suppress browser defaults (F5 reload, F1/F3 help/find) anywhere in match
        if (/^F[1-5]$/.test(e.code)) {
          e.preventDefault();
        }
        if (eng.phase === 'playing' && !settingsOpenRef.current) {
          if (
            e.code === 'Tab' ||
            e.code === 'Space' ||
            e.code === 'AltLeft' ||
            e.code === 'AltRight'
          ) {
            e.preventDefault();
          }
        }
      }

      // Block combat hotkeys while Settings modal is open
      if (settingsOpenRef.current) {
        shiftTap.active = false;
        shiftTap.dirtied = true;
        if (e.code === 'Escape' && !e.repeat) {
          e.preventDefault();
          setSettingsOpen(false);
        }
        return;
      }

      // Block combat hotkeys while Chat / Radio History modal is open
      if (chatHistoryOpenRef.current) {
        shiftTap.active = false;
        shiftTap.dirtied = true;
        if (
          !e.repeat &&
          (e.code === 'Escape' || e.code === 'Enter' || e.code === 'NumpadEnter')
        ) {
          e.preventDefault();
          setChatHistoryOpen(false);
        }
        return;
      }

      const autosquadOpen =
        typeof document !== 'undefined' &&
        document.querySelector('[data-testid="autosquad-popover"][data-open="true"]') !== null;
      if (autosquadOpen) {
        markShiftDirty();
        if (
          e.code === 'Escape' ||
          e.code === 'Backspace' ||
          e.code === 'Delete' ||
          /^Digit[0-9]$/.test(e.code) ||
          /^Numpad[0-9]$/.test(e.code)
        ) {
          return;
        }
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        markShiftDirty();
        if (e.repeat) return;
        if (eng.phase === 'gameover' && e.code === 'Escape' && inspectingGameOverRef.current) {
          e.preventDefault();
          setInspectingGameOver(false);
          return;
        }
        if (eng.abilityAimMode) {
          e.preventDefault();
          eng.cancelAbilityAimMode();
          return;
        }
        if (eng.pingMode) {
          e.preventDefault();
          eng.cancelPingMode();
          return;
        }
        if (eng.patrolMode) {
          e.preventDefault();
          eng.cancelPatrolMode();
          return;
        }
        if (eng.buildMode) {
          eng.setBuildMode(null);
          return;
        }
        if (eng.phase === 'playing' || eng.phase === 'paused') {
          e.preventDefault();
          eng.togglePause();
        }
        return;
      }

      if (eng.phase === 'gameover') {
        if (
          e.code === 'KeyW' ||
          e.code === 'KeyS' ||
          e.code === 'KeyA' ||
          e.code === 'KeyD' ||
          e.code === 'ArrowUp' ||
          e.code === 'ArrowDown' ||
          e.code === 'ArrowLeft' ||
          e.code === 'ArrowRight'
        ) {
          if (e.code.startsWith('Arrow')) {
            e.preventDefault();
          }
          eng.keysHeld.add(e.code);
        }
        return;
      }

      // Block all combat hotkeys while Pause modal is active
      if (eng.phase !== 'playing') return;

      const activeEl = document.activeElement as HTMLInputElement | null;
      if (
        activeEl &&
        ((activeEl.tagName === 'INPUT' && activeEl.type !== 'range') ||
          activeEl.tagName === 'TEXTAREA')
      ) {
        return;
      }

      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        if (!e.repeat) {
          const otherHeld = Array.from(eng.keysHeld).some(
            (k) => k !== 'ShiftLeft' && k !== 'ShiftRight'
          );
          shiftTap = {
            active: true,
            code: e.code,
            downAt: performance.now(),
            dirtied: e.ctrlKey || e.metaKey || e.altKey || otherHeld,
          };
        }
      } else {
        markShiftDirty();
      }

      eng.keysHeld.add(e.code);

      if (e.repeat) return;

      const noCmdMod = !e.ctrlKey && !e.metaKey && !e.altKey;

      if (e.code === 'Space') {
        eng.toggleSpeedPause();
      } else if (e.code === 'Tab') {
        eng.cycleGameSpeed();
      } else if (e.code === 'Backquote') {
        e.preventDefault();
        eng.selectAllPlayerArmy();
      } else if (e.code === 'KeyG') {
        e.preventDefault();
        eng.handleHqHotkey();
      } else if (noCmdMod && e.code === 'KeyM') {
        e.preventDefault();
        eng.toggleAutoUpgradeHq();
      } else if (noCmdMod && e.code === 'KeyH') {
        e.preventDefault();
        eng.toggleHotkeyHints();
      } else if (noCmdMod && e.code === 'KeyT') {
        e.preventDefault();
        eng.togglePatrolMode();
      } else if (e.code === 'Enter' || e.code === 'NumpadEnter') {
        e.preventDefault();
        if (eng.patrolMode && eng.patrolDraftPoints.length >= 2) {
          eng.commitPatrolDraft();
        } else {
          setChatHistoryOpen(true);
        }
      } else if (e.code === 'KeyU') {
        eng.unloadSelected();
      } else if (noCmdMod && e.code === 'KeyK') {
        e.preventDefault();
        eng.triggerSelectedAbility();
      } else if (
        noCmdMod &&
        !e.shiftKey &&
        eng.selectedHqFaction === 'player' &&
        !eng.isSpectatingMatch() &&
        rallyModeByKey[e.code]
      ) {
        e.preventDefault();
        eng.setHqRallyMode(rallyModeByKey[e.code]);
      } else if (noCmdMod && categoryByKey[e.code]) {
        e.preventDefault();
        eng.handleCategoryTab(categoryByKey[e.code], true);
      } else if (noCmdMod && slotByKey[e.code] !== undefined) {
        e.preventDefault();
        eng.handleDockSlotHotkey(slotByKey[e.code], e.shiftKey);
      } else if (formationByFKey[e.code]) {
        eng.handleFormationHotkey(formationByFKey[e.code]);
      } else {
        const squadNum = parseSquadHotkey(e);
        if (squadNum !== null) {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            eng.overwriteSquad(squadNum);
          } else if (e.shiftKey) {
            e.preventDefault();
            eng.addToSquad(squadNum);
          } else {
            eng.selectSquad(squadNum);
          }
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      eng.keysHeld.delete(e.code);
      bgDemo.keysHeld.delete(e.code);
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        const wasCleanShortTap =
          shiftTap.active &&
          !shiftTap.dirtied &&
          shiftTap.code === e.code &&
          performance.now() - shiftTap.downAt <= 450 &&
          eng.phase === 'playing' &&
          !settingsOpenRef.current &&
          !eng.isSpectatingMatch();
        shiftTap.active = false;
        if (wasCleanShortTap) {
          eng.stepDockPage(1);
        }
      }
      if (
        (e.code === 'ControlLeft' || e.code === 'ControlRight') &&
        eng.phase === 'playing' &&
        eng.patrolMode &&
        eng.patrolDraftPoints.length >= 2 &&
        !eng.keysHeld.has('ControlLeft') &&
        !eng.keysHeld.has('ControlRight')
      ) {
        eng.commitPatrolDraft();
      }
    };

    let lastSideMouseDownAt = 0;
    const onSideMouseAction = (e: MouseEvent) => {
      if (e.type === 'mousedown') {
        markShiftDirty();
      }
      if (e.button !== 3 && e.button !== 4) return;
      if (eng.phase !== 'playing' && eng.phase !== 'paused') return;
      e.preventDefault();
      e.stopPropagation();

      if (eng.phase !== 'playing' || settingsOpenRef.current || eng.isSpectatingMatch()) {
        return;
      }

      const now = performance.now();
      if (e.type === 'mousedown') {
        lastSideMouseDownAt = now;
        eng.stepDockPage(e.button === 3 ? -1 : 1);
      } else if (e.type === 'auxclick' && now - lastSideMouseDownAt > 260) {
        lastSideMouseDownAt = now;
        eng.stepDockPage(e.button === 3 ? -1 : 1);
      }
    };

    const onWindowWheelCapture = () => {
      markShiftDirty();
    };

    const onWindowMouseUp = () => {
      eng.handleObserverMouseUp();
      bgDemo.handleObserverMouseUp();
    };

    const clearInputs = () => {
      shiftTap.active = false;
      shiftTap.dirtied = true;
      eng.keysHeld.clear();
      eng.isPanning = false;
      eng.boxSelectStart = null;
      eng.formationDragStart = null;
      eng.altAttackDrag = null;
      eng.handleObserverMouseUp();
      bgDemo.keysHeld.clear();
      bgDemo.handleObserverMouseUp();
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mousedown', onSideMouseAction, true);
    window.addEventListener('mouseup', onSideMouseAction, true);
    window.addEventListener('auxclick', onSideMouseAction, true);
    window.addEventListener('wheel', onWindowWheelCapture, true);
    window.addEventListener('mouseup', onWindowMouseUp);
    window.addEventListener('blur', clearInputs);
    document.addEventListener('visibilitychange', clearInputs);

    return () => {
      cancelAnimationFrame(rafId);
      if (timerId !== null) window.clearTimeout(timerId);
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mousedown', onSideMouseAction, true);
      window.removeEventListener('mouseup', onSideMouseAction, true);
      window.removeEventListener('auxclick', onSideMouseAction, true);
      window.removeEventListener('wheel', onWindowWheelCapture, true);
      window.removeEventListener('mouseup', onWindowMouseUp);
      window.removeEventListener('blur', clearInputs);
      document.removeEventListener('visibilitychange', clearInputs);
    };
  }, []);

  // Smooth single canvas blink when entering/exiting Skirmish map preview (persists through Settings opened from Skirmish!)
  useEffect(() => {
    const wantsPreview = hud.phase === 'title' && !showIntro && skirmishFlowActive;
    wantsPreviewRef.current = wantsPreview;

    for (const id of blinkTimersRef.current) {
      window.clearTimeout(id);
    }
    blinkTimersRef.current = [];

    if (hud.phase !== 'title' || showIntro) {
      previewActiveRef.current = false;
      canvasBlinkRef.current = false;
      setCanvasBlink(false);
      return;
    }

    if (wantsPreview === previewActiveRef.current) {
      canvasBlinkRef.current = false;
      setCanvasBlink(false);
      return;
    }

    canvasBlinkRef.current = true;
    setCanvasBlink(true);
    const swapId = window.setTimeout(() => {
      previewActiveRef.current = wantsPreviewRef.current;
    }, 170);
    const fadeOutId = window.setTimeout(() => {
      previewActiveRef.current = wantsPreviewRef.current;
      canvasBlinkRef.current = false;
      setCanvasBlink(false);
    }, 220);
    blinkTimersRef.current.push(swapId, fadeOutId);

    return () => {
      for (const id of blinkTimersRef.current) {
        window.clearTimeout(id);
      }
      blinkTimersRef.current = [];
    };
  }, [hud.phase, showIntro, skirmishFlowActive]);

  useEffect(() => {
    if (hud.phase !== 'gameover') {
      setInspectingGameOver(false);
    }
    if (hud.phase !== 'playing') {
      setChatHistoryOpen(false);
    }
  }, [hud.phase]);

  useEffect(() => {
    if (settingsOpen) {
      setChatHistoryOpen(false);
    }
  }, [settingsOpen]);

  useEffect(() => {
    return () => {
      for (const id of sceneTransitionTimersRef.current) {
        window.clearTimeout(id);
      }
      sceneTransitionTimersRef.current = [];
    };
  }, []);

  const handleStart = () => {
    if (!engine.canStartMatch()) {
      engine.startGame();
      return;
    }
    (document.activeElement as HTMLElement | null)?.blur?.();
    setInspectingGameOver(false);
    setSettingsOpen(false);
    setChatHistoryOpen(false);
    setObserverMode(false);
    setCanvasBlink(false);
    previewActiveRef.current = false;
    engine.setTitlePreviewObserverMode(false);
    bgDemoEngineRef.current?.setDemoObserverMode(false);
    engine.startGame();
    canvasRef.current?.focus();
  };

  const handleReturnToMenuImmediate = () => {
    setInspectingGameOver(false);
    setSettingsOpen(false);
    setChatHistoryOpen(false);
    setMenuView('main');
    menuViewRef.current = 'main';
    setSkirmishFlowActive(false);
    skirmishFlowRef.current = false;
    setObserverMode(false);
    previewActiveRef.current = false;
    setCanvasBlink(false);
    bgDemoEngineRef.current?.setDemoObserverMode(false);
    engine.returnToMenu();
  };

  const triggerSceneTransition = (kind: 'restart' | 'menu') => {
    if (sceneTransitionActiveRef.current) return;
    sceneTransitionActiveRef.current = true;
    for (const id of sceneTransitionTimersRef.current) {
      window.clearTimeout(id);
    }
    sceneTransitionTimersRef.current = [];
    setSceneTransition(kind);
    setSceneCurtainVisible(false);

    const showId = window.setTimeout(() => {
      setSceneCurtainVisible(true);
    }, 16);

    const swapId = window.setTimeout(() => {
      if (kind === 'restart') {
        handleStart();
      } else {
        handleReturnToMenuImmediate();
      }
    }, 250);

    const fadeOutId = window.setTimeout(() => {
      setSceneCurtainVisible(false);
    }, 340);

    const cleanupId = window.setTimeout(() => {
      setSceneTransition('none');
      sceneTransitionActiveRef.current = false;
    }, 660);

    sceneTransitionTimersRef.current.push(showId, swapId, fadeOutId, cleanupId);
  };

  const handleToggleObserverMode = () => {
    setObserverMode((prev) => {
      const next = !prev;
      if (skirmishFlowRef.current) {
        engine.setTitlePreviewObserverMode(next);
        bgDemoEngineRef.current?.setDemoObserverMode(false);
      } else {
        engine.setTitlePreviewObserverMode(false);
        bgDemoEngineRef.current?.setDemoObserverMode(next);
      }
      return next;
    });
  };

  const handleChangeDemoSpeed = (speed: number) => {
    const clamped = Math.max(0, Math.min(3, Math.round(speed * 2) / 2));
    setDemoSpeed(clamped);
    bgDemoEngineRef.current?.setDemoSpeed(clamped);
  };

  const handleRegenerateDemoBattle = () => {
    bgDemoEngineRef.current?.regenerateBackgroundDemoBattle();
  };

  const handleOpenInGameSettings = () => {
    setChatHistoryOpen(false);
    if (engine.phase === 'playing') {
      engine.togglePause();
    }
    setSettingsOpen(true);
  };

  const handleChangeDifficulty = (d: Difficulty) => {
    engine.setGlobalDifficulty(d);
  };

  const handleChangeBotCount = (n: number) => {
    if (n === engine.botCount) {
      engine.reshuffleBotPositions();
    } else {
      engine.setSettings(hud.difficulty, n);
    }
  };

  const handleChangeMapSize = (s: MapSizeLevel) => {
    engine.setMapSize(s);
  };

  const handleRegenerateMap = () => {
    soundEngine.playClick(640);
    engine.regenerateMap();
  };

  const handleSpawnUnit = (id: UnitId, batchFive = false) => {
    if (batchFive) {
      engine.trySpawnPlayerUnitBatch(id, 5);
    } else {
      engine.trySpawnPlayerUnit(id);
    }
  };

  const handleSelectBuild = (type: BuildingType) => {
    engine.setBuildMode(type);
  };

  const handleUpgradeEcon = () => {
    engine.tryUpgradeEconomy();
  };

  const handleToggleMute = () => {
    soundEngine.setMuted(!soundEngine.muted);
    engine.emitHud();
  };

  const cycleSpeed = () => {
    engine.cycleGameSpeed();
  };

  const toCanvasLocal = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return { x: clientX, y: clientY };
    return { x: clientX - rect.left, y: clientY - rect.top };
  };

  return (
    <div ref={containerRef} className="relative w-full h-full overflow-hidden">
      <canvas
        ref={canvasRef}
        tabIndex={0}
        data-testid="game-canvas"
        onContextMenu={(e) => e.preventDefault()}
        onMouseDown={(e) => {
          const p = toCanvasLocal(e.clientX, e.clientY);
          if (engine.phase === 'title') {
            if (observerModeRef.current) {
              const observed = skirmishFlowRef.current ? engine : bgDemoEngineRef.current;
              observed?.handleObserverMouseDown(p.x, p.y, e.button);
            }
            return;
          }
          engine.handleMouseDown(
            p.x,
            p.y,
            e.button,
            e.shiftKey,
            e.ctrlKey || e.metaKey,
            e.altKey
          );
        }}
        onMouseMove={(e) => {
          const p = toCanvasLocal(e.clientX, e.clientY);
          if (engine.phase === 'title') {
            if (observerModeRef.current) {
              const observed = skirmishFlowRef.current ? engine : bgDemoEngineRef.current;
              observed?.handleObserverMouseMove(p.x, p.y);
            }
            return;
          }
          engine.handleMouseMove(p.x, p.y);
        }}
        onMouseUp={(e) => {
          const p = toCanvasLocal(e.clientX, e.clientY);
          if (engine.phase === 'title') {
            if (observerModeRef.current) {
              const observed = skirmishFlowRef.current ? engine : bgDemoEngineRef.current;
              observed?.handleObserverMouseUp();
            }
            return;
          }
          engine.handleMouseUp(p.x, p.y, e.button, e.shiftKey, e.ctrlKey || e.metaKey);
        }}
        onWheel={(e) => {
          const p = toCanvasLocal(e.clientX, e.clientY);
          const factor = e.deltaY < 0 ? 1.12 : 0.89;
          if (engine.phase === 'title') {
            if (observerModeRef.current) {
              const observed = skirmishFlowRef.current ? engine : bgDemoEngineRef.current;
              observed?.observerZoomAt(p.x, p.y, factor);
            }
            return;
          }
          engine.zoomAt(p.x, p.y, factor);
        }}
        className={`block w-full h-full outline-none ${
          hud.phase === 'title'
            ? observerMode
              ? 'cursor-grab active:cursor-grabbing'
              : 'cursor-default'
            : hud.phase === 'gameover' || hud.battleMode === 'observer' || hud.spectatingAfterDefeat
              ? 'cursor-grab active:cursor-grabbing'
              : 'cursor-crosshair'
        }`}
      />

      {/* Smooth Single Canvas Blink Overlay for Skirmish Map Preview <-> Auto-Battle Transition */}
      <div
        data-testid="canvas-preview-blink"
        aria-hidden="true"
        className={`pointer-events-none fixed inset-0 z-10 transition-opacity ${
          canvasBlink
            ? 'opacity-90 duration-170 ease-out'
            : 'opacity-0 duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]'
        }`}
        style={{
          background: (UI_THEMES[hud.theme] ?? UI_THEMES.light).isDark
            ? 'radial-gradient(circle at 60% 50%, #141B29 0%, #090D14 85%)'
            : 'radial-gradient(circle at 60% 50%, #DCE4EC 0%, #B8C7D6 85%)',
        }}
      />

      {hud.phase === 'title' && !showIntro && (
        <TitleScreen
          seed={hud.seed}
          mapSize={hud.mapSize}
          islandShape={hud.islandShape}
          terrainTemplate={hud.terrainTemplate}
          resolvedTerrain={hud.resolvedTerrain}
          coverDensity={hud.coverDensity}
          obstacleSettings={hud.obstacleSettings}
          useCustomObstacles={hud.useCustomObstacles}
          difficulty={hud.difficulty}
          battleMode={hud.battleMode}
          observerFormat={hud.observerFormat}
          playerTeam={hud.playerTeam}
          useCustomBots={hud.useCustomBots}
          economySpeed={hud.economySpeed}
          fogOfWar={hud.fogOfWar}
          botCount={hud.botCount}
          maxBots={hud.maxBots}
          playerColor={hud.playerColor}
          playerConfig={hud.playerConfig}
          botConfigs={hud.botConfigs}
          theme={hud.theme}
          volume={hud.volume}
          muted={hud.muted}
          defaultAutoUpgradeHq={hud.defaultAutoUpgradeHq}
          batchShortageMode={hud.batchShortageMode}
          onChangeDifficulty={handleChangeDifficulty}
          onChangeBattleMode={(mode: BattleMode) => engine.setBattleMode(mode)}
          onChangeObserverFormat={(fmt: ObserverBattleFormat) => engine.setObserverFormat(fmt)}
          onChangePlayerTeam={(team: TeamId) => engine.setPlayerTeam(team)}
          onChangeBotCount={handleChangeBotCount}
          onChangeMapSize={handleChangeMapSize}
          onChangeSeed={(nextSeed: number) => engine.setMapSeed(nextSeed)}
          onChangeTerrainTemplate={(tpl: TerrainTemplate) => engine.setTerrainTemplate(tpl)}
          onChangeCoverDensity={(density: CoverDensity) => engine.setCoverDensity(density)}
          onChangeObstacleCount={(cat: ObstacleCategoryId, cnt: ObstacleCountLevel) =>
            engine.setObstacleCategoryCount(cat, cnt)
          }
          onChangeObstacleSize={(cat: ObstacleCategoryId, size: ObstacleSizeLevel) =>
            engine.setObstacleCategorySize(cat, size)
          }
          onChangeRockStyle={(style: RockFormationStyle) => engine.setRockFormationStyle(style)}
          onChangePlayerColor={(hex) => engine.setPlayerColor(hex)}
          onChangePlayerConfig={(patch: Partial<PlayerConfig>) => engine.setPlayerConfig(patch)}
          onToggleCustomBots={(enabled) => engine.setUseCustomBots(enabled)}
          onChangeBotConfig={(idx: number, patch: Partial<BotConfig>) =>
            engine.setBotConfig(idx, patch)
          }
          onChangeEconomySpeed={(spd: EconomySpeedMultiplier) => engine.setEconomySpeed(spd)}
          onSetEconomySpeedForTeam={(team: TeamId, spd: EconomySpeedMultiplier) =>
            engine.setEconomySpeedForTeam(team, spd)
          }
          onChangeFogOfWar={(enabled: boolean) => engine.setFogOfWar(enabled)}
          onSetStartEconLevelForAll={(level: EconLevel) => engine.setStartEconLevelForAll(level)}
          onSetStartEconLevelForTeam={(team: TeamId, level: EconLevel) =>
            engine.setStartEconLevelForTeam(team, level)
          }
          onSetStartingUnitsForAll={(units: StartingUnitsMap) => engine.setStartingUnitsForAll(units)}
          onSetStartingUnitsForTeam={(team: TeamId, units: StartingUnitsMap) =>
            engine.setStartingUnitsForTeam(team, units)
          }
          onResetAdvancedSettings={() => engine.resetAdvancedSettings()}
          onRegenerateMap={handleRegenerateMap}
          onChangeVolume={(v) => engine.setVolume(v)}
          onToggleMute={handleToggleMute}
          onChangeTheme={(t: UiTheme) => engine.setTheme(t)}
          onChangeDefaultAutoUpgradeHq={(enabled: boolean) =>
            engine.setDefaultAutoUpgradeHq(enabled)
          }
          onChangeBatchShortageMode={(mode: BatchShortageMode) =>
            engine.setBatchShortageMode(mode)
          }
          onExitToSplash={() => {
            setMenuView('main');
            menuViewRef.current = 'main';
            setSkirmishFlowActive(false);
            skirmishFlowRef.current = false;
            setObserverMode(false);
            previewActiveRef.current = false;
            setCanvasBlink(false);
            engine.setTitlePreviewObserverMode(false);
            bgDemoEngineRef.current?.setDemoObserverMode(false);
            setShowIntro(true);
          }}
          onStart={handleStart}
          onActiveViewChange={(v, inSkirmishFlow) => {
            setMenuView(v);
            menuViewRef.current = v;
            setSkirmishFlowActive(inSkirmishFlow);
            skirmishFlowRef.current = inSkirmishFlow;
            setObserverMode(false);
            engine.setTitlePreviewObserverMode(false);
            bgDemoEngineRef.current?.setDemoObserverMode(false);
          }}
          observerMode={observerMode}
          demoSpeed={demoSpeed}
          onToggleObserverMode={handleToggleObserverMode}
          onChangeDemoSpeed={handleChangeDemoSpeed}
          onRegenerateDemoBattle={handleRegenerateDemoBattle}
        />
      )}

      {showIntro && hud.phase === 'title' && (
        <IntroSplash
          playerColor={hud.playerColor}
          onComplete={() => setShowIntro(false)}
        />
      )}

      {(hud.phase === 'playing' || hud.phase === 'paused') && (
        <GameHud
          engine={engine}
          hud={hud}
          onSpawnUnit={handleSpawnUnit}
          onCancelQueueItem={(batchId, wholeBatch) =>
            engine.cancelProductionQueueItem(batchId, wholeBatch)
          }
          onSetUnitAutoSquad={(specId, squadNum) => engine.setUnitAutoSquad(specId, squadNum)}
          onSelectBuild={handleSelectBuild}
          onSelectTab={(tab) => engine.handleCategoryTab(tab, false)}
          onStepPage={(delta) => engine.stepDockPage(delta)}
          onToggleHotkeyHints={() => engine.toggleHotkeyHints()}
          onFilterSelectionBySpec={(specId) => engine.filterSelectionBySpec(specId)}
          onUpgradeEcon={handleUpgradeEcon}
          onToggleAutoUpgrade={() => engine.toggleAutoUpgradeHq()}
          onToggleMute={handleToggleMute}
          onOpenSettings={handleOpenInGameSettings}
          onTogglePause={() => engine.togglePause()}
          onToggleSpeed={cycleSpeed}
          onCenterHq={() =>
            engine.isSpectatingMatch() ? engine.centerOnHq(true) : engine.handleHqHotkey()
          }
          onFocusHq={(faction) => engine.focusHq(faction, true)}
          onSelectSquad={(n) => engine.selectSquad(n)}
          onAssignSquad={(n) => engine.overwriteSquad(n)}
          onAddToSquad={(n) => engine.addToSquad(n)}
          onSetFormation={(f: FormationType) => engine.setFormation(f, true)}
          onSetSpacing={(s) => engine.setFormationSpacing(s)}
          onSetStance={(stance) => engine.setSelectedUnitsStance(stance)}
          onTogglePatrol={() => engine.togglePatrolMode()}
          onTogglePingMode={(kind: TacticalPingKind) => engine.togglePingMode(kind)}
          onSetHqRallyMode={(mode: HqRallyMode) => engine.setHqRallyMode(mode)}
          onClearHqRallyPoints={(mode?: HqRallyMode) => engine.clearHqRallyPoints(mode)}
          onUnload={() => engine.unloadSelected()}
          onSelectHqBranch={(branch: HqBranchId) => engine.selectPlayerHqBranch(branch)}
          onSelectHqFinal={(finalId: HqFinalId) => engine.selectPlayerHqFinal(finalId)}
          onTriggerAbility={() => engine.triggerSelectedAbility()}
          onCancelAbilityAim={() => engine.cancelAbilityAimMode()}
          onExitToMenu={() => triggerSceneTransition('menu')}
          chatHistoryOpen={chatHistoryOpen}
          onToggleChatHistory={() => setChatHistoryOpen((v) => !v)}
          onCloseChatHistory={() => setChatHistoryOpen(false)}
        />
      )}

      <PauseModal
        open={hud.phase === 'paused' && !settingsOpen}
        theme={hud.theme}
        playerColor={hud.playerColor}
        onResume={() => engine.togglePause()}
        onOpenSettings={() => setSettingsOpen(true)}
        onRestart={() => triggerSceneTransition('restart')}
        onMenu={() => triggerSceneTransition('menu')}
      />

      <GameOverModal
        open={hud.phase === 'gameover'}
        inspecting={inspectingGameOver}
        stats={hud.stats}
        hqs={hud.hqs}
        theme={hud.theme}
        playerColor={hud.playerColor}
        onToggleInspect={setInspectingGameOver}
        onSpectateMatch={
          hud.stats.matchOngoing
            ? () => {
                setInspectingGameOver(false);
                engine.enterPostDefeatObserver();
              }
            : undefined
        }
        onPlayAgain={() => triggerSceneTransition('restart')}
        onMenu={() => triggerSceneTransition('menu')}
      />

      <SettingsModal
        open={settingsOpen}
        volume={hud.volume}
        muted={hud.muted}
        theme={hud.theme}
        playerColor={hud.playerColor}
        defaultAutoUpgradeHq={hud.defaultAutoUpgradeHq}
        batchShortageMode={hud.batchShortageMode}
        onChangeVolume={(v) => engine.setVolume(v)}
        onToggleMute={handleToggleMute}
        onChangeTheme={(t: UiTheme) => engine.setTheme(t)}
        onChangeDefaultAutoUpgradeHq={(enabled: boolean) =>
          engine.setDefaultAutoUpgradeHq(enabled)
        }
        onChangeBatchShortageMode={(mode: BatchShortageMode) =>
          engine.setBatchShortageMode(mode)
        }
        onClose={() => setSettingsOpen(false)}
      />

      {sceneTransition !== 'none' && (
        <div
          data-testid="scene-transition-curtain"
          aria-hidden="true"
          className={`fixed inset-0 z-40 flex flex-col items-center justify-center transition-opacity duration-300 ${
            sceneCurtainVisible
              ? 'opacity-100 pointer-events-auto ease-out'
              : 'opacity-0 pointer-events-none ease-[cubic-bezier(0.22,1,0.36,1)]'
          }`}
          style={{
            background:
              'radial-gradient(ellipse at 50% 45%, rgba(18, 25, 38, 0.96) 0%, rgba(7, 10, 16, 0.99) 80%)',
          }}
        >
          <div className="w-48 sm:w-64 flex flex-col items-center gap-2.5 px-4">
            <div className="font-display text-sm sm:text-base font-bold tracking-[0.22em] text-[#E6EEF8]/90 uppercase text-center">
              {sceneTransition === 'restart' ? 'ПЕРЕГРУППИРОВКА НА КАРТУ' : 'ВОЗВРАТ В ШТАБ'}
            </div>
            <div
              className="scene-curtain-line h-[1px] w-full"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, #C9963B 50%, transparent 100%)',
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
