interface QuantityInputProps {
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  disabled?: boolean
}

export function QuantityInput({ value, onChange, min = 1, max = 99, disabled }: QuantityInputProps) {
  return (
    <div className="inline-flex items-center rounded-full border border-ink-200 bg-white">
      <button
        type="button"
        className="flex h-9 w-9 items-center justify-center rounded-full text-ink-600 transition hover:text-blush-600 disabled:opacity-30"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={disabled || value <= min}
        aria-label="Disminuir cantidad"
      >
        &minus;
      </button>
      <span className="w-8 text-center text-sm font-medium tabular-nums">{value}</span>
      <button
        type="button"
        className="flex h-9 w-9 items-center justify-center rounded-full text-ink-600 transition hover:text-blush-600 disabled:opacity-30"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={disabled || value >= max}
        aria-label="Aumentar cantidad"
      >
        +
      </button>
    </div>
  )
}
