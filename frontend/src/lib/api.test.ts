import { afterEach, describe, expect, it } from 'vitest'
import { getToken, resolveApiBaseUrl, setToken } from './api'

describe('token storage', () => {
  afterEach(() => {
    localStorage.clear()
  })

  it('returns null when no token has been stored', () => {
    expect(getToken()).toBeNull()
  })

  it('stores and retrieves a token under the aish_token key', () => {
    setToken('abc123')
    expect(localStorage.getItem('aish_token')).toBe('abc123')
    expect(getToken()).toBe('abc123')
  })

  it('removes the token when set to null', () => {
    setToken('abc123')
    setToken(null)
    expect(getToken()).toBeNull()
  })
})

describe('resolveApiBaseUrl', () => {
  // Tested as a plain function of its argument rather than against the
  // module-level API_BASE_URL constant, which bakes in whatever
  // VITE_API_BASE_URL happens to be set in .env.local on the machine running
  // the tests (this repo's own dev setup sets one) - that made the "no
  // override" case pass in CI but fail locally for reasons unrelated to the
  // code under test.
  it('defaults to /api/v1 when no override is set', () => {
    expect(resolveApiBaseUrl(undefined)).toBe('/api/v1')
  })

  it('defaults to /api/v1 when the override is an empty string', () => {
    expect(resolveApiBaseUrl('')).toBe('/api/v1')
  })

  it('uses the override when one is set', () => {
    expect(resolveApiBaseUrl('https://api.example.com/api/v1')).toBe('https://api.example.com/api/v1')
  })
})
