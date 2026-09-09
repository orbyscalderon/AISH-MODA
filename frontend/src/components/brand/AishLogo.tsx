type LogoProps = { className?: string }

/** Compact cursive wordmark, transparent background - for the navbar and footer. */
export function AishWordmark({ className }: LogoProps) {
  return (
    <svg viewBox="0 0 140 44" role="img" aria-label="AISH" className={className}>
      <path d="M10,8 L12,13 L17,15 L12,17 L10,22 L8,17 L3,15 L8,13 Z" fill="#b6862f" opacity="0.85" />
      <text
        x="72"
        y="34"
        textAnchor="middle"
        fontFamily="'Dancing Script', cursive"
        fontSize="34"
        fontWeight="700"
        fill="#5c1c34"
      >
        Aish
      </text>
    </svg>
  )
}

/** Full boxed badge (gradient background, wordmark + tagline) - for larger, standalone placements. */
export function AishBadge({ className }: LogoProps) {
  return (
    <svg viewBox="0 0 200 200" role="img" aria-label="AISH" className={className}>
      <defs>
        <linearGradient id="aishBadgeGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fdf3f5" />
          <stop offset="55%" stopColor="#f6cdd6" />
          <stop offset="100%" stopColor="#e08aa3" />
        </linearGradient>
      </defs>
      <rect width="200" height="200" rx="30" fill="url(#aishBadgeGrad)" />
      <path d="M40,34 L43,44 L53,47 L43,50 L40,60 L37,50 L27,47 L37,44 Z" fill="#ffffff" opacity="0.9" />
      <path d="M166,48 L168,55 L175,57 L168,59 L166,66 L164,59 L157,57 L164,55 Z" fill="#b6862f" opacity="0.8" />
      <path d="M172,138 L174,145 L181,147 L174,149 L172,156 L170,149 L163,147 L170,145 Z" fill="#ffffff" opacity="0.75" />
      <circle cx="28" cy="150" r="2.6" fill="#ffffff" opacity="0.8" />
      <circle cx="150" cy="32" r="2.1" fill="#ffffff" opacity="0.7" />
      <circle cx="58" cy="166" r="2.1" fill="#b6862f" opacity="0.65" />
      <text
        x="100"
        y="120"
        textAnchor="middle"
        fontFamily="'Dancing Script', cursive"
        fontSize="74"
        fontWeight="700"
        fill="#5c1c34"
      >
        Aish
      </text>
      <text x="100" y="145" textAnchor="middle" fontFamily="Inter, sans-serif" fontSize="11" letterSpacing="4" fill="#5a4650">
        MODA · BELLEZA
      </text>
    </svg>
  )
}
