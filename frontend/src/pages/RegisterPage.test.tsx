import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RegisterPage } from './RegisterPage'

const navigateMock = vi.fn()
const registerMock = vi.fn()

vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>()
  return {
    ...actual,
    useNavigate: () => navigateMock,
  }
})

vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ register: registerMock }),
}))

async function fillForm(
  user: ReturnType<typeof userEvent.setup>,
  { email = 'jane@example.com', password = 'password1', confirm = 'password1' } = {},
) {
  await user.type(screen.getByLabelText('Correo electrónico'), email)
  await user.type(screen.getByLabelText('Contraseña'), password)
  await user.type(screen.getByLabelText('Confirmar contraseña'), confirm)
}

describe('RegisterPage', () => {
  beforeEach(() => {
    navigateMock.mockReset()
    registerMock.mockReset()
  })

  it('shows a validation error and does not call register when the password is too short', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    )

    await fillForm(user, { password: 'short1', confirm: 'short1' })
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByText('La contraseña debe tener al menos 8 caracteres.')).toBeInTheDocument()
    expect(registerMock).not.toHaveBeenCalled()
  })

  it('shows a validation error and does not call register when passwords do not match', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    )

    await fillForm(user, { password: 'password1', confirm: 'password2' })
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByText('Las contraseñas no coinciden.')).toBeInTheDocument()
    expect(registerMock).not.toHaveBeenCalled()
  })

  it('calls register with the form values and navigates home on success', async () => {
    registerMock.mockResolvedValueOnce(undefined)
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    )

    await fillForm(user)
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    await waitFor(() =>
      expect(registerMock).toHaveBeenCalledWith('jane@example.com', 'password1', undefined),
    )
    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/', { replace: true }))
  })

  it('shows the server error message when register rejects', async () => {
    registerMock.mockRejectedValueOnce(new Error('El correo ya está registrado.'))
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    )

    await fillForm(user)
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    expect(await screen.findByText('El correo ya está registrado.')).toBeInTheDocument()
    expect(navigateMock).not.toHaveBeenCalled()
  })

  it('passes the full name through when provided', async () => {
    registerMock.mockResolvedValueOnce(undefined)
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>,
    )

    await user.type(screen.getByLabelText('Nombre completo'), 'Jane Doe')
    await fillForm(user)
    await user.click(screen.getByRole('button', { name: 'Crear cuenta' }))

    await waitFor(() =>
      expect(registerMock).toHaveBeenCalledWith('jane@example.com', 'password1', 'Jane Doe'),
    )
  })
})
