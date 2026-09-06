interface SpinnerProps {
  className?: string
}

export function Spinner({ className = '' }: SpinnerProps) {
  return (
    <div
      className={`h-5 w-5 animate-spin rounded-full border-2 border-current border-t-transparent ${className}`}
      role="status"
      aria-label="Cargando"
    />
  )
}

export function FullPageSpinner() {
  return (
    <div className="flex min-h-[40vh] w-full items-center justify-center text-blush-500">
      <Spinner className="h-8 w-8" />
    </div>
  )
}
