import { UNIT_SPECS } from './catalog';
import { computeFormationPositions } from './combat';
import { distance } from './mapGen';
import type { AiCallbacks, BotCommander } from './ai';
import {
  Building,
  FactionId,
  Headquarter,
  HudNoticeTone,
  MapData,
  TacticalPing,
  TacticalPingKind,
  Unit,
  Vec2,
} from './types';

export const TACTICAL_PING_TTL_SEC = 36;

export const TACTICAL_PING_LABELS: Record<TacticalPingKind, string> = {
  attack: 'АТАКА',
  defend: 'ЗАЩИТА',
  rally: 'СБОР',
};

export const TACTICAL_PING_COLORS: Record<TacticalPingKind, string> = {
  attack: '#EF4444',
  defend: '#3B82F6',
  rally: '#F59E0B',
};

export interface ClassifiedPingTarget {
  kind: TacticalPingKind;
  x: number;
  y: number;
  targetFaction: FactionId | null;
  targetEntityId: string | null;
  targetKind: 'unit' | 'building' | 'hq' | null;
}

export interface BotRadioReport {
  faction: FactionId;
  message: string;
  tone: HudNoticeTone;
}

export function classifyContextPingAt(
  wx: number,
  wy: number,
  hqs: Headquarter[],
  buildings: Building[],
  units: Unit[],
  isHostile: (a: FactionId, b: FactionId) => boolean,
  explicitKind?: TacticalPingKind
): ClassifiedPingTarget {
  // Check HQs (hostile first when explicit='attack', or nearest)
  let bestHq: { hq: Headquarter; dist: number; hostile: boolean } | null = null;
  for (const hq of hqs) {
    if (hq.destroyed) continue;
    const d = distance(wx, wy, hq.x, hq.y);
    if (d <= hq.radius + 46) {
      const hostile = isHostile('player', hq.faction);
      if (!bestHq || d < bestHq.dist) {
        bestHq = { hq, dist: d, hostile };
      }
    }
  }

  let bestUnit: { unit: Unit; dist: number; hostile: boolean } | null = null;
  for (const u of units) {
    if (u.hp <= 0 || u.boardedInId) continue;
    const spec = UNIT_SPECS[u.specId];
    const d = distance(wx, wy, u.x, u.y);
    if (d <= spec.radius + 26) {
      const hostile = isHostile('player', u.faction);
      if (!bestUnit || d < bestUnit.dist) {
        bestUnit = { unit: u, dist: d, hostile };
      }
    }
  }

  let bestBld: { bld: Building; dist: number; hostile: boolean } | null = null;
  for (const b of buildings) {
    if (b.hp <= 0 || b.isRuin) continue;
    const d = distance(wx, wy, b.x, b.y);
    if (d <= b.radius + 24) {
      const hostile = isHostile('player', b.faction);
      if (!bestBld || d < bestBld.dist) {
        bestBld = { bld: b, dist: d, hostile };
      }
    }
  }

  // If explicit kind is provided, snap entity metadata when matching alignment
  if (explicitKind) {
    if (explicitKind === 'attack') {
      if (bestUnit?.hostile) {
        return {
          kind: 'attack',
          x: bestUnit.unit.x,
          y: bestUnit.unit.y,
          targetFaction: bestUnit.unit.faction,
          targetEntityId: bestUnit.unit.id,
          targetKind: 'unit',
        };
      }
      if (bestBld?.hostile) {
        return {
          kind: 'attack',
          x: bestBld.bld.x,
          y: bestBld.bld.y,
          targetFaction: bestBld.bld.faction,
          targetEntityId: bestBld.bld.id,
          targetKind: 'building',
        };
      }
      if (bestHq?.hostile) {
        return {
          kind: 'attack',
          x: bestHq.hq.x,
          y: bestHq.hq.y,
          targetFaction: bestHq.hq.faction,
          targetEntityId: bestHq.hq.id,
          targetKind: 'hq',
        };
      }
    } else if (explicitKind === 'defend') {
      if (bestHq && !bestHq.hostile) {
        return {
          kind: 'defend',
          x: bestHq.hq.x,
          y: bestHq.hq.y,
          targetFaction: bestHq.hq.faction,
          targetEntityId: bestHq.hq.id,
          targetKind: 'hq',
        };
      }
      if (bestUnit && !bestUnit.hostile) {
        return {
          kind: 'defend',
          x: bestUnit.unit.x,
          y: bestUnit.unit.y,
          targetFaction: bestUnit.unit.faction,
          targetEntityId: bestUnit.unit.id,
          targetKind: 'unit',
        };
      }
      if (bestBld && !bestBld.hostile) {
        return {
          kind: 'defend',
          x: bestBld.bld.x,
          y: bestBld.bld.y,
          targetFaction: bestBld.bld.faction,
          targetEntityId: bestBld.bld.id,
          targetKind: 'building',
        };
      }
    }
    return {
      kind: explicitKind,
      x: wx,
      y: wy,
      targetFaction: null,
      targetEntityId: null,
      targetKind: null,
    };
  }

  // Contextual classification for Alt + LMB
  if (bestUnit) {
    return {
      kind: bestUnit.hostile ? 'attack' : 'defend',
      x: bestUnit.unit.x,
      y: bestUnit.unit.y,
      targetFaction: bestUnit.unit.faction,
      targetEntityId: bestUnit.unit.id,
      targetKind: 'unit',
    };
  }
  if (bestHq) {
    return {
      kind: bestHq.hostile ? 'attack' : 'defend',
      x: bestHq.hq.x,
      y: bestHq.hq.y,
      targetFaction: bestHq.hq.faction,
      targetEntityId: bestHq.hq.id,
      targetKind: 'hq',
    };
  }
  if (bestBld) {
    return {
      kind: bestBld.hostile ? 'attack' : 'defend',
      x: bestBld.bld.x,
      y: bestBld.bld.y,
      targetFaction: bestBld.bld.faction,
      targetEntityId: bestBld.bld.id,
      targetKind: 'building',
    };
  }

  return {
    kind: 'rally',
    x: wx,
    y: wy,
    targetFaction: null,
    targetEntityId: null,
    targetKind: null,
  };
}

