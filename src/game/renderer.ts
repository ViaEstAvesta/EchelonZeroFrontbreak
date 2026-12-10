import { canBuildUnderFactionLimit } from './buildingSystems';
import {
  BUILDING_SPECS,
  TEAM_BADGE_COLORS,
  ThemePalette,
  UI_THEMES,
  UNIT_SPECS,
} from './catalog';
import { canPlaceBuilding, computeFormationPositions, getCurrentFormationBaseAngle } from './combat';
import { GameEngine } from './engine';
import { getHqCombatProfile, HQ_FINAL_SPECS } from './hqTree';
import { distance, isPointOnIsland } from './mapGen';
import { isPointInsideFriendlyProxyZone } from './proxy';
import {
  collectHostileTargetsInArea,
  HQ_RALLY_MODES,
  normalizeAttackAreaRect,
} from './tacticalCommands';
import { TACTICAL_PING_COLORS, TACTICAL_PING_LABELS } from './teamComms';
import {
  computeContestedSourcePolygon,
  computeContestedTerritoryPolygon,
  getEffectiveHqTerritoryRadius,
  getFactionInfluenceSources,
} from './territory';
import {
  Building,
  Headquarter,
  MapData,
  Obstacle,
  ProxyZone,
  TacticalPing,
  TeamId,
  UiTheme,
  Unit,
  Vec2,
} from './types';
import { computeProjectileArcElevation } from './vfxSystems';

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
let cachedTerrainRevision = -1;
let terrainCacheCanvas: HTMLCanvasElement | null = null;
let prevTerrainCanvas: HTMLCanvasElement | null = null;
let prevTerrainCenter: Vec2 | null = null;
let lastRenderedEngine: GameEngine | null = null;

function makeSeededRng(seed: number): () => number {
  let a = (seed | 0) ^ 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getPolyCentroid(poly: Vec2[]): Vec2 {
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < poly.length; i++) {
    sx += poly[i].x;
    sy += poly[i].y;
  }
  const n = Math.max(1, poly.length);
  return { x: sx / n, y: sy / n };
}

