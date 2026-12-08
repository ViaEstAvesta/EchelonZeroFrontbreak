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
    const r = specId === 'inf_mg' || specId === 'inf_at' || specId === 'inf_aa' ? 6.4 : 5.6;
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
          <circle
            cx={0}
            cy={0}
            r={r}
            fill={bodyColor}
            stroke={accentColor}
            strokeWidth={2.2}
          />
          {specId === 'inf_sniper' && (
            <rect x={2} y={-1.1} width={12.5} height={2.2} rx={0.8} fill="#E5E7EB" />
          )}
          {specId === 'inf_mg' && (
            <rect x={1.5} y={-1.9} width={10} height={3.8} rx={0.8} fill="#D1D5DB" />
          )}
          {(specId === 'inf_at' || specId === 'inf_aa') && (
            <rect
              x={-3.5}
              y={-2.3}
              width={13.5}
              height={4.6}
              rx={1}
              fill={specId === 'inf_aa' ? '#22D3EE' : '#F59E0B'}
            />
          )}
          {specId === 'inf_sapper' && (
            <rect x={1.5} y={-2.1} width={8.8} height={4.2} rx={1} fill="#F97316" />
          )}
          {specId === 'inf_rifleman' && (
            <rect x={2} y={-1.2} width={8.5} height={2.4} rx={0.8} fill="#E5E7EB" />
          )}
        </g>
      </svg>
    );
  }

  if (spec.category === 'vehicle') {
    const isHeavy = specId === 'veh_heavy_tank' || specId === 'veh_siege_tank';
    const isCar = spec.subType === 'car';
    const halfW = isHeavy ? 8.6 : isCar ? 6.8 : 7.6;
    const halfH = isHeavy ? 6.6 : isCar ? 4.8 : 5.6;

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
          <rect
            x={-halfW}
            y={-halfH}
            width={halfW * 2}
            height={halfH * 2}
            rx={isCar ? 3 : 2}
            fill={bodyColor}
            stroke={accentColor}
            strokeWidth={2}
          />
          {spec.subType === 'tank' && (
            <>
              <circle
                cx={0}
                cy={0}
                r={isHeavy ? 4.4 : 3.5}
                fill="#374151"
                stroke="#111827"
                strokeWidth={0.8}
              />
              <rect
                x={1.5}
                y={-1.5}
                width={specId === 'veh_siege_tank' ? 11.5 : isHeavy ? 10 : 8.8}
                height={3}
                rx={0.8}
                fill={specId === 'veh_siege_tank' ? '#F97316' : '#E5E7EB'}
              />
            </>
          )}
          {specId === 'veh_aa_truck' && (
            <>
              <rect x={-1} y={-3} width={9.5} height={2} rx={0.6} fill="#22D3EE" />
              <rect x={-1} y={1} width={9.5} height={2} rx={0.6} fill="#22D3EE" />
            </>
          )}
          {spec.subType === 'apc' && (
            <>
              <rect x={1.5} y={-1.2} width={8.5} height={2.4} rx={0.7} fill="#D1D5DB" />
              <rect x={-5.5} y={-2.4} width={2} height={4.8} rx={0.5} fill="#60A5FA" />
              <rect x={-2.5} y={-2.4} width={2} height={4.8} rx={0.5} fill="#60A5FA" />
            </>
          )}
          {specId === 'veh_scout_car' && (
            <rect x={1.5} y={-1.1} width={8.2} height={2.2} rx={0.7} fill="#E5E7EB" />
          )}
        </g>
      </svg>
    );
  }

  // Air category (planes & helicopters)
  if (spec.subType === 'plane') {
    const isBomber = specId === 'air_bomber';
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
            points={
              isBomber
                ? '10.5,0 -3.5,-10 -8.5,-3.2 -8.5,3.2 -3.5,10'
                : '11,0 -4,-9 -6.5,0 -4,9'
            }
            fill={bodyColor}
            stroke={accentColor}
            strokeWidth={1.9}
            strokeLinejoin="round"
          />
          <ellipse
            cx={3}
            cy={0}
            rx={3.1}
            ry={1.5}
            fill={specId === 'air_fighter' || specId === 'air_recon_jet' ? '#22D3EE' : '#F59E0B'}
          />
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
