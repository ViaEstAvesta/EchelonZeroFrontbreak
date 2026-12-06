import { useCallback, useEffect, useRef, useState } from 'react';
import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';
import type { ThemePalette } from '../game/catalog';

export type SheenVariant =
  | 'dual-prism'
  | 'razor-brass'
  | 'radial-prism'
  | 'hero-flare'
  | 'iris-glint'
  | 'classic';

export function useOneShotSheen(fallbackDurationMs = 950) {
  const [sheenKey, setSheenKey] = useState(0);
  const playingRef = useRef(false);
  const counterRef = useRef(1);
  const timerRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const clearSheen = useCallback(() => {
    clearTimer();
    playingRef.current = false;
    setSheenKey(0);
  }, [clearTimer]);

  const triggerSheen = useCallback(() => {
    if (playingRef.current) return;
    playingRef.current = true;
    const next = counterRef.current++;
    setSheenKey(next);
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      playingRef.current = false;
      setSheenKey(0);
    }, fallbackDurationMs);
  }, [clearTimer, fallbackDurationMs]);

  useEffect(() => {
    return () => {
      clearTimer();
    };
  }, [clearTimer]);

  return { sheenKey, triggerSheen, clearSheen };
}

interface TacticalSheenProps {
  sheenKey: number;
  onDone: () => void;
  tint?: 'brass' | 'white' | 'emerald' | 'crimson';
  widthClass?: string;
  variant?: SheenVariant;
}

export function TacticalSheen({
  sheenKey,
  onDone,
  tint = 'brass',
  widthClass,
  variant = 'classic',
}: TacticalSheenProps) {
  if (sheenKey <= 0) return null;

  const isWhite = tint === 'white';
  const isEmerald = tint === 'emerald';
  const isCrimson = tint === 'crimson';

  if (variant === 'dual-prism') {
    return (
      <span
        key={sheenKey}
        aria-hidden="true"
        onAnimationEnd={onDone}
        className="tactical-sheen-dual-prism pointer-events-none absolute inset-y-0 -left-24 w-32 flex items-stretch gap-2"
      >
        <span
          className="block h-full w-3 blur-[0.5px]"
          style={{
            background: isWhite
              ? 'linear-gradient(90deg, transparent, rgba(255,255,255,0.58), transparent)'
              : 'linear-gradient(90deg, transparent, rgba(255,244,214,0.52), transparent)',
          }}
        />
        <span
          className="block h-full w-16"
          style={{
            background: isWhite
              ? 'linear-gradient(90deg, transparent, rgba(229,181,92,0.36), rgba(255,255,255,0.28), transparent)'
              : 'linear-gradient(90deg, transparent, rgba(229,181,92,0.38), rgba(255,255,255,0.28), transparent)',
          }}
        />
        <span
          className="block h-full w-[2px]"
          style={{
            background:
              'linear-gradient(180deg, transparent, rgba(255,244,214,0.72), transparent)',
          }}
        />
      </span>
    );
  }

  if (variant === 'razor-brass') {
    return (
      <span
        key={sheenKey}
        aria-hidden="true"
        onAnimationEnd={onDone}
        className="tactical-sheen-razor-brass pointer-events-none absolute inset-y-0 -left-14 w-12 flex items-stretch gap-1"
      >
        <span
          className="block h-full w-[3px]"
          style={{
            background:
              'linear-gradient(180deg, rgba(255,255,255,0.2), rgba(255,232,166,0.75), rgba(255,255,255,0.2))',
          }}
        />
        <span
          className="block h-full flex-1"
          style={{
            background: isWhite
              ? 'linear-gradient(90deg, rgba(255,255,255,0.34), rgba(229,181,92,0.18), transparent)'
              : isCrimson
                ? 'linear-gradient(90deg, rgba(239,68,68,0.42), rgba(255,220,220,0.22), transparent)'
                : 'linear-gradient(90deg, rgba(229,181,92,0.34), rgba(255,255,255,0.16), transparent)',
          }}
        />
      </span>
    );
  }

  if (variant === 'radial-prism') {
    return (
      <span
        key={sheenKey}
        aria-hidden="true"
        onAnimationEnd={onDone}
        className="tactical-sheen-radial-prism pointer-events-none absolute -inset-y-2 -left-16 w-20"
        style={{
          background: isWhite
            ? 'radial-gradient(ellipse at center, rgba(255,255,255,0.34) 0%, rgba(229,181,92,0.2) 48%, transparent 74%)'
            : 'radial-gradient(ellipse at center, rgba(229,181,92,0.28) 0%, rgba(255,255,255,0.18) 45%, transparent 74%)',
        }}
      />
    );
  }

  if (variant === 'hero-flare') {
    return (
      <span
        key={sheenKey}
        aria-hidden="true"
        onAnimationEnd={onDone}
        className={`tactical-sheen-hero-flare pointer-events-none absolute inset-y-0 -left-24 ${widthClass ?? 'w-28'} flex items-stretch gap-2`}
      >
        <span
          className="block h-full w-6"
          style={{
            background:
              'linear-gradient(90deg, transparent, rgba(255,255,255,0.38), transparent)',
          }}
        />
        <span
          className="block h-full flex-1"
          style={{
            background:
              'linear-gradient(90deg, transparent, rgba(255,244,210,0.42), rgba(255,255,255,0.24), transparent)',
          }}
        />
      </span>
    );
  }

  if (variant === 'iris-glint') {
    return (
      <span
        key={sheenKey}
        aria-hidden="true"
        onAnimationEnd={onDone}
        className="tactical-sheen-iris-glint pointer-events-none absolute -inset-y-1 -left-10 w-10"
        style={{
          background: isWhite
            ? 'linear-gradient(90deg, transparent, rgba(255,255,255,0.48), transparent)'
            : 'linear-gradient(90deg, transparent, rgba(255,234,178,0.46), rgba(255,255,255,0.28), transparent)',
        }}
      />
    );
  }

  const grad = isWhite
    ? 'linear-gradient(90deg, transparent, rgba(255,255,255,0.34), rgba(255,255,255,0.16), transparent)'
    : isEmerald
      ? 'linear-gradient(90deg, transparent, rgba(16,185,129,0.28), rgba(255,255,255,0.22), transparent)'
      : 'linear-gradient(90deg, transparent, rgba(229,181,92,0.3), rgba(255,255,255,0.26), transparent)';

  return (
    <span
      key={sheenKey}
      aria-hidden="true"
      onAnimationEnd={onDone}
      className={`tactical-sheen-active pointer-events-none absolute inset-y-0 -left-16 ${widthClass ?? 'w-16'}`}
      style={{ background: grad }}
    />
  );
}

