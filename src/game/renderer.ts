import {
  BUILDING_SPECS,
  getHqTurretStats,
  TEAM_BADGE_COLORS,
  ThemePalette,
  UI_THEMES,
  UNIT_SPECS,
} from './catalog';
import { canPlaceBuilding, computeFormationPositions, getCurrentFormationBaseAngle } from './combat';
import { GameEngine } from './engine';
import { distance, isPointOnIsland } from './mapGen';
import {
  collectHostileTargetsInArea,
  HQ_RALLY_MODES,
  normalizeAttackAreaRect,
} from './tacticalCommands';
import { TACTICAL_PING_COLORS, TACTICAL_PING_LABELS } from './teamComms';
import {
  Building,
  Headquarter,
  MapData,
  Obstacle,
  TacticalPing,
  TeamId,
  UiTheme,
  Unit,
  Vec2,
} from './types';

interface RenderTeamMeta {
  team: TeamId;
  isAlly: boolean;
  isPlayer: boolean;
  neutralObserver?: boolean;
  badgeColor: string;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.trim().replace('#', '');
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) || 0,
      parseInt(clean[1] + clean[1], 16) || 0,
      parseInt(clean[2] + clean[2], 16) || 0,
    ];
  }
  if (clean.length >= 6) {
    return [
      parseInt(clean.slice(0, 2), 16) || 0,
      parseInt(clean.slice(2, 4), 16) || 0,
      parseInt(clean.slice(4, 6), 16) || 0,
    ];
  }
  return [113, 113, 122];
}

function lerpHexColor(fromHex: string, toHex: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  if (clamped <= 0) return fromHex;
  if (clamped >= 1) return toHex;
  const [r1, g1, b1] = parseHexRgb(fromHex);
  const [r2, g2, b2] = parseHexRgb(toHex);
  const r = Math.round(r1 + (r2 - r1) * clamped);
  const g = Math.round(g1 + (g2 - g1) * clamped);
  const b = Math.round(b1 + (b2 - b1) * clamped);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
}

let cachedMapRef: MapData | null = null;
let cachedSeed = -1;
let cachedTheme: UiTheme | null = null;
let cachedWidth = 0;
let cachedHeight = 0;
let terrainCacheCanvas: HTMLCanvasElement | null = null;
let prevTerrainCanvas: HTMLCanvasElement | null = null;
let prevTerrainCenter: Vec2 | null = null;
let lastRenderedEngine: GameEngine | null = null;

function getTerrainCache(engine: GameEngine, palette: ThemePalette): HTMLCanvasElement {
  if (
    terrainCacheCanvas &&
    cachedMapRef === engine.map &&
    cachedSeed === engine.map.seed &&
    cachedTheme === engine.theme &&
    cachedWidth === engine.map.width &&
    cachedHeight === engine.map.height
  ) {
    return terrainCacheCanvas;
  }

  // Snapshot outgoing terrain when the same preview engine generates a new map
  if (
    terrainCacheCanvas &&
    lastRenderedEngine === engine &&
    engine.phase === 'title' &&
    !engine.isBackgroundDemo &&
    engine.mapTransitionTimer > 0 &&
    cachedMapRef &&
    cachedMapRef !== engine.map
  ) {
    const prev = prevTerrainCanvas ?? document.createElement('canvas');
    prev.width = terrainCacheCanvas.width;
    prev.height = terrainCacheCanvas.height;
    const pctx = prev.getContext('2d');
    if (pctx) {
      pctx.clearRect(0, 0, prev.width, prev.height);
      pctx.drawImage(terrainCacheCanvas, 0, 0);
      prevTerrainCanvas = prev;
      prevTerrainCenter = { ...cachedMapRef.islandCenter };
    }
  } else if (lastRenderedEngine !== engine || engine.mapTransitionTimer <= 0) {
    prevTerrainCenter = null;
  }

  const c = terrainCacheCanvas ?? document.createElement('canvas');
  c.width = engine.map.width;
  c.height = engine.map.height;
  const tctx = c.getContext('2d')!;
  tctx.clearRect(0, 0, c.width, c.height);

  const shallowsList =
    engine.map.shallowPolygons && engine.map.shallowPolygons.length > 0
      ? engine.map.shallowPolygons
      : [engine.map.shallowPolygon];
  const landList =
    engine.map.landPolygons && engine.map.landPolygons.length > 0
      ? engine.map.landPolygons
      : [engine.map.islandPolygon];
  const fordList = engine.map.fordPolygons ?? [];

  for (const poly of shallowsList) {
    drawPolygon(tctx, poly);
    tctx.fillStyle = palette.shallows;
    tctx.fill();
  }

  for (const ford of fordList) {
    drawPolygon(tctx, ford);
    tctx.save();
    tctx.lineWidth = 26;
    tctx.lineJoin = 'round';
    tctx.strokeStyle = palette.shallows;
    tctx.stroke();
    tctx.restore();
  }

  for (const poly of landList) {
    drawPolygon(tctx, poly);
    tctx.fillStyle = palette.land;
    tctx.fill();
    tctx.lineWidth = 3;
    tctx.strokeStyle = palette.coastStroke;
    tctx.stroke();
  }

  // Sandy navigable ford causeways connecting archipelago islands
  for (const ford of fordList) {
    drawPolygon(tctx, ford);
    tctx.fillStyle = palette.isDark ? '#2E3440' : '#E7DFCE';
    tctx.fill();
    tctx.save();
    tctx.lineWidth = 1.6;
    tctx.setLineDash([7, 5]);
    tctx.strokeStyle = palette.isDark ? 'rgba(201, 150, 59, 0.45)' : 'rgba(130, 108, 68, 0.52)';
    tctx.stroke();
    tctx.restore();
  }

  tctx.save();
  tctx.beginPath();
  for (const poly of landList) {
    if (poly.length === 0) continue;
    tctx.moveTo(poly[0].x, poly[0].y);
    for (let i = 1; i < poly.length; i++) tctx.lineTo(poly[i].x, poly[i].y);
    tctx.closePath();
  }
  for (const ford of fordList) {
    if (ford.length === 0) continue;
    tctx.moveTo(ford[0].x, ford[0].y);
    for (let i = 1; i < ford.length; i++) tctx.lineTo(ford[i].x, ford[i].y);
    tctx.closePath();
  }
  tctx.clip();
  drawTacticalGrid(tctx, engine, palette);
  tctx.restore();

  for (const obs of engine.map.obstacles) {
    if (obs.type === 'rough' || obs.type === 'plateau') drawObstacle(tctx, obs, palette);
  }
  for (const obs of engine.map.obstacles) {
    if (obs.type === 'rock' || obs.type === 'tree' || obs.type === 'boulder') {
      drawObstacle(tctx, obs, palette);
    }
  }

  terrainCacheCanvas = c;
  cachedMapRef = engine.map;
  cachedSeed = engine.map.seed;
  cachedTheme = engine.theme;
  cachedWidth = engine.map.width;
  cachedHeight = engine.map.height;
  return c;
}

