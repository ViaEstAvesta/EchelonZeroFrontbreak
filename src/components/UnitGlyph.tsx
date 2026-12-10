import { UNIT_SPECS } from '../game/catalog';
import { UnitId } from '../game/types';

interface UnitGlyphProps {
  specId: UnitId;
  accentColor: string;
  bodyColor: string;
  size?: number;
  className?: string;
}

export function UnitGlyph({
  specId,
  accentColor,
  bodyColor,
  size = 20,
  className = '',
}: UnitGlyphProps) {
  const spec = UNIT_SPECS[specId];

  if (spec.category === 'infantry') {
    const isHeavy =
      specId === 'inf_mg' ||
      specId === 'inf_rpg' ||
      specId === 'inf_atgm' ||
      specId === 'inf_manpads' ||
      specId === 'inf_flamer';
    const r = isHeavy ? 6.1 : 5.4;

    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 28 28"
        fill="none"
        aria-hidden="true"
        className={className}
      >
        <g transform="translate(13, 14) rotate(-25)">
          {specId === 'inf_saboteur' && (
            <circle
              cx={0}
              cy={0}
              r={r + 2.4}
              stroke="#38BDF8"
              strokeWidth={1.1}
              strokeDasharray="2.5 2"
              opacity={0.75}
            />
          )}
          <ellipse cx={0} cy={0} rx={r * 0.78} ry={r * 1.18} fill="#334155" />
          <circle
            cx={0}
            cy={0}
            r={r * 0.88}
            fill={bodyColor}
            stroke={accentColor}
            strokeWidth={2}
          />
          {specId === 'inf_scout' && (
            <>
              <rect x={1.5} y={-1.4} width={2.2} height={2.8} fill="#38BDF8" />
              <rect x={2.8} y={-1.0} width={7.2} height={2.0} rx={0.6} fill="#CBD5E1" />
            </>
          )}
          {specId === 'inf_specops' && (
            <>
              <rect x={-3.2} y={-2.8} width={2.5} height={5.6} rx={0.5} fill={accentColor} />
              <rect x={2} y={-1.3} width={9} height={2.6} rx={0.7} fill="#E5E7EB" />
            </>
          )}
          {specId === 'inf_mg' && (
            <>
              <rect x={-4.5} y={-3.4} width={3.2} height={6.8} rx={0.6} fill="#4B5563" />
              <rect x={1.8} y={-1.7} width={10.5} height={3.4} rx={0.8} fill="#D1D5DB" />
              <path d="M8.5 -3L11 -1.3M8.5 3L11 1.3" stroke="#9CA3AF" strokeWidth={1.1} />
            </>
          )}
          {specId === 'inf_rpg' && (
            <>
              <rect x={-3.5} y={-2.1} width={11.5} height={4.0} rx={0.8} fill="#F59E0B" />
              <polygon points="8,-2.6 12,0 8,2.6" fill="#EF4444" />
            </>
          )}
          {specId === 'inf_sniper' && (
            <>
              <path
                d="M -1 -5.6 A 5.6 5.6 0 0 0 -1 5.6"
                stroke="#22C55E"
                strokeWidth={1.3}
              />
              <rect x={1.8} y={-0.9} width={13} height={1.8} rx={0.6} fill="#E5E7EB" />
              <rect x={4.5} y={-1.9} width={3.5} height={1.1} fill="#38BDF8" />
            </>
          )}
          {specId === 'inf_flamer' && (
            <>
              <rect x={-5.8} y={-3.8} width={2.8} height={3.3} rx={0.5} fill="#F97316" />
              <rect x={-5.8} y={0.5} width={2.8} height={3.3} rx={0.5} fill="#F97316" />
              <rect x={1.8} y={-1.9} width={8.8} height={3.8} rx={0.9} fill="#F59E0B" />
            </>
          )}
          {specId === 'inf_medic' && (
            <>
              <rect x={-1} y={-3.1} width={2} height={6.2} fill="#22C55E" />
              <rect x={-3.1} y={-1} width={6.2} height={2} fill="#22C55E" />
              <rect x={2.6} y={-0.9} width={5.8} height={1.8} rx={0.5} fill="#CBD5E1" />
            </>
          )}
          {specId === 'inf_engineer' && (
            <>
              <rect x={-5.4} y={-3} width={2.8} height={6} rx={0.5} fill="#F59E0B" />
              <rect x={1.8} y={-1.8} width={7.8} height={3.6} rx={0.8} fill="#FB923C" />
            </>
          )}
          {specId === 'inf_manpads' && (
            <>
              <rect x={-3.5} y={-2.2} width={12.5} height={4.4} rx={0.9} fill="#06B6D4" />
              <circle cx={9.4} cy={0} r={2} fill="#E0F2FE" />
            </>
          )}
          {specId === 'inf_radio' && (
            <>
              <rect x={-5.8} y={-3.2} width={3.2} height={6.4} rx={0.6} fill="#06B6D4" />
              <line x1={-4} y1={0} x2={-8.8} y2={-5.2} stroke="#22D3EE" strokeWidth={1.3} />
              <rect x={2.5} y={-1} width={6.6} height={2} rx={0.5} fill="#E5E7EB" />
            </>
          )}
          {specId === 'inf_atgm' && (
            <>
              <rect x={-2.8} y={-2.5} width={12.5} height={4.8} rx={0.8} fill="#EF4444" />
              <rect x={0.8} y={1.8} width={4} height={2} rx={0.4} fill="#FBBF24" />
            </>
          )}
          {specId === 'inf_saboteur' && (
            <>
              <rect x={1.5} y={-2.4} width={2} height={1.5} fill="#38BDF8" />
              <rect x={1.5} y={0.9} width={2} height={1.5} fill="#38BDF8" />
              <rect x={2.6} y={-1} width={7.8} height={2} rx={0.6} fill="#94A3B8" />
            </>
          )}
        </g>
      </svg>
    );
  }

  if (spec.category === 'vehicle') {
    const isHeavy = specId === 'veh_heavy_tank' || specId === 'veh_tos';
    const isCar = spec.subType === 'car';
    const halfW = isHeavy ? 8.6 : isCar ? 7.0 : 7.8;
    const halfH = isHeavy ? 6.4 : isCar ? 4.9 : 5.6;
    const isWheeled =
      isCar || specId === 'veh_apc' || specId === 'veh_sam' || specId === 'veh_command' || specId === 'veh_mlrs';

    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 28 28"
        fill="none"
        aria-hidden="true"
        className={className}
      >
        <g transform="translate(13.5, 14.5) rotate(-28)">
          {isWheeled ? (
            <>
              <rect x={-halfW + 1} y={-halfH - 1.5} width={3.2} height={1.8} rx={0.5} fill="#0F172A" />
              <rect x={halfW - 4.2} y={-halfH - 1.5} width={3.2} height={1.8} rx={0.5} fill="#0F172A" />
              <rect x={-halfW + 1} y={halfH - 0.3} width={3.2} height={1.8} rx={0.5} fill="#0F172A" />
              <rect x={halfW - 4.2} y={halfH - 0.3} width={3.2} height={1.8} rx={0.5} fill="#0F172A" />
            </>
          ) : (
            <>
              <rect x={-halfW} y={-halfH - 1.5} width={halfW * 2} height={2.4} rx={0.6} fill="#0F172A" />
              <rect x={-halfW} y={halfH - 0.9} width={halfW * 2} height={2.4} rx={0.6} fill="#0F172A" />
            </>
          )}

          {specId === 'veh_howitzer' && (
            <path
              d={`M ${-halfW * 0.55} ${-halfH * 0.7} L ${-halfW * 0.9} ${-halfH - 3} M ${-halfW * 0.55} ${halfH * 0.7} L ${-halfW * 0.9} ${halfH + 3} M ${halfW * 0.45} ${-halfH * 0.7} L ${halfW * 0.75} ${-halfH - 2.6} M ${halfW * 0.45} ${halfH * 0.7} L ${halfW * 0.75} ${halfH + 2.6}`}
              stroke="#F59E0B"
              strokeWidth={1.6}
              strokeLinecap="round"
            />
          )}

          <rect
            x={-halfW}
            y={-halfH}
            width={halfW * 2}
            height={halfH * 2}
            rx={isCar ? 2.8 : 2}
            fill={bodyColor}
            stroke={accentColor}
            strokeWidth={1.9}
          />

          {specId === 'veh_armored_car' && (
            <>
              <circle cx={0} cy={0} r={2.9} fill="#374151" />
              <rect x={1.4} y={-1.0} width={8} height={2.0} rx={0.6} fill="#E5E7EB" />
            </>
          )}
          {specId === 'veh_apc' && (
            <>
              <rect x={-5.5} y={-2.3} width={2.0} height={4.6} rx={0.4} fill="#60A5FA" />
              <rect x={-2.5} y={-2.3} width={2.0} height={4.6} rx={0.4} fill="#60A5FA" />
              <rect x={2} y={-1.1} width={7.8} height={2.2} rx={0.6} fill="#D1D5DB" />
            </>
          )}
          {specId === 'veh_ifv' && (
            <>
              <rect x={-5.5} y={-2.1} width={1.8} height={4.2} rx={0.4} fill="#60A5FA" />
              <circle cx={0.8} cy={0} r={3.4} fill="#374151" />
              <rect x={2} y={-1.1} width={8.8} height={2.2} rx={0.6} fill="#E5E7EB" />
              <rect x={-1.5} y={-4.6} width={5} height={1.8} rx={0.4} fill="#EF4444" />
            </>
          )}
          {specId === 'veh_light_tank' && (
            <>
              <circle cx={0} cy={0} r={3.6} fill="#374151" stroke="#111827" strokeWidth={0.7} />
              <rect x={1.5} y={-1.3} width={9.5} height={2.6} rx={0.7} fill="#E5E7EB" />
            </>
          )}
          {specId === 'veh_sam' && (
            <>
              <rect x={-4} y={-4.2} width={8} height={8.4} rx={1.2} fill="#1E293B" />
              <rect x={-1.5} y={-3.4} width={9.8} height={2.0} rx={0.5} fill="#06B6D4" />
              <rect x={-1.5} y={1.4} width={9.8} height={2.0} rx={0.5} fill="#06B6D4" />
            </>
          )}
          {specId === 'veh_heavy_tank' && (
            <>
              <circle cx={0} cy={0} r={4.8} fill="#334155" stroke="#94A3B8" strokeWidth={0.9} />
              <rect x={1.8} y={-1.6} width={10.5} height={3.2} rx={0.7} fill="#E5E7EB" />
              <rect x={11} y={-2.4} width={2.2} height={4.8} rx={0.4} fill="#E5E7EB" />
            </>
          )}
          {specId === 'veh_mortar' && (
            <>
              <circle cx={-0.8} cy={0} r={4.2} fill="#111827" />
              <rect x={0.4} y={-1.7} width={7.8} height={3.4} rx={0.8} fill="#F59E0B" />
            </>
          )}
          {specId === 'veh_command' && (
            <>
              <rect x={-5.4} y={-1} width={10.8} height={2} fill="#F59E0B" />
              <path d="M -3.5 0 A 3.5 3.5 0 0 1 3.5 0" stroke="#22D3EE" strokeWidth={1.6} />
              <line x1={0} y1={0} x2={0} y2={-4.5} stroke="#22D3EE" strokeWidth={1.3} />
            </>
          )}
          {specId === 'veh_spg' && (
            <>
              <rect x={-5} y={-4} width={8.5} height={8} rx={1.4} fill="#374151" />
              <rect x={1.6} y={-1.4} width={11} height={2.8} rx={0.7} fill="#F59E0B" />
            </>
          )}
          {specId === 'veh_howitzer' && (
            <>
              <rect x={-5.5} y={-4.4} width={9.5} height={8.8} rx={1.4} fill="#292524" />
              <rect x={1.8} y={-1.6} width={12} height={3.2} rx={0.7} fill="#F97316" />
              <rect x={12.4} y={-2.4} width={2.4} height={4.8} rx={0.4} fill="#CBD5E1" />
            </>
          )}
          {specId === 'veh_mlrs' && (
            <>
              <rect x={-5.2} y={-4.4} width={9.5} height={8.8} rx={1.2} fill="#291D18" />
              <rect x={-3.5} y={-3.4} width={10.5} height={1.8} rx={0.4} fill="#F97316" />
              <rect x={-3.5} y={-0.9} width={10.5} height={1.8} rx={0.4} fill="#F97316" />
              <rect x={-3.5} y={1.6} width={10.5} height={1.8} rx={0.4} fill="#F97316" />
            </>
          )}
          {specId === 'veh_tos' && (
            <>
              <rect x={-5.6} y={-4.8} width={10.8} height={9.6} rx={1.5} fill="#3B1814" stroke="#FB923C" strokeWidth={0.9} />
              <rect x={-3.2} y={-3.6} width={9.8} height={2} rx={0.5} fill="#FB923C" />
              <rect x={-3.2} y={-1} width={9.8} height={2} rx={0.5} fill="#FB923C" />
              <rect x={-3.2} y={1.6} width={9.8} height={2} rx={0.5} fill="#FB923C" />
            </>
          )}
        </g>
      </svg>
    );
  }

  // Air category (planes, support jets, gunships, dropships & helicopters)
  const isPlaneShape =
    spec.subType === 'plane' ||
    spec.subType === 'support_plane' ||
    spec.subType === 'gunship';

  if (isPlaneShape) {
    const points =
      specId === 'air_strat_bomber'
        ? '11.5,0 1,-4 -4,-10.5 -9,-8 -7,-2.5 -10,-3.5 -10,3.5 -7,2.5 -9,8 -4,10.5 1,4'
        : specId === 'air_gunship'
          ? '11,-2.5 11,2.5 4,2.8 2,10.5 -4,10.2 -5,2.8 -9.5,4 -9.5,-4 -5,-2.8 -4,-10.2 2,-10.5 4,-2.8'
          : specId === 'air_bomber'
            ? '10.5,0 -3.5,-10 -8.5,-3.2 -8.5,3.2 -3.5,10'
            : specId === 'air_attacker' || specId === 'air_awacs' || specId === 'air_ew'
              ? '10.5,0 1,-9.5 -4.5,-9 -6.5,0 -4.5,9 1,9.5'
              : specId === 'air_interceptor'
                ? '12,0 -2.5,-8.5 -8.5,-5.5 -6.5,0 -8.5,5.5 -2.5,8.5'
                : '11,0 -4,-8.8 -6.5,0 -4,8.8';
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 28 28"
        fill="none"
        aria-hidden="true"
        className={className}
      >
        <g transform="translate(14, 14) rotate(-32)">
          <polygon
            points={points}
            fill={bodyColor}
            stroke={accentColor}
            strokeWidth={1.85}
            strokeLinejoin="round"
          />
          <ellipse
            cx={3.6}
            cy={0}
            rx={3.0}
            ry={1.5}
            fill={
              specId === 'air_fighter' || specId === 'air_interceptor' || specId === 'air_awacs'
                ? '#22D3EE'
                : specId === 'air_ew'
                  ? '#C084FC'
                  : '#F59E0B'
            }
          />
          {specId === 'air_awacs' && (
            <circle cx={-1.8} cy={0} r={3.4} fill="#0F172A" stroke="#22D3EE" strokeWidth={1.3} />
          )}
          {specId === 'air_ew' && (
            <>
              <rect x={-3.5} y={-9.5} width={4.2} height={2} rx={0.6} fill="#A855F7" />
              <rect x={-3.5} y={7.5} width={4.2} height={2} rx={0.6} fill="#A855F7" />
            </>
          )}
          {specId === 'air_gunship' && (
            <>
              <line x1={5} y1={-8.5} x2={5} y2={-4.5} stroke="#E2E8F0" strokeWidth={1.3} />
              <line x1={5} y1={4.5} x2={5} y2={8.5} stroke="#E2E8F0" strokeWidth={1.3} />
              <rect x={-3} y={-6.5} width={2.2} height={4} fill="#F97316" />
            </>
          )}
        </g>
      </svg>
    );
  }

  if (specId === 'air_dropship') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 28 28"
        fill="none"
        aria-hidden="true"
        className={className}
      >
        <g transform="translate(14, 14) rotate(-26)">
          <rect x={-2} y={-10} width={4.5} height={20} rx={1} fill="#334155" />
          <rect
            x={-8.5}
            y={-4.2}
            width={17}
            height={8.4}
            rx={3.5}
            fill={bodyColor}
            stroke={accentColor}
            strokeWidth={1.8}
          />
          <ellipse cx={5} cy={0} rx={2.5} ry={1.7} fill="#06B6D4" />
          <line x1={-4.5} y1={-9.5} x2={5} y2={-9.5} stroke="rgba(226, 232, 240, 0.85)" strokeWidth={1.6} />
          <line x1={-4.5} y1={9.5} x2={5} y2={9.5} stroke="rgba(226, 232, 240, 0.85)" strokeWidth={1.6} />
        </g>
      </svg>
    );
  }

  // Helicopters
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <g transform="translate(14, 14) rotate(-26)">
        <rect x={-10.5} y={-1.3} width={6} height={2.6} rx={0.8} fill={accentColor} />
        <ellipse
          cx={1.5}
          cy={0}
          rx={6.8}
          ry={3.7}
          fill={bodyColor}
          stroke={accentColor}
          strokeWidth={1.8}
        />
        {specId === 'air_transport_heli' && (
          <>
            <rect x={-2.5} y={-1.8} width={1.8} height={3.6} rx={0.4} fill="#60A5FA" />
            <rect x={0.5} y={-1.8} width={1.8} height={3.6} rx={0.4} fill="#60A5FA" />
          </>
        )}
        {(specId === 'air_light_heli' || specId === 'air_attack_heli') && (
          <>
            <rect
              x={-0.6}
              y={-5.6}
              width={4.2}
              height={2}
              rx={0.4}
              fill={specId === 'air_attack_heli' ? '#EF4444' : '#F59E0B'}
            />
            <rect
              x={-0.6}
              y={3.6}
              width={4.2}
              height={2}
              rx={0.4}
              fill={specId === 'air_attack_heli' ? '#EF4444' : '#F59E0B'}
            />
          </>
        )}
        <line
          x1={-7.5}
          y1={-7.5}
          x2={10.5}
          y2={7.5}
          stroke="rgba(226, 232, 240, 0.78)"
          strokeWidth={1.6}
          strokeLinecap="round"
        />
        <line
          x1={-7.5}
          y1={7.5}
          x2={10.5}
          y2={-7.5}
          stroke="rgba(226, 232, 240, 0.78)"
          strokeWidth={1.6}
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}
