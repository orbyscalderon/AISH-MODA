import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { NewsletterSignup } from './NewsletterSignup'
import * as api from '../../lib/api'

describe('NewsletterSignup', () => {
  it('submits the email and shows the confirmation', async () => {
    const spy = vi.spyOn(api, 'subscribeNewsletter').mockResolvedValue({ message: '¡Listo!' })
    render(<NewsletterSignup />)
    await userEvent.type(screen.getByLabelText('Correo electrónico'), 'ana@test.com')
    await userEvent.click(screen.getByRole('button', { name: 'Suscribirme' }))
    expect(spy).toHaveBeenCalledWith('ana@test.com', undefined)
    expect(await screen.findByRole('status')).toHaveTextContent('¡Listo!')
  })
})
