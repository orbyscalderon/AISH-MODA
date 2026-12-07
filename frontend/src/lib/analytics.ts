// Optional, env-gated analytics loading. Both integrations are completely
// absent/no-op unless their corresponding VITE_* env var is set — mirrors the
// rest of this app's pattern of degrading gracefully when unconfigured.

interface FbqFunction {
  (...args: unknown[]): void
  callMethod?: (...args: unknown[]) => void
  queue: unknown[]
  loaded?: boolean
  version?: string
}

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
    fbq?: FbqFunction
    _fbq?: unknown
  }
}

function loadGoogleAnalytics(measurementId: string): void {
  const script = document.createElement('script')
  script.async = true
  script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`
  document.head.appendChild(script)

  window.dataLayer = window.dataLayer || []
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer!.push(args)
  }
  window.gtag('js', new Date())
  window.gtag('config', measurementId)
}

function loadMetaPixel(pixelId: string): void {
  if (window.fbq) return

  const fbq = function (...args: unknown[]) {
    if (fbq.callMethod) {
      fbq.callMethod(...args)
    } else {
      fbq.queue.push(args)
    }
  } as FbqFunction
  fbq.loaded = true
  fbq.version = '2.0'
  fbq.queue = []
  window.fbq = fbq
  window._fbq = fbq

  const script = document.createElement('script')
  script.async = true
  script.src = 'https://connect.facebook.net/en_US/fbevents.js'
  document.head.appendChild(script)

  window.fbq('init', pixelId)
  window.fbq('track', 'PageView')
}

let initialized = false

export function initAnalytics(): void {
  if (initialized) return
  initialized = true
  const gaId = import.meta.env.VITE_GA_MEASUREMENT_ID as string | undefined
  const pixelId = import.meta.env.VITE_META_PIXEL_ID as string | undefined

  if (gaId) loadGoogleAnalytics(gaId)
  if (pixelId) loadMetaPixel(pixelId)
}
