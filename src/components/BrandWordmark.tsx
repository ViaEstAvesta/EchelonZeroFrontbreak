interface BrandWordmarkProps {
  accentColor: string;
  primaryColor?: string;
  mutedColor?: string;
  variant?: 'hero' | 'compact';
  sheen?: boolean;
}

export function BrandWordmark({
  accentColor,
  primaryColor = '#F5F4EF',
  mutedColor = '#B4C0CE',
  variant = 'compact',
  sheen = false,
}: BrandWordmarkProps) {
  if (variant === 'hero') {
    return (
      <div className="flex flex-col items-center text-center select-none">
        <h1 className="intro-title-enter font-display font-bold tracking-[0.1em] leading-[0.98] text-[clamp(2.4rem,6vw,4.6rem)] [text-wrap:balance]">
          <span
            className={sheen ? 'intro-title-sheen inline-block' : 'inline-block'}
            style={sheen ? undefined : { color: primaryColor }}
          >
            ECHELON ZERO
          </span>
        </h1>
        <div className="intro-rule-enter flex items-center justify-center gap-3.5 w-full max-w-[340px] sm:max-w-[420px] my-3">
          <span className="h-[1px] flex-1 bg-gradient-to-r from-transparent to-[#E5B55C]/80" />
          <span
            className="font-display text-sm sm:text-base font-semibold tracking-[0.42em] pl-[0.42em]"
            style={{ color: '#E5B55C' }}
          >
            FRONTBREAK
          </span>
          <span className="h-[1px] flex-1 bg-gradient-to-l from-transparent to-[#E5B55C]/80" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3.5 min-w-0 select-none">
      {/* Precision Multi-Ring Tactical Crest */}
      <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
        <svg viewBox="0 0 52 52" className="w-12 h-12 drop-shadow-[0_6px_14px_rgba(0,0,0,0.38)]" aria-hidden="true">
          <defs>
            <linearGradient id="crestGold" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#F5D78E" />
              <stop offset="50%" stopColor="#C9963B" />
              <stop offset="100%" stopColor="#8E6420" />
            </linearGradient>
          </defs>
          <polygon
            points="26,2 44,9.5 50,26 44,42.5 26,50 8,42.5 2,26 8,9.5"
            fill="#0D1119"
            stroke="url(#crestGold)"
            strokeWidth="1.4"
          />
          <polygon
            points="26,8 41,26 26,44 11,26"
            fill="none"
            stroke="#E5B55C"
            strokeWidth="1.2"
            strokeOpacity="0.65"
          />
          <polygon
            points="26,14 36,26 26,38 16,26"
            fill="rgba(255,255,255,0.04)"
            stroke="#F5F4EF"
            strokeWidth="0.9"
            strokeOpacity="0.45"
          />
          <circle
            cx="26"
            cy="26"
            r="5.5"
            fill={accentColor}
            className="transition-[fill] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
          />
          <circle cx="26" cy="26" r="2" fill="#F5F4EF" />
          <line x1="26" y1="4.5" x2="26" y2="11.5" stroke="#E5B55C" strokeWidth="1.35" />
          <line x1="26" y1="40.5" x2="26" y2="47.5" stroke="#E5B55C" strokeWidth="1.35" />
          <line x1="4.5" y1="26" x2="11.5" y2="26" stroke="#E5B55C" strokeWidth="1.35" />
          <line x1="40.5" y1="26" x2="47.5" y2="26" stroke="#E5B55C" strokeWidth="1.35" />
        </svg>
      </div>

      <div className="min-w-0 flex flex-col">
        <div
          className="font-display text-[23px] sm:text-[26px] font-bold tracking-[0.075em] leading-none whitespace-nowrap"
          style={{ color: primaryColor }}
        >
          <span>ECHELON </span>
          <span
            className="transition-colors duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
            style={{ color: accentColor }}
          >
            ZERO
          </span>
        </div>
        <div className="flex items-center gap-2 mt-1.5">
          <span
            className="font-display text-[11px] font-semibold tracking-[0.34em] leading-none"
            style={{ color: '#D4A24A' }}
          >
            FRONTBREAK
          </span>
          <span
            className="h-[1px] flex-1 max-w-[72px] opacity-40"
            style={{
              background: `linear-gradient(90deg, #D4A24A, ${mutedColor}, transparent)`,
            }}
          />
        </div>
      </div>
    </div>
  );
}
