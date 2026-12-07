export function formatPrice(value: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
  }).format(value)
}

export function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-MX', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(new Date(iso))
  } catch {
    return iso
  }
}

export const SOURCE_LABELS: Record<string, string> = {
  aliexpress: 'AliExpress',
  amazon: 'Amazon',
  shein: 'Shein',
  ebay: 'eBay',
  manual: 'AISH',
}

export const STATUS_LABELS: Record<string, string> = {
  pending: 'Pendiente',
  paid: 'Pagado',
  processing: 'En proceso',
  shipped: 'Enviado',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
}

export function titleCase(value: string): string {
  return value.replace(/(^|\s)\S/g, (c) => c.toUpperCase())
}

// Carrier-agnostic tracking page: detects USPS/UPS/FedEx/Yanwen/Cainiao/etc.
// from the number itself (suppliers like Shein/AliExpress use many carriers).
export function trackingUrl(trackingNumber: string): string {
  return `https://t.17track.net/en#nums=${encodeURIComponent(trackingNumber.trim())}`
}