function measureHqThreat(
  myHq: Headquarter,
  units: Unit[],
  isHostile: (a: FactionId, b: FactionId) => boolean
): { threatScore: number; nearestThreatDist: number } {
  let threatScore = 0;
  let nearestThreatDist = Infinity;
  for (const u of units) {
    if (u.hp <= 0 || u.boardedInId) continue;
    if (!isHostile(myHq.faction, u.faction)) continue;
    const d = distance(u.x, u.y, myHq.x, myHq.y);
    if (d < 440) {
      const spec = UNIT_SPECS[u.specId];
      const w = d < 260 ? 1.35 : 1.0;
      threatScore += spec.cost * w;
      if (d < nearestThreatDist) nearestThreatDist = d;
    }
  }
  return { threatScore, nearestThreatDist };
}

function getAlliedCombatUnits(faction: FactionId, units: Unit[]): Unit[] {
  return units.filter((u) => {
    if (u.faction !== faction || u.hp <= 0 || u.boardedInId) return false;
    const spec = UNIT_SPECS[u.specId];
    if (spec.canRepair || spec.transportCapacity) return false;
    return true;
  });
}

function dispatchUnitsToPoint(
  units: Unit[],
  dest: Vec2,
  ping: TacticalPing,
  hqs: Headquarter[],
  buildings: Building[],
  allUnits: Unit[],
  isHostile: (a: FactionId, b: FactionId) => boolean,
  cb: AiCallbacks
) {
  if (units.length === 0) return;

  // Prefer direct engagement if player pinged a concrete hostile entity or attack zone
  if (ping.kind === 'attack' && ping.areaRect) {
    const r = ping.areaRect;
    const isEnemyInZone = (x: number, y: number, faction: FactionId) =>
      units.length > 0 &&
      isHostile(units[0].faction, faction) &&
      x >= r.x1 &&
      x <= r.x2 &&
      y >= r.y1 &&
      y <= r.y2;

    const zUnit = allUnits
      .filter((u) => u.hp > 0 && !u.boardedInId && isEnemyInZone(u.x, u.y, u.faction))
      .sort((a, b) => distance(a.x, a.y, ping.x, ping.y) - distance(b.x, b.y, ping.x, ping.y))[0];
    if (zUnit) {
      cb.orderAttackUnit(units, zUnit);
      return;
    }
    const zBld = buildings.find(
      (b) => b.hp > 0 && !b.isRuin && isEnemyInZone(b.x, b.y, b.faction)
    );
    if (zBld) {
      cb.orderAttackBuilding(units, zBld);
      return;
    }
    const zHq = hqs.find((h) => !h.destroyed && isEnemyInZone(h.x, h.y, h.faction));
    if (zHq) {
      cb.orderAttackHq(units, zHq);
      return;
    }
  }

  if (ping.kind === 'attack' && ping.targetEntityId) {
    if (ping.targetKind === 'unit') {
      const targetU = allUnits.find(
        (u) => u.id === ping.targetEntityId && u.hp > 0 && !u.boardedInId
      );
      if (targetU) {
        cb.orderAttackUnit(units, targetU);
        return;
      }
    } else if (ping.targetKind === 'building') {
      const targetB = buildings.find(
        (b) => b.id === ping.targetEntityId && b.hp > 0 && !b.isRuin
      );
      if (targetB) {
        cb.orderAttackBuilding(units, targetB);
        return;
      }
    } else if (ping.targetKind === 'hq') {
      const targetH = hqs.find((h) => h.id === ping.targetEntityId && !h.destroyed);
      if (targetH) {
        cb.orderAttackHq(units, targetH);
        return;
      }
    }
  }

  const cx = units.reduce((s, u) => s + u.x, 0) / units.length;
  const cy = units.reduce((s, u) => s + u.y, 0) / units.length;
  const facing = Math.atan2(dest.y - cy, dest.x - cx);
  const slots = computeFormationPositions(dest, facing, units, 'line', 34);

  const targetHq =
    ping.kind === 'attack' && ping.targetFaction
      ? hqs.find((h) => h.faction === ping.targetFaction && !h.destroyed)
      : undefined;

  for (const u of units) {
    const slot = slots.get(u.id) ?? dest;
    cb.orderAttackMove([u], slot.x, slot.y, targetHq);
  }
}

