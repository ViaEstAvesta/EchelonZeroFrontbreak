import { getHqTurretStats } from './catalog';
import {
  Building,
  DamageType,
  Headquarter,
  HqBranchId,
  HqFinalId,
  SkyAltitude,
  TargetDomain,
} from './types';

export interface HqBranchSpec {
  id: HqBranchId;
  name: string;
  shortName: string;
  unlockEconLevel: 2;
  accent: string;
  summary: string;
  detail: string;
  finals: [HqFinalId, HqFinalId];
}

export interface HqFinalSpec {
  id: HqFinalId;
  branch: HqBranchId;
  name: string;
  shortName: string;
  unlockEconLevel: 4;
  accent: string;
  summary: string;
  detail: string;
  activeAbilityName?: string;
  activeAbilityHint?: string;
  activeCooldownSec?: number;
}

export const HQ_BRANCH_SPECS: Record<HqBranchId, HqBranchSpec> = {
  bastion: {
    id: 'bastion',
    name: 'Бастион',
    shortName: 'Бастион',
    unlockEconLevel: 2,
    accent: '#3B82F6',
    summary: 'Спаренная автопушка + базовое ПВО',
    detail: 'Перекрывает подступы к штабу плотным огнём и сбивает вертолёты и штурмовики.',
    finals: ['bastion_citadel', 'bastion_aegis'],
  },
  barrage: {
    id: 'barrage',
    name: 'Шквал',
    shortName: 'Шквал',
    unlockEconLevel: 2,
    accent: '#F97316',
    summary: 'Ракетная батарея средней дальности',
    detail: 'Залпы навесных фугасных ракет по наступающим скоплениям и технике.',
    finals: ['barrage_salvo', 'barrage_tactical'],
  },
  command: {
    id: 'command',
    name: 'Командный узел',
    shortName: 'Командный',
    unlockEconLevel: 2,
    accent: '#10B981',
    summary: 'Сфера влияния +35% и обзор штаба',
    detail: 'Раздвигает границы застройки, усиливает контроль карты и открывает тыловую разведку.',
    finals: ['command_industry', 'command_orbital'],
  },
};

export const HQ_BRANCH_LIST: HqBranchSpec[] = [
  HQ_BRANCH_SPECS.bastion,
  HQ_BRANCH_SPECS.barrage,
  HQ_BRANCH_SPECS.command,
];

export const HQ_FINAL_SPECS: Record<HqFinalId, HqFinalSpec> = {
  bastion_citadel: {
    id: 'bastion_citadel',
    branch: 'bastion',
    name: 'Цитадель',
    shortName: 'Цитадель',
    unlockEconLevel: 4,
    accent: '#2563EB',
    summary: '+Броня штаба, ПТ-пушка и ремонт построек',
    detail: 'Увеличивает запас прочности (+600 HP), снижает входящий урон на 38%, ставит ПТ-пушку и чинит ближайшие укрепления.',
  },
  bastion_aegis: {
    id: 'bastion_aegis',
    branch: 'bastion',
    name: 'Купол ПРО',
    shortName: 'Купол ПРО',
    unlockEconLevel: 4,
    accent: '#06B6D4',
    summary: 'Всевысотное ЗРК и перехват ракет',
    detail: 'Сбивает авиацию всех 3 высот и активно перехватывает подлетающие тактические ракеты, РСЗО, ТОС и ПТУР в куполе 290px.',
  },
  barrage_salvo: {
    id: 'barrage_salvo',
    branch: 'barrage',
    name: 'Залповая батарея',
    shortName: 'Залп',
    unlockEconLevel: 4,
    accent: '#EA580C',
    summary: 'Дальнобойные ракеты по скоплениям и Прокси',
    detail: 'Автоматически накрывает плотные группы врагов на дистанции 560px и работает по Прокси-зонам союзников.',
  },
  barrage_tactical: {
    id: 'barrage_tactical',
    branch: 'barrage',
    name: 'Тактический комплекс',
    shortName: 'Такт. ракета',
    unlockEconLevel: 4,
    accent: '#DC2626',
    summary: 'Тяжёлая ракета в любую точку или Прокси',
    detail: 'Запускает сверхмощную тактическую ракету (240 ур., сплэш 95) по цели на всей карте или в Прокси-зону.',
    activeAbilityName: 'Запуск ракеты',
    activeAbilityHint: 'Укажите цель на карте или в активной Прокси-зоне',
    activeCooldownSec: 22,
  },
  command_industry: {
    id: 'command_industry',
    branch: 'command',
    name: 'Военпром',
    shortName: 'Военпром',
    unlockEconLevel: 4,
    accent: '#059669',
    summary: '+1.5 з/с дохода и стройка 1.65x в сфере',
    detail: 'Ускоряет экономику (+1.5 баз. дохода/с) и строительство всех укреплений в сфере влияния на 65%.',
  },
  command_orbital: {
    id: 'command_orbital',
    branch: 'command',
    name: 'Орбитальный наводчик',
    shortName: 'Орбита',
    unlockEconLevel: 4,
    accent: '#14B8A6',
    summary: 'Спутниковая Прокси-зона и радар диверсантов',
    detail: 'Открывает Прокси-метку на 15 сек в любой точке карты и постоянно раскрывает скрытых диверсантов вокруг штаба.',
    activeAbilityName: 'Орбитальный скан',
    activeAbilityHint: 'Открыть Прокси-зону (15с) в любой точке карты с подсветкой диверсантов',
    activeCooldownSec: 26,
  },
};

