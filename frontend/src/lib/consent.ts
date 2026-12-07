// Cookie consent for the optional analytics (GA4 / Meta Pixel). Nothing that
// tracks the visitor loads until they explicitly accept; the cart, login and
// checkout only use strictly necessary local storage and don't need consent.

export type ConsentChoice = 'granted' | 'denied'

const CONSENT_KEY = 'aish_cookie_consent'
export const CONSENT_EVENT = 'aish:consent-reset'

export function getConsent(): ConsentChoice | null {
  try {
    const value = localStorage.getItem(CONSENT_KEY)
    return value === 'granted' || value === 'denied' ? value : null
  } catch {
    return null
  }
}

export function setConsent(choice: ConsentChoice): void {
  try {
    localStorage.setItem(CONSENT_KEY, choice)
  } catch {
    // storage unavailable (private mode) - choice just isn't remembered
  }
}

/** Re-opens the banner (footer "Preferencias de cookies" link). */
export function resetConsent(): void {
  try {
    localStorage.removeItem(CONSENT_KEY)
  } catch {
    // ignore
  }
  window.dispatchEvent(new Event(CONSENT_EVENT))
}

export function analyticsConfigured(): boolean {
  return Boolean(import.meta.env.VITE_GA_MEASUREMENT_ID || import.meta.env.VITE_META_PIXEL_ID)
}
