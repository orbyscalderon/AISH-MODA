interface StarIconProps {
  size: number
  filled: boolean
}

function StarIcon({ size, filled }: StarIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinejoin="round"
    >
      <path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.2 1 5.9L12 17l-5.2 2.8 1-5.9-4.3-4.2 5.9-.8z" />
    </svg>
  )
}

interface StarRatingProps {
  /** Current rating, 0-5. Can be fractional when read-only (rounds for display). */
  value: number
  /** Pass to make the stars clickable (used by the review form's picker). */
  onChange?: (value: number) => void
  size?: number
  className?: string
}

export function StarRating({ value, onChange, size = 16, className = '' }: StarRatingProps) {
  const interactive = !!onChange
  const rounded = Math.round(value)

  return (
    <div
      className={`inline-flex items-center gap-0.5 text-blush-500 ${className}`}
      role={interactive ? 'radiogroup' : 'img'}
      aria-label={interactive ? undefined : `${value} de 5 estrellas`}
    >
      {[1, 2, 3, 4, 5].map((n) =>
        interactive ? (
          <button
            key={n}
            type="button"
            onClick={() => onChange!(n)}
            className={`transition-colors hover:text-blush-500 ${n <= rounded ? 'text-blush-500' : 'text-ink-200'}`}
            aria-label={`${n} estrella${n > 1 ? 's' : ''}`}
            aria-pressed={n <= rounded}
          >
            <StarIcon size={size} filled={n <= rounded} />
          </button>
        ) : (
          <span key={n} className={n <= rounded ? 'text-blush-500' : 'text-ink-200'}>
            <StarIcon size={size} filled={n <= rounded} />
          </span>
        ),
      )}
    </div>
  )
}
