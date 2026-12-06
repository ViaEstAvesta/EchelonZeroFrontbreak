import { useEffect, useRef, useState } from 'react';
import { soundEngine } from '../game/audio';
import { BrandWordmark } from './BrandWordmark';

interface IntroSplashProps {
  playerColor: string;
  onComplete: () => void;
}

interface Mote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
}

const INTRO_HOLD_MS = 2750;
const INTRO_EXIT_MS = 550;
const SKIP_EXIT_MS = 280;

export function IntroSplash({ playerColor, onComplete }: IntroSplashProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [exiting, setExiting] = useState(false);
  const [exitDurationMs, setExitDurationMs] = useState(INTRO_EXIT_MS);
  const completedRef = useRef(false);
  const exitingRef = useRef(false);
  const exitTimerRef = useRef<number | null>(null);

  const triggerExit = (fast: boolean) => {
    if (exitingRef.current || completedRef.current) return;
    exitingRef.current = true;
    const duration = fast ? SKIP_EXIT_MS : INTRO_EXIT_MS;
    setExitDurationMs(duration);
    setExiting(true);
    if (fast) {
      soundEngine.playClick(520);
    }
    exitTimerRef.current = window.setTimeout(() => {
      if (!completedRef.current) {
        completedRef.current = true;
        onComplete();
      }
    }, duration);
  };

  useEffect(() => {
    return () => {
      if (exitTimerRef.current !== null) {
        window.clearTimeout(exitTimerRef.current);
      }
    };
  }, []);

  // Auto-advance timer & reduced-motion support
  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const delay = reduced ? 900 : INTRO_HOLD_MS;
    const timer = window.setTimeout(() => triggerExit(false), delay);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keyboard skip (Space, Enter, Escape)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        triggerExit(true);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Retina Canvas2D topographic & tactical war-room backdrop animation
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };
    resize();
    window.addEventListener('resize', resize);

    // Deterministic subtle drifting atmospheric motes
    const motes: Mote[] = Array.from({ length: 42 }, (_, idx) => {
      const seedA = Math.sin(idx * 12.9898) * 43758.5453;
      const seedB = Math.sin(idx * 78.233) * 19341.123;
      const rx = seedA - Math.floor(seedA);
      const ry = seedB - Math.floor(seedB);
      return {
        x: rx * width,
        y: ry * height,
        vx: (rx - 0.5) * 14,
        vy: -6 - ry * 12,
        radius: 0.9 + (idx % 3) * 0.55,
        alpha: 0.14 + (idx % 4) * 0.08,
      };
    });

    // Organic procedural island contour lobes for bathymetric elevation rings
    const contourRings = [0.22, 0.34, 0.48, 0.64, 0.84, 1.06];
    const startTime = performance.now();
    let lastTime = startTime;
    let rafId = 0;

    const drawContour = (
      cx: number,
      cy: number,
      baseR: number,
      phase: number,
      progress: number,
      strokeColor: string,
      lineWidth: number
    ) => {
      if (progress <= 0.01) return;
      const steps = 96;
      const maxStep = Math.floor(steps * Math.min(1, progress));
      if (maxStep < 2) return;

      ctx.beginPath();
      for (let i = 0; i <= maxStep; i++) {
        const a = (i / steps) * Math.PI * 2;
        const wobble =
          1 +
          0.085 * Math.sin(a * 3 + phase) +
          0.05 * Math.cos(a * 5 - phase * 0.7) +
          0.025 * Math.sin(a * 7 + phase * 1.4);
        const r = baseR * wobble;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r * 0.78;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      if (progress >= 1) ctx.closePath();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    };

    const render = (now: number) => {
      const elapsed = (now - startTime) / 1000;
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const cx = width * 0.5;
      const cy = height * 0.5;
      const maxDim = Math.max(width, height);
      const minDim = Math.min(width, height);

      // Deep tactical slate-obsidian backdrop gradient
      const bgGrad = ctx.createRadialGradient(cx, cy * 0.92, minDim * 0.04, cx, cy, maxDim * 0.75);
      bgGrad.addColorStop(0, '#16202C');
      bgGrad.addColorStop(0.45, '#0E141D');
      bgGrad.addColorStop(1, '#070A0F');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Warm subtle brass horizon glow behind the centerpiece
      const glowAlpha = Math.min(1, elapsed / 0.9) * 0.16;
      const brassGlow = ctx.createRadialGradient(cx, cy - 28, 10, cx, cy - 28, minDim * 0.44);
      brassGlow.addColorStop(0, `rgba(229, 181, 92, ${glowAlpha})`);
      brassGlow.addColorStop(0.55, `rgba(29, 78, 216, ${glowAlpha * 0.35})`);
      brassGlow.addColorStop(1, 'rgba(7, 10, 15, 0)');
      ctx.fillStyle = brassGlow;
      ctx.fillRect(0, 0, width, height);

      // Fine cartographic grid with radial fade
      const gridSize = 64;
      const gridAlpha = Math.min(1, elapsed / 0.7) * 0.045;
      ctx.strokeStyle = `rgba(245, 244, 239, ${gridAlpha})`;
      ctx.lineWidth = 1;
      const offsetX = cx % gridSize;
      const offsetY = cy % gridSize;
      ctx.beginPath();
      for (let x = offsetX; x < width; x += gridSize) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      for (let y = offsetY; y < height; y += gridSize) {
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();

      // Topographic bathymetric contour lines expanding outward
      const baseScale = minDim * 0.42;
      contourRings.forEach((mult, idx) => {
        const ringDelay = idx * 0.11;
        const progress = reduced ? 1 : Math.max(0, Math.min(1, (elapsed - ringDelay) / 0.85));
        const breathe = reduced ? 1 : 1 + Math.sin(elapsed * 0.7 + idx * 0.6) * 0.008;
        const alpha = (0.19 - idx * 0.022) * Math.min(1, progress * 1.4);
        const color =
          idx < 2
            ? `rgba(229, 181, 92, ${alpha.toFixed(3)})`
            : `rgba(186, 206, 226, ${alpha.toFixed(3)})`;
        drawContour(
          cx,
          cy - 18,
          baseScale * mult * breathe,
          0.9 + idx * 0.45 + (reduced ? 0 : elapsed * 0.04),
          progress,
          color,
          idx === 1 ? 1.4 : 1
        );
      });

      // Outer tactical compass ring & degree ticks
      const compassR = Math.min(width, height) * 0.37;
      const compassReveal = reduced ? 1 : Math.min(1, elapsed / 0.8);
      if (compassR > 120) {
        ctx.save();
        ctx.translate(cx, cy - 18);
        ctx.rotate(reduced ? 0 : elapsed * 0.035);
        ctx.strokeStyle = `rgba(229, 181, 92, ${(0.16 * compassReveal).toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, compassR, 0, Math.PI * 2 * compassReveal);
        ctx.stroke();

        const tickCount = 72;
        const maxTicks = Math.floor(tickCount * compassReveal);
        for (let t = 0; t < maxTicks; t++) {
          const ang = (t / tickCount) * Math.PI * 2;
          const isMajor = t % 9 === 0;
          const inner = compassR - (isMajor ? 10 : 4);
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * inner, Math.sin(ang) * inner);
          ctx.lineTo(Math.cos(ang) * compassR, Math.sin(ang) * compassR);
          ctx.strokeStyle = isMajor
            ? `rgba(229, 181, 92, ${(0.34 * compassReveal).toFixed(3)})`
            : `rgba(245, 244, 239, ${(0.12 * compassReveal).toFixed(3)})`;
          ctx.stroke();
        }

        // Smooth tactical radar sweep wedge
        if (!reduced) {
          const sweepAngle = elapsed * 1.15 - Math.PI * 0.6;
          const wedgeSpan = 0.55;
          const sweepGrad = ctx.createRadialGradient(0, 0, 18, 0, 0, compassR);
          sweepGrad.addColorStop(0, 'rgba(229, 181, 92, 0.0)');
          sweepGrad.addColorStop(0.7, 'rgba(229, 181, 92, 0.055)');
          sweepGrad.addColorStop(1, 'rgba(229, 181, 92, 0.14)');
          ctx.fillStyle = sweepGrad;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, compassR, sweepAngle - wedgeSpan, sweepAngle);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }

      // Single expanding pulse wave at crest lock-in (~0.45s)
      if (!reduced && elapsed > 0.42 && elapsed < 1.9) {
        const pulseT = (elapsed - 0.42) / 1.48;
        const pulseR = 24 + pulseT * minDim * 0.42;
        const pulseAlpha = (1 - pulseT) * (1 - pulseT) * 0.34;
        ctx.beginPath();
        ctx.arc(cx, cy - 68, pulseR, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(229, 181, 92, ${pulseAlpha.toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }

      // Subtle atmospheric motes
      if (!reduced) {
        for (const m of motes) {
          m.x += m.vx * dt;
          m.y += m.vy * dt;
          if (m.y < -10) {
            m.y = height + 10;
            m.x = ((m.x + width * 0.37) % width);
          }
          if (m.x < -10) m.x = width + 10;
          if (m.x > width + 10) m.x = -10;

          ctx.beginPath();
          ctx.arc(m.x, m.y, m.radius, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(245, 240, 224, ${(m.alpha * Math.min(1, elapsed / 0.8)).toFixed(3)})`;
          ctx.fill();
        }
      }

      // Edge cinematic vignette
      const vig = ctx.createRadialGradient(cx, cy, minDim * 0.32, cx, cy, maxDim * 0.72);
      vig.addColorStop(0, 'rgba(5, 8, 12, 0)');
      vig.addColorStop(1, 'rgba(4, 6, 10, 0.72)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, width, height);

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div
      role="dialog"
      aria-label="Заставка игры ECHELON ZERO: FRONTBREAK"
      onClick={() => triggerExit(true)}
      style={{
        transitionDuration: `${exitDurationMs}ms`,
        opacity: exiting ? 0 : 1,
        transform: exiting ? 'scale(1.028)' : 'scale(1)',
      }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden cursor-pointer select-none transition-[opacity,transform] ease-[cubic-bezier(0.22,1,0.36,1)] bg-[#070A0F]"
    >
      {/* Retina Canvas2D Topographic & Radar Backdrop */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />

      {/* Centerpiece Crest + Editorial Flagship Title Lockup */}
      <div className="relative z-10 flex flex-col items-center text-center px-6 max-w-3xl pointer-events-none">
        {/* Precision Tactical Crest */}
        <div className="intro-crest-enter relative mb-6">
          <svg
            viewBox="0 0 120 120"
            className="w-24 h-24 sm:w-28 sm:h-28 drop-shadow-[0_14px_34px_rgba(0,0,0,0.65)]"
            aria-hidden="true"
          >
            {/* Outer segmented azimuthal ring */}
            <circle
              cx="60"
              cy="60"
              r="52"
              fill="none"
              stroke="rgba(229,181,92,0.38)"
              strokeWidth="1.25"
              strokeDasharray="18 8 4 8"
              className="intro-ring-rotate"
            />
            {/* Inner octagonal bastion housing */}
            <polygon
              points="60,12 94,26 108,60 94,94 60,108 26,94 12,60 26,26"
              fill="rgba(13,18,26,0.9)"
              stroke="#E5B55C"
              strokeWidth="1.6"
            />
            {/* Tactical diamond reticle */}
            <polygon
              points="60,24 96,60 60,96 24,60"
              fill="none"
              stroke="#F5F4EF"
              strokeWidth="1.5"
              strokeOpacity="0.88"
            />
            {/* Crosshair ticks */}
            <line x1="60" y1="16" x2="60" y2="33" stroke="#E5B55C" strokeWidth="1.8" />
            <line x1="60" y1="87" x2="60" y2="104" stroke="#E5B55C" strokeWidth="1.8" />
            <line x1="16" y1="60" x2="33" y2="60" stroke="#E5B55C" strokeWidth="1.8" />
            <line x1="87" y1="60" x2="104" y2="60" stroke="#E5B55C" strokeWidth="1.8" />
            {/* Faction core emblem */}
            <circle cx="60" cy="60" r="14" fill="#141923" stroke="#E5B55C" strokeWidth="1.5" />
            <circle cx="60" cy="60" r="7.5" fill={playerColor} />
            <circle cx="60" cy="60" r="2.5" fill="#F5F4EF" />
          </svg>
        </div>

        {/* Kicker */}
        <p className="intro-kicker-enter text-xs sm:text-sm font-medium tracking-[0.14em] text-[#E5B55C] mb-3">
          Тактическая островная стратегия
        </p>

        {/* Stylized Two-Tier Brand Title */}
        <BrandWordmark accentColor={playerColor} variant="hero" sheen />

        {/* Unboxed Feature Line */}
        <p className="intro-sub-enter text-xs sm:text-sm text-[#B4C0CE] tracking-wide mt-1">
          Процедурный рельеф · 22 вида войск · Коалиции ИИ и укрепления
        </p>

        {/* Razor-Thin Compositor Progress Track */}
        <div className="mt-7 w-44 sm:w-56 h-[2px] bg-white/10 overflow-hidden rounded-full">
          <div
            className="intro-progress-bar h-full w-full origin-left"
            style={{
              background: `linear-gradient(90deg, ${playerColor}, #E5B55C)`,
            }}
          />
        </div>
      </div>

      {/* Subtle Bottom Skip Hint */}
      <div className="intro-skip-enter absolute bottom-6 inset-x-0 flex justify-center pointer-events-none px-4">
        <span className="text-[11px] sm:text-xs font-medium tracking-wider text-[#94A3B8]/80">
          Нажмите в любом месте или Space, чтобы пропустить
        </span>
      </div>
    </div>
  );
}
