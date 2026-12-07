import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginPage } from './LoginPage';
import { TWO_FACTOR_REQUIRED_DETAIL } from '@/api/auth';

const loginMock = vi.fn();
let authStatus: 'loading' | 'authenticated' | 'unauthenticated' | 'forbidden' = 'unauthenticated';

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({ login: loginMock, status: authStatus, user: null, error: null, logout: vi.fn() }),
}));

function renderLoginPage() {
  return render(
    <MemoryRouter>
      <LoginPage />
    </MemoryRouter>,
  );
}

describe('LoginPage', () => {
  beforeEach(() => {
    loginMock.mockReset();
    authStatus = 'unauthenticated';
  });

  it('renders email and password fields without a TOTP field initially', () => {
    renderLoginPage();
    expect(screen.getByLabelText('Correo')).toBeInTheDocument();
    expect(screen.getByLabelText('Contraseña')).toBeInTheDocument();
    expect(screen.queryByLabelText(/código de autenticación/i)).not.toBeInTheDocument();
  });

  it('reveals the TOTP field when login first fails with the 2FA-required detail', async () => {
    loginMock.mockRejectedValueOnce(new Error(TWO_FACTOR_REQUIRED_DETAIL));
    const user = userEvent.setup();
    renderLoginPage();

    await user.type(screen.getByLabelText('Correo'), 'admin@aish.com');
    await user.type(screen.getByLabelText('Contraseña'), 'pw123456');
    await user.click(screen.getByRole('button', { name: 'Ingresar' }));

    expect(await screen.findByLabelText(/código de autenticación/i)).toBeInTheDocument();
    expect(screen.queryByText('Código incorrecto. Inténtalo de nuevo.')).not.toBeInTheDocument();
  });

  it('shows an invalid-code error when the 2FA detail comes back a second time (code already submitted)', async () => {
    loginMock.mockRejectedValueOnce(new Error(TWO_FACTOR_REQUIRED_DETAIL));
    loginMock.mockRejectedValueOnce(new Error(TWO_FACTOR_REQUIRED_DETAIL));
    const user = userEvent.setup();
    renderLoginPage();

    await user.type(screen.getByLabelText('Correo'), 'admin@aish.com');
    await user.type(screen.getByLabelText('Contraseña'), 'pw123456');
    await user.click(screen.getByRole('button', { name: 'Ingresar' }));
    await screen.findByLabelText(/código de autenticación/i);

    await user.type(screen.getByLabelText(/código de autenticación/i), '000000');
    await user.click(screen.getByRole('button', { name: 'Verificar e ingresar' }));

    expect(await screen.findByText('Código incorrecto. Inténtalo de nuevo.')).toBeInTheDocument();
  });

  it('shows the raw error message for a non-2FA login failure', async () => {
    loginMock.mockRejectedValueOnce(new Error('Invalid credentials'));
    const user = userEvent.setup();
    renderLoginPage();

    await user.type(screen.getByLabelText('Correo'), 'admin@aish.com');
    await user.type(screen.getByLabelText('Contraseña'), 'wrong');
    await user.click(screen.getByRole('button', { name: 'Ingresar' }));

    expect(await screen.findByText('Invalid credentials')).toBeInTheDocument();
  });

  it('lets the user go back to email/password after the TOTP field is revealed', async () => {
    loginMock.mockRejectedValueOnce(new Error(TWO_FACTOR_REQUIRED_DETAIL));
    const user = userEvent.setup();
    renderLoginPage();

    await user.type(screen.getByLabelText('Correo'), 'admin@aish.com');
    await user.type(screen.getByLabelText('Contraseña'), 'pw123456');
    await user.click(screen.getByRole('button', { name: 'Ingresar' }));
    await screen.findByLabelText(/código de autenticación/i);

    await user.click(screen.getByRole('button', { name: 'Volver a correo y contraseña' }));

    expect(screen.queryByLabelText(/código de autenticación/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ingresar' })).toBeInTheDocument();
  });

  it('calls login with email and password (no TOTP) on the first submit', async () => {
    loginMock.mockResolvedValueOnce(undefined);
    const user = userEvent.setup();
    renderLoginPage();

    await user.type(screen.getByLabelText('Correo'), 'admin@aish.com');
    await user.type(screen.getByLabelText('Contraseña'), 'pw123456');
    await user.click(screen.getByRole('button', { name: 'Ingresar' }));

    await waitFor(() =>
      expect(loginMock).toHaveBeenCalledWith('admin@aish.com', 'pw123456', undefined),
    );
  });

  it('renders nothing to sign in with when already authenticated', () => {
    authStatus = 'authenticated';
    renderLoginPage();
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
  });

  it('renders nothing to sign in with when forbidden', () => {
    authStatus = 'forbidden';
    renderLoginPage();
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
  });
});