export interface ResolvedHqCombatProfile {
  turretRange: number;
  turretReload: number;
  turretDamage: number;
  turretDamageType: DamageType;
  turretTargetDomain: TargetDomain;
  turretAltitudes?: SkyAltitude[];
  turretSplash: number;
  turretArcing: boolean;
  turretBurstCount: number;
  turretProjectileSpeed: number;
  proDomeRadius: number;
  proInterceptCooldown: number;
  buildingRepairPerSec: number;
  buildingRepairRadius: number;
  armorDamageMult: number;
  territoryMult: number;
  visionRange: number;
  stealthRadarRadius: number;
  incomeBonusBase: number;
  buildSpeedMult: number;
  proxyBoosted: boolean;
}

export function getHqBranchCompatibility(branch: HqBranchId, final: HqFinalId): boolean {
  return HQ_FINAL_SPECS[final].branch === branch;
}

export function getHqTerritoryMultiplier(hq: Pick<Headquarter, 'hqBranch'>): number {
  return hq.hqBranch === 'command' ? 1.35 : 1.0;
}

export function getHqVisionRange(hq: Pick<Headquarter, 'hqBranch' | 'hqFinal'>): number {
  let base = 290;
  if (hq.hqBranch === 'command') base += 130;
  if (hq.hqFinal === 'command_orbital') base += 70;
  return base;
}

