import {
  DamageType,
  ArmorClass,
  HeatFlare,
  NukeFlashEvent,
  Projectile,
  ScorchMark,
  TreadTrack,
  Unit,
  VehicleWreck,
} from './types';
import { UNIT_SPECS } from './catalog';

export const MAX_VEHICLE_WRECKS = 36;
export const MAX_TREAD_TRACKS = 180;
export const MAX_HEAT_FLARES = 64;

/**
 * Computes projectile parabolic elevation above straight ground-projected path.
 * Used both for projectile visual height and for syncing its ground shadow.
 */
export function computeProjectileArcElevation(p: Projectile): number {
  const t = Math.max(0, Math.min(1, p.progress));
  if (p.projectileKind === 'nuke_missile') {
    return Math.sin(t * Math.PI) * (p.maxArcHeight ?? 145);
  }
  if (p.projectileKind === 'cruise_missile' || p.projectileKind === 'tactical_missile') {
    return Math.sin(t * Math.PI) * (p.maxArcHeight ?? 76);
  }
  if (p.projectileKind === 'bomb') {
    // Dropped from altitude and accelerates downward toward impact
    const startDrop = p.maxArcHeight ?? 48;
    return startDrop * (1 - t * t);
  }
  if (!p.arcing) return 0;
  const defaultHeight =
    p.projectileKind === 'shell'
      ? 52
      : p.projectileKind === 'grenade'
        ? 30
        : p.projectileKind === 'rocket'
          ? 38
          : 34;
  const arcH = p.maxArcHeight ?? defaultHeight;
  if (p.projectileKind === 'rocket' && arcH >= 100) {
    // Steep initial ascent "into the sky" (TOS-1 thermobaric salvo arc)
    return Math.sin(Math.pow(t, 0.72) * Math.PI) * arcH;
  }
  return Math.sin(t * Math.PI) * arcH;
}

/**
 * Returns true when light kinetic bullets ping harmlessly off heavy tank armor
 * (triggering bright ricochet spark sprays).
 */
export function shouldTriggerArmorRicochet(
  damageType: DamageType,
  armorClass: ArmorClass
): boolean {
  return damageType === 'kinetic' && armorClass === 'heavy';
}

export function createVehicleWreck(
  u: Unit,
  factionColor: string
): VehicleWreck | null {
  const spec = UNIT_SPECS[u.specId];
  if (!spec || spec.category === 'infantry') return null;
  return {
    id: `wreck_${u.id}`,
    specId: u.specId,
    x: u.x,
    y: u.y,
    angle: u.angle,
    radius: spec.radius,
    color: factionColor,
    life: 24,
    maxLife: 24,
    smokeTimer: 0.1,
  };
}

export function stepVehicleWrecks(
  wrecks: VehicleWreck[],
  dt: number,
  emitSmoke: (x: number, y: number, radius: number) => void
): VehicleWreck[] {
  if (wrecks.length === 0) return wrecks;
  const out: VehicleWreck[] = [];
  for (const w of wrecks) {
    w.life -= dt;
    if (w.life <= 0) continue;
    w.smokeTimer -= dt;
    if (w.smokeTimer <= 0 && w.life > 3.5) {
      w.smokeTimer = 0.34 + Math.random() * 0.25;
      emitSmoke(w.x, w.y, w.radius);
    }
    out.push(w);
  }
  if (out.length > MAX_VEHICLE_WRECKS) {
    out.splice(0, out.length - MAX_VEHICLE_WRECKS);
  }
  return out;
}

export function pushTreadTrack(
  tracks: TreadTrack[],
  x: number,
  y: number,
  angle: number,
  width: number
) {
  if (tracks.length >= MAX_TREAD_TRACKS) {
    tracks.shift();
  }
  tracks.push({
    x,
    y,
    angle,
    width,
    alpha: 0.42,
  });
}

export function stepTreadTracks(tracks: TreadTrack[], dt: number): TreadTrack[] {
  if (tracks.length === 0) return tracks;
  const out: TreadTrack[] = [];
  for (const tr of tracks) {
    tr.alpha -= dt * 0.045;
    if (tr.alpha > 0.03) out.push(tr);
  }
  return out;
}

export function pushHeatFlares(
  flares: HeatFlare[],
  x: number,
  y: number,
  headingAngle: number,
  count = 3
) {
  const perp = headingAngle + Math.PI / 2;
  for (let i = 0; i < count; i++) {
    if (flares.length >= MAX_HEAT_FLARES) {
      flares.shift();
    }
    const side = i % 2 === 0 ? 1 : -1;
    const spread = (Math.random() - 0.5) * 0.6;
    const a = perp * 1 + (side > 0 ? 0 : Math.PI) + spread - headingAngle * 0 + (side > 0 ? perp : perp + Math.PI) * 0;
    const ejectAngle = headingAngle + (side * Math.PI) / 2 + Math.PI * 0.28 + spread;
    const spd = 65 + Math.random() * 45;
    void a;
    flares.push({
      x,
      y,
      vx: Math.cos(ejectAngle) * spd,
      vy: Math.sin(ejectAngle) * spd,
      life: 1.15,
      maxLife: 1.15,
    });
  }
}

export function stepHeatFlares(
  flares: HeatFlare[],
  dt: number,
  emitFlareSmoke?: (x: number, y: number) => void
): HeatFlare[] {
  if (flares.length === 0) return flares;
  const out: HeatFlare[] = [];
  for (const f of flares) {
    f.life -= dt;
    if (f.life <= 0) continue;
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    f.vx *= 0.94;
    f.vy *= 0.94;
    if (emitFlareSmoke && Math.random() < 0.35) {
      emitFlareSmoke(f.x, f.y);
    }
    out.push(f);
  }
  return out;
}

export function stepNukeFlashes(
  flashes: NukeFlashEvent[],
  dt: number
): NukeFlashEvent[] {
  if (flashes.length === 0) return flashes;
  const out: NukeFlashEvent[] = [];
  for (const nf of flashes) {
    nf.timer -= dt;
    if (nf.timer > 0) out.push(nf);
  }
  return out;
}

export function stepScorchMarks(marks: ScorchMark[], dt: number) {
  for (const m of marks) {
    if (m.isNuclear) {
      m.age = (m.age ?? 0) + dt;
    }
  }
}
