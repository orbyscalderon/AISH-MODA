import { describe, expect, it } from 'vitest'
import { formatDate, formatPrice, SOURCE_LABELS, STATUS_LABELS, titleCase } from './format'

describe('formatPrice', () => {
  it('formats a positive number with two decimal places', () => {
    expect(formatPrice(19.99)).toContain('19.99')
  })

  it('formats zero with two decimal places', () => {
    expect(formatPrice(0)).toContain('0.00')
  })

  it('always shows two decimal places, even for whole numbers', () => {
    expect(formatPrice(50)).toContain('50.00')
  })

  it('rounds to two decimal places', () => {
    expect(formatPrice(19.999)).toContain('20.00')
  })

  it('includes a currency indicator', () => {
    // Locale-dependent (symbol vs ISO code), so just assert it's not a bare number.
    expect(formatPrice(19.99)).not.toBe('19.99')
  })
})

describe('formatDate', () => {
  it('formats an ISO date string into a long Spanish date', () => {
    expect(formatDate('2024-03-15T00:00:00Z')).toMatch(/marzo/i)
    expect(formatDate('2024-03-15T00:00:00Z')).toMatch(/2024/)
  })

  it('falls back to the raw input when the date is invalid', () => {
    expect(formatDate('not-a-date')).toBe('not-a-date')
  })
})

describe('titleCase', () => {
  it('capitalizes the first letter of each word', () => {
    expect(titleCase('hello world')).toBe('Hello World')
  })

  it('leaves an already-capitalized string unchanged', () => {
    expect(titleCase('Hello World')).toBe('Hello World')
  })

  it('handles a single word', () => {
    expect(titleCase('aish')).toBe('Aish')
  })

  it('handles an empty string', () => {
    expect(titleCase('')).toBe('')
  })
})

describe('SOURCE_LABELS / STATUS_LABELS', () => {
  it('maps known product sources to display labels', () => {
    expect(SOURCE_LABELS.aliexpress).toBe('AliExpress')
    expect(SOURCE_LABELS.manual).toBe('AISH')
  })

  it('maps known order statuses to display labels', () => {
    expect(STATUS_LABELS.pending).toBe('Pendiente')
    expect(STATUS_LABELS.delivered).toBe('Entregado')
  })
})