export function getHqCombatProfile(hq: Headquarter): ResolvedHqCombatProfile {
  const base = getHqTurretStats(hq.econLevel);
  const profile: ResolvedHqCombatProfile = {
    turretRange: base.range,
    turretReload: base.reload,
    turretDamage: base.damage,
    turretDamageType: 'kinetic',
    turretTargetDomain: 'both',
    turretAltitudes: ['low'],
    turretSplash: 0,
    turretArcing: false,
    turretBurstCount: 1,
    turretProjectileSpeed: 640,
    proDomeRadius: 0,
    proInterceptCooldown: 0,
    buildingRepairPerSec: 0,
    buildingRepairRadius: 0,
    armorDamageMult: 1.0,
    territoryMult: getHqTerritoryMultiplier(hq),
    visionRange: getHqVisionRange(hq),
    stealthRadarRadius: 0,
    incomeBonusBase: 0,
    buildSpeedMult: 1.0,
    proxyBoosted: false,
  };

  if (hq.hqBranch === 'bastion') {
    profile.turretRange = Math.max(base.range + 35, 260);
    profile.turretReload = Math.max(0.38, base.reload * 0.56);
    profile.turretDamage = Math.round(base.damage * 1.15);
    profile.turretDamageType = 'kinetic';
    profile.turretTargetDomain = 'both';
    profile.turretAltitudes = ['low', 'medium'];
    profile.turretProjectileSpeed = 700;
  } else if (hq.hqBranch === 'barrage') {
    profile.turretRange = Math.max(base.range + 95, 340);
    profile.turretReload = 2.5;
    profile.turretDamage = 32;
    profile.turretDamageType = 'explosive';
    profile.turretTargetDomain = 'ground';
    profile.turretSplash = 34;
    profile.turretArcing = true;
    profile.turretBurstCount = 2;
    profile.turretProjectileSpeed = 340;
  }

  if (hq.hqFinal === 'bastion_citadel') {
    profile.armorDamageMult = 0.62;
    profile.turretRange = Math.max(profile.turretRange, 300);
    profile.turretReload = 1.05;
    profile.turretDamage = 48;
    profile.turretDamageType = 'ap';
    profile.turretTargetDomain = 'both';
    profile.turretAltitudes = ['low', 'medium'];
    profile.turretSplash = 16;
    profile.turretProjectileSpeed = 590;
    profile.buildingRepairPerSec = 8;
    profile.buildingRepairRadius = 270;
  } else if (hq.hqFinal === 'bastion_aegis') {
    profile.turretRange = Math.max(profile.turretRange, 410);
    profile.turretReload = 0.72;
    profile.turretDamage = 44;
    profile.turretDamageType = 'aa';
    profile.turretTargetDomain = 'both';
    profile.turretAltitudes = ['low', 'medium', 'high'];
    profile.turretSplash = 18;
    profile.turretProjectileSpeed = 760;
    profile.proDomeRadius = 290;
    profile.proInterceptCooldown = 1.25;
  } else if (hq.hqFinal === 'barrage_salvo') {
    profile.turretRange = 560;
    profile.turretReload = 2.9;
    profile.turretDamage = 38;
    profile.turretDamageType = 'explosive';
    profile.turretTargetDomain = 'ground';
    profile.turretSplash = 48;
    profile.turretArcing = true;
    profile.turretBurstCount = 3;
    profile.turretProjectileSpeed = 355;
    profile.proxyBoosted = true;
  } else if (hq.hqFinal === 'barrage_tactical') {
    profile.turretRange = 390;
    profile.turretReload = 2.2;
    profile.turretDamage = 34;
    profile.turretDamageType = 'explosive';
    profile.turretTargetDomain = 'ground';
    profile.turretSplash = 38;
    profile.turretArcing = true;
    profile.turretBurstCount = 2;
    profile.turretProjectileSpeed = 350;
    profile.proxyBoosted = true;
  } else if (hq.hqFinal === 'command_industry') {
    profile.incomeBonusBase = 1.5;
    profile.buildSpeedMult = 1.65;
  } else if (hq.hqFinal === 'command_orbital') {
    profile.stealthRadarRadius = 360;
  }

  return profile;
}

export function canSelectHqBranch(hq: Headquarter, branch: HqBranchId): boolean {
  if (hq.destroyed) return false;
  if (hq.econLevel < 2) return false;
  if (hq.hqBranch) return false;
  return Boolean(HQ_BRANCH_SPECS[branch]);
}

export function canSelectHqFinal(hq: Headquarter, final: HqFinalId): boolean {
  if (hq.destroyed) return false;
  if (hq.econLevel < 4) return false;
  if (!hq.hqBranch) return false;
  if (hq.hqFinal) return false;
  return getHqBranchCompatibility(hq.hqBranch, final);
}

export function applyHqFinalSelection(hq: Headquarter, final: HqFinalId): boolean {
  if (!canSelectHqFinal(hq, final)) return false;
  hq.hqFinal = final;
  if (final === 'bastion_citadel') {
    hq.maxHp += 600;
    hq.hp = Math.min(hq.maxHp, hq.hp + 600);
  }
  return true;
}

export function repairNearbyBuildingsFromCitadel(
  hq: Headquarter,
  buildings: Building[],
  dt: number
): Building[] {
  if (hq.destroyed || hq.hqFinal !== 'bastion_citadel') return [];
  const profile = getHqCombatProfile(hq);
  const repaired: Building[] = [];
  for (const b of buildings) {
    if (b.isRuin || b.underConstruction || b.hp <= 0 || b.hp >= b.maxHp) continue;
    if (b.faction !== hq.faction) continue;
    if (Math.hypot(b.x - hq.x, b.y - hq.y) <= profile.buildingRepairRadius) {
      b.hp = Math.min(b.maxHp, b.hp + profile.buildingRepairPerSec * dt);
      repaired.push(b);
    }
  }
  return repaired;
}
