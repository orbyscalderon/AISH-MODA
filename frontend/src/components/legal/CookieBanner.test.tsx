import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CookieBanner } from './CookieBanner'
import { getConsent } from '../../lib/consent'
import * as analytics from '../../lib/analytics'

function renderBanner() {
  render(
    <MemoryRouter>
      <CookieBanner />
    </MemoryRouter>,
  )
}

describe('CookieBanner', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('is not shown when no analytics is configured', () => {
    vi.stubEnv('VITE_GA_MEASUREMENT_ID', '')
    vi.stubEnv('VITE_META_PIXEL_ID', '')
    renderBanner()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('loads analytics only after the visitor accepts', () => {
    vi.stubEnv('VITE_GA_MEASUREMENT_ID', 'G-TEST')
    const init = vi.spyOn(analytics, 'initAnalytics').mockImplementation(() => undefined)
    renderBanner()
    expect(init).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }))
    expect(init).toHaveBeenCalledOnce()
    expect(getConsent()).toBe('granted')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('remembers a rejection without loading anything', () => {
    vi.stubEnv('VITE_GA_MEASUREMENT_ID', 'G-TEST')
    const init = vi.spyOn(analytics, 'initAnalytics').mockImplementation(() => undefined)
    renderBanner()
    fireEvent.click(screen.getByRole('button', { name: 'Rechazar' }))
    expect(init).not.toHaveBeenCalled()
    expect(getConsent()).toBe('denied')
  })
})