export function renderGameCanvas(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  timeSec: number
) {
  const palette = UI_THEMES[engine.theme] ?? UI_THEMES.light;
  const { width, height } = engine.viewport;
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const targetW = Math.floor(width * dpr);
  const targetH = Math.floor(height * dpr);
  if (ctx.canvas.width !== targetW || ctx.canvas.height !== targetH) {
    ctx.canvas.width = targetW;
    ctx.canvas.height = targetH;
  }

  ctx.save();
  ctx.scale(dpr, dpr);

  // 1. Ocean background
  ctx.fillStyle = palette.ocean;
  ctx.fillRect(0, 0, width, height);

  // Camera shake offset (zeroed cleanly when paused without losing remaining trauma)
  const { x: shakeX, y: shakeY } = engine.getCameraShakeOffset();

  // World transform
  ctx.save();
  ctx.translate(width / 2 + shakeX, height / 2 + shakeY);
  ctx.scale(engine.camera.zoom, engine.camera.zoom);
  ctx.translate(-engine.camera.x, -engine.camera.y);

  // Subtle ocean wave details
  drawOceanDetails(ctx, engine, timeSec, palette);

  // 2. Blit only visible viewport slice of cached static island + obstacles (with crisp cartographic cross-fade on generation)
  const cache = getTerrainCache(engine, palette);
  lastRenderedEngine = engine;
  const isMapTransition =
    engine.phase === 'title' && !engine.isBackgroundDemo && engine.mapTransitionTimer > 0;
  const rawProgress = isMapTransition
    ? Math.max(0, Math.min(1, 1 - engine.mapTransitionTimer / Math.max(0.05, engine.mapTransitionDuration)))
    : 1;
  const easeOut = 1 - Math.pow(1 - rawProgress, 3);

  const halfW = width / (2 * engine.camera.zoom) + 20;
  const halfH = height / (2 * engine.camera.zoom) + 20;
  const sx = Math.max(0, Math.floor(engine.camera.x - halfW));
  const sy = Math.max(0, Math.floor(engine.camera.y - halfH));
  const ex = Math.min(cache.width, Math.ceil(engine.camera.x + halfW));
  const ey = Math.min(cache.height, Math.ceil(engine.camera.y + halfH));
  const sw = ex - sx;
  const sh = ey - sy;

  if (isMapTransition && prevTerrainCanvas && prevTerrainCenter && easeOut < 0.995) {
    const outAlpha = Math.max(0, 1 - easeOut * 1.15);
    if (outAlpha > 0.01) {
      const outScale = 1 - easeOut * 0.04;
      ctx.save();
      ctx.globalAlpha = outAlpha;
      ctx.translate(prevTerrainCenter.x, prevTerrainCenter.y);
      ctx.scale(outScale, outScale);
      ctx.translate(-prevTerrainCenter.x, -prevTerrainCenter.y);
      ctx.drawImage(prevTerrainCanvas, 0, 0);
      ctx.restore();
    }
  }

  if (sw > 0 && sh > 0) {
    if (isMapTransition) {
      const sameSeedLayout =
        prevTerrainCanvas &&
        prevTerrainCanvas.width === cache.width &&
        prevTerrainCanvas.height === cache.height &&
        engine.departingHqs.length + Object.keys(engine.hqs).length > 0;
      const zoomAmp = sameSeedLayout ? 0.012 : 0.032;
      const inScale = 1 + zoomAmp - easeOut * zoomAmp;
      ctx.save();
      ctx.globalAlpha = Math.min(1, 0.25 + easeOut * 0.75);
      ctx.translate(engine.map.islandCenter.x, engine.map.islandCenter.y);
      ctx.scale(inScale, inScale);
      ctx.translate(-engine.map.islandCenter.x, -engine.map.islandCenter.y);
      ctx.drawImage(cache, sx, sy, sw, sh, sx, sy, sw, sh);
      ctx.restore();

      // Subtle brass + faction-accent topographic scan wave
      const maxSpan = Math.max(engine.map.islandRadiusX, engine.map.islandRadiusY) * 1.18;
      const scanR = (0.14 + easeOut * 0.94) * maxSpan;
      const waveAlpha = Math.sin(rawProgress * Math.PI) * 0.52;
      if (waveAlpha > 0.02) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(engine.map.islandCenter.x, engine.map.islandCenter.y, scanR, 0, Math.PI * 2);
        ctx.strokeStyle = '#E5B55C';
        ctx.globalAlpha = waveAlpha;
        ctx.lineWidth = 3.0;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(engine.map.islandCenter.x, engine.map.islandCenter.y, scanR * 0.88, 0, Math.PI * 2);
        ctx.strokeStyle = engine.getDisplayFactionColor('player');
        ctx.globalAlpha = waveAlpha * 0.65;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([12, 10]);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      ctx.drawImage(cache, sx, sy, sw, sh, sx, sy, sw, sh);
    }
  }

  // 3. Scorch marks on ground
  for (const s of engine.scorchMarks) {
    ctx.fillStyle = palette.isDark
      ? `rgba(0, 0, 0, ${s.alpha * 1.35})`
      : `rgba(20, 22, 26, ${s.alpha})`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  const isTeamMode = engine.isTeamBattle() && !engine.isBackgroundDemo;
  const isNeutralObserver = engine.battleMode === 'observer';
  const teamMetaFor = (faction: Headquarter['faction']): RenderTeamMeta | undefined => {
    if (!isTeamMode) return undefined;
    const team = engine.getFactionTeam(faction);
    const isAlly = isNeutralObserver ? false : !engine.isHostile('player', faction);
    const badgeColor = isNeutralObserver
      ? TEAM_BADGE_COLORS[team]
      : isAlly
        ? '#10B981'
        : '#EF4444';
    return {
      team,
      isAlly,
      isPlayer: !isNeutralObserver && faction === 'player',
      neutralObserver: isNeutralObserver,
      badgeColor,
    };
  };

  // 4. Departing HQ Territory & Structures (when AI count is reduced in preview)
  if (engine.phase === 'title' && !engine.isBackgroundDemo && engine.departingHqs.length > 0) {
    for (const dep of engine.departingHqs) {
      const remFrac = Math.max(0, Math.min(1, dep.timer / Math.max(0.05, dep.duration)));
      const depEase = remFrac * remFrac;
      const depScale = 0.68 + depEase * 0.32;
      ctx.save();
      ctx.globalAlpha = depEase;
      ctx.save();
      ctx.translate(dep.pos.x, dep.pos.y);
      ctx.scale(0.8 + depEase * 0.2, 0.8 + depEase * 0.2);
      ctx.translate(-dep.pos.x, -dep.pos.y);
      drawTerritoryRing(ctx, dep.hq, [], dep.color, dep.pos);
      ctx.restore();
      drawHeadquarter(
        ctx,
        dep.hq,
        false,
        timeSec,
        palette,
        teamMetaFor(dep.hq.faction),
        dep.color,
        dep.pos,
        depScale,
        depEase,
        0
      );
      ctx.restore();
    }
  }

  // 5. Territory Zones for ALL active HQs (using smooth interpolated colors & coordinates in title preview)
  for (const hq of engine.hqs) {
    const displayPos = engine.getDisplayHqPosition(hq);
    const displayColor = engine.getDisplayFactionColor(hq.faction);
    const individualEntry = engine.getHqEntryProgress(hq.faction);
    const individualEase = 1 - Math.pow(1 - individualEntry, 3);
    const zoneAlpha = individualEase;
    if (zoneAlpha < 0.995) {
      ctx.save();
      ctx.globalAlpha = zoneAlpha;
      ctx.translate(displayPos.x, displayPos.y);
      const zScale = 0.78 + individualEase * 0.22;
      ctx.scale(zScale, zScale);
      ctx.translate(-displayPos.x, -displayPos.y);
      drawTerritoryRing(ctx, hq, engine.buildings, displayColor, displayPos);
      ctx.restore();
    } else {
      drawTerritoryRing(ctx, hq, engine.buildings, displayColor, displayPos);
    }
  }

  // 6. Buildings / Fortifications
  for (const b of engine.buildings) {
    if (b.hp <= 0) continue;
    drawBuilding(
      ctx,
      b,
      engine.getDisplayFactionColor(b.faction),
      engine.selectedBuildingId === b.id,
      timeSec,
      teamMetaFor(b.faction)
    );
  }

  // 7. All Headquarters
  for (const hq of engine.hqs) {
    const displayPos = engine.getDisplayHqPosition(hq);
    const displayColor = engine.getDisplayFactionColor(hq.faction);
    const flashProgress = engine.getColorFlashProgress(hq.faction);
    const individualEntry = engine.getHqEntryProgress(hq.faction);
    const individualEase = 1 - Math.pow(1 - individualEntry, 3);
    const hqScale = individualEntry < 1 ? 0.66 + individualEase * 0.34 : 1;
    const hqAlpha = individualEntry < 1 ? Math.min(1, 0.08 + individualEase * 0.92) : 1;
    drawHeadquarter(
      ctx,
      hq,
      engine.selectedHqFaction === hq.faction,
      timeSec,
      palette,
      teamMetaFor(hq.faction),
      displayColor,
      displayPos,
      hqScale,
      hqAlpha,
      flashProgress
    );
  }

  // 6.5 Tactical Waypoint & Queued Order Paths for Selected Units
  if (
    engine.phase === 'playing' &&
    !engine.isSpectatingMatch() &&
    engine.selectedUnitIds.size > 0
  ) {
    ctx.save();
    const patrolAccent = palette.isDark ? '#22D3EE' : '#0891B2';
    const orderColor = (ord: string, queued: boolean) =>
      ord === 'attack_unit' || ord === 'attack_building' || ord === 'attack_hq' || ord === 'attack_move'
        ? '#EF4444'
        : ord === 'patrol'
          ? patrolAccent
          : ord === 'repair_unit' ||
              ord === 'repair_building' ||
              ord === 'repair_hq' ||
              ord === 'board_unit' ||
              ord === 'garrison_building' ||
              ord === 'dock_depot'
            ? '#10B981'
            : queued
              ? '#E5B55C'
              : engine.playerColor;

    const drawnPatrolKeys = new Set<string>();

    for (const u of engine.units) {
      if (
        u.faction !== 'player' ||
        u.hp <= 0 ||
        u.boardedInId ||
        !engine.selectedUnitIds.has(u.id)
      ) {
        continue;
      }

      if (u.order === 'patrol' && u.patrolRoute && u.patrolRoute.length >= 2) {
        const route = u.patrolRoute;
        const routeKey = route
          .map((pt) => `${Math.round(pt.x)}:${Math.round(pt.y)}`)
          .join('|');
        if (!drawnPatrolKeys.has(routeKey)) {
          drawnPatrolKeys.add(routeKey);
          drawPatrolCircuit(ctx, route, patrolAccent, palette.isDark, timeSec);
        }
      }

      const active = engine.getUnitActiveRenderPath(u);
      const queue = u.orderQueue ?? [];
      if (!active.endpoint && queue.length === 0) continue;

      const legs: {
        startX: number;
        startY: number;
        points: Vec2[];
        endpoint: Vec2;
        color: string;
        queued: boolean;
        skipEndpointDiamond?: boolean;
      }[] = [];

      let prevX = u.x;
      let prevY = u.y;
      if (active.endpoint && active.points.length > 0) {
        legs.push({
          startX: prevX,
          startY: prevY,
          points: active.points,
          endpoint: active.endpoint,
          color: orderColor(u.order, false),
          queued: false,
          skipEndpointDiamond: u.order === 'patrol',
        });
        prevX = active.endpoint.x;
        prevY = active.endpoint.y;
      }

      for (const q of queue) {
        const leg = engine.getQueuedLegRenderPath(prevX, prevY, q, u.specId);
        if (!leg.endpoint || leg.points.length === 0) continue;
        legs.push({
          startX: prevX,
          startY: prevY,
          points: leg.points,
          endpoint: leg.endpoint,
          color: orderColor(q.order, true),
          queued: true,
        });
        prevX = leg.endpoint.x;
        prevY = leg.endpoint.y;
      }

      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      for (let i = 0; i < legs.length; i++) {
        const leg = legs[i];
        ctx.beginPath();
        ctx.moveTo(leg.startX, leg.startY);
        for (const pt of leg.points) {
          ctx.lineTo(pt.x, pt.y);
        }
        ctx.strokeStyle = leg.color;
        ctx.globalAlpha = leg.queued ? 0.68 : 0.56;
        ctx.lineWidth = leg.queued ? 1.8 : 1.65;
        ctx.setLineDash([6, 5]);
        ctx.lineDashOffset = -timeSec * 20;
        ctx.stroke();

        // Subtle turning corner dots along detours
        ctx.setLineDash([]);
        if (leg.points.length > 1) {
          ctx.globalAlpha = leg.queued ? 0.58 : 0.46;
          ctx.fillStyle = leg.color;
          for (let k = 0; k < leg.points.length - 1; k++) {
            const corner = leg.points[k];
            if (distance(corner.x, corner.y, leg.endpoint.x, leg.endpoint.y) <= 8) continue;
            ctx.beginPath();
            ctx.arc(corner.x, corner.y, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        if (!leg.skipEndpointDiamond) {
          // Waypoint node diamond on destination / live target
          ctx.globalAlpha = leg.queued ? 0.92 : 0.78;
          ctx.fillStyle = leg.color;
          ctx.strokeStyle = '#111419';
          ctx.lineWidth = 1.2;
          const r = i === legs.length - 1 ? 4.4 : 3.4;
          ctx.beginPath();
          ctx.moveTo(leg.endpoint.x, leg.endpoint.y - r);
          ctx.lineTo(leg.endpoint.x + r, leg.endpoint.y);
          ctx.lineTo(leg.endpoint.x, leg.endpoint.y + r);
          ctx.lineTo(leg.endpoint.x - r, leg.endpoint.y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  // 7. Ground Units
  for (const u of engine.units) {
    if (u.hp <= 0 || u.boardedInId) continue;
    if (UNIT_SPECS[u.specId].category === 'air') continue;
    drawUnit(
      ctx,
      u,
      engine.getFactionColor(u.faction),
      engine.playerColor,
      engine.selectedUnitIds.has(u.id),
      timeSec,
      palette,
      teamMetaFor(u.faction),
      engine.camera.zoom
    );
  }

  // 8. Air Units
  for (const u of engine.units) {
    if (u.hp <= 0 || u.boardedInId) continue;
    if (UNIT_SPECS[u.specId].category !== 'air') continue;
    drawUnit(
      ctx,
      u,
      engine.getFactionColor(u.faction),
      engine.playerColor,
      engine.selectedUnitIds.has(u.id),
      timeSec,
      palette,
      teamMetaFor(u.faction),
      engine.camera.zoom
    );
  }

  // 9. Projectiles
  for (const p of engine.projectiles) {
    ctx.save();
    if (p.trail.length > 1) {
      ctx.beginPath();
      ctx.moveTo(p.trail[0].x, p.trail[0].y);
      for (let i = 1; i < p.trail.length; i++) {
        ctx.lineTo(p.trail[i].x, p.trail[i].y);
      }
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.splashRadius > 20 ? 3 : 2;
      ctx.globalAlpha = 0.72;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.splashRadius > 20 ? 3.8 : 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 10. Particles
  for (const p of engine.particles) {
    if (!p.active) continue;
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.alpha);
    if (p.kind === 'ring') {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.stroke();
    } else if (p.kind === 'heal') {
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - 1.5, p.y - 4.5, 3, 9);
      ctx.fillRect(p.x - 4.5, p.y - 1.5, 9, 3);
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 11. Build Mode Placement Preview
  if (
    engine.phase === 'playing' &&
    engine.buildMode &&
    !engine.isSpectatingMatch() &&
    engine.playerHq
  ) {
    const bSpec = BUILDING_SPECS[engine.buildMode];
    const check = canPlaceBuilding(
      engine.map,
      engine.playerHq,
      engine.buildings,
      engine.mouseWorld.x,
      engine.mouseWorld.y,
      bSpec.radius,
      (x, y) => isPointOnIsland(engine.map, x, y)
    );
    const valid = check.ok && engine.economy.gold >= bSpec.cost;
    ctx.save();
    ctx.beginPath();
    ctx.arc(engine.mouseWorld.x, engine.mouseWorld.y, bSpec.radius, 0, Math.PI * 2);
    ctx.fillStyle = valid ? 'rgba(16, 185, 129, 0.2)' : 'rgba(220, 38, 38, 0.2)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = valid ? engine.playerColor : '#DC2626';
    ctx.stroke();

    if (bSpec.attackRange > 0) {
      ctx.beginPath();
      ctx.arc(engine.mouseWorld.x, engine.mouseWorld.y, bSpec.attackRange, 0, Math.PI * 2);
      ctx.strokeStyle = engine.playerColor;
      ctx.globalAlpha = 0.38;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 12. Formation Drag Preview
  if (
    engine.phase === 'playing' &&
    !engine.isSpectatingMatch() &&
    engine.formationDragStart &&
    engine.formationDragCurrent &&
    engine.selectedUnitIds.size > 0
  ) {
    const selected = engine.units.filter(
      (u) => u.faction === 'player' && u.hp > 0 && !u.boardedInId && engine.selectedUnitIds.has(u.id)
    );
    const dragDist = distance(
      engine.formationDragStart.x,
      engine.formationDragStart.y,
      engine.formationDragCurrent.x,
      engine.formationDragCurrent.y
    );
    if (selected.length > 1 || dragDist > 18) {
      const anchor = engine.formationDragQueue
        ? engine.getLastPathAnchor(selected)
        : {
            x: selected.reduce((s, u) => s + u.x, 0) / Math.max(1, selected.length),
            y: selected.reduce((s, u) => s + u.y, 0) / Math.max(1, selected.length),
          };
      const refX = anchor?.x ?? engine.formationDragStart.x;
      const refY = anchor?.y ?? engine.formationDragStart.y;
      const angle =
        dragDist > 22
          ? Math.atan2(
              engine.formationDragCurrent.y - engine.formationDragStart.y,
              engine.formationDragCurrent.x - engine.formationDragStart.x
            )
          : engine.activeFormation === 'current'
            ? null
            : Math.atan2(engine.formationDragStart.y - refY, engine.formationDragStart.x - refX);

      if (engine.formationDragQueue && anchor) {
        ctx.save();
        ctx.strokeStyle = '#E5B55C';
        ctx.lineWidth = 1.8;
        ctx.globalAlpha = 0.78;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.moveTo(anchor.x, anchor.y);
        ctx.lineTo(engine.formationDragStart.x, engine.formationDragStart.y);
        ctx.stroke();
        ctx.restore();
      }

      const slots = computeFormationPositions(
        engine.formationDragStart,
        angle,
        selected,
        engine.activeFormation,
        engine.formationSpacing,
        getCurrentFormationBaseAngle(selected)
      );
      ctx.save();
      ctx.strokeStyle = engine.playerColor;
      ctx.fillStyle = engine.playerColor;
      ctx.lineWidth = 1.8;
      if (angle !== null) {
        ctx.beginPath();
        ctx.moveTo(engine.formationDragStart.x, engine.formationDragStart.y);
        ctx.lineTo(
          engine.formationDragStart.x + Math.cos(angle) * 34,
          engine.formationDragStart.y + Math.sin(angle) * 34
        );
        ctx.stroke();
      }

      for (const pos of slots.values()) {
        ctx.globalAlpha = 0.35;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.9;
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // 12.1 Player HQ Rally Points & Routes (visible while Player HQ is selected)
  if (
    engine.phase === 'playing' &&
    !engine.isSpectatingMatch() &&
    engine.selectedHqFaction === 'player'
  ) {
    const playerHq = engine.getHq('player');
    if (playerHq && !playerHq.destroyed) {
      const hqPos = engine.getDisplayHqPosition(playerHq);
      drawPlayerHqRallyOverlay(
        ctx,
        hqPos,
        engine.playerRallyPoints,
        engine.hqRallyMode,
        palette.isDark,
        timeSec
      );
    }
  }

  // 12.2 Live Alt+RMB Tactical Strike / Allied Zone Drag Preview
  if (
    engine.phase === 'playing' &&
    !engine.isSpectatingMatch() &&
    engine.altAttackDrag
  ) {
    drawAltAttackAreaPreview(ctx, engine, palette.isDark, timeSec);
  }

  // 12.5 Active Patrol Draft Preview
  if (
    engine.phase === 'playing' &&
    !engine.isSpectatingMatch() &&
    engine.patrolMode &&
    engine.selectedUnitIds.size > 0
  ) {
    const selected = engine.units.filter(
      (u) => u.faction === 'player' && u.hp > 0 && !u.boardedInId && engine.selectedUnitIds.has(u.id)
    );
    if (selected.length > 0) {
      const patrolAccent = palette.isDark ? '#22D3EE' : '#0891B2';
      const draft = engine.patrolDraftPoints;
      const centroid = {
        x: selected.reduce((s, u) => s + u.x, 0) / selected.length,
        y: selected.reduce((s, u) => s + u.y, 0) / selected.length,
      };
      const cursor = engine.mouseWorld;
      const anchor = draft.length > 0 ? draft[draft.length - 1] : centroid;

      ctx.save();
      if (draft.length >= 2) {
        drawPatrolCircuit(ctx, draft, patrolAccent, palette.isDark, timeSec);
      } else if (draft.length === 1) {
        drawPatrolPin(ctx, draft[0], '1', patrolAccent, palette.isDark, timeSec);
      }

      // Elastic segment to live cursor
      ctx.beginPath();
      ctx.moveTo(anchor.x, anchor.y);
      ctx.lineTo(cursor.x, cursor.y);
      ctx.strokeStyle = patrolAccent;
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.lineDashOffset = -timeSec * 24;
      ctx.stroke();
      ctx.setLineDash([]);

      // Reticle at cursor
      const pulseR = 11 + Math.sin(timeSec * 6) * 2;
      ctx.beginPath();
      ctx.arc(cursor.x, cursor.y, pulseR, 0, Math.PI * 2);
      ctx.strokeStyle = patrolAccent;
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      drawPatrolPin(
        ctx,
        cursor,
        String(draft.length + 1),
        patrolAccent,
        palette.isDark,
        timeSec
      );
      ctx.restore();
    }
  }

  // 12.6 Active Tactical Ping Marker & Ping Aim Reticle
  if (engine.phase === 'playing' && engine.activePing) {
    drawTacticalPingBeacon(ctx, engine.activePing, palette.isDark, timeSec);
  }
  if (
    engine.phase === 'playing' &&
    engine.pingMode &&
    engine.hasLivingAlliedBots()
  ) {
    const pColor = TACTICAL_PING_COLORS[engine.pingMode];
    const cursor = engine.mouseWorld;
    const r = 14 + Math.sin(timeSec * 6.5) * 2.2;
    ctx.save();
    ctx.strokeStyle = pColor;
    ctx.fillStyle = pColor;
    ctx.globalAlpha = 0.88;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(cursor.x, cursor.y, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cursor.x - r - 5, cursor.y);
    ctx.lineTo(cursor.x - r + 4, cursor.y);
    ctx.moveTo(cursor.x + r - 4, cursor.y);
    ctx.lineTo(cursor.x + r + 5, cursor.y);
    ctx.moveTo(cursor.x, cursor.y - r - 5);
    ctx.lineTo(cursor.x, cursor.y - r + 4);
    ctx.moveTo(cursor.x, cursor.y + r - 4);
    ctx.lineTo(cursor.x, cursor.y + r + 5);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cursor.x, cursor.y, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore(); // End world transform

  // 13. Screen-space Box Selection Rectangle
  if (engine.boxSelectStart && engine.boxSelectCurrent) {
    const x = Math.min(engine.boxSelectStart.x, engine.boxSelectCurrent.x);
    const y = Math.min(engine.boxSelectStart.y, engine.boxSelectCurrent.y);
    const w = Math.abs(engine.boxSelectCurrent.x - engine.boxSelectStart.x);
    const h = Math.abs(engine.boxSelectCurrent.y - engine.boxSelectStart.y);
    if (w > 4 || h > 4) {
      ctx.save();
      ctx.fillStyle = engine.playerColor;
      ctx.globalAlpha = 0.14;
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = engine.playerColor;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(x, y, w, h);
      ctx.restore();
    }
  }

  // 14. Smooth Canvas-Only Flash on Background Auto-Battle Victory (never darkens menu)
  if (engine.demoVictoryFlash > 0) {
    ctx.save();
    const alpha = Math.min(0.72, engine.demoVictoryFlash * engine.demoVictoryFlash * 0.72);
    const flashGrad = ctx.createRadialGradient(
      width * 0.55,
      height * 0.5,
      10,
      width * 0.55,
      height * 0.5,
      Math.max(width, height) * 0.75
    );
    flashGrad.addColorStop(0, `rgba(255, 250, 232, ${alpha})`);
    flashGrad.addColorStop(1, `rgba(229, 181, 92, ${alpha * 0.55})`);
    ctx.fillStyle = flashGrad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  ctx.restore();
}

function drawPolygon(ctx: CanvasRenderingContext2D, pts: Vec2[], offsetX = 0, offsetY = 0) {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x + offsetX, pts[0].y + offsetY);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x + offsetX, pts[i].y + offsetY);
  }
  ctx.closePath();
}

function drawPatrolPin(
  ctx: CanvasRenderingContext2D,
  pt: Vec2,
  label: string,
  accent: string,
  isDark: boolean,
  timeSec: number
) {
  const ringR = 10 + Math.sin(timeSec * 4.5) * 1.4;
  ctx.save();
  ctx.globalAlpha = 0.28;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, ringR, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 0.96;
  ctx.fillStyle = isDark ? '#0F172A' : '#FFFFFF';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.arc(pt.x, pt.y, 7.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = isDark ? '#E0F2FE' : '#0E7490';
  ctx.font = '700 8.5px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, pt.x, pt.y + 0.5);
  ctx.restore();
}

function drawPatrolCircuit(
  ctx: CanvasRenderingContext2D,
  route: Vec2[],
  accent: string,
  isDark: boolean,
  timeSec: number
) {
  if (route.length < 2) return;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Soft outer glow stroke
  ctx.beginPath();
  ctx.moveTo(route[0].x, route[0].y);
  for (let i = 1; i < route.length; i++) {
    ctx.lineTo(route[i].x, route[i].y);
  }
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.16;
  ctx.lineWidth = 5;
  ctx.stroke();

  // Animated tactical dashed patrol line
  ctx.beginPath();
  ctx.moveTo(route[0].x, route[0].y);
  for (let i = 1; i < route.length; i++) {
    ctx.lineTo(route[i].x, route[i].y);
  }
  ctx.globalAlpha = 0.82;
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 5]);
  ctx.lineDashOffset = -timeSec * 22;
  ctx.stroke();
  ctx.setLineDash([]);

  // Bidirectional chevrons on each segment
  for (let i = 0; i < route.length - 1; i++) {
    const a = route[i];
    const b = route[i + 1];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);
    if (segLen < 38) continue;
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const mx = (a.x + b.x) * 0.5;
    const my = (a.y + b.y) * 0.5;
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);

    const drawChevron = (cx: number, cy: number, dir: 1 | -1) => {
      const tipX = cx + cos * 5.5 * dir;
      const tipY = cy + sin * 5.5 * dir;
      const leftX = cx - cos * 2.5 * dir - sin * 4;
      const leftY = cy - sin * 2.5 * dir + cos * 4;
      const rightX = cx - cos * 2.5 * dir + sin * 4;
      const rightY = cy - sin * 2.5 * dir - cos * 4;
      ctx.beginPath();
      ctx.moveTo(leftX, leftY);
      ctx.lineTo(tipX, tipY);
      ctx.lineTo(rightX, rightY);
      ctx.stroke();
    };

    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 1.6;
    drawChevron(mx + cos * 4, my + sin * 4, 1);
    drawChevron(mx - cos * 4, my - sin * 4, -1);
  }

  // Numbered pins
  for (let i = 0; i < route.length; i++) {
    drawPatrolPin(ctx, route[i], String(i + 1), accent, isDark, timeSec);
  }
  ctx.restore();
}

function drawPlayerHqRallyOverlay(
  ctx: CanvasRenderingContext2D,
  hqPos: Vec2,
  rallyPoints: GameEngine['playerRallyPoints'],
  activeMode: GameEngine['hqRallyMode'],
  isDark: boolean,
  timeSec: number
) {
  ctx.save();
  for (const meta of HQ_RALLY_MODES) {
    const pts = rallyPoints[meta.id];
    if (!pts || pts.length === 0) continue;
    const isActive = activeMode === meta.id;

    for (let i = 0; i < pts.length; i++) {
      const pt = pts[i];
      // Thin category-colored dashed route from HQ to spawn point
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(hqPos.x, hqPos.y);
      ctx.lineTo(pt.x, pt.y);
      ctx.strokeStyle = meta.color;
      ctx.globalAlpha = isActive ? 0.86 : 0.5;
      ctx.lineWidth = isActive ? 1.65 : 1.15;
      ctx.setLineDash([7, 5]);
      ctx.lineDashOffset = -timeSec * (isActive ? 20 : 12);
      ctx.stroke();
      ctx.setLineDash([]);

      // Subtle anchor halo
      ctx.globalAlpha = isActive ? 0.42 : 0.22;
      ctx.fillStyle = meta.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, isActive ? 13 + Math.sin(timeSec * 4.5) * 1.8 : 9, 0, Math.PI * 2);
      ctx.fill();

      // Flag / Rally Pin
      ctx.globalAlpha = isActive ? 0.98 : 0.82;
      ctx.fillStyle = isDark ? 'rgba(11, 17, 29, 0.92)' : 'rgba(255, 255, 255, 0.94)';
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = isActive ? 2 : 1.4;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Tiny flag silhouette inside pin
      ctx.beginPath();
      ctx.moveTo(pt.x - 2.4, pt.y + 4);
      ctx.lineTo(pt.x - 2.4, pt.y - 4);
      ctx.lineTo(pt.x + 3.6, pt.y - 1.8);
      ctx.lineTo(pt.x - 2.4, pt.y + 0.6);
      ctx.fillStyle = meta.color;
      ctx.fill();

      const tag = pts.length > 1 ? `${meta.shortTag} ${i + 1}` : meta.shortTag;
      ctx.font = '700 9.5px "JetBrains Mono", monospace';
      const tw = ctx.measureText(tag).width + 10;
      const th = 14;
      const tx = pt.x - tw / 2;
      const ty = pt.y + 11;
      ctx.fillStyle = isDark ? 'rgba(11, 17, 29, 0.92)' : 'rgba(255, 255, 255, 0.94)';
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect(tx, ty, tw, th, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isDark ? '#F8FAFC' : '#0F172A';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, pt.x, ty + th / 2 + 0.5);
      ctx.restore();
    }
  }
  ctx.restore();
}

function drawAltAttackAreaPreview(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  isDark: boolean,
  timeSec: number
) {
  const drag = engine.altAttackDrag;
  if (!drag) return;
  const area = normalizeAttackAreaRect(drag.startWorld, drag.currentWorld);

  const selected = drag.hasSelectedUnits
    ? engine.units.filter(
        (u) =>
          u.faction === 'player' && u.hp > 0 && !u.boardedInId && engine.selectedUnitIds.has(u.id)
      )
    : [];
  const refPoint =
    selected.length > 0
      ? {
          x: selected.reduce((s, u) => s + u.x, 0) / selected.length,
          y: selected.reduce((s, u) => s + u.y, 0) / selected.length,
        }
      : area.center;
  const targets = collectHostileTargetsInArea(
    area,
    refPoint,
    engine.units,
    engine.buildings,
    engine.hqs,
    (a, b) => engine.isHostile(a, b)
  );

  const accent = '#EF4444';
  const secondary = '#F97316';
  const rw = Math.max(24, area.rect.x2 - area.rect.x1);
  const rh = Math.max(24, area.rect.y2 - area.rect.y1);
  const rx = area.isPointTap ? area.center.x - area.tapRadius : area.rect.x1;
  const ry = area.isPointTap ? area.center.y - area.tapRadius : area.rect.y1;

  ctx.save();
  if (area.isPointTap) {
    ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
    ctx.beginPath();
    ctx.arc(area.center.x, area.center.y, area.tapRadius, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 4]);
    ctx.lineDashOffset = -timeSec * 24;
    ctx.stroke();
    ctx.setLineDash([]);
  } else {
    ctx.fillStyle = 'rgba(239, 68, 68, 0.12)';
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 5]);
    ctx.lineDashOffset = -timeSec * 24;
    ctx.beginPath();
    ctx.roundRect(rx, ry, rw, rh, 10);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);

    // Crisp corner brackets
    const bLen = Math.min(14, Math.min(rw, rh) * 0.25);
    ctx.strokeStyle = secondary;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(rx, ry + bLen);
    ctx.lineTo(rx, ry);
    ctx.lineTo(rx + bLen, ry);
    ctx.moveTo(rx + rw - bLen, ry);
    ctx.lineTo(rx + rw, ry);
    ctx.lineTo(rx + rw, ry + bLen);
    ctx.moveTo(rx, ry + rh - bLen);
    ctx.lineTo(rx, ry + rh);
    ctx.lineTo(rx + bLen, ry + rh);
    ctx.moveTo(rx + rw - bLen, ry + rh);
    ctx.lineTo(rx + rw, ry + rh);
    ctx.lineTo(rx + rw, ry + rh - bLen);
    ctx.stroke();
  }

  // Draw priority chain & numbered locks on targets inside the area
  if (targets.length > 0) {
    if (targets.length > 1) {
      ctx.beginPath();
      ctx.moveTo(targets[0].x, targets[0].y);
      for (let i = 1; i < Math.min(10, targets.length); i++) {
        ctx.lineTo(targets[i].x, targets[i].y);
      }
      ctx.strokeStyle = secondary;
      ctx.globalAlpha = 0.58;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }

    for (let i = 0; i < Math.min(12, targets.length); i++) {
      const t = targets[i];
      const r = t.kind === 'hq' ? 28 : t.kind === 'building' ? 20 : 13;
      ctx.strokeStyle = i === 0 ? '#FBBF24' : accent;
      ctx.lineWidth = i === 0 ? 2.2 : 1.5;
      ctx.beginPath();
      ctx.arc(t.x, t.y, r + Math.sin(timeSec * 6 + i) * 1.4, 0, Math.PI * 2);
      ctx.stroke();

      const badge = `#${i + 1}`;
      ctx.font = '700 9px "JetBrains Mono", monospace';
      const bw = ctx.measureText(badge).width + 6;
      ctx.fillStyle = isDark ? 'rgba(11, 17, 29, 0.92)' : 'rgba(20, 22, 26, 0.9)';
      ctx.beginPath();
      ctx.roundRect(t.x - bw / 2, t.y - r - 15, bw, 13, 3);
      ctx.fill();
      ctx.fillStyle = i === 0 ? '#FDE68A' : '#FCA5A5';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge, t.x, t.y - r - 8.5);
    }
  }

  const label = drag.hasSelectedUnits
    ? targets.length > 0
      ? `УДАР: ${targets.length} цел.`
      : 'АТАКА СЕКТОРА'
    : targets.length > 0
      ? `ЦЕЛЬ СОЮЗНИКАМ (${targets.length})`
      : 'ЗОНА АТАКИ СОЮЗНИКОВ';
  ctx.font = '700 10px "Inter", system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 14;
  const ly = (area.isPointTap ? area.center.y - area.tapRadius : ry) - 20;
  ctx.fillStyle = isDark ? 'rgba(18, 12, 16, 0.94)' : 'rgba(20, 22, 26, 0.92)';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.roundRect(area.center.x - lw / 2, ly, lw, 16, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#FEF2F2';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, area.center.x, ly + 8.5);
  ctx.restore();
}

function drawTacticalPingBeacon(
  ctx: CanvasRenderingContext2D,
  ping: TacticalPing,
  isDark: boolean,
  timeSec: number
) {
  const color = ping.senderColor ?? TACTICAL_PING_COLORS[ping.kind];
  const label = ping.areaRect ? 'ЗОНА АТАКИ' : TACTICAL_PING_LABELS[ping.kind];
  const fadeAlpha = Math.min(1, Math.max(0.2, ping.ttl / 2.2));
  const ttlRatio = Math.max(0, Math.min(1, ping.ttl / Math.max(1, ping.maxTtl)));

  ctx.save();

  if (ping.areaRect) {
    const rw = Math.max(24, ping.areaRect.x2 - ping.areaRect.x1);
    const rh = Math.max(24, ping.areaRect.y2 - ping.areaRect.y1);
    ctx.globalAlpha = 0.88 * fadeAlpha;
    ctx.fillStyle = `${color}1A`;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([8, 5]);
    ctx.lineDashOffset = -timeSec * 18;
    ctx.beginPath();
    ctx.roundRect(ping.areaRect.x1, ping.areaRect.y1, rw, rh, 10);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Dual staggered expanding pulse waves
  for (let w = 0; w < 2; w++) {
    const phase = (timeSec * 0.95 + w * 0.5) % 1;
    const waveR = 14 + phase * 44;
    ctx.beginPath();
    ctx.arc(ping.x, ping.y, waveR, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.1 * (1 - phase * 0.65);
    ctx.globalAlpha = (1 - phase) * 0.58 * fadeAlpha;
    ctx.stroke();
  }

  // Soft core radial aura
  const aura = ctx.createRadialGradient(ping.x, ping.y, 3, ping.x, ping.y, 30);
  aura.addColorStop(0, `${color}48`);
  aura.addColorStop(1, `${color}00`);
  ctx.globalAlpha = fadeAlpha;
  ctx.fillStyle = aura;
  ctx.beginPath();
  ctx.arc(ping.x, ping.y, 30, 0, Math.PI * 2);
  ctx.fill();

  // Core plate + TTL countdown arc
  ctx.globalAlpha = 0.95 * fadeAlpha;
  ctx.fillStyle = isDark ? 'rgba(12, 18, 30, 0.92)' : 'rgba(255, 255, 255, 0.94)';
  ctx.beginPath();
  ctx.arc(ping.x, ping.y, 14, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.14)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(ping.x, ping.y, 14, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(ping.x, ping.y, 14, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ttlRatio);
  ctx.stroke();

  // Tactical glyph inside core
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.9;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (ping.kind === 'attack') {
    ctx.beginPath();
    ctx.arc(ping.x, ping.y, 5.4, 0, Math.PI * 2);
    ctx.moveTo(ping.x - 8.5, ping.y);
    ctx.lineTo(ping.x - 3.2, ping.y);
    ctx.moveTo(ping.x + 3.2, ping.y);
    ctx.lineTo(ping.x + 8.5, ping.y);
    ctx.moveTo(ping.x, ping.y - 8.5);
    ctx.lineTo(ping.x, ping.y - 3.2);
    ctx.moveTo(ping.x, ping.y + 3.2);
    ctx.lineTo(ping.x, ping.y + 8.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ping.x, ping.y, 1.7, 0, Math.PI * 2);
    ctx.fill();
  } else if (ping.kind === 'defend') {
    ctx.beginPath();
    ctx.moveTo(ping.x, ping.y - 7.5);
    ctx.lineTo(ping.x + 6.5, ping.y - 4.2);
    ctx.lineTo(ping.x + 5.2, ping.y + 2.8);
    ctx.lineTo(ping.x, ping.y + 7.5);
    ctx.lineTo(ping.x - 5.2, ping.y + 2.8);
    ctx.lineTo(ping.x - 6.5, ping.y - 4.2);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ping.x, ping.y - 3.5);
    ctx.lineTo(ping.x, ping.y + 3.5);
    ctx.moveTo(ping.x - 3.5, ping.y);
    ctx.lineTo(ping.x + 3.5, ping.y);
    ctx.stroke();
  } else {
    // Rally flag/beacon
    ctx.beginPath();
    ctx.moveTo(ping.x - 4, ping.y + 6.5);
    ctx.lineTo(ping.x - 4, ping.y - 7);
    ctx.lineTo(ping.x + 6, ping.y - 3.5);
    ctx.lineTo(ping.x - 4, ping.y + 0.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ping.x - 4, ping.y - 7, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp tactical label plate underneath
  ctx.font = '700 10px "Inter", system-ui, sans-serif';
  const textW = ctx.measureText(label).width;
  const tagW = textW + 14;
  const tagH = 16;
  const tagX = ping.x - tagW / 2;
  const tagY = ping.y + 18;

  ctx.globalAlpha = 0.92 * fadeAlpha;
  ctx.fillStyle = isDark ? 'rgba(11, 17, 29, 0.92)' : 'rgba(255, 255, 255, 0.94)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.roundRect(tagX, tagY, tagW, tagH, 4);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = isDark ? '#F8FAFC' : '#0F172A';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, ping.x, tagY + tagH / 2 + 0.5);

  ctx.restore();
}

function drawOceanDetails(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  timeSec: number,
  palette: ThemePalette
) {
  ctx.save();
  ctx.strokeStyle = palette.isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.34)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  const step = 220;
  for (let x = 110; x < engine.map.width; x += step) {
    for (let y = 110; y < engine.map.height; y += step) {
      const waveOff = Math.sin(timeSec * 0.9 + x * 0.01 + y * 0.01) * 7;
      ctx.moveTo(x - 14 + waveOff, y);
      ctx.lineTo(x + 14 + waveOff, y);
    }
  }
  ctx.stroke();
  ctx.restore();
}

function drawTacticalGrid(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  palette: ThemePalette
) {
  ctx.save();
  ctx.strokeStyle = palette.gridLine;
  ctx.lineWidth = 1;
  ctx.beginPath();
  const gridSize = 140;
  for (let x = 160; x < engine.map.width - 120; x += gridSize) {
    ctx.moveTo(x, 120);
    ctx.lineTo(x, engine.map.height - 120);
  }
  for (let y = 120; y < engine.map.height - 120; y += gridSize) {
    ctx.moveTo(160, y);
    ctx.lineTo(engine.map.width - 160, y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawTerritoryRing(
  ctx: CanvasRenderingContext2D,
  hq: Headquarter,
  buildings: Building[],
  color: string,
  pos: Vec2 = { x: hq.x, y: hq.y }
) {
  if (hq.destroyed) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.36;
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, hq.territoryRadius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.globalAlpha = 0.045;
  ctx.fillStyle = color;
  ctx.fill();

  for (const b of buildings) {
    if (!b.isRuin && b.faction === hq.faction && b.hp > 0 && (b.type === 'bunker' || b.type === 'repair_depot')) {
      ctx.globalAlpha = 0.24;
      ctx.beginPath();
      ctx.arc(b.x, b.y, 130, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawObstacle(ctx: CanvasRenderingContext2D, obs: Obstacle, palette: ThemePalette) {
  ctx.save();
  ctx.translate(obs.x, obs.y);

  if (obs.type === 'plateau') {
    drawPolygon(ctx, obs.points, 5, 6);
    ctx.fillStyle = palette.isDark ? 'rgba(0, 0, 0, 0.35)' : 'rgba(20, 22, 26, 0.16)';
    ctx.fill();

    drawPolygon(ctx, obs.points);
    ctx.fillStyle = palette.plateauFill;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = palette.isDark ? '#64748B' : '#2A2E35';
    ctx.stroke();

    ctx.scale(0.84, 0.84);
    drawPolygon(ctx, obs.points);
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = palette.isDark ? 'rgba(226, 232, 240, 0.32)' : 'rgba(42, 46, 53, 0.45)';
    ctx.stroke();
  } else if (obs.type === 'rough') {
    drawPolygon(ctx, obs.points);
    ctx.fillStyle = palette.roughFill;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = palette.isDark ? 'rgba(148, 163, 184, 0.35)' : 'rgba(42, 46, 53, 0.45)';
    ctx.stroke();
    ctx.fillStyle = palette.isDark ? 'rgba(255, 255, 255, 0.14)' : 'rgba(26, 28, 34, 0.25)';
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05 + obs.rotation;
      const r = obs.radius * (0.25 + (i % 3) * 0.18);
      ctx.fillRect(Math.cos(a) * r, Math.sin(a) * r, 3, 2);
    }
  } else if (obs.type === 'boulder') {
    drawPolygon(ctx, obs.points, 4, 4);
    ctx.fillStyle = palette.isDark ? 'rgba(0, 0, 0, 0.42)' : 'rgba(20, 22, 26, 0.22)';
    ctx.fill();

    drawPolygon(ctx, obs.points);
    ctx.fillStyle = palette.isDark ? '#0F1115' : '#181A1F';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = palette.isDark ? '#475569' : '#0D0E11';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(obs.points[0].x * 0.5, obs.points[0].y * 0.5);
    ctx.lineTo(obs.points[2].x * 0.4, obs.points[2].y * 0.4);
    ctx.lineTo(obs.points[4].x * 0.35, obs.points[4].y * 0.35);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else if (obs.type === 'rock') {
    drawPolygon(ctx, obs.points);
    ctx.fillStyle = palette.isDark ? '#475569' : '#333842';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#14161A';
    ctx.stroke();
  } else if (obs.type === 'tree') {
    ctx.beginPath();
    ctx.arc(3, 4, obs.radius * 0.9, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.18)';
    ctx.fill();

    drawPolygon(ctx, obs.points);
    ctx.fillStyle = palette.isDark ? '#1A2E25' : '#1F2925';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = palette.isDark ? '#334E41' : '#111614';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(-obs.radius * 0.2, -obs.radius * 0.2, obs.radius * 0.42, 0, Math.PI * 2);
    ctx.fillStyle = '#2F3D37';
    ctx.fill();
  }

  ctx.restore();
}

function drawHeadquarter(
  ctx: CanvasRenderingContext2D,
  hq: Headquarter,
  selected: boolean,
  timeSec: number,
  palette: ThemePalette,
  teamMeta?: RenderTeamMeta,
  displayColor?: string,
  displayPos?: Vec2,
  entryScale = 1,
  entryAlpha = 1,
  flashProgress = 0
) {
  ctx.save();
  const px = displayPos ? displayPos.x : hq.x;
  const py = displayPos ? displayPos.y : hq.y;
  ctx.translate(px, py);
  if (entryScale !== 1) {
    ctx.scale(entryScale, entryScale);
  }
  if (entryAlpha !== 1) {
    ctx.globalAlpha *= entryAlpha;
  }

  const accent = displayColor ?? hq.color;

  if (flashProgress > 0 && flashProgress < 1 && !hq.destroyed) {
    const waveEase = 1 - Math.pow(1 - flashProgress, 2.2);
    const waveRadius = hq.radius + 8 + waveEase * 76;
    const waveAlpha = (1 - waveEase) * 0.72;
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, waveRadius, 0, Math.PI * 2);
    ctx.strokeStyle = accent;
    ctx.globalAlpha = waveAlpha;
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.restore();
  }

  if (hq.destroyed) {
    ctx.fillStyle = 'rgba(20, 22, 26, 0.4)';
    ctx.beginPath();
    ctx.arc(0, 0, hq.radius, 0, Math.PI * 2);
    ctx.fill();
    if (teamMeta) {
      ctx.strokeStyle = teamMeta.neutralObserver
        ? `${teamMeta.badgeColor}66`
        : teamMeta.isAlly
          ? 'rgba(16, 185, 129, 0.4)'
          : 'rgba(239, 68, 68, 0.4)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  if (teamMeta) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, hq.radius + 5.5, 0, Math.PI * 2);
    ctx.strokeStyle = teamMeta.badgeColor;
    ctx.globalAlpha = 0.72;
    ctx.lineWidth = 1.6;
    if (!teamMeta.neutralObserver && !teamMeta.isAlly) ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.restore();
  }

  if (selected) {
    ctx.beginPath();
    ctx.arc(0, 0, hq.radius + 9, 0, Math.PI * 2);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    const turretRange = getHqTurretStats(hq.econLevel).range;
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, turretRange, 0, Math.PI * 2);
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 5]);
    ctx.stroke();
    ctx.restore();
  }

  const baseFill = hq.hitFlash > 0 ? '#F97316' : '#14161A';
  const roofFill = hq.hitFlash > 0 ? '#FB923C' : '#252932';
  const trimStroke = '#E5E7EB';
  const variant = hq.designVariant ?? 0;

  // 5 Distinct Architectural HQ Silhouettes
  if (variant === 0) {
    // 0: Octagonal Bastion
    ctx.fillStyle = baseFill;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      const rx = Math.cos(a) * hq.radius;
      const ry = Math.sin(a) * hq.radius;
      if (i === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = accent;
    ctx.stroke();

    ctx.fillStyle = roofFill;
    ctx.fillRect(-19, -19, 38, 38);
    ctx.strokeStyle = trimStroke;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-19, -19, 38, 38);
  } else if (variant === 1) {
    // 1: 6-Point Star Citadel (Vauban)
    ctx.fillStyle = baseFill;
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      const rad = i % 2 === 0 ? hq.radius + 3 : hq.radius * 0.68;
      const rx = Math.cos(a) * rad;
      const ry = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = accent;
    ctx.stroke();

    ctx.fillStyle = roofFill;
    ctx.beginPath();
    ctx.arc(0, 0, 21, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = trimStroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else if (variant === 2) {
    // 2: Winged Hex Command Complex
    ctx.fillStyle = baseFill;
    // Side wing hangars
    ctx.fillRect(-hq.radius - 2, -14, (hq.radius + 2) * 2, 28);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(-hq.radius - 2, -14, (hq.radius + 2) * 2, 28);

    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const rx = Math.cos(a) * (hq.radius * 0.88);
      const ry = Math.sin(a) * (hq.radius * 0.88);
      if (i === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.closePath();
    ctx.fillStyle = roofFill;
    ctx.fill();
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = accent;
    ctx.stroke();

    ctx.strokeStyle = trimStroke;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-16, -9);
    ctx.lineTo(16, -9);
    ctx.moveTo(-16, 9);
    ctx.lineTo(16, 9);
    ctx.stroke();
  } else if (variant === 3) {
    // 3: Cruciform Monolith Bunker
    const armW = 24;
    const armL = hq.radius + 1;
    ctx.fillStyle = baseFill;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.roundRect(-armL, -armW / 2, armL * 2, armW, 4);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(-armW / 2, -armL, armW, armL * 2, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = roofFill;
    ctx.beginPath();
    ctx.roundRect(-22, -22, 44, 44, 6);
    ctx.fill();
    ctx.strokeStyle = trimStroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else {
    // 4: Shielded Circular Redoubt
    ctx.fillStyle = baseFill;
    ctx.beginPath();
    ctx.arc(0, 0, hq.radius - 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = accent;
    ctx.stroke();

    // 4 cardinal armor plates
    ctx.fillStyle = roofFill;
    ctx.strokeStyle = trimStroke;
    ctx.lineWidth = 1.4;
    for (let k = 0; k < 4; k++) {
      ctx.save();
      ctx.rotate((k * Math.PI) / 2 + Math.PI / 4);
      ctx.fillRect(-10, -hq.radius + 4, 20, 10);
      ctx.strokeRect(-10, -hq.radius + 4, 20, 10);
      ctx.restore();
    }

    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fillStyle = roofFill;
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Subtle rotating radar bar underneath turret mount
  ctx.save();
  ctx.rotate(timeSec * 0.9);
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.lineTo(14, 0);
  ctx.stroke();
  ctx.restore();

  // Rooftop Defense Turret (tracks & fires weakly at ground & air)
  ctx.save();
  ctx.rotate(hq.turretAngle ?? 0);
  const turretRadius = 8 + Math.min(3, Math.floor(hq.econLevel / 2));
  const barrelLen = 15 + hq.econLevel * 1.4;
  ctx.fillStyle = '#0F1115';
  ctx.strokeStyle = trimStroke;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, turretRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#D1D5DB';
  ctx.fillRect(2, -1.8, barrelLen, 3.6);
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 5 Upgrade Pips (representing levels 2..6)
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = i < hq.econLevel ? '#F59E0B' : '#4B5563';
    ctx.fillRect(-19 + i * 8, 25, 6, 4);
  }

  drawHpBar(ctx, 0, -hq.radius - 13, 66, 6, hq.hp / hq.maxHp, accent);

  // Subtle HQ label
  ctx.font = '700 11px "Manrope", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = palette.isDark ? '#F3F4F6' : '#14161A';
  ctx.fillText(hq.name, 0, hq.radius + 7);

  if (teamMeta) {
    const tagText = teamMeta.neutralObserver
      ? `К${teamMeta.team}`
      : teamMeta.isPlayer
        ? `К${teamMeta.team} · ВЫ`
        : teamMeta.isAlly
          ? `К${teamMeta.team} · СОЮЗ`
          : `К${teamMeta.team} · ВРАГ`;
    ctx.font = '700 9.5px "JetBrains Mono", monospace';
    const tw = Math.ceil(ctx.measureText(tagText).width) + 12;
    const ty = hq.radius + 22;
    ctx.fillStyle = 'rgba(17, 20, 27, 0.9)';
    ctx.strokeStyle = teamMeta.badgeColor;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-tw / 2, ty, tw, 15, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = teamMeta.neutralObserver
      ? teamMeta.badgeColor
      : teamMeta.isAlly
        ? '#6EE7B7'
        : '#FCA5A5';
    ctx.textBaseline = 'middle';
    ctx.fillText(tagText, 0, ty + 7.5);
  }

  ctx.restore();
}

function drawBuilding(
  ctx: CanvasRenderingContext2D,
  b: Building,
  accent: string,
  selected: boolean,
  timeSec: number,
  teamMeta?: RenderTeamMeta
) {
  ctx.save();
  ctx.translate(b.x, b.y);
  const ruinFade = b.isRuin ? Math.max(0, Math.min(1, b.ruinFade ?? 1)) : 0;
  const strokeAccent = ruinFade > 0 ? lerpHexColor(accent, '#71717A', ruinFade) : accent;
  const baseBody = ruinFade > 0 ? lerpHexColor('#1A1D23', '#27272A', ruinFade) : '#1A1D23';
  const fill = b.hitFlash > 0 ? '#F97316' : baseBody;

  if (selected) {
    ctx.beginPath();
    ctx.arc(0, 0, b.radius + 7, 0, Math.PI * 2);
    ctx.strokeStyle = strokeAccent;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  if (b.type === 'sandbags') {
    ctx.strokeStyle = strokeAccent;
    ctx.fillStyle = b.hitFlash > 0 ? '#F97316' : lerpHexColor('#57534E', '#52525B', ruinFade);
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.ellipse(i * 6, Math.abs(i) * 1.5 - 2, 5, 3.5, i * 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  } else if (b.type === 'hedgehogs') {
    ctx.strokeStyle = b.hitFlash > 0 ? '#F97316' : strokeAccent;
    ctx.lineWidth = 3.2;
    for (let k = -1; k <= 1; k += 2) {
      const ox = k * 5;
      ctx.beginPath();
      ctx.moveTo(ox - 8, -8);
      ctx.lineTo(ox + 8, 8);
      ctx.moveTo(ox + 8, -8);
      ctx.lineTo(ox - 8, 8);
      ctx.stroke();
    }
  } else if (b.type === 'trench') {
    ctx.fillStyle = b.hitFlash > 0 ? '#F97316' : lerpHexColor('#292524', '#27272A', ruinFade);
    ctx.strokeStyle = strokeAccent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-18, -11, 36, 22, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#0C0A09';
    ctx.fillRect(-13, -6, 26, 12);

    const cap = BUILDING_SPECS.trench.garrisonCapacity;
    for (let i = 0; i < cap; i++) {
      ctx.fillStyle = !b.isRuin && i < b.garrisonIds.length ? strokeAccent : '#3F3F46';
      ctx.beginPath();
      ctx.arc(-8 + i * 8, 0, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (b.type === 'bunker') {
    ctx.fillStyle = fill;
    ctx.strokeStyle = strokeAccent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-19, -19, 38, 38, 6);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.rotate(b.turretAngle);
    ctx.fillStyle = lerpHexColor('#D1D5DB', '#71717A', ruinFade);
    ctx.fillRect(0, -2, 22, 4);
    ctx.restore();

    for (let i = 0; i < 2; i++) {
      ctx.fillStyle = !b.isRuin && i < b.garrisonIds.length ? '#60A5FA' : '#3F3F46';
      ctx.beginPath();
      ctx.arc(-5 + i * 10, 11, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (b.type === 'aa_turret') {
    ctx.fillStyle = fill;
    ctx.strokeStyle = strokeAccent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, b.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.rotate(b.turretAngle);
    ctx.fillStyle = lerpHexColor('#06B6D4', '#64748B', ruinFade);
    ctx.fillRect(-4, -6, 22, 3.5);
    ctx.fillRect(-4, 2.5, 22, 3.5);
    ctx.restore();
  } else if (b.type === 'repair_depot') {
    ctx.fillStyle = fill;
    ctx.strokeStyle = strokeAccent;
    ctx.lineWidth = 2;
    ctx.strokeRect(-18, -18, 36, 36);
    ctx.fillRect(-16, -16, 32, 32);

    ctx.fillStyle = lerpHexColor('#10B981', '#52525B', ruinFade);
    ctx.fillRect(-2.5, -9, 5, 18);
    ctx.fillRect(-9, -2.5, 18, 5);

    if (!b.isRuin) {
      ctx.beginPath();
      ctx.arc(0, 0, b.radius + 32 + Math.sin(timeSec * 3) * 3, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.25)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }

  if (ruinFade > 0.05) {
    ctx.save();
    ctx.strokeStyle = `rgba(12, 14, 18, ${(0.72 * ruinFade).toFixed(2)})`;
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    const r = Math.min(b.radius * 0.72, 14);
    ctx.beginPath();
    ctx.moveTo(-r, -r * 0.45);
    ctx.lineTo(-r * 0.15, r * 0.1);
    ctx.lineTo(r * 0.78, -r * 0.3);
    ctx.moveTo(-r * 0.25, r * 0.7);
    ctx.lineTo(r * 0.35, r * 0.15);
    ctx.lineTo(r * 0.85, r * 0.65);
    ctx.stroke();
    ctx.restore();
  }

  if (b.hp < b.maxHp || selected) {
    drawHpBar(ctx, 0, -b.radius - 9, 34, 4, b.hp / b.maxHp, strokeAccent);
  }

  if (teamMeta && ruinFade < 0.98) {
    ctx.save();
    if (ruinFade > 0) {
      ctx.globalAlpha *= 1 - ruinFade;
    }
    const bx = b.radius - 4;
    const by = b.radius - 6;
    ctx.fillStyle = 'rgba(17, 20, 27, 0.9)';
    ctx.strokeStyle = teamMeta.badgeColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(bx, by, 14, 11, 2.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = teamMeta.neutralObserver
      ? teamMeta.badgeColor
      : teamMeta.isAlly
        ? '#6EE7B7'
        : '#FCA5A5';
    ctx.font = '700 7.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`К${teamMeta.team}`, bx + 7, by + 5.8);
    ctx.restore();
  }
  ctx.restore();
}

function drawUnit(
  ctx: CanvasRenderingContext2D,
  u: Unit,
  accent: string,
  playerColor: string,
  selected: boolean,
  timeSec: number,
  palette: ThemePalette,
  teamMeta?: RenderTeamMeta,
  zoom = 1
) {
  const spec = UNIT_SPECS[u.specId];
  const isPlayer = u.faction === 'player';
  const bodyColor = u.hitFlash > 0 ? '#F97316' : palette.unitBodyLight;

  ctx.save();
  if (u.isDying) {
    ctx.globalAlpha = Math.max(0.15, (u.deathTimer ?? 0) / 0.3);
  }

  if (spec.category === 'air') {
    ctx.save();
    ctx.translate(u.x + 14, u.y + 18);
    ctx.rotate(u.angle);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
    ctx.beginPath();
    ctx.ellipse(0, 0, spec.radius * 0.95, spec.radius * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.translate(u.x, u.y);

  if (teamMeta && !teamMeta.neutralObserver && !teamMeta.isPlayer && teamMeta.isAlly) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, spec.radius + 4.2, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.72)';
    ctx.lineWidth = 1.25;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.restore();
  }

  if (selected) {
    ctx.beginPath();
    ctx.arc(0, 0, spec.radius + 6, 0, Math.PI * 2);
    ctx.strokeStyle = playerColor;
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }

  if (u.inCover) {
    ctx.beginPath();
    ctx.arc(0, 0, spec.radius + 2.5, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  ctx.save();
  const walkBob = spec.category === 'infantry' && (u.vx !== 0 || u.vy !== 0) ? Math.sin(u.walkPhase) * 1.4 : 0;
  ctx.translate(0, walkBob);
  ctx.rotate(u.angle);

  if (spec.category === 'infantry') {
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, spec.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#D1D5DB';
    if (u.specId === 'inf_sniper') {
      ctx.fillRect(3, -1.2, 14, 2.4);
    } else if (u.specId === 'inf_mg') {
      ctx.fillRect(2, -2, 11, 4);
    } else if (u.specId === 'inf_at' || u.specId === 'inf_aa') {
      ctx.fillStyle = u.specId === 'inf_aa' ? '#06B6D4' : '#F59E0B';
      ctx.fillRect(-3, -2.5, 14, 5);
    } else if (u.specId === 'inf_sapper') {
      ctx.fillStyle = '#F97316';
      ctx.fillRect(2, -2.2, 9, 4.4);
    } else {
      ctx.fillRect(3, -1.3, 9, 2.6);
    }
  } else if (spec.category === 'vehicle') {
    const r = spec.radius;
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    ctx.roundRect(-r, -r * 0.72, r * 2, r * 1.44, spec.subType === 'car' ? 4 : 3);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#374151';
    if (spec.subType === 'tank') {
      const turretR = u.specId === 'veh_heavy_tank' ? 8.5 : 6.5;
      ctx.beginPath();
      ctx.arc(0, 0, turretR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = u.specId === 'veh_siege_tank' ? '#F97316' : '#E5E7EB';
      ctx.fillRect(2, -2, r + (u.specId === 'veh_siege_tank' ? 8 : 5), 4);
    } else if (u.specId === 'veh_aa_truck') {
      ctx.fillStyle = '#06B6D4';
      ctx.fillRect(-2, -4, 14, 2.6);
      ctx.fillRect(-2, 1.4, 14, 2.6);
    } else if (spec.subType === 'apc') {
      ctx.fillStyle = '#9CA3AF';
      ctx.fillRect(2, -1.5, 11, 3);
      for (let i = 0; i < (spec.transportCapacity ?? 0); i++) {
        ctx.fillStyle = i < u.passengers.length ? '#60A5FA' : '#4B5563';
        ctx.fillRect(-8 + i * 4, -3, 2.5, 6);
      }
    } else {
      ctx.fillStyle = '#E5E7EB';
      ctx.fillRect(2, -1.3, 10, 2.6);
    }
  } else {
    const r = spec.radius;
    if (spec.subType === 'plane') {
      ctx.fillStyle = bodyColor;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      if (u.specId === 'air_bomber') {
        ctx.moveTo(r + 4, 0);
        ctx.lineTo(-r * 0.4, -r * 1.25);
        ctx.lineTo(-r, -r * 0.4);
        ctx.lineTo(-r, r * 0.4);
        ctx.lineTo(-r * 0.4, r * 1.25);
      } else {
        ctx.moveTo(r + 5, 0);
        ctx.lineTo(-r * 0.5, -r * 1.05);
        ctx.lineTo(-r * 0.75, 0);
        ctx.lineTo(-r * 0.5, r * 1.05);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = u.specId === 'air_fighter' ? '#06B6D4' : '#F59E0B';
      ctx.beginPath();
      ctx.ellipse(4, 0, 4.5, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = bodyColor;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.ellipse(2, 0, r * 0.78, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillRect(-r - 3, -1.6, r * 0.7, 3.2);

      if (u.specId === 'air_transport_heli') {
        for (let i = 0; i < 4; i++) {
          ctx.fillStyle = i < u.passengers.length ? '#60A5FA' : '#4B5563';
          ctx.fillRect(-5 + i * 3.5, -2.5, 2.2, 5);
        }
      }

      ctx.save();
      ctx.rotate(timeSec * 16 + u.walkPhase);
      ctx.strokeStyle = palette.isDark ? 'rgba(226, 232, 240, 0.72)' : 'rgba(20, 22, 26, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-r * 1.15, 0);
      ctx.lineTo(r * 1.15, 0);
      ctx.moveTo(0, -r * 1.15);
      ctx.lineTo(0, r * 1.15);
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.restore();

  if (isPlayer && u.squadId !== null) {
    ctx.fillStyle = '#14161A';
    ctx.fillRect(-spec.radius - 4, -spec.radius - 4, 11, 11);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 8px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(u.squadId), -spec.radius + 1.5, -spec.radius + 1.5);
  }

  if (teamMeta && zoom >= 0.45) {
    const bx = spec.radius - 2;
    const by = spec.radius - 4;
    ctx.fillStyle = 'rgba(17, 20, 27, 0.92)';
    ctx.strokeStyle = teamMeta.badgeColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(bx, by, 10, 10, 2.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = teamMeta.neutralObserver
      ? teamMeta.badgeColor
      : teamMeta.isAlly
        ? '#6EE7B7'
        : '#FCA5A5';
    ctx.font = '700 7.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(teamMeta.team), bx + 5, by + 5.2);
  }

  if (u.hp < u.maxHp || selected) {
    drawHpBar(ctx, 0, -spec.radius - 10, spec.radius * 2 + 6, 4, u.hp / u.maxHp, accent);
  }

  ctx.restore();
}

function drawHpBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  ratio: number,
  accent: string
) {
  const r = Math.max(0, Math.min(1, ratio));
  ctx.fillStyle = 'rgba(20, 22, 26, 0.8)';
  ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, h + 2);
  ctx.fillStyle = r < 0.32 ? '#EF4444' : accent;
  ctx.fillRect(x - w / 2, y, w * r, h);
}
