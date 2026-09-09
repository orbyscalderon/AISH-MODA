import { afterEach, describe, expect, it } from 'vitest'
import { API_BASE_URL, getToken, setToken } from './api'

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

describe('API_BASE_URL', () => {
  it('defaults to /api/v1 when no env override is set', () => {
    expect(API_BASE_URL).toBe('/api/v1')
  })
})