interface SectionSurfaceProps {
  palette: ThemePalette;
  title: string;
  icon?: ReactNode;
  rightMeta?: ReactNode;
  children: ReactNode;
  className?: string;
  accent?: boolean;
  testId?: string;
}

export function SectionSurface({
  palette,
  title,
  icon,
  rightMeta,
  children,
  className = '',
  accent = false,
  testId,
}: SectionSurfaceProps) {
  return (
    <section
      data-testid={testId}
      style={{
        background: palette.isDark
          ? accent
            ? 'linear-gradient(160deg, rgba(229, 181, 92, 0.08) 0%, rgba(255, 255, 255, 0.025) 100%)'
            : 'linear-gradient(160deg, rgba(255, 255, 255, 0.045) 0%, rgba(255, 255, 255, 0.015) 100%)'
          : accent
            ? 'linear-gradient(160deg, rgba(255, 255, 255, 0.85) 0%, rgba(229, 181, 92, 0.1) 100%)'
            : 'linear-gradient(160deg, rgba(255, 255, 255, 0.68) 0%, rgba(232, 230, 222, 0.56) 100%)',
        borderColor: accent
          ? 'rgba(201, 150, 59, 0.38)'
          : palette.isDark
            ? 'rgba(255, 255, 255, 0.11)'
            : 'rgba(20, 22, 26, 0.14)',
        boxShadow: palette.isDark
          ? '0 6px 20px rgba(0, 0, 0, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.06)'
          : '0 6px 18px rgba(15, 23, 42, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.78)',
      }}
      className={`rounded-xl border p-3.5 flex flex-col gap-3 ${className}`}
    >
      <div
        className="flex items-center justify-between gap-3 pb-2 border-b"
        style={{
          borderColor: palette.isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(20, 22, 26, 0.09)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          {icon && (
            <span
              className="w-6 h-6 rounded-md border flex items-center justify-center shrink-0"
              style={{
                backgroundColor: palette.isDark
                  ? 'rgba(229, 181, 92, 0.12)'
                  : 'rgba(201, 150, 59, 0.14)',
                borderColor: 'rgba(201, 150, 59, 0.35)',
                color: '#C9963B',
              }}
            >
              {icon}
            </span>
          )}
          <h3
            className="font-display text-[14px] font-semibold tracking-[0.04em] leading-none truncate"
            style={{ color: palette.textPrimary }}
          >
            {title}
          </h3>
        </div>
        {rightMeta && <div className="shrink-0 flex items-center gap-2">{rightMeta}</div>}
      </div>
      {children}
    </section>
  );
}

interface LuxuryOptionButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  palette: ThemePalette;
  active?: boolean;
  accentColor?: string;
  children: ReactNode;
  sheenTint?: 'brass' | 'white' | 'crimson';
  sheenVariant?: SheenVariant;
  activeMode?: 'accent' | 'obsidian';
  activeGradient?: string;
  activeBorderColor?: string;
  activeShadow?: string;
  railColor?: string;
  hoverBloomColor?: string;
  hoverBorderClass?: string;
  extraActiveOverlay?: ReactNode;
}

export function LuxuryOptionButton({
  palette,
  active = false,
  accentColor = '#C9963B',
  children,
  sheenTint = 'brass',
  sheenVariant = 'radial-prism',
  activeMode = 'obsidian',
  activeGradient,
  activeBorderColor = '#E5B55C',
  activeShadow: customActiveShadow,
  railColor = '#E5B55C',
  hoverBloomColor = 'rgba(229,181,92,0.18)',
  hoverBorderClass = 'hover:border-[#E5B55C]',
  extraActiveOverlay,
  className = '',
  style,
  onMouseEnter,
  onFocus,
  ...rest
}: LuxuryOptionButtonProps) {
  const { sheenKey, triggerSheen, clearSheen } = useOneShotSheen();

  const idleBg = palette.isDark
    ? 'linear-gradient(155deg, rgba(255, 255, 255, 0.05) 0%, rgba(255, 255, 255, 0.015) 100%)'
    : 'linear-gradient(155deg, rgba(255, 255, 255, 0.88) 0%, rgba(238, 236, 228, 0.72) 100%)';

  const activeObsidianBg =
    activeGradient ??
    (palette.isDark
      ? 'linear-gradient(145deg, rgba(229, 181, 92, 0.24) 0%, rgba(28, 34, 46, 0.94) 100%)'
      : 'linear-gradient(145deg, #1F242D 0%, #111419 100%)');

  const activeShadow =
    customActiveShadow ??
    (activeMode === 'accent'
      ? '0 6px 16px rgba(0, 0, 0, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.28)'
      : '0 6px 16px rgba(0, 0, 0, 0.22), inset 0 1px 0 rgba(229, 181, 92, 0.28)');

  const computedStyle: CSSProperties = {
    background: idleBg,
    borderColor: active
      ? activeBorderColor
      : palette.isDark
        ? 'rgba(255, 255, 255, 0.11)'
        : 'rgba(20, 22, 26, 0.15)',
    color: active ? '#FFFFFF' : palette.textPrimary,
    boxShadow: active
      ? activeShadow
      : palette.isDark
        ? 'inset 0 1px 0 rgba(255, 255, 255, 0.05)'
        : 'inset 0 1px 0 rgba(255, 255, 255, 0.8)',
    ...style,
  };

  return (
    <button
      type="button"
      onMouseEnter={(e) => {
        triggerSheen();
        onMouseEnter?.(e);
      }}
      onFocus={(e) => {
        triggerSheen();
        onFocus?.(e);
      }}
      style={computedStyle}
      className={`group relative overflow-hidden rounded-lg border cursor-pointer transition-[border-color,box-shadow,transform,color] duration-350 ease-[cubic-bezier(0.22,1,0.36,1)] ${hoverBorderClass} hover:-translate-y-[1px] active:translate-y-0 active:scale-[0.98] disabled:opacity-40 disabled:pointer-events-none ${className}`}
      {...rest}
    >
      {/* Opacity-crossfaded Active Surface (smooth both on select & deselect, AND smooth color lerp on accentColor change) */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 rounded-[inherit] ${
          active ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          ...(activeMode === 'accent'
            ? { backgroundColor: accentColor }
            : { background: activeObsidianBg }),
          transition:
            'opacity 340ms cubic-bezier(0.22, 1, 0.36, 1), background-color 480ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      >
        {activeMode === 'accent' && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit]"
            style={{
              background:
                'linear-gradient(145deg, rgba(255,255,255,0.22) 0%, transparent 52%, rgba(0,0,0,0.22) 100%)',
            }}
          />
        )}
        {extraActiveOverlay}
      </span>

      {/* Smooth ambient hover bloom overlay */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-400 ease-out"
        style={{
          background: active
            ? 'radial-gradient(circle at 50% 0%, rgba(255,255,255,0.16), transparent 72%)'
            : `radial-gradient(circle at 50% 0%, ${hoverBloomColor}, transparent 75%)`,
        }}
      />

      <TacticalSheen
        sheenKey={sheenKey}
        onDone={clearSheen}
        tint={sheenTint === 'crimson' ? 'crimson' : active ? 'white' : sheenTint}
        variant={sheenVariant}
      />

      {/* Precision bottom highlight rail on active */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-0 left-2 right-2 h-[2px] rounded-full transition-all duration-350 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          active ? 'opacity-95 scale-x-100' : 'opacity-0 scale-x-0 group-hover:opacity-45 group-hover:scale-x-75'
        }`}
        style={{
          background: `linear-gradient(90deg, transparent, ${railColor}, transparent)`,
        }}
      />

      <span className="relative z-10 w-full flex items-center justify-center">{children}</span>
    </button>
  );
}