function getTerrainCache(engine: GameEngine, palette: ThemePalette): HTMLCanvasElement {
  const terrainRev = engine.map.terrainRevision ?? 0;
  if (
    terrainCacheCanvas &&
    cachedMapRef === engine.map &&
    cachedSeed === engine.map.seed &&
    cachedTheme === engine.theme &&
    cachedWidth === engine.map.width &&
    cachedHeight === engine.map.height &&
    cachedTerrainRevision === terrainRev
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

  const isOceanTheme = palette.id === 'ocean';
  const rng = makeSeededRng(engine.map.seed);

  // 1. Multi-layered bathymetry shelf (soft deep-to-shallow water halo)
  for (const poly of shallowsList) {
    tctx.save();
    drawPolygon(tctx, poly);
    tctx.lineJoin = 'round';
    tctx.lineWidth = 24;
    tctx.strokeStyle = palette.isDark
      ? 'rgba(56, 189, 248, 0.08)'
      : isOceanTheme
        ? 'rgba(186, 230, 253, 0.42)'
        : 'rgba(219, 238, 250, 0.46)';
    tctx.stroke();
    tctx.fillStyle = palette.shallows;
    tctx.fill();
    tctx.lineWidth = 1.4;
    tctx.strokeStyle = palette.isDark
      ? 'rgba(148, 163, 184, 0.14)'
      : 'rgba(255, 255, 255, 0.55)';
    tctx.stroke();
    tctx.restore();
  }

  // Shallow water glow around archipelago fords
  for (const ford of fordList) {
    drawPolygon(tctx, ford);
    tctx.save();
    tctx.lineWidth = 34;
    tctx.lineJoin = 'round';
    tctx.strokeStyle = palette.shallows;
    tctx.stroke();
    tctx.restore();
  }

  // 2. Coastal drop shadow under landmass for crisp elevation pop over ocean
  for (const poly of landList) {
    tctx.save();
    drawPolygon(tctx, poly, 5, 7);
    tctx.fillStyle = palette.isDark ? 'rgba(0, 0, 0, 0.34)' : 'rgba(15, 23, 42, 0.13)';
    tctx.fill();
    tctx.restore();
  }

  // 3. Base landmass & layered coastal beach + topographic contour interior
  for (const poly of landList) {
    drawPolygon(tctx, poly);
    tctx.fillStyle = palette.land;
    tctx.fill();
  }

  // Clip interior detail inside land polygons
  tctx.save();
  tctx.beginPath();
  for (const poly of landList) {
    if (poly.length === 0) continue;
    tctx.moveTo(poly[0].x, poly[0].y);
    for (let i = 1; i < poly.length; i++) tctx.lineTo(poly[i].x, poly[i].y);
    tctx.closePath();
  }
  tctx.clip();

  // Coastal shallow beach/sandbank belt along coastline (~22px inward)
  for (const poly of landList) {
    tctx.save();
    drawPolygon(tctx, poly);
    tctx.lineJoin = 'round';
    tctx.lineWidth = 42;
    tctx.strokeStyle = palette.isDark
      ? palette.id === 'night'
        ? 'rgba(30, 58, 95, 0.42)'
        : 'rgba(51, 65, 85, 0.42)'
      : isOceanTheme
        ? 'rgba(214, 198, 162, 0.44)'
        : 'rgba(218, 204, 174, 0.38)';
    tctx.stroke();
    tctx.lineWidth = 16;
    tctx.strokeStyle = palette.isDark
      ? 'rgba(56, 189, 248, 0.14)'
      : 'rgba(186, 230, 253, 0.34)';
    tctx.stroke();
    tctx.restore();
  }

  // Layered cartographic elevation terraces inside each island polygon
  for (const poly of landList) {
    if (poly.length < 3) continue;
    const ctr = getPolyCentroid(poly);
    const layers = [
      {
        scale: 0.78,
        fill: palette.isDark ? 'rgba(255, 255, 255, 0.025)' : 'rgba(255, 255, 255, 0.24)',
        stroke: palette.isDark ? 'rgba(148, 163, 184, 0.11)' : 'rgba(71, 85, 105, 0.10)',
      },
      {
        scale: 0.54,
        fill: palette.isDark ? 'rgba(255, 255, 255, 0.032)' : 'rgba(232, 228, 214, 0.42)',
        stroke: palette.isDark ? 'rgba(148, 163, 184, 0.13)' : 'rgba(71, 85, 105, 0.12)',
      },
    ];
    for (const layer of layers) {
      tctx.save();
      tctx.translate(ctr.x, ctr.y);
      tctx.scale(layer.scale, layer.scale);
      tctx.translate(-ctr.x, -ctr.y);
      drawPolygon(tctx, poly);
      tctx.fillStyle = layer.fill;
      tctx.fill();
      tctx.lineWidth = 1.3;
      tctx.strokeStyle = layer.stroke;
      tctx.stroke();
      tctx.restore();
    }
  }

  // Procedural soil & mineral micro-grain speckles (baked once for 60 FPS)
  const grainCount = Math.min(480, Math.max(150, Math.round((c.width * c.height) / 16000)));
  for (let i = 0; i < grainCount; i++) {
    const gx = rng() * c.width;
    const gy = rng() * c.height;
    const gr = 1.1 + rng() * 3.2;
    const isLightFleck = rng() > 0.52;
    tctx.fillStyle = palette.isDark
      ? isLightFleck
        ? 'rgba(255, 255, 255, 0.035)'
        : 'rgba(0, 0, 0, 0.14)'
      : isLightFleck
        ? 'rgba(255, 255, 255, 0.32)'
        : 'rgba(100, 96, 82, 0.08)';
    tctx.beginPath();
    tctx.ellipse(gx, gy, gr * 1.4, gr * 0.85, rng() * Math.PI, 0, Math.PI * 2);
    tctx.fill();
  }
  tctx.restore();

  // Crisp coastal border & shoreline glint
  for (const poly of landList) {
    drawPolygon(tctx, poly);
    tctx.lineWidth = 2.8;
    tctx.lineJoin = 'round';
    tctx.strokeStyle = palette.coastStroke;
    tctx.stroke();
  }

  // 4. Sandy & cobbled navigable ford causeways connecting archipelago islands
  for (const ford of fordList) {
    tctx.save();
    drawPolygon(tctx, ford);
    tctx.fillStyle = palette.isDark
      ? palette.id === 'night'
        ? '#1E293B'
        : '#323A47'
      : '#DED8C5';
    tctx.fill();
    tctx.lineWidth = 2;
    tctx.strokeStyle = palette.isDark ? 'rgba(56, 189, 248, 0.25)' : 'rgba(59, 130, 246, 0.26)';
    tctx.stroke();

    // Stepping stones & gravel dashes inside ford
    tctx.clip();
    tctx.fillStyle = palette.isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(100, 92, 74, 0.18)';
    for (let k = 0; k < 24; k++) {
      const p0 = ford[k % ford.length];
      const p1 = ford[(k + 2) % ford.length];
      const sx = p0.x * 0.6 + p1.x * 0.4 + (rng() - 0.5) * 18;
      const sy = p0.y * 0.6 + p1.y * 0.4 + (rng() - 0.5) * 18;
      tctx.beginPath();
      tctx.ellipse(sx, sy, 3.5 + rng() * 3, 2.2 + rng() * 2, rng() * Math.PI, 0, Math.PI * 2);
      tctx.fill();
    }
    tctx.lineWidth = 1.5;
    tctx.setLineDash([7, 6]);
    tctx.strokeStyle = palette.isDark ? 'rgba(201, 150, 59, 0.42)' : 'rgba(125, 102, 58, 0.48)';
    drawPolygon(tctx, ford);
    tctx.stroke();
    tctx.restore();
  }

  // 5. Subtle cartographic tactical grid over passable terrain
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

  // 6. Layered static obstacles:
  //    a) plateaus & rough scree
  //    b) rubble clusters (low cover)
  //    c) shared cast shadows & forest floor moss beds for boulders & unburned groves
  //    d) interlocking basalt ridge rock hulls
  //    e) burned forest clearings & lush multi-tone living forest canopies
  for (const obs of engine.map.obstacles) {
    if (obs.type === 'rough' || obs.type === 'plateau') drawObstacle(tctx, obs, palette);
  }
  for (const obs of engine.map.obstacles) {
    if (obs.type === 'rock') drawObstacle(tctx, obs, palette);
  }
  for (const obs of engine.map.obstacles) {
    if (obs.type === 'boulder') drawBoulderShadow(tctx, obs, palette);
    else if (obs.type === 'tree' && !obs.burned) drawTreeGroveBase(tctx, obs, palette);
  }
  for (const obs of engine.map.obstacles) {
    if (obs.type === 'boulder') drawObstacle(tctx, obs, palette);
  }
  for (const obs of engine.map.obstacles) {
    if (obs.type === 'tree' && obs.burned) drawObstacle(tctx, obs, palette);
  }
  for (const obs of engine.map.obstacles) {
    if (obs.type === 'tree' && !obs.burned) drawObstacle(tctx, obs, palette);
  }

  terrainCacheCanvas = c;
  cachedMapRef = engine.map;
  cachedSeed = engine.map.seed;
  cachedTheme = engine.theme;
  cachedWidth = engine.map.width;
  cachedHeight = engine.map.height;
  cachedTerrainRevision = terrainRev;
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

  // 2.6 Animated Coastal Surf Shimmer & Shallow Water Unit Ripples
  drawCoastalSurfShimmer(ctx, engine, timeSec, palette);
  if (engine.waterRipples.length > 0) {
    ctx.save();
    for (const r of engine.waterRipples) {
      if (r.x < sx - 40 || r.x > ex + 40 || r.y < sy - 40 || r.y > ey + 40) continue;
      ctx.globalAlpha = Math.max(0.04, r.alpha);
      ctx.strokeStyle = palette.isDark ? 'rgba(186, 230, 253, 0.85)' : 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
      ctx.stroke();
      if (r.radius > 7) {
        ctx.globalAlpha = Math.max(0.02, r.alpha * 0.45);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.radius * 0.56, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 2.8 Tread Tracks under vehicles
  if (engine.treadTracks.length > 0) {
    ctx.save();
    for (const tr of engine.treadTracks) {
      ctx.save();
      ctx.translate(tr.x, tr.y);
      ctx.rotate(tr.angle);
      ctx.globalAlpha = Math.max(0.03, Math.min(0.45, tr.alpha));
      ctx.fillStyle = palette.isDark ? '#0B0F17' : '#3F3F46';
      ctx.fillRect(-3.5, -tr.width * 0.72, 6, 2.2);
      ctx.fillRect(-3.5, tr.width * 0.72 - 2.2, 6, 2.2);
      ctx.restore();
    }
    ctx.restore();
  }

  // 3. Scorch marks, sculpted artillery/rocket craters & radioactive craters on ground
  for (const s of engine.scorchMarks) {
    if (s.x < sx - s.radius - 20 || s.x > ex + s.radius + 20 || s.y < sy - s.radius - 20 || s.y > ey + s.radius + 20) {
      continue;
    }
    if (s.isRadioactive || s.isNuclear) {
      const pulse = 0.75 + Math.sin(timeSec * 3.2 + s.x * 0.02) * 0.25;
      const radGrad = ctx.createRadialGradient(s.x, s.y, s.radius * 0.12, s.x, s.y, s.radius);
      radGrad.addColorStop(0, `rgba(10, 12, 16, ${Math.min(0.85, s.alpha + 0.22)})`);
      radGrad.addColorStop(0.58, `rgba(28, 34, 24, ${s.alpha})`);
      radGrad.addColorStop(0.82, `rgba(132, 204, 22, ${0.18 * pulse})`);
      radGrad.addColorStop(1, 'rgba(132, 204, 22, 0)');
      ctx.fillStyle = radGrad;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.strokeStyle = `rgba(163, 230, 53, ${(0.24 * pulse).toFixed(2)})`;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius * 0.78, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    } else if (s.craterRim) {
      // Sculpted tactical shell/missile crater (provides infantry foxhole cover -20%)
      const cGrad = ctx.createRadialGradient(s.x, s.y, s.radius * 0.1, s.x, s.y, s.radius);
      cGrad.addColorStop(0, palette.isDark ? 'rgba(4, 6, 10, 0.58)' : 'rgba(20, 22, 26, 0.44)');
      cGrad.addColorStop(0.65, palette.isDark ? 'rgba(15, 19, 26, 0.34)' : 'rgba(42, 46, 54, 0.24)');
      cGrad.addColorStop(0.92, palette.isDark ? 'rgba(71, 85, 105, 0.18)' : 'rgba(120, 113, 100, 0.20)');
      cGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = cGrad;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius * 0.78, Math.PI * 0.9, Math.PI * 1.9);
      ctx.strokeStyle = palette.isDark ? 'rgba(148, 163, 184, 0.24)' : 'rgba(255, 255, 255, 0.32)';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius * 0.78, -Math.PI * 0.1, Math.PI * 0.9);
      ctx.strokeStyle = palette.isDark ? 'rgba(0, 0, 0, 0.52)' : 'rgba(20, 22, 26, 0.36)';
      ctx.lineWidth = 2.0;
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.fillStyle = palette.isDark
        ? `rgba(0, 0, 0, ${s.alpha * 1.35})`
        : `rgba(20, 22, 26, ${s.alpha})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 3.5 Charred Vehicle Wrecks
  for (const w of engine.vehicleWrecks) {
    const fade = Math.max(0, Math.min(1, w.life / 3.2));
    ctx.save();
    ctx.globalAlpha = 0.85 * fade;
    ctx.translate(w.x, w.y);
    ctx.rotate(w.angle + 0.14);
    ctx.fillStyle = '#0F131A';
    ctx.fillRect(-w.radius * 0.92, -w.radius * 0.78, w.radius * 1.84, 3);
    ctx.fillRect(-w.radius * 0.92, w.radius * 0.78 - 3, w.radius * 1.84, 3);
    ctx.fillStyle = '#1F242D';
    ctx.strokeStyle = lerpHexColor(w.color, '#27272A', 0.72);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-w.radius * 0.88, -w.radius * 0.62, w.radius * 1.76, w.radius * 1.24, 2.5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#11141B';
    ctx.beginPath();
    ctx.arc(-1, 0, w.radius * 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(1, -1.3, w.radius * 0.78, 2.6);
    ctx.restore();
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

  // 5. Territory Zones for ALL active HQs (dynamic contested frontier Voronoi clipping)
  for (const hq of engine.hqs) {
    const displayPos = engine.getDisplayHqPosition(hq);
    const displayColor = engine.getDisplayFactionColor(hq.faction);
    const individualEntry = engine.getHqEntryProgress(hq.faction);
    const individualEase = 1 - Math.pow(1 - individualEntry, 3);
    const zoneAlpha = individualEase;
    const isContestedReady = engine.phase !== 'title' && engine.hqs.length > 1;
    if (zoneAlpha < 0.995) {
      ctx.save();
      ctx.globalAlpha = zoneAlpha;
      ctx.translate(displayPos.x, displayPos.y);
      const zScale = 0.78 + individualEase * 0.22;
      ctx.scale(zScale, zScale);
      ctx.translate(-displayPos.x, -displayPos.y);
      drawTerritoryRing(
        ctx,
        hq,
        engine.buildings,
        displayColor,
        displayPos,
        isContestedReady ? engine.hqs : undefined,
        isContestedReady ? (a, b) => engine.isHostile(a, b) : undefined
      );
      ctx.restore();
    } else {
      drawTerritoryRing(
        ctx,
        hq,
        engine.buildings,
        displayColor,
        displayPos,
        isContestedReady ? engine.hqs : undefined,
        isContestedReady ? (a, b) => engine.isHostile(a, b) : undefined
      );
    }
  }

  // 5.5 Active Proxy Reconnaissance & Artillery Targeting Zones
  for (const pz of engine.proxyZones) {
    drawProxyZoneOverlay(ctx, pz, engine.getDisplayFactionColor(pz.faction), palette.isDark, timeSec);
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

  // 7. Ground Units (hiding cloaked hostile Saboteurs)
  for (const u of engine.units) {
    if (u.hp <= 0 || u.boardedInId) continue;
    if (UNIT_SPECS[u.specId].category === 'air') continue;
    if (engine.isUnitStealthedFromViewer(u)) continue;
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

  // 9. Projectiles with parabolic elevation & ground shadow
  for (const p of engine.projectiles) {
    ctx.save();
    const isNuke = p.projectileKind === 'nuke_missile';
    const isCruise = p.projectileKind === 'cruise_missile' || p.projectileKind === 'tactical_missile';
    const isRocket =
      isNuke ||
      isCruise ||
      p.projectileKind === 'missile' ||
      p.projectileKind === 'rocket' ||
      p.projectileKind === 'aa_missile';
    const t = Math.max(0, Math.min(1, p.progress));
    const gx = p.startX + (p.targetX - p.startX) * t;
    const gy = p.startY + (p.targetY - p.startY) * t;
    const elev = p.arcing ? computeProjectileArcElevation(p) : 0;

    if (elev > 4) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
      ctx.beginPath();
      ctx.ellipse(gx, gy, isCruise || isNuke ? 5 : 3.2, isCruise || isNuke ? 2.8 : 1.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (p.trail.length > 1) {
      const isSkyRocket = p.projectileKind === 'rocket' && (p.maxArcHeight ?? 0) >= 100;
      ctx.beginPath();
      ctx.moveTo(p.trail[0].x, p.trail[0].y);
      for (let i = 1; i < p.trail.length; i++) {
        ctx.lineTo(p.trail[i].x, p.trail[i].y);
      }
      ctx.strokeStyle = isCruise ? '#FB923C' : isSkyRocket ? '#FBBF24' : p.color;
      ctx.lineWidth = isNuke
        ? 5.2
        : isCruise
          ? 4.2
          : isSkyRocket
            ? 3.1
            : p.splashRadius > 20
              ? 2.8
              : 1.9;
      ctx.globalAlpha = isCruise || isNuke || isSkyRocket ? 0.86 : 0.68;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    ctx.globalAlpha = 1;
    const prev = p.trail.length > 1 ? p.trail[p.trail.length - 2] : { x: p.startX, y: p.startY };
    const ang = Math.atan2(p.y - prev.y, p.x - prev.x);

    if (isCruise || isNuke) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);
      ctx.fillStyle = isNuke ? '#FACC15' : '#FB923C';
      ctx.beginPath();
      ctx.arc(-6, 0, isNuke ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#F8FAFC';
      ctx.strokeStyle = isNuke ? '#B91C1C' : '#EA580C';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(-5.5, -3.4);
      ctx.lineTo(-5.5, 3.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (isRocket) {
      const isSkyRocket = p.projectileKind === 'rocket' && (p.maxArcHeight ?? 0) >= 100;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);
      ctx.fillStyle = p.projectileKind === 'aa_missile' ? '#38BDF8' : p.color;
      ctx.beginPath();
      ctx.moveTo(isSkyRocket ? 7.8 : 6.5, 0);
      ctx.lineTo(-3.8, isSkyRocket ? -2.4 : -2.1);
      ctx.lineTo(-3.8, isSkyRocket ? 2.4 : 2.1);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = isSkyRocket ? '#FEF9C3' : '#FEF08A';
      ctx.beginPath();
      ctx.arc(-4.2, 0, isSkyRocket ? 2.4 : 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (p.projectileKind === 'bomb') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);
      ctx.fillStyle = '#1E293B';
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 5.2, 2.7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (p.projectileKind === 'ap_shell' || p.projectileKind === 'shell') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);
      ctx.fillStyle = p.projectileKind === 'ap_shell' ? '#FEF08A' : p.color;
      ctx.beginPath();
      ctx.roundRect(-4.5, -1.8, 9, 3.6, 1.5);
      ctx.fill();
      ctx.restore();
    } else {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(ang);
      ctx.fillStyle = p.color;
      ctx.fillRect(-4, -1.2, 8, 2.4);
      ctx.restore();
    }
    ctx.restore();
  }

  // 9.5 Aircraft Heat Flares
  if (engine.heatFlares.length > 0) {
    ctx.save();
    for (const f of engine.heatFlares) {
      const a = Math.max(0, Math.min(1, f.life / Math.max(0.1, f.maxLife)));
      ctx.globalAlpha = a;
      ctx.fillStyle = '#FEF9C3';
      ctx.beginPath();
      ctx.arc(f.x, f.y, 2.4 + a * 1.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(251, 146, 60, 0.55)';
      ctx.beginPath();
      ctx.arc(f.x, f.y, 5.5 * a, 0, Math.PI * 2);
      ctx.fill();
    }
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

  // 10.5 Pending Nuclear Lock-on Reticles & Active Nuclear Detonations
  for (const lock of engine.pendingNukes) {
    drawPendingNukeOverlay(ctx, lock, engine, palette.isDark, timeSec);
  }
  for (const flash of engine.nukeFlashes) {
    drawNukeFlashOverlay(ctx, flash, timeSec);
  }

  // 11. Build Mode Placement Preview (with dynamic contested territory + HQ level + faction limit gate)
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
      (x, y) => isPointOnIsland(engine.map, x, y),
      engine.hqs,
      (a, b) => engine.isHostile(a, b),
      engine.buildMode
    );
    const econOk = engine.economy.econLevel >= (bSpec.requiredEconLevel ?? 0);
    const limitOk = canBuildUnderFactionLimit(engine.buildings, 'player', engine.buildMode).ok;
    const valid = check.ok && econOk && limitOk && engine.economy.gold >= bSpec.cost;
    ctx.save();
    ctx.beginPath();
    ctx.arc(engine.mouseWorld.x, engine.mouseWorld.y, bSpec.radius, 0, Math.PI * 2);
    ctx.fillStyle = valid ? 'rgba(16, 185, 129, 0.2)' : 'rgba(220, 38, 38, 0.2)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = valid ? engine.playerColor : '#DC2626';
    ctx.stroke();

    const previewRing =
      bSpec.territoryRadiusBonus ??
      bSpec.proRadius ??
      bSpec.stealthDetectRange ??
      bSpec.repairRadius ??
      bSpec.explosionRadius ??
      bSpec.attackRange;
    if (previewRing > 0 && previewRing < 2000) {
      ctx.beginPath();
      ctx.arc(engine.mouseWorld.x, engine.mouseWorld.y, previewRing, 0, Math.PI * 2);
      ctx.strokeStyle = valid
        ? bSpec.explosionRadius
          ? '#F59E0B'
          : engine.playerColor
        : '#DC2626';
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }
    ctx.restore();
  }

  // 11.5 Ability Aim Mode Reticle (Proxy, Orbital Scan, Tactical Missile, Silo Cruise/Nuke)
  if (
    engine.phase === 'playing' &&
    !engine.isSpectatingMatch() &&
    engine.abilityAimMode
  ) {
    drawAbilityAimReticle(ctx, engine, palette.isDark, timeSec);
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
  const halfW = engine.viewport.width / (2 * engine.camera.zoom) + 220;
  const halfH = engine.viewport.height / (2 * engine.camera.zoom) + 220;
  const minX = Math.max(80, Math.floor((engine.camera.x - halfW) / 200) * 200);
  const maxX = Math.min(engine.map.width, Math.ceil(engine.camera.x + halfW));
  const minY = Math.max(80, Math.floor((engine.camera.y - halfH) / 200) * 200);
  const maxY = Math.min(engine.map.height, Math.ceil(engine.camera.y + halfH));

  ctx.save();
  // Soft deep-sea swells culled strictly to camera viewport
  ctx.strokeStyle = palette.isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(255, 255, 255, 0.36)';
  ctx.lineWidth = 1.35;
  ctx.lineCap = 'round';
  ctx.beginPath();
  const step = 200;
  for (let x = minX; x < maxX; x += step) {
    for (let y = minY; y < maxY; y += step) {
      const waveOff = Math.sin(timeSec * 0.85 + x * 0.008 + y * 0.011) * 9;
      const swayY = Math.cos(timeSec * 0.65 + x * 0.005) * 2.5;
      ctx.moveTo(x - 16 + waveOff, y + swayY);
      ctx.quadraticCurveTo(x + waveOff, y + swayY - 2.5, x + 16 + waveOff, y + swayY);
    }
  }
  ctx.stroke();

  // Secondary faint shadow trough wave lines
  ctx.strokeStyle = palette.isDark ? 'rgba(0, 0, 0, 0.16)' : 'rgba(15, 53, 77, 0.07)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (let x = minX + 100; x < maxX; x += step) {
    for (let y = minY + 100; y < maxY; y += step) {
      const waveOff = Math.cos(timeSec * 0.72 + x * 0.009 + y * 0.007) * 7;
      ctx.moveTo(x - 12 + waveOff, y);
      ctx.lineTo(x + 12 + waveOff, y);
    }
  }
  ctx.stroke();
  ctx.restore();
}

function drawCoastalSurfShimmer(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  timeSec: number,
  palette: ThemePalette
) {
  const landList =
    engine.map.landPolygons && engine.map.landPolygons.length > 0
      ? engine.map.landPolygons
      : [engine.map.islandPolygon];
  const pulse = 0.5 + Math.sin(timeSec * 1.45) * 0.5;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3.2 + pulse * 1.4;
  ctx.strokeStyle = palette.isDark
    ? `rgba(125, 211, 252, ${(0.06 + pulse * 0.06).toFixed(3)})`
    : `rgba(255, 255, 255, ${(0.18 + pulse * 0.14).toFixed(3)})`;
  ctx.setLineDash([18, 14]);
  ctx.lineDashOffset = -timeSec * 12;
  for (const poly of landList) {
    drawPolygon(ctx, poly);
    ctx.stroke();
  }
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
  pos: Vec2 = { x: hq.x, y: hq.y },
  allHqs?: Headquarter[],
  isHostile?: (a: Headquarter['faction'], b: Headquarter['faction']) => boolean
) {
  if (hq.destroyed) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.36;
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);

  const useContested =
    allHqs &&
    isHostile &&
    allHqs.length > 1 &&
    Math.hypot(pos.x - hq.x, pos.y - hq.y) < 1;

  if (useContested) {
    const poly = computeContestedTerritoryPolygon(hq, allHqs, isHostile, 64, buildings);
    if (poly.length >= 3) {
      ctx.beginPath();
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i++) {
        ctx.lineTo(poly[i].x, poly[i].y);
      }
      ctx.closePath();
      ctx.stroke();
      ctx.globalAlpha = 0.05;
      ctx.fillStyle = color;
      ctx.fill();
    }

    // Forward Relay Post Voronoi territory lobes
    const ownSources = getFactionInfluenceSources(hq.faction, allHqs, buildings).filter(
      (s) => !s.isPrimaryHq
    );
    if (ownSources.length > 0) {
      const rivalSources = allHqs.flatMap((other) =>
        other.destroyed || other.faction === hq.faction || !isHostile(hq.faction, other.faction)
          ? []
          : getFactionInfluenceSources(other.faction, allHqs, buildings)
      );
      for (const src of ownSources) {
        const relayPoly = computeContestedSourcePolygon(src, rivalSources, 28, 48);
        if (relayPoly.length >= 3) {
          ctx.globalAlpha = 0.34;
          ctx.beginPath();
          ctx.moveTo(relayPoly[0].x, relayPoly[0].y);
          for (let i = 1; i < relayPoly.length; i++) {
            ctx.lineTo(relayPoly[i].x, relayPoly[i].y);
          }
          ctx.closePath();
          ctx.stroke();
          ctx.globalAlpha = 0.045;
          ctx.fillStyle = color;
          ctx.fill();
        }
      }
    }
  } else {
    const effectiveR = getEffectiveHqTerritoryRadius(hq);
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, effectiveR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = 0.045;
    ctx.fillStyle = color;
    ctx.fill();

    for (const b of buildings) {
      if (
        !b.isRuin &&
        !b.underConstruction &&
        b.faction === hq.faction &&
        b.hp > 0 &&
        b.type === 'relay_post'
      ) {
        const bonusR = BUILDING_SPECS.relay_post.territoryRadiusBonus ?? 225;
        ctx.globalAlpha = 0.28;
        ctx.beginPath();
        ctx.arc(b.x, b.y, bonusR, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

function drawProxyZoneOverlay(
  ctx: CanvasRenderingContext2D,
  zone: ProxyZone,
  factionColor: string,
  isDark: boolean,
  timeSec: number
) {
  const accent =
    zone.sourceKind === 'orbital'
      ? '#14B8A6'
      : zone.sourceKind === 'command'
        ? '#10B981'
        : zone.sourceKind === 'awacs'
          ? '#38BDF8'
          : '#06B6D4';
  const fade = Math.min(1, Math.max(0.25, zone.ttl / 2));
  const ratio = Math.max(0, Math.min(1, zone.ttl / Math.max(1, zone.maxTtl)));

  ctx.save();
  ctx.globalAlpha = 0.9 * fade;

  const grad = ctx.createRadialGradient(zone.x, zone.y, 6, zone.x, zone.y, zone.radius);
  grad.addColorStop(0, `${accent}22`);
  grad.addColorStop(0.7, `${accent}0D`);
  grad.addColorStop(1, `${accent}00`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(zone.x, zone.y, zone.radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.8;
  ctx.setLineDash([8, 6]);
  ctx.lineDashOffset = -timeSec * 22;
  ctx.beginPath();
  ctx.arc(zone.x, zone.y, zone.radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.save();
  ctx.translate(zone.x, zone.y);
  ctx.rotate(timeSec * (zone.sourceKind === 'orbital' || zone.sourceKind === 'awacs' ? 1.8 : 1.3));
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.45 * fade;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(zone.radius, 0);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = factionColor;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(zone.x - 10, zone.y);
  ctx.lineTo(zone.x + 10, zone.y);
  ctx.moveTo(zone.x, zone.y - 10);
  ctx.lineTo(zone.x, zone.y + 10);
  ctx.stroke();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(zone.x, zone.y, 13, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
  ctx.stroke();

  const label =
    zone.sourceKind === 'orbital'
      ? `ОРБИТА · ${Math.ceil(zone.ttl)}с`
      : zone.sourceKind === 'command'
        ? `ПРОКСИ КШМ · ${Math.ceil(zone.ttl)}с`
        : zone.sourceKind === 'awacs'
          ? `ДРЛО ПРОКСИ · ${Math.ceil(zone.ttl)}с`
          : `ПРОКСИ · ${Math.ceil(zone.ttl)}с`;
  ctx.font = '700 9.5px "JetBrains Mono", monospace';
  const tw = ctx.measureText(label).width + 12;
  ctx.fillStyle = isDark ? 'rgba(11, 17, 29, 0.9)' : 'rgba(255, 255, 255, 0.92)';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.roundRect(zone.x - tw / 2, zone.y + 16, tw, 15, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = isDark ? '#CCFBF1' : '#0F172A';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, zone.x, zone.y + 23.8);

  ctx.restore();
}

function drawPendingNukeOverlay(
  ctx: CanvasRenderingContext2D,
  lock: GameEngine['pendingNukes'][number],
  engine: GameEngine,
  isDark: boolean,
  timeSec: number
) {
  const nukeR = BUILDING_SPECS.nuke_silo.nukeRadius ?? 290;
  const aborted = Boolean(lock.aborted);
  const accent = aborted ? '#94A3B8' : '#EF4444';
  const ratio = Math.max(0, Math.min(1, lock.timer / Math.max(0.1, lock.maxTimer)));
  const pulse = 0.65 + Math.sin(timeSec * 14) * 0.35;

  ctx.save();
  // Laser guidance beam from Signaler unit or guiding Proxy center
  if (!aborted) {
    const guideUnit = lock.sourceUnitId
      ? engine.units.find((u) => u.id === lock.sourceUnitId && u.hp > 0)
      : undefined;
    const guideProxy = !guideUnit
      ? engine.proxyZones.find((z) => z.id === lock.sourceProxyId && z.ttl > 0)
      : undefined;
    const src = guideUnit ?? guideProxy;
    if (src) {
      ctx.save();
      ctx.strokeStyle = '#FACC15';
      ctx.globalAlpha = 0.65 * pulse;
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = -timeSec * 36;
      ctx.beginPath();
      ctx.moveTo(src.x, src.y);
      ctx.lineTo(lock.x, lock.y);
      ctx.stroke();
      ctx.restore();
    }
  }

  ctx.globalAlpha = aborted ? 0.45 : 0.85;
  ctx.fillStyle = aborted ? 'rgba(148, 163, 184, 0.08)' : `rgba(239, 68, 68, ${0.12 * pulse})`;
  ctx.beginPath();
  ctx.arc(lock.x, lock.y, nukeR, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.4;
  ctx.setLineDash([10, 6]);
  ctx.lineDashOffset = -timeSec * 30;
  ctx.beginPath();
  ctx.arc(lock.x, lock.y, nukeR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Countdown inner lock ring
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(lock.x, lock.y, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
  ctx.stroke();

  const text = aborted ? 'ПУСК ТЯО СОРВАН' : `ТЯО · ${lock.timer.toFixed(1)}с`;
  ctx.font = '800 10.5px "JetBrains Mono", monospace';
  const tw = ctx.measureText(text).width + 16;
  ctx.fillStyle = isDark ? 'rgba(15, 23, 42, 0.94)' : 'rgba(20, 22, 26, 0.94)';
  ctx.strokeStyle = aborted ? '#94A3B8' : '#FACC15';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(lock.x - tw / 2, lock.y - 44, tw, 18, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = aborted ? '#CBD5E1' : '#FEF08A';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, lock.x, lock.y - 35);
  ctx.restore();
}

function drawNukeFlashOverlay(
  ctx: CanvasRenderingContext2D,
  flash: GameEngine['nukeFlashes'][number],
  timeSec: number
) {
  const prog = Math.max(0, Math.min(1, 1 - flash.timer / Math.max(0.1, flash.maxTimer)));
  const fade = Math.max(0, Math.min(1, flash.timer / 0.9));

  ctx.save();
  // 1. Expanding shockwave ring
  const shockR = flash.radius * (0.25 + prog * 1.15);
  ctx.strokeStyle = `rgba(254, 240, 138, ${(0.85 * (1 - prog)).toFixed(2)})`;
  ctx.lineWidth = Math.max(1.5, 9 * (1 - prog));
  ctx.beginPath();
  ctx.arc(flash.x, flash.y, shockR, 0, Math.PI * 2);
  ctx.stroke();

  // 2. Initial blinding thermal flash sphere
  if (prog < 0.35) {
    const fAlpha = 1 - prog / 0.35;
    const fGrad = ctx.createRadialGradient(
      flash.x,
      flash.y,
      4,
      flash.x,
      flash.y,
      flash.radius * 0.92
    );
    fGrad.addColorStop(0, `rgba(255, 255, 255, ${0.96 * fAlpha})`);
    fGrad.addColorStop(0.45, `rgba(254, 240, 138, ${0.72 * fAlpha})`);
    fGrad.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = fGrad;
    ctx.beginPath();
    ctx.arc(flash.x, flash.y, flash.radius * 0.92, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. Rising glowing fireball + mushroom cloud silhouette
  const lift = prog * 54;
  const capR = flash.radius * (0.18 + Math.min(0.44, prog * 0.65));
  ctx.globalAlpha = fade;

  // Stem glow
  ctx.fillStyle = 'rgba(120, 53, 15, 0.52)';
  ctx.beginPath();
  ctx.roundRect(flash.x - capR * 0.24, flash.y - lift, capR * 0.48, lift + 10, 6);
  ctx.fill();

  // Mushroom cap fireball
  const capGrad = ctx.createRadialGradient(
    flash.x,
    flash.y - lift,
    capR * 0.15,
    flash.x,
    flash.y - lift,
    capR
  );
  capGrad.addColorStop(0, '#FEF08A');
  capGrad.addColorStop(0.45, '#F97316');
  capGrad.addColorStop(0.78, '#7C2D12');
  capGrad.addColorStop(1, 'rgba(30, 41, 59, 0.68)');
  ctx.fillStyle = capGrad;
  ctx.beginPath();
  ctx.arc(flash.x, flash.y - lift, capR, 0, Math.PI * 2);
  ctx.fill();

  // Billowing rim rings around mushroom cap
  ctx.strokeStyle = 'rgba(251, 146, 60, 0.55)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(
    flash.x,
    flash.y - lift * 0.65,
    capR * (0.9 + Math.sin(timeSec * 8) * 0.04),
    capR * 0.34,
    0,
    0,
    Math.PI * 2
  );
  ctx.stroke();

  ctx.restore();
}

function drawAbilityAimReticle(
  ctx: CanvasRenderingContext2D,
  engine: GameEngine,
  isDark: boolean,
  timeSec: number
) {
  const mode = engine.abilityAimMode;
  if (!mode) return;
  const cursor = engine.mouseWorld;
  const inFriendlyProxy = isPointInsideFriendlyProxyZone(
    cursor,
    'player',
    engine.proxyZones,
    (a, b) => !engine.isHostile(a, b)
  );
  const nukeValid = mode !== 'silo_nuke' || inFriendlyProxy;
  const accent =
    mode === 'silo_nuke'
      ? nukeValid
        ? '#FACC15'
        : '#EF4444'
      : mode === 'silo_missile'
        ? '#F97316'
        : mode === 'tactical_missile'
          ? '#EF4444'
          : mode === 'orbital'
            ? '#14B8A6'
            : '#06B6D4';
  const radius =
    mode === 'silo_nuke'
      ? (BUILDING_SPECS.nuke_silo.nukeRadius ?? 290)
      : mode === 'silo_missile'
        ? (BUILDING_SPECS.missile_silo.splashRadius ?? 112)
        : mode === 'tactical_missile'
          ? 95
          : mode === 'orbital'
            ? 175
            : 155;
  const label =
    mode === 'silo_nuke'
      ? nukeValid
        ? 'ПУСК ТЯО (ПРОКСИ АКТИВНА)'
        : 'НУЖНА ПРОКСИ-ЗОНА'
      : mode === 'silo_missile'
        ? 'УДАР КРЫЛАТОЙ РАКЕТОЙ'
        : mode === 'tactical_missile'
          ? 'УДАР ТАКТ. РАКЕТОЙ'
          : mode === 'orbital'
            ? 'ОРБИТАЛЬНЫЙ СКАН'
            : 'УСТАНОВИТЬ ПРОКСИ';

  ctx.save();
  ctx.fillStyle = `${accent}1C`;
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 5]);
  ctx.lineDashOffset = -timeSec * 24;
  ctx.beginPath();
  ctx.arc(cursor.x, cursor.y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);

  const pulse = 12 + Math.sin(timeSec * 7) * 2.5;
  ctx.beginPath();
  ctx.arc(cursor.x, cursor.y, pulse, 0, Math.PI * 2);
  ctx.stroke();

  ctx.font = '700 10px "Inter", system-ui, sans-serif';
  const lw = ctx.measureText(label).width + 14;
  ctx.fillStyle = isDark ? 'rgba(11, 17, 29, 0.94)' : 'rgba(20, 22, 26, 0.92)';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(cursor.x - lw / 2, cursor.y - radius - 22, lw, 16, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#F8FAFC';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cursor.x, cursor.y - radius - 14);
  ctx.restore();
}

function drawObstacle(ctx: CanvasRenderingContext2D, obs: Obstacle, palette: ThemePalette) {
  ctx.save();
  ctx.translate(obs.x, obs.y);

  if (obs.type === 'plateau') {
    // Soft ambient slope shadow
    drawPolygon(ctx, obs.points, 7, 8);
    ctx.fillStyle = palette.isDark ? 'rgba(0, 0, 0, 0.42)' : 'rgba(20, 22, 26, 0.18)';
    ctx.fill();

    // Outer rocky cliff skirt
    drawPolygon(ctx, obs.points);
    ctx.fillStyle = palette.isDark ? '#252B36' : '#C9C4B4';
    ctx.fill();
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = palette.isDark ? '#475569' : '#333942';
    ctx.stroke();

    // Raised sunlit tabletop terrace
    ctx.save();
    ctx.scale(0.9, 0.9);
    drawPolygon(ctx, obs.points, -2, -2);
    ctx.fillStyle = palette.plateauFill;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = palette.isDark ? 'rgba(226, 232, 240, 0.25)' : 'rgba(255, 255, 255, 0.45)';
    ctx.stroke();
    ctx.restore();

    // Inner cartographic crest line
    ctx.save();
    ctx.scale(0.72, 0.72);
    drawPolygon(ctx, obs.points);
    ctx.lineWidth = 1.1;
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = palette.isDark ? 'rgba(226, 232, 240, 0.28)' : 'rgba(42, 46, 53, 0.36)';
    ctx.stroke();
    ctx.restore();
  } else if (obs.type === 'rough') {
    // Textured scree / muddy wash
    drawPolygon(ctx, obs.points);
    ctx.fillStyle = palette.roughFill;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = palette.isDark ? 'rgba(148, 163, 184, 0.3)' : 'rgba(71, 85, 105, 0.38)';
    ctx.stroke();
    ctx.setLineDash([]);

    // Deterministic gravel patches & soil ruts
    for (let i = 0; i < 10; i++) {
      const a = i * 0.91 + obs.rotation;
      const distR = obs.radius * (0.18 + ((i * 37) % 10) * 0.055);
      const px = Math.cos(a) * distR;
      const py = Math.sin(a) * distR;
      ctx.fillStyle =
        i % 2 === 0
          ? palette.isDark
            ? 'rgba(255, 255, 255, 0.12)'
            : 'rgba(30, 34, 42, 0.22)'
          : palette.isDark
            ? 'rgba(0, 0, 0, 0.26)'
            : 'rgba(120, 113, 98, 0.26)';
      ctx.beginPath();
      ctx.ellipse(px, py, 3.2 - (i % 2), 1.8, a, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (obs.type === 'boulder') {
    // Basalt cliff / ridge: dark faceted rock + geological strata clefts & sunlit rim crest
    drawPolygon(ctx, obs.points);
    ctx.fillStyle = palette.isDark ? '#141923' : '#1E232C';
    ctx.fill();
    ctx.lineWidth = 2.0;
    ctx.strokeStyle = palette.isDark ? '#475569' : '#0B0D11';
    ctx.stroke();

    // Faceted sunlit northwest ridge plane
    if (obs.points.length >= 6) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(obs.points[0].x * 0.86, obs.points[0].y * 0.86);
      ctx.lineTo(obs.points[1].x * 0.9, obs.points[1].y * 0.9);
      ctx.lineTo(obs.points[2].x * 0.84, obs.points[2].y * 0.84);
      ctx.closePath();
      ctx.fillStyle = palette.isDark ? '#2B3547' : '#3A4252';
      ctx.fill();

      // Secondary deep cleft facet
      const midIdx = Math.floor(obs.points.length * 0.55);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(obs.points[midIdx].x * 0.84, obs.points[midIdx].y * 0.84);
      ctx.lineTo(
        obs.points[(midIdx + 1) % obs.points.length].x * 0.85,
        obs.points[(midIdx + 1) % obs.points.length].y * 0.85
      );
      ctx.closePath();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      ctx.fill();

      // Sharp ridge crest highlight & strata line
      ctx.beginPath();
      ctx.moveTo(obs.points[0].x * 0.58, obs.points[0].y * 0.58);
      ctx.lineTo(-2, -2);
      ctx.lineTo(obs.points[2].x * 0.54, obs.points[2].y * 0.54);
      ctx.strokeStyle = palette.isDark ? 'rgba(226, 232, 240, 0.32)' : 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(obs.points[1].x * 0.36, obs.points[1].y * 0.36);
      ctx.lineTo(obs.points[(midIdx + 2) % obs.points.length].x * 0.42, obs.points[(midIdx + 2) % obs.points.length].y * 0.42);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
  } else if (obs.type === 'rock') {
    // Fractured angular concrete slabs & low rubble cover (clearly distinct from tall basalt cliffs)
    ctx.beginPath();
    ctx.arc(0, 0, obs.radius * 0.96, 0, Math.PI * 2);
    ctx.fillStyle = palette.isDark ? 'rgba(15, 23, 42, 0.24)' : 'rgba(113, 108, 96, 0.18)';
    ctx.fill();

    const stones = obs.radius >= 34 ? 9 : obs.radius >= 24 ? 7 : 6;
    for (let i = 0; i < stones; i++) {
      const a = obs.rotation + (i / stones) * Math.PI * 2;
      const d = i === 0 ? obs.radius * 0.1 : obs.radius * (0.4 + (i % 3) * 0.12);
      const sx = Math.cos(a) * d;
      const sy = Math.sin(a) * d;
      const sr = obs.radius * (i === 0 ? 0.34 : 0.2 + (i % 2) * 0.06);

      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(a * 1.55);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      ctx.beginPath();
      ctx.ellipse(1.6, 2.2, sr * 1.04, sr * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();

      // Sharp angular masonry slab polygon
      ctx.beginPath();
      ctx.moveTo(-sr * 0.95, -sr * 0.25);
      ctx.lineTo(-sr * 0.35, -sr * 0.88);
      ctx.lineTo(sr * 0.92, -sr * 0.48);
      ctx.lineTo(sr * 0.78, sr * 0.56);
      ctx.lineTo(-sr * 0.45, sr * 0.72);
      ctx.closePath();
      ctx.fillStyle =
        i % 3 === 0
          ? palette.isDark
            ? '#64748B'
            : '#787F8C'
          : i % 2 === 0
            ? palette.isDark
              ? '#475569'
              : '#5A616E'
            : palette.isDark
              ? '#334155'
              : '#464C57';
      ctx.fill();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = palette.isDark ? '#0F172A' : '#1E232B';
      ctx.stroke();

      // Sunlit fracture edge bevel
      ctx.beginPath();
      ctx.moveTo(-sr * 0.75, -sr * 0.2);
      ctx.lineTo(-sr * 0.28, -sr * 0.68);
      ctx.lineTo(sr * 0.55, -sr * 0.35);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = 1.05;
      ctx.stroke();
      ctx.restore();
    }
  } else if (obs.type === 'tree') {
    if (obs.burned) {
      // Charred burned grove clearing (soot ring + blackened broken trunks + burnt ash flecks)
      const sootGrad = ctx.createRadialGradient(0, 0, obs.radius * 0.1, 0, 0, obs.radius * 1.08);
      sootGrad.addColorStop(0, 'rgba(10, 12, 16, 0.6)');
      sootGrad.addColorStop(0.65, 'rgba(24, 24, 27, 0.34)');
      sootGrad.addColorStop(1, 'rgba(24, 24, 27, 0)');
      ctx.fillStyle = sootGrad;
      ctx.beginPath();
      ctx.arc(0, 0, obs.radius * 1.08, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 0; i < 3; i++) {
        const a = obs.rotation + i * 2.1;
        const distR = i === 0 ? 0 : obs.radius * 0.38;
        const sx = Math.cos(a) * distR;
        const sy = Math.sin(a) * distR;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(a);
        // Fallen burnt branch
        ctx.strokeStyle = '#18181B';
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-2, 0);
        ctx.lineTo(obs.radius * 0.36, 3);
        ctx.stroke();
        // Charred stump
        ctx.fillStyle = '#09090B';
        ctx.beginPath();
        ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#3F3F46';
        ctx.lineWidth = 1;
        ctx.stroke();
        // Faint warm ember core
        ctx.fillStyle = 'rgba(249, 115, 22, 0.65)';
        ctx.beginPath();
        ctx.arc(0.8, -0.5, 1.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else {
      // Multi-toned living foliage cluster merging cleanly into dense forest massifs
      const toneIdx = Math.floor((obs.rotation * 7) % 3);
      const baseLeaf =
        toneIdx === 0
          ? palette.isDark
            ? '#163123'
            : '#1F3A2A'
          : toneIdx === 1
            ? palette.isDark
              ? '#1C3926'
              : '#26442F'
            : palette.isDark
              ? '#19352A'
              : '#223E31';
      const midLeaf =
        toneIdx === 0
          ? palette.isDark
            ? '#224934'
            : '#2C523B'
          : toneIdx === 1
            ? palette.isDark
              ? '#2A5337'
              : '#365D3F'
            : palette.isDark
              ? '#244C3D'
              : '#2F5744';

      // Subtle woody trunks underneath edge of canopy
      ctx.strokeStyle = '#3B2B22';
      ctx.lineWidth = 2.6;
      for (let i = 0; i < 3; i++) {
        const a = obs.rotation + i * 2.09;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * obs.radius * 0.52, Math.sin(a) * obs.radius * 0.52);
        ctx.stroke();
      }

      // Base foliage crown
      drawPolygon(ctx, obs.points);
      ctx.fillStyle = baseLeaf;
      ctx.fill();
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = palette.isDark ? '#2A4E3A' : '#14261B';
      ctx.stroke();

      // Varied midtone canopy lobes for lush grove texture (extra rich on large/giant groves)
      const lobeCount = obs.radius >= 42 ? 6 : 4;
      for (let i = 0; i < lobeCount; i++) {
        const a = obs.rotation + (i / lobeCount) * Math.PI * 2 + 0.35;
        const cx = Math.cos(a) * obs.radius * (i === 0 ? 0.14 : 0.35);
        const cy = Math.sin(a) * obs.radius * (i === 0 ? 0.14 : 0.35);
        const cr = obs.radius * (i === 0 ? 0.48 : 0.34);
        ctx.beginPath();
        ctx.arc(cx, cy, cr, 0, Math.PI * 2);
        ctx.fillStyle = i % 2 === 0 ? midLeaf : baseLeaf;
        ctx.fill();
      }

      // Sunlit upper crown highlight cluster
      ctx.beginPath();
      ctx.arc(-obs.radius * 0.2, -obs.radius * 0.22, obs.radius * 0.3, 0, Math.PI * 2);
      ctx.fillStyle = palette.isDark ? 'rgba(74, 222, 128, 0.17)' : 'rgba(134, 239, 172, 0.24)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(obs.radius * 0.12, -obs.radius * 0.14, obs.radius * 0.18, 0, Math.PI * 2);
      ctx.fillStyle = palette.isDark ? 'rgba(134, 239, 172, 0.12)' : 'rgba(187, 247, 208, 0.2)';
      ctx.fill();
    }
  }

  ctx.restore();
}

function drawBoulderShadow(ctx: CanvasRenderingContext2D, obs: Obstacle, palette: ThemePalette) {
  ctx.save();
  ctx.translate(obs.x, obs.y);
  drawPolygon(ctx, obs.points, 6, 7);
  ctx.fillStyle = palette.isDark ? 'rgba(0, 0, 0, 0.52)' : 'rgba(15, 23, 42, 0.28)';
  ctx.fill();
  ctx.restore();
}

function drawTreeGroveBase(ctx: CanvasRenderingContext2D, obs: Obstacle, palette: ThemePalette) {
  ctx.save();
  ctx.translate(obs.x, obs.y);
  // Soft dappled forest floor moss bed merging overlapping grove trees
  const floorGrad = ctx.createRadialGradient(0, 0, obs.radius * 0.2, 0, 0, obs.radius * 1.24);
  floorGrad.addColorStop(
    0,
    palette.isDark ? 'rgba(18, 42, 29, 0.62)' : 'rgba(34, 64, 42, 0.34)'
  );
  floorGrad.addColorStop(
    0.72,
    palette.isDark ? 'rgba(14, 34, 23, 0.34)' : 'rgba(42, 74, 48, 0.16)'
  );
  floorGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = floorGrad;
  ctx.beginPath();
  ctx.arc(0, 0, obs.radius * 1.24, 0, Math.PI * 2);
  ctx.fill();

  // Unified ambient grove shadow
  ctx.beginPath();
  ctx.arc(5, 6, obs.radius * 0.96, 0, Math.PI * 2);
  ctx.fillStyle = palette.isDark ? 'rgba(0, 0, 0, 0.36)' : 'rgba(15, 23, 42, 0.22)';
  ctx.fill();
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

  const profile = getHqCombatProfile(hq);

  if (selected) {
    ctx.beginPath();
    ctx.arc(0, 0, hq.radius + 9, 0, Math.PI * 2);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, profile.turretRange, 0, Math.PI * 2);
    ctx.strokeStyle = accent;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([4, 5]);
    ctx.stroke();
    ctx.restore();
  }

  // Aegis PRO Dome shield & Citadel repair perimeter rings
  if (profile.proDomeRadius > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, profile.proDomeRadius, 0, Math.PI * 2);
    ctx.strokeStyle = '#06B6D4';
    ctx.globalAlpha = 0.24 + Math.sin(timeSec * 3) * 0.06;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([10, 8]);
    ctx.stroke();
    ctx.restore();
  }
  if (profile.buildingRepairRadius > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, profile.buildingRepairRadius, 0, Math.PI * 2);
    ctx.strokeStyle = '#3B82F6';
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = 1.2;
    ctx.setLineDash([5, 7]);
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

  // Stage 1 / Stage 2 HQ Branch Perimeter Accents & Superstructure
  if (hq.hqBranch === 'command') {
    // Rotating telemetry radar arms & industrial/orbital upgrades
    ctx.save();
    ctx.rotate(timeSec * (hq.hqFinal === 'command_orbital' ? 1.8 : 1.0));
    ctx.strokeStyle = hq.hqFinal === 'command_orbital' ? '#14B8A6' : '#10B981';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-18, 0);
    ctx.lineTo(18, 0);
    ctx.moveTo(0, -18);
    ctx.lineTo(0, 18);
    ctx.stroke();
    ctx.restore();

    if (hq.hqFinal === 'command_industry') {
      ctx.fillStyle = '#059669';
      ctx.fillRect(-26, -6, 6, 12);
      ctx.fillRect(20, -6, 6, 12);
    } else if (hq.hqFinal === 'command_orbital') {
      ctx.strokeStyle = '#2DD4BF';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else {
    // Standard subtle rotating radar bar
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
  }

  // Rooftop Defense Turret (visualizes Stage 1/2 HQ Branch & Final specialization)
  ctx.save();
  ctx.rotate(hq.turretAngle ?? 0);
  if (hq.hqBranch === 'bastion') {
    const turretR = hq.hqFinal === 'bastion_citadel' ? 13 : 11;
    ctx.fillStyle = hq.hqFinal === 'bastion_aegis' ? '#0E7490' : '#1E293B';
    ctx.strokeStyle = hq.hqFinal === 'bastion_aegis' ? '#22D3EE' : '#93C5FD';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-turretR, -turretR * 0.8, turretR * 2, turretR * 1.6, 4);
    ctx.fill();
    ctx.stroke();

    if (hq.hqFinal === 'bastion_citadel') {
      // Heavy Citadel AT gun + armored mantlet
      ctx.fillStyle = '#E2E8F0';
      ctx.fillRect(3, -3, 24, 6);
      ctx.fillStyle = '#3B82F6';
      ctx.fillRect(22, -4.2, 5, 8.4);
    } else if (hq.hqFinal === 'bastion_aegis') {
      // Twin SAM launchers + PRO phased radar dome
      ctx.fillStyle = '#22D3EE';
      ctx.fillRect(-2, -7.5, 19, 3.2);
      ctx.fillRect(-2, 4.3, 19, 3.2);
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = '#67E8F9';
      ctx.fill();
    } else {
      // Bastion twin autocannon
      ctx.fillStyle = '#E5E7EB';
      ctx.fillRect(3, -4.5, 20, 2.8);
      ctx.fillRect(3, 1.7, 20, 2.8);
    }
  } else if (hq.hqBranch === 'barrage') {
    const isSalvo = hq.hqFinal === 'barrage_salvo';
    const isTactical = hq.hqFinal === 'barrage_tactical';
    ctx.fillStyle = '#291D18';
    ctx.strokeStyle = isTactical ? '#EF4444' : '#F97316';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(-12, -10, 24, 20, 3);
    ctx.fill();
    ctx.stroke();

    const rows = isSalvo ? 3 : 2;
    for (let rIdx = 0; rIdx < rows; rIdx++) {
      const yOff = (rIdx - (rows - 1) / 2) * 5;
      ctx.fillStyle = '#FB923C';
      ctx.fillRect(-5, yOff - 1.5, 16, 3);
    }
    if (isTactical) {
      // Dorsal tactical missile ready rail
      ctx.fillStyle = (hq.specialCooldown ?? 0) <= 0 ? '#EF4444' : '#6B7280';
      ctx.beginPath();
      ctx.moveTo(15, 0);
      ctx.lineTo(-9, -4.2);
      ctx.lineTo(-9, 4.2);
      ctx.closePath();
      ctx.fill();
    }
  } else {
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
  }
  ctx.restore();

  // Badge pill on HQ roof if specialized
  if (hq.hqFinal || hq.hqBranch) {
    const badgeColor = hq.hqFinal
      ? HQ_FINAL_SPECS[hq.hqFinal].accent
      : hq.hqBranch === 'bastion'
        ? '#3B82F6'
        : hq.hqBranch === 'barrage'
          ? '#F97316'
          : '#10B981';
    ctx.fillStyle = badgeColor;
    ctx.beginPath();
    ctx.arc(-18, -18, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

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

  if (b.underConstruction) {
    ctx.globalAlpha = 0.62;
  }

  if (selected) {
    ctx.beginPath();
    ctx.arc(0, 0, b.radius + 7, 0, Math.PI * 2);
    ctx.strokeStyle = strokeAccent;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  const r = b.radius;
  const recoilPx = (b.recoil ?? 0) * 4.2;

  // Concrete / fortified foundation pad underneath every finished/constructing building
  ctx.fillStyle = ruinFade > 0 ? '#18181B' : 'rgba(15, 23, 42, 0.55)';
  ctx.beginPath();
  ctx.arc(2.5, 3.5, r + 2, 0, Math.PI * 2);
  ctx.fill();

  if (b.type === 'bunker') {
    ctx.fillStyle = fill;
    ctx.strokeStyle = strokeAccent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-r, -r * 0.86, r * 2, r * 1.72, 6);
    ctx.fill();
    ctx.stroke();

    // Concrete roof slab & embrasure
    ctx.fillStyle = lerpHexColor('#334155', '#3F3F46', ruinFade);
    ctx.beginPath();
    ctx.roundRect(-r * 0.72, -r * 0.58, r * 1.44, r * 1.16, 4);
    ctx.fill();

    // 4 garrison lights
    const cap = BUILDING_SPECS.bunker.garrisonCapacity;
    for (let i = 0; i < cap; i++) {
      ctx.fillStyle = !b.isRuin && i < b.garrisonIds.length ? '#60A5FA' : '#1E293B';
      ctx.beginPath();
      ctx.arc(-9 + i * 6, 0, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (b.type === 'pillbox') {
    ctx.fillStyle = fill;
    ctx.strokeStyle = strokeAccent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = lerpHexColor('#334155', '#3F3F46', ruinFade);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.62, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.rotate(b.turretAngle);
    ctx.fillStyle = lerpHexColor('#E2E8F0', '#71717A', ruinFade);
    ctx.fillRect(3 - recoilPx * 0.4, -1.8, r + 3, 3.6);
    ctx.restore();
  } else if (b.type === 'relay_post') {
    ctx.fillStyle = fill;
    ctx.strokeStyle = strokeAccent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-r * 0.9, -r * 0.9, r * 1.8, r * 1.8, 5);
    ctx.fill();
    ctx.stroke();

    // Cross steel mast + spinning microwave dish
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-r * 0.65, -r * 0.65);
    ctx.lineTo(r * 0.65, r * 0.65);
    ctx.moveTo(r * 0.65, -r * 0.65);
    ctx.lineTo(-r * 0.65, r * 0.65);
    ctx.stroke();

    if (!b.isRuin && !b.underConstruction) {
      ctx.save();
      ctx.rotate(timeSec * 2.2);
      ctx.strokeStyle = '#22D3EE';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.52, -0.8, 0.8);
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = b.isRuin ? '#52525B' : '#22D3EE';
    ctx.beginPath();
    ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (b.type === 'at_turret') {
    ctx.fillStyle = fill;
    ctx.strokeStyle = strokeAccent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.rotate(b.turretAngle);
    ctx.fillStyle = lerpHexColor('#334155', '#3F3F46', ruinFade);
    ctx.beginPath();
    ctx.roundRect(-9 - recoilPx * 0.3, -8, 18, 16, 4);
    ctx.fill();
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Long 100mm AT cannon with muzzle brake
    ctx.fillStyle = lerpHexColor('#E5E7EB', '#71717A', ruinFade);
    ctx.fillRect(4 - recoilPx, -2.2, r + 6, 4.4);
    ctx.fillRect(r + 8 - recoilPx, -3.4, 3.2, 6.8);
    ctx.restore();
  } else if (b.type === 'sam_turret') {
    ctx.fillStyle = fill;
    ctx.strokeStyle = strokeAccent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.save();
    ctx.rotate(b.turretAngle);
    // Twin quad SAM pods + twin 23mm barrels
    ctx.fillStyle = lerpHexColor('#0891B2', '#52525B', ruinFade);
    ctx.fillRect(-5, -10, 14, 5.2);
    ctx.fillRect(-5, 4.8, 14, 5.2);
    ctx.fillStyle = '#E0F2FE';
    ctx.fillRect(8, -9, 2.5, 3.2);
    ctx.fillRect(8, 5.8, 2.5, 3.2);
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(1 - recoilPx * 0.5, -2.8, 16, 1.8);
    ctx.fillRect(1 - recoilPx * 0.5, 1.0, 16, 1.8);
    ctx.restore();
  } else if (b.type === 'extractor') {
    ctx.fillStyle = fill;
    ctx.strokeStyle = strokeAccent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-r, -r, r * 2, r * 2, 6);
    ctx.fill();
    ctx.stroke();

    // Volatile glowing amber fuel tanks + hazard border
    ctx.fillStyle = lerpHexColor('#F59E0B', '#52525B', ruinFade);
    ctx.beginPath();
    ctx.roundRect(-r * 0.72, -r * 0.68, r * 0.54, r * 1.36, 4);
    ctx.roundRect(r * 0.18, -r * 0.68, r * 0.54, r * 1.36, 4);
    ctx.fill();

    ctx.save();
    if (!b.isRuin && !b.underConstruction) ctx.rotate(timeSec * 3.4);
    ctx.strokeStyle = '#FEF08A';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-7, 0);
    ctx.lineTo(7, 0);
    ctx.moveTo(0, -7);
    ctx.lineTo(0, 7);
    ctx.stroke();
    ctx.restore();
  } else if (b.type === 'radar_station') {
    ctx.fillStyle = fill;
    ctx.strokeStyle = strokeAccent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (!b.isRuin && !b.underConstruction) {
      const revealR = BUILDING_SPECS.radar_station.stealthDetectRange ?? 425;
      const boostR = BUILDING_SPECS.radar_station.radarRadiusBoost ?? 300;
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, boostR, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.18)';
      ctx.lineWidth = 1.1;
      ctx.setLineDash([6, 6]);
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, revealR, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.12)';
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.rotate(b.radarAngle ?? timeSec * 1.45);
    ctx.strokeStyle = lerpHexColor('#22D3EE', '#64748B', ruinFade);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(-2, 0, r * 0.68, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.stroke();
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(4, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  } else if (b.type === 'repair_depot') {
    ctx.fillStyle = fill;
    ctx.strokeStyle = strokeAccent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-r * 0.9, -r * 0.9, r * 1.8, r * 1.8, 5);
    ctx.fill();
    ctx.stroke();

    // Overhead crane gantries + emerald medical/repair cross
    ctx.fillStyle = '#334155';
    ctx.fillRect(-r * 0.85, -r * 0.72, r * 1.7, 3.2);
    ctx.fillRect(-r * 0.85, r * 0.72 - 3.2, r * 1.7, 3.2);

    ctx.fillStyle = lerpHexColor('#10B981', '#52525B', ruinFade);
    ctx.fillRect(-2.8, -9.5, 5.6, 19);
    ctx.fillRect(-9.5, -2.8, 19, 5.6);

    if (!b.isRuin && !b.underConstruction) {
      const repR = BUILDING_SPECS.repair_depot.repairRadius ?? 96;
      ctx.beginPath();
      ctx.arc(0, 0, repR, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.22)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  } else if (b.type === 'artillery_pos') {
    ctx.fillStyle = fill;
    ctx.strokeStyle = strokeAccent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Sandbagged parapet inner pit
    ctx.strokeStyle = '#78716C';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.76, 0, Math.PI * 2);
    ctx.stroke();

    ctx.save();
    ctx.rotate(b.turretAngle);
    ctx.fillStyle = '#292524';
    ctx.beginPath();
    ctx.roundRect(-10 - recoilPx * 0.25, -8, 19, 16, 3);
    ctx.fill();
    ctx.fillStyle = lerpHexColor('#F59E0B', '#71717A', ruinFade);
    ctx.fillRect(3 - recoilPx * 1.2, -2.6, r + 9, 5.2);
    ctx.fillRect(r + 10 - recoilPx * 1.2, -3.8, 3.5, 7.6);
    ctx.restore();
  } else if (b.type === 'pro_station') {
    ctx.fillStyle = fill;
    ctx.strokeStyle = strokeAccent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Glowing cyan dome & interceptor quad barrels
    const proGrad = ctx.createRadialGradient(-2, -2, 2, 0, 0, r * 0.68);
    proGrad.addColorStop(0, lerpHexColor('#67E8F9', '#71717A', ruinFade));
    proGrad.addColorStop(1, lerpHexColor('#0E7490', '#27272A', ruinFade));
    ctx.fillStyle = proGrad;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.64, 0, Math.PI * 2);
    ctx.fill();

    if (!b.isRuin && !b.underConstruction) {
      const proR = BUILDING_SPECS.pro_station.proRadius ?? 235;
      const ready = (b.proCooldown ?? 0) <= 0;
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, proR, 0, Math.PI * 2);
      ctx.strokeStyle = ready ? 'rgba(56, 189, 248, 0.28)' : 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = -timeSec * 16;
      ctx.stroke();
      ctx.restore();
    }
  } else if (b.type === 'missile_silo' || b.type === 'nuke_silo') {
    const isNuke = b.type === 'nuke_silo';
    ctx.fillStyle = fill;
    ctx.strokeStyle = strokeAccent;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(-r, -r, r * 2, r * 2, 5);
    ctx.fill();
    ctx.stroke();

    // Dark recessed silo pit
    ctx.fillStyle = '#090D16';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.58, 0, Math.PI * 2);
    ctx.fill();

    // Warhead nose cone inside shaft
    if (!b.isRuin) {
      ctx.fillStyle = isNuke ? '#EF4444' : '#F97316';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isNuke ? '#FACC15' : '#FEF08A';
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }

    // Animated blast doors sliding open via siloHatchOpen (0 = closed, 1 = open)
    const open = Math.max(0, Math.min(1, b.siloHatchOpen ?? 1));
    const slide = open * r * 0.56;
    ctx.fillStyle = isNuke ? '#334155' : '#475569';
    ctx.strokeStyle = isNuke ? '#FACC15' : '#F97316';
    ctx.lineWidth = 1.1;
    ctx.fillRect(-r * 0.62 - slide, -r * 0.56, r * 0.62, r * 1.12);
    ctx.fillRect(slide, -r * 0.56, r * 0.62, r * 1.12);
    if (open < 0.92) {
      ctx.strokeRect(-r * 0.62 - slide, -r * 0.56, r * 0.62, r * 1.12);
      ctx.strokeRect(slide, -r * 0.56, r * 0.62, r * 1.12);
    }
  }

  // Construction Scaffolding Arc & Progress %
  if (b.underConstruction) {
    ctx.globalAlpha = 0.95;
    const prog = Math.max(0, Math.min(1, b.buildProgress ?? 0));
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, 0, b.radius + 4, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, 0, b.radius + 4, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * prog);
    ctx.stroke();
  }

  if (ruinFade > 0.05) {
    ctx.save();
    // Fallen masonry chunks & rebar fractures marking scorched tactical ruin cover
    const rr = b.radius;
    ctx.fillStyle = `rgba(39, 39, 42, ${(0.82 * ruinFade).toFixed(2)})`;
    for (let i = 0; i < 4; i++) {
      const a = i * 1.57 + 0.4;
      const sx = Math.cos(a) * rr * 0.76;
      const sy = Math.sin(a) * rr * 0.76;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(a);
      ctx.fillRect(-3, -2, 6, 4);
      ctx.restore();
    }
    ctx.strokeStyle = `rgba(12, 14, 18, ${(0.76 * ruinFade).toFixed(2)})`;
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'round';
    const r = Math.min(b.radius * 0.76, 15);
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

  if (b.hp < b.maxHp || selected || b.underConstruction) {
    drawHpBar(ctx, 0, -b.radius - 9, 34, 4, b.hp / b.maxHp, b.underConstruction ? '#F59E0B' : strokeAccent);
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
  } else if (spec.isStealth && (u.stealthRevealedTimer ?? 0) <= 0) {
    ctx.globalAlpha = 0.56;
  }

  if (spec.category === 'air') {
    const shadowOff =
      spec.skyAltitude === 'high' ? 24 : spec.skyAltitude === 'medium' ? 18 : 13;
    ctx.save();
    ctx.translate(u.x + shadowOff * 0.78, u.y + shadowOff);
    ctx.rotate(u.angle);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
    ctx.beginPath();
    ctx.ellipse(0, 0, spec.radius * 0.95, spec.radius * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.translate(u.x, u.y);

  // Subtle tactical support, radar & EW jamming auras
  if (spec.healAuraRadius) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, spec.healAuraRadius, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(34, 197, 94, 0.05)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(34, 197, 94, 0.2)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 5]);
    ctx.stroke();
    ctx.restore();
  } else if (spec.repairAuraRadius) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, spec.repairAuraRadius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.2)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 5]);
    ctx.stroke();
    ctx.restore();
  } else if (spec.reloadAuraRadius) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, spec.reloadAuraRadius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.22)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([7, 6]);
    ctx.stroke();
    ctx.restore();
  } else if (spec.ewJamRadius) {
    ctx.save();
    const jamPulse = 0.72 + Math.sin(timeSec * 5) * 0.28;
    ctx.beginPath();
    ctx.arc(0, 0, spec.ewJamRadius, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(168, 85, 247, ${(0.045 * jamPulse).toFixed(3)})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(192, 132, 252, ${(0.34 * jamPulse).toFixed(2)})`;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([8, 6]);
    ctx.lineDashOffset = -timeSec * 28;
    ctx.stroke();
    ctx.restore();
  }

  if (u.ewJammed) {
    ctx.save();
    ctx.strokeStyle = 'rgba(192, 132, 252, 0.75)';
    ctx.lineWidth = 1.3;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(0, 0, spec.radius + 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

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

  // Saboteur optical camo dashed ring
  if (spec.isStealth && (u.stealthRevealedTimer ?? 0) <= 0) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, spec.radius + 3, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.52)';
    ctx.lineWidth = 1.1;
    ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.restore();
  }

  // Body & Weapons
  ctx.save();
  const walkBob =
    spec.category === 'infantry' && (u.vx !== 0 || u.vy !== 0) ? Math.sin(u.walkPhase) * 1.4 : 0;
  ctx.translate(0, walkBob);

  if (spec.category === 'infantry') {
    ctx.rotate(u.angle);
    const r = spec.radius;
    // Shoulder silhouette underneath helmet for rich top-down readability
    ctx.fillStyle = palette.isDark ? '#1E293B' : '#334155';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.76, r * 1.16, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    switch (u.specId) {
      case 'inf_scout': {
        // Recon optic dot & short suppressed carbine
        ctx.fillStyle = '#38BDF8';
        ctx.fillRect(2, -1.5, 2.5, 3);
        ctx.fillStyle = '#CBD5E1';
        ctx.fillRect(3, -1.1, 8.5, 2.2);
        break;
      }
      case 'inf_specops': {
        // Heavy rifle + chest tac-plate
        ctx.fillStyle = accent;
        ctx.fillRect(-3.5, -3.5, 3.2, 7);
        ctx.fillStyle = '#E5E7EB';
        ctx.fillRect(2.5, -1.5, 10.5, 3);
        break;
      }
      case 'inf_mg': {
        // Ammo drum + long perforated barrel + bipod prongs
        ctx.fillStyle = '#4B5563';
        ctx.fillRect(-5, -4, 4, 8);
        ctx.fillStyle = '#D1D5DB';
        ctx.fillRect(2, -1.9, 12, 3.8);
        ctx.strokeStyle = '#9CA3AF';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(10, -3.5);
        ctx.lineTo(13, -1.5);
        ctx.moveTo(10, 3.5);
        ctx.lineTo(13, 1.5);
        ctx.stroke();
        break;
      }
      case 'inf_rpg': {
        // Shoulder RPG tube with flared cone
        ctx.fillStyle = '#F59E0B';
        ctx.fillRect(-4, -2.5, 14, 4.4);
        ctx.fillStyle = '#EF4444';
        ctx.beginPath();
        ctx.moveTo(10, -2.8);
        ctx.lineTo(14, 0);
        ctx.lineTo(10, 2.8);
        ctx.closePath();
        ctx.fill();
        break;
      }
      case 'inf_sniper': {
        // Ghillie shoulders + ultra-long scoped rifle
        ctx.strokeStyle = '#22C55E';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(-1, 0, r * 0.92, Math.PI * 0.45, Math.PI * 1.55);
        ctx.stroke();
        ctx.fillStyle = '#E5E7EB';
        ctx.fillRect(2, -1.0, 15.5, 2.0);
        ctx.fillStyle = '#38BDF8';
        ctx.fillRect(5, -2.0, 4, 1.2);
        break;
      }
      case 'inf_flamer': {
        // Twin fuel tanks on back + wide flamethrower nozzle
        ctx.fillStyle = '#F97316';
        ctx.fillRect(-6.5, -4.5, 3.2, 4);
        ctx.fillRect(-6.5, 0.5, 3.2, 4);
        ctx.fillStyle = '#F59E0B';
        ctx.fillRect(2, -2.1, 10, 4.2);
        break;
      }
      case 'inf_medic': {
        // Green medical cross on helmet + light PDW
        ctx.fillStyle = '#22C55E';
        ctx.fillRect(-1.2, -3.5, 2.4, 7);
        ctx.fillRect(-3.5, -1.2, 7, 2.4);
        ctx.fillStyle = '#CBD5E1';
        ctx.fillRect(3, -1, 6.5, 2);
        break;
      }
      case 'inf_engineer': {
        // Amber demolition pack + welding torch/C4 tool
        ctx.fillStyle = '#F59E0B';
        ctx.fillRect(-6, -3.5, 3.2, 7);
        ctx.fillStyle = '#FB923C';
        ctx.fillRect(2, -2.1, 9, 4.2);
        break;
      }
      case 'inf_manpads': {
        // Cyan SAM launch tube with seeker dome
        ctx.fillStyle = '#06B6D4';
        ctx.fillRect(-4, -2.6, 15, 5);
        ctx.fillStyle = '#E0F2FE';
        ctx.beginPath();
        ctx.arc(11, 0, 2.4, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'inf_radio': {
        // Comms backpack + glowing cyan antenna ring
        ctx.fillStyle = '#06B6D4';
        ctx.fillRect(-6.5, -3.8, 3.8, 7.6);
        ctx.strokeStyle = '#22D3EE';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-4.5, 0);
        ctx.lineTo(-10, -6);
        ctx.stroke();
        ctx.fillStyle = '#E5E7EB';
        ctx.fillRect(3, -1.1, 7.5, 2.2);
        break;
      }
      case 'inf_atgm': {
        // Guided missile launch cradle + optics block
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(-3, -3.0, 14.5, 5.4);
        ctx.fillStyle = '#FBBF24';
        ctx.fillRect(1, 2.0, 4.5, 2.2);
        break;
      }
      case 'inf_saboteur': {
        // Sleek dark hood + dual cyan optics + suppressed SMG
        ctx.fillStyle = '#38BDF8';
        ctx.fillRect(1.8, -2.8, 2.2, 1.8);
        ctx.fillRect(1.8, 1.0, 2.2, 1.8);
        ctx.fillStyle = '#94A3B8';
        ctx.fillRect(3, -1.1, 9, 2.2);
        break;
      }
    }
  } else if (spec.category === 'vehicle') {
    const r = spec.radius;
    const turretAngle = (u.turretAngle ?? u.angle) - u.angle;

    // 1. Hull rotation
    ctx.rotate(u.angle);

    // Wheels or tracks underneath chassis
    if (spec.subType === 'car' || u.specId === 'veh_apc' || u.specId === 'veh_sam' || u.specId === 'veh_command' || u.specId === 'veh_mlrs') {
      // Tires
      ctx.fillStyle = '#0B0E14';
      const wheelCount = u.specId === 'veh_armored_car' ? 2 : 3;
      for (let w = 0; w < wheelCount; w++) {
        const wx = -r * 0.68 + (w / Math.max(1, wheelCount - 1)) * (r * 1.36);
        ctx.fillRect(wx - 2.4, -r * 0.85, 4.8, 2.6);
        ctx.fillRect(wx - 2.4, r * 0.85 - 2.6, 4.8, 2.6);
      }
    } else {
      // Tank tracks
      ctx.fillStyle = '#0F131A';
      ctx.fillRect(-r * 0.96, -r * 0.84, r * 1.92, 3.6);
      ctx.fillRect(-r * 0.96, r * 0.84 - 3.6, r * 1.92, 3.6);
    }

    // Howitzer hydraulic outriggers (animated deploy/pack)
    if (u.specId === 'veh_howitzer') {
      const ds = u.deployState ?? 'packed';
      const dur = spec.deployDuration ?? 1.8;
      let spread = 0;
      if (ds === 'deployed') spread = 1;
      else if (ds === 'deploying') spread = Math.max(0, Math.min(1, 1 - (u.deployTimer ?? 0) / dur));
      else if (ds === 'packing') spread = Math.max(0, Math.min(1, (u.deployTimer ?? 0) / 0.9));

      ctx.strokeStyle = spread > 0.85 ? '#F59E0B' : '#94A3B8';
      ctx.lineWidth = 2.6;
      const legLen = r * (0.4 + spread * 0.72);
      const legLat = r * (0.55 + spread * 0.55);
      ctx.beginPath();
      ctx.moveTo(-r * 0.5, -r * 0.5);
      ctx.lineTo(-r * 0.5 - legLen * 0.5, -legLat);
      ctx.moveTo(-r * 0.5, r * 0.5);
      ctx.lineTo(-r * 0.5 - legLen * 0.5, legLat);
      ctx.moveTo(r * 0.45, -r * 0.5);
      ctx.lineTo(r * 0.45 + legLen * 0.4, -legLat);
      ctx.moveTo(r * 0.45, r * 0.5);
      ctx.lineTo(r * 0.45 + legLen * 0.4, legLat);
      ctx.stroke();
    }

    // Main Chassis
    ctx.fillStyle = bodyColor;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(-r, -r * 0.72, r * 2, r * 1.44, spec.subType === 'car' ? 4 : 3);
    ctx.fill();
    ctx.stroke();

    // 2. Independent Rotating Turret
    ctx.save();
    ctx.rotate(turretAngle);

    switch (u.specId) {
      case 'veh_armored_car': {
        ctx.fillStyle = '#374151';
        ctx.beginPath();
        ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#E5E7EB';
        ctx.fillRect(2, -1.3, 10, 2.6);
        break;
      }
      case 'veh_apc': {
        for (let i = 0; i < (spec.transportCapacity ?? 0); i++) {
          ctx.fillStyle = i < u.passengers.length ? '#60A5FA' : '#4B5563';
          ctx.fillRect(-8 + i * 4, -3, 2.6, 6);
        }
        ctx.fillStyle = '#9CA3AF';
        ctx.fillRect(3, -1.5, 11, 3);
        break;
      }
      case 'veh_ifv': {
        for (let i = 0; i < (spec.transportCapacity ?? 0); i++) {
          ctx.fillStyle = i < u.passengers.length ? '#60A5FA' : '#4B5563';
          ctx.fillRect(-9 + i * 4.5, -2.5, 2.5, 5);
        }
        ctx.fillStyle = '#374151';
        ctx.beginPath();
        ctx.arc(1, 0, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#E5E7EB';
        ctx.fillRect(3, -1.4, r + 4, 2.8);
        // Side ATGM launcher pod
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(-2, -7.2, 7.5, 2.8);
        break;
      }
      case 'veh_light_tank': {
        ctx.fillStyle = '#374151';
        ctx.beginPath();
        ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#E5E7EB';
        ctx.fillRect(2, -1.7, r + 5, 3.4);
        break;
      }
      case 'veh_sam': {
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(-6, -6.5, 12, 13);
        ctx.fillStyle = '#06B6D4';
        ctx.fillRect(-2, -5.5, 15, 2.8);
        ctx.fillRect(-2, 2.7, 15, 2.8);
        // Spinning radar bar
        ctx.save();
        ctx.rotate(timeSec * 3.5);
        ctx.strokeStyle = '#67E8F9';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-5, 0);
        ctx.lineTo(5, 0);
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 'veh_heavy_tank': {
        // ERA side armor plates
        ctx.fillStyle = '#475569';
        ctx.fillRect(-r * 0.7, -r * 0.78, r * 1.4, 2.2);
        ctx.fillRect(-r * 0.7, r * 0.78 - 2.2, r * 1.4, 2.2);
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.arc(0, 0, 8.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        // Heavy 125mm cannon + muzzle brake
        ctx.fillStyle = '#E5E7EB';
        ctx.fillRect(2, -2.2, r + 8, 4.4);
        ctx.fillRect(r + 7, -3.2, 3, 6.4);
        break;
      }
      case 'veh_mortar': {
        ctx.fillStyle = '#111827';
        ctx.beginPath();
        ctx.arc(-1, 0, 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#F59E0B';
        ctx.fillRect(0, -2.4, 11, 4.8);
        break;
      }
      case 'veh_command': {
        // Command stripe + rotating dish
        ctx.fillStyle = '#F59E0B';
        ctx.fillRect(-r * 0.8, -1.5, r * 1.6, 3);
        ctx.save();
        ctx.rotate(timeSec * 2.2);
        ctx.fillStyle = '#1E293B';
        ctx.strokeStyle = '#22D3EE';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, 6.5, 0, Math.PI);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -6.5);
        ctx.stroke();
        ctx.restore();
        break;
      }
      case 'veh_spg': {
        ctx.fillStyle = '#374151';
        ctx.beginPath();
        ctx.roundRect(-7.5, -6, 13, 12, 2);
        ctx.fill();
        ctx.fillStyle = '#F59E0B';
        ctx.fillRect(2, -2, r + 9, 4);
        break;
      }
      case 'veh_howitzer': {
        ctx.fillStyle = '#292524';
        ctx.beginPath();
        ctx.roundRect(-8, -6.8, 15, 13.6, 2);
        ctx.fill();
        ctx.fillStyle = u.deployState === 'deployed' ? '#F97316' : '#CBD5E1';
        ctx.fillRect(2, -2.4, r + 11, 4.8);
        ctx.fillRect(r + 10, -3.6, 3.5, 7.2);
        break;
      }
      case 'veh_mlrs': {
        ctx.fillStyle = '#291D18';
        ctx.fillRect(-8, -6.8, 15, 13.6);
        for (let row = -1; row <= 1; row++) {
          ctx.fillStyle = '#F97316';
          ctx.fillRect(-5, row * 3.8 - 1.3, 16, 2.6);
        }
        break;
      }
      case 'veh_tos': {
        ctx.fillStyle = '#3B1814';
        ctx.strokeStyle = '#FB923C';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.roundRect(-8.5, -7.8, 17, 15.6, 2.5);
        ctx.fill();
        ctx.stroke();
        for (let row = -1; row <= 1; row++) {
          ctx.fillStyle = '#FB923C';
          ctx.fillRect(-4, row * 4.2 - 1.5, 15, 3);
        }
        break;
      }
    }

    ctx.restore();
  } else {
    ctx.rotate(u.angle);
    const r = spec.radius;
    const isPlaneLike =
      spec.subType === 'plane' ||
      spec.subType === 'support_plane' ||
      spec.subType === 'gunship';

    if (isPlaneLike) {
      // Swept fuselage & wing silhouettes + nozzles + glass canopy
      const wingGrad = ctx.createLinearGradient(-r, -r, r, r);
      wingGrad.addColorStop(0, lerpHexColor(bodyColor, '#0F172A', 0.25));
      wingGrad.addColorStop(1, bodyColor);
      ctx.fillStyle = wingGrad;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.0;

      ctx.beginPath();
      if (u.specId === 'air_strat_bomber') {
        // Large high-altitude strategic bomber (swept delta/B-1 wingspan)
        ctx.moveTo(r + 7, 0);
        ctx.lineTo(1, -r * 0.48);
        ctx.lineTo(-r * 0.42, -r * 1.48);
        ctx.lineTo(-r * 0.92, -r * 1.18);
        ctx.lineTo(-r * 0.72, -r * 0.34);
        ctx.lineTo(-r - 2, -r * 0.42);
        ctx.lineTo(-r - 2, r * 0.42);
        ctx.lineTo(-r * 0.72, r * 0.34);
        ctx.lineTo(-r * 0.92, r * 1.18);
        ctx.lineTo(-r * 0.42, r * 1.48);
        ctx.lineTo(1, r * 0.48);
      } else if (u.specId === 'air_gunship') {
        // Heavy AC-130 straight high-wing transport/gunship hull
        ctx.moveTo(r + 4, -3.5);
        ctx.lineTo(r + 4, 3.5);
        ctx.lineTo(4, r * 0.35);
        ctx.lineTo(2, r * 1.42);
        ctx.lineTo(-4.5, r * 1.38);
        ctx.lineTo(-5.5, r * 0.34);
        ctx.lineTo(-r - 1, r * 0.52);
        ctx.lineTo(-r - 3, 0);
        ctx.lineTo(-r - 1, -r * 0.52);
        ctx.lineTo(-5.5, -r * 0.34);
        ctx.lineTo(-4.5, -r * 1.38);
        ctx.lineTo(2, -r * 1.42);
        ctx.lineTo(4, -r * 0.35);
      } else if (u.specId === 'air_bomber') {
        ctx.moveTo(r + 4, 0);
        ctx.lineTo(-r * 0.38, -r * 1.28);
        ctx.lineTo(-r * 0.92, -r * 0.42);
        ctx.lineTo(-r * 0.92, r * 0.42);
        ctx.lineTo(-r * 0.38, r * 1.28);
      } else if (u.specId === 'air_attacker') {
        ctx.moveTo(r + 3, 0);
        ctx.lineTo(2, -r * 1.24);
        ctx.lineTo(-r * 0.48, -r * 1.18);
        ctx.lineTo(-r * 0.85, 0);
        ctx.lineTo(-r * 0.48, r * 1.18);
        ctx.lineTo(2, r * 1.24);
      } else if (u.specId === 'air_interceptor') {
        // Razor sharp twin-tail interceptor
        ctx.moveTo(r + 8, 0);
        ctx.lineTo(-r * 0.25, -r * 1.02);
        ctx.lineTo(-r * 0.9, -r * 0.65);
        ctx.lineTo(-r * 0.72, 0);
        ctx.lineTo(-r * 0.9, r * 0.65);
        ctx.lineTo(-r * 0.25, r * 1.02);
      } else if (u.specId === 'air_awacs' || u.specId === 'air_ew') {
        // Swept wide-wing support jet frame
        ctx.moveTo(r + 4, 0);
        ctx.lineTo(1, -r * 1.26);
        ctx.lineTo(-r * 0.48, -r * 1.2);
        ctx.lineTo(-r * 0.85, -r * 0.46);
        ctx.lineTo(-r * 0.85, r * 0.46);
        ctx.lineTo(-r * 0.48, r * 1.2);
        ctx.lineTo(1, r * 1.26);
      } else {
        // air_fighter
        ctx.moveTo(r + 5, 0);
        ctx.lineTo(-r * 0.45, -r * 1.1);
        ctx.lineTo(-r * 0.78, 0);
        ctx.lineTo(-r * 0.45, r * 1.1);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Jet exhaust afterburners OR 4 AC-130 propellers
      if (u.specId === 'air_gunship') {
        for (const py of [-r * 1.05, -r * 0.58, r * 0.58, r * 1.05]) {
          ctx.fillStyle = '#0F172A';
          ctx.fillRect(1.5, py - 1.6, 5.5, 3.2);
          ctx.strokeStyle = 'rgba(226, 232, 240, 0.7)';
          ctx.lineWidth = 1.4;
          const propHalf = 3.5 + Math.sin(timeSec * 28 + py) * 0.8;
          ctx.beginPath();
          ctx.moveTo(7.2, py - propHalf);
          ctx.lineTo(7.2, py + propHalf);
          ctx.stroke();
        }
        // Left-side 20mm + 40mm + 105mm gun barrels
        ctx.fillStyle = '#E5E7EB';
        ctx.fillRect(2, -r * 0.35 - 5, 2, 5);
        ctx.fillRect(-2, -r * 0.35 - 7, 2.5, 7);
        ctx.fillStyle = '#F97316';
        ctx.fillRect(-6, -r * 0.35 - 9, 3.2, 9);
      } else {
        ctx.fillStyle =
          u.specId === 'air_interceptor' || u.specId === 'air_fighter'
            ? '#38BDF8'
            : '#FB923C';
        ctx.beginPath();
        ctx.arc(-r * 0.78, -2.5, 1.9, 0, Math.PI * 2);
        ctx.arc(-r * 0.78, 2.5, 1.9, 0, Math.PI * 2);
        ctx.fill();
      }

      // Glass cockpit canopy with white specular glint
      ctx.fillStyle =
        u.specId === 'air_fighter' || u.specId === 'air_interceptor' || u.specId === 'air_awacs'
          ? '#06B6D4'
          : u.specId === 'air_ew'
            ? '#C084FC'
            : '#F59E0B';
      ctx.beginPath();
      ctx.ellipse(r * 0.34, 0, 4.6, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.beginPath();
      ctx.ellipse(r * 0.39, -0.6, 2.0, 0.7, 0, 0, Math.PI * 2);
      ctx.fill();

      if (u.specId === 'air_awacs') {
        // Spinning dorsal rotodome radar disc
        ctx.fillStyle = '#0F172A';
        ctx.strokeStyle = '#22D3EE';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(-2, 0, 6.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.save();
        ctx.translate(-2, 0);
        ctx.rotate(timeSec * 3.8);
        ctx.strokeStyle = '#E0F2FE';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-5.2, 0);
        ctx.lineTo(5.2, 0);
        ctx.stroke();
        ctx.restore();
      } else if (u.specId === 'air_ew') {
        // Wingtip EW jamming pods
        ctx.fillStyle = '#A855F7';
        ctx.fillRect(-3.5, -r * 1.24, 6, 2.6);
        ctx.fillRect(-3.5, r * 1.24 - 2.6, 6, 2.6);
      } else if (u.specId === 'air_strat_bomber') {
        // Tail AA turret barrel
        ctx.fillStyle = '#E5E7EB';
        ctx.fillRect(-r - 6, -1.2, 5.5, 2.4);
      }
    } else if (u.specId === 'air_dropship') {
      // Heavy twin-proprotor VTOL dropship
      ctx.fillStyle = bodyColor;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.roundRect(-r * 0.92, -r * 0.44, r * 1.84, r * 0.88, 6);
      ctx.fill();
      ctx.stroke();

      // Wing spar + nacelles
      ctx.fillStyle = '#334155';
      ctx.fillRect(-3, -r * 1.15, 6.5, r * 2.3);
      ctx.fillStyle = '#06B6D4';
      ctx.beginPath();
      ctx.ellipse(r * 0.56, 0, 3.8, 2.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Cargo bay status (either 1 light vehicle icon OR up to 10 infantry dots)
      for (let i = 0; i < Math.min(5, u.passengers.length); i++) {
        ctx.fillStyle = '#60A5FA';
        ctx.fillRect(-10 + i * 3.5, -3, 2.2, 6);
      }

      // Twin spinning VTOL proprotors on wingtips
      for (const sideY of [-r * 1.12, r * 1.12]) {
        ctx.save();
        ctx.translate(0, sideY);
        ctx.rotate(timeSec * 18 + u.walkPhase);
        ctx.strokeStyle = palette.isDark ? 'rgba(226, 232, 240, 0.78)' : 'rgba(20, 22, 26, 0.78)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-r * 0.65, 0);
        ctx.lineTo(r * 0.65, 0);
        ctx.moveTo(0, -r * 0.65);
        ctx.lineTo(0, r * 0.65);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      // Helicopters (air_transport_heli, air_light_heli, air_attack_heli)
      ctx.fillStyle = bodyColor;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      ctx.ellipse(2, 0, r * 0.78, r * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillRect(-r - 3, -1.6, r * 0.7, 3.2);

      // Cockpit specular highlight
      ctx.fillStyle = u.specId === 'air_attack_heli' ? '#F59E0B' : '#38BDF8';
      ctx.beginPath();
      ctx.ellipse(r * 0.45, 0, 3.5, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();

      if (u.specId === 'air_transport_heli') {
        for (let i = 0; i < 6; i++) {
          ctx.fillStyle = i < u.passengers.length ? '#60A5FA' : '#4B5563';
          ctx.fillRect(-6 + i * 2.5, -2.5, 1.8, 5);
        }
      } else if (u.specId === 'air_light_heli' || u.specId === 'air_attack_heli') {
        ctx.fillStyle = u.specId === 'air_attack_heli' ? '#EF4444' : '#F59E0B';
        ctx.fillRect(-1, -r * 0.72, 5.5, 2.6);
        ctx.fillRect(-1, r * 0.72 - 2.6, 5.5, 2.6);
        if (u.specId === 'air_attack_heli') {
          ctx.fillStyle = '#E5E7EB';
          ctx.fillRect(r * 0.55, -1, 6, 2);
        }
      }

      // Rotor blur disc + rotating blades
      ctx.fillStyle = palette.isDark ? 'rgba(226, 232, 240, 0.08)' : 'rgba(15, 23, 42, 0.06)';
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.15, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.rotate(timeSec * 17 + u.walkPhase);
      ctx.strokeStyle = palette.isDark ? 'rgba(226, 232, 240, 0.76)' : 'rgba(20, 22, 26, 0.76)';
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