/**
 * Coordinates living allied bots in Team mode in response to a player tactical ping,
 * dispatching forces smartly without suicidally stripping undefended bases, and
 * emits concise team radio acknowledgments / refusals.
 */
export function coordinateAlliedBotsOnPing(params: {
  ping: TacticalPing;
  bots: BotCommander[];
  hqs: Headquarter[];
  units: Unit[];
  buildings: Building[];
  map: MapData;
  isHostile: (a: FactionId, b: FactionId) => boolean;
  cb: AiCallbacks;
}): BotRadioReport[] {
  const { ping, bots, hqs, units, buildings, map, isHostile, cb } = params;
  const allies = bots
    .map((bot) => {
      const hq = hqs.find((h) => h.faction === bot.faction && !h.destroyed);
      if (!hq || isHostile('player', bot.faction)) return null;
      const distToPing = distance(hq.x, hq.y, ping.x, ping.y);
      const { threatScore } = measureHqThreat(hq, units, isHostile);
      const underSiege = threatScore >= 34 || (hq.hp < hq.maxHp * 0.72 && threatScore >= 14);
      const combatUnits = getAlliedCombatUnits(bot.faction, units);
      return { bot, hq, distToPing, threatScore, underSiege, combatUnits };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => a.distToPing - b.distToPing);

  if (allies.length === 0) return [];

  const reports: BotRadioReport[] = [];
  const maxRespondDist = Math.max(1500, map.width * 0.56);
  let defendersCommitted = 0;

  for (let i = 0; i < allies.length; i++) {
    const { bot, hq, distToPing, underSiege, combatUnits } = allies[i];
    bot.lastHandledPingId = ping.id;
    const expiresAt = bot.internalTime + ping.ttl;

    if (ping.kind === 'attack') {
      if (underSiege) {
        reports.push({
          faction: bot.faction,
          message: 'Не могу поддержать атаку — отбиваю штурм своей базы!',
          tone: 'warning',
        });
        continue;
      }

      bot.activePingOrder = {
        pingId: ping.id,
        kind: 'attack',
        x: ping.x,
        y: ping.y,
        expiresAt,
        targetFaction: ping.targetFaction ?? null,
        areaRect: ping.areaRect ?? null,
      };
      if (ping.targetFaction) {
        bot.preferredTargetFaction = ping.targetFaction;
        bot.targetStickinessTimer = 20;
      }

      // Keep dedicated AA patrol units on perimeter unless target is air, gather free strike units
      const freeStrike = combatUnits.filter(
        (u) =>
          u.order !== 'patrol' &&
          (u.order === 'idle' ||
            u.order === 'move' ||
            u.order === 'attack_move' ||
            u.order === 'attack_hq')
      );

      // Leave 1 base guard if bot has >= 4 units
      const dispatchList =
        freeStrike.length >= 4 ? freeStrike.slice(0, freeStrike.length - 1) : freeStrike;

      if (dispatchList.length >= 2) {
        dispatchUnitsToPoint(
          dispatchList,
          { x: ping.x, y: ping.y },
          ping,
          hqs,
          buildings,
          units,
          isHostile,
          cb
        );
        reports.push({
          faction: bot.faction,
          message: 'Принял, направляю ударную группу на цель!',
          tone: 'info',
        });
      } else {
        reports.push({
          faction: bot.faction,
          message: 'Принял цель — формирую силы для удара!',
          tone: 'info',
        });
      }
      continue;
    }

    if (ping.kind === 'defend') {
      if (distToPing > maxRespondDist) {
        if (i === 0) {
          reports.push({
            faction: bot.faction,
            message: 'Слишком далеко от моего сектора — не успею на перехват!',
            tone: 'warning',
          });
        }
        continue;
      }

      if (underSiege) {
        reports.push({
          faction: bot.faction,
          message: 'Не могу помочь — сам под плотным огнём у базы!',
          tone: 'warning',
        });
        continue;
      }

      // Limit automatic distress draw to nearest 2 capable allies so whole coalition doesn't abandon lanes
      if (defendersCommitted >= 2) continue;

      const available = combatUnits
        .filter((u) => u.order !== 'patrol')
        .sort((a, b) => distance(a.x, a.y, ping.x, ping.y) - distance(b.x, b.y, ping.x, ping.y));

      if (available.length === 0) {
        reports.push({
          faction: bot.faction,
          message: 'Свободных резервов пока нет — коплю войска на базе.',
          tone: 'info',
        });
        continue;
      }

      // Never strip own base bare: keep >=1 defender when >=3 units, send ~60% reserve
      const minHomeGuard = combatUnits.length >= 3 ? 1 : 0;
      const sendCount = Math.max(
        1,
        Math.min(available.length - minHomeGuard, Math.ceil(available.length * 0.65))
      );
      const reserves = available.slice(0, Math.max(1, sendCount));

      bot.activePingOrder = {
        pingId: ping.id,
        kind: 'defend',
        x: ping.x,
        y: ping.y,
        expiresAt,
      };
      dispatchUnitsToPoint(
        reserves,
        { x: ping.x, y: ping.y },
        ping,
        hqs,
        buildings,
        units,
        isHostile,
        cb
      );
      defendersCommitted++;
      reports.push({
        faction: bot.faction,
        message: 'Иду на помощь, перебрасываю резервы в сектор!',
        tone: 'milestone',
      });
      continue;
    }

    // ping.kind === 'rally'
    if (underSiege) {
      reports.push({
        faction: bot.faction,
        message: 'Не могу отойти к точке сбора — защищаю штаб!',
        tone: 'warning',
      });
      continue;
    }

    if (distToPing > maxRespondDist * 1.15) continue;

    bot.activePingOrder = {
      pingId: ping.id,
      kind: 'rally',
      x: ping.x,
      y: ping.y,
      expiresAt,
    };

    const rallyForce = combatUnits.filter(
      (u) =>
        u.order !== 'patrol' &&
        (u.order === 'idle' || u.order === 'move' || u.order === 'attack_move')
    );
    const keepHome = rallyForce.length >= 3 ? 1 : 0;
    const toRally = rallyForce.slice(0, rallyForce.length - keepHome);

    if (toRally.length > 0) {
      // Offset slightly per bot index so coalition armies stage around beacon instead of stacking
      const angle = (bot.index % 6) * ((Math.PI * 2) / 6);
      const rallySpot = {
        x: Math.max(70, Math.min(map.width - 70, ping.x + Math.cos(angle) * 44)),
        y: Math.max(70, Math.min(map.height - 70, ping.y + Math.sin(angle) * 44)),
      };
      dispatchUnitsToPoint(toRally, rallySpot, ping, hqs, buildings, units, isHostile, cb);
      reports.push({
        faction: bot.faction,
        message: 'Принял, подтягиваю силы к точке сбора!',
        tone: 'info',
      });
    } else {
      reports.push({
        faction: bot.faction,
        message: 'Точка сбора принята — направлю туда новые отряды!',
        tone: 'info',
      });
    }
  }

  // Cap per-ping radio chatter to 3 crisp lines so the notice ladder stays readable
  if (reports.length <= 3) return reports;
  const prioritized = [
    ...reports.filter((r) => r.tone === 'milestone'),
    ...reports.filter((r) => r.tone === 'warning'),
    ...reports.filter((r) => r.tone === 'info'),
  ];
  return prioritized.slice(0, 3);
}
