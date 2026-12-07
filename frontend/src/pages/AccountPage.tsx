import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { changePassword, deleteAccount, updateProfile } from '../lib/api'
import type { ShippingAddress } from '../types'
import { Spinner } from '../components/ui/Spinner'
import { usePageMeta } from '../hooks/usePageMeta'

const EMPTY_ADDRESS: ShippingAddress = {
  full_name: '',
  phone: '',
  address_line1: '',
  address_line2: '',
  city: '',
  state: '',
  postal_code: '',
  country: '',
}

const ADDRESS_FIELDS: { key: keyof ShippingAddress; label: string; optional?: boolean; wide?: boolean }[] = [
  { key: 'full_name', label: 'Nombre completo', wide: true },
  { key: 'phone', label: 'Teléfono' },
  { key: 'country', label: 'País' },
  { key: 'address_line1', label: 'Dirección', wide: true },
  { key: 'address_line2', label: 'Apartamento, suite (opcional)', optional: true, wide: true },
  { key: 'city', label: 'Ciudad' },
  { key: 'state', label: 'Estado' },
  { key: 'postal_code', label: 'Código postal' },
]

type Status = { kind: 'ok' | 'error'; text: string } | null

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-ink-100 bg-white p-6">
      <h2 className="font-display text-lg text-ink-900">{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  )
}

function StatusLine({ status }: { status: Status }) {
  if (!status) return null
  return (
    <p className={`text-sm ${status.kind === 'ok' ? 'text-emerald-700' : 'text-blush-700'}`}>{status.text}</p>
  )
}

export function AccountPage() {
  const { user, refreshUser, logout } = useAuth()
  const navigate = useNavigate()
  usePageMeta('Mi cuenta')

  const [fullName, setFullName] = useState(user?.full_name ?? '')
  const [profileStatus, setProfileStatus] = useState<Status>(null)
  const [savingProfile, setSavingProfile] = useState(false)

  const [address, setAddress] = useState<ShippingAddress>(EMPTY_ADDRESS)
  const [addressStatus, setAddressStatus] = useState<Status>(null)
  const [savingAddress, setSavingAddress] = useState(false)

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [passwordStatus, setPasswordStatus] = useState<Status>(null)
  const [savingPassword, setSavingPassword] = useState(false)

  const [deletePassword, setDeletePassword] = useState('')
  const [deleteStatus, setDeleteStatus] = useState<Status>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    setFullName(user?.full_name ?? '')
    const saved = user?.default_shipping_address
    setAddress(saved ? { ...EMPTY_ADDRESS, ...saved, address_line2: saved.address_line2 ?? '' } : EMPTY_ADDRESS)
  }, [user])

  if (!user) return null

  async function handleProfile(e: FormEvent) {
    e.preventDefault()
    setSavingProfile(true)
    setProfileStatus(null)
    try {
      await updateProfile({ full_name: fullName })
      await refreshUser()
      setProfileStatus({ kind: 'ok', text: 'Datos guardados.' })
    } catch (err) {
      setProfileStatus({ kind: 'error', text: err instanceof Error ? err.message : 'No se pudo guardar.' })
    } finally {
      setSavingProfile(false)
    }
  }

  async function handleAddress(e: FormEvent) {
    e.preventDefault()
    setSavingAddress(true)
    setAddressStatus(null)
    try {
      await updateProfile({ default_shipping_address: address })
      await refreshUser()
      setAddressStatus({ kind: 'ok', text: 'Dirección guardada. La usaremos para llenar el checkout.' })
    } catch (err) {
      setAddressStatus({ kind: 'error', text: err instanceof Error ? err.message : 'No se pudo guardar.' })
    } finally {
      setSavingAddress(false)
    }
  }

  async function handleRemoveAddress() {
    setSavingAddress(true)
    setAddressStatus(null)
    try {
      await updateProfile({ default_shipping_address: null })
      await refreshUser()
      setAddressStatus({ kind: 'ok', text: 'Dirección eliminada.' })
    } catch (err) {
      setAddressStatus({ kind: 'error', text: err instanceof Error ? err.message : 'No se pudo eliminar.' })
    } finally {
      setSavingAddress(false)
    }
  }

  async function handlePassword(e: FormEvent) {
    e.preventDefault()
    setSavingPassword(true)
    setPasswordStatus(null)
    try {
      await changePassword(currentPassword, newPassword)
      setCurrentPassword('')
      setNewPassword('')
      setPasswordStatus({ kind: 'ok', text: 'Contraseña actualizada.' })
    } catch (err) {
      setPasswordStatus({ kind: 'error', text: err instanceof Error ? err.message : 'No se pudo actualizar.' })
    } finally {
      setSavingPassword(false)
    }
  }

  async function handleDelete(e: FormEvent) {
    e.preventDefault()
    const confirmed = window.confirm(
      'Se borrarán tus datos personales, tu lista de deseos y tu carrito. Esta acción no se puede deshacer. ¿Continuar?',
    )
    if (!confirmed) return
    setDeleting(true)
    setDeleteStatus(null)
    try {
      await deleteAccount(deletePassword)
      logout()
      navigate('/', { replace: true })
    } catch (err) {
      setDeleteStatus({ kind: 'error', text: err instanceof Error ? err.message : 'No se pudo eliminar la cuenta.' })
      setDeleting(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="font-display text-3xl text-ink-900">Mi cuenta</h1>
      <p className="mt-1 text-sm text-ink-500">
        {user.email} ·{' '}
        <Link to="/account/orders" className="underline hover:text-blush-600">
          Mis pedidos
        </Link>{' '}
        ·{' '}
        <Link to="/wishlist" className="underline hover:text-blush-600">
          Lista de deseos
        </Link>
      </p>

      <div className="mt-8 space-y-6">
        <Card title="Datos personales">
          <form onSubmit={handleProfile} className="space-y-3">
            <div>
              <label htmlFor="account-name" className="label">
                Nombre
              </label>
              <input
                id="account-name"
                className="input"
                value={fullName}
                maxLength={255}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>
            <StatusLine status={profileStatus} />
            <button type="submit" disabled={savingProfile} className="btn-primary">
              {savingProfile ? <Spinner /> : 'Guardar'}
            </button>
          </form>
        </Card>

        <Card title="Dirección de envío guardada">
          <form onSubmit={handleAddress} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {ADDRESS_FIELDS.map((field) => (
                <div key={field.key} className={field.wide ? 'sm:col-span-2' : ''}>
                  <label htmlFor={`address-${field.key}`} className="label">
                    {field.label}
                  </label>
                  <input
                    id={`address-${field.key}`}
                    className="input"
                    required={!field.optional}
                    value={address[field.key] ?? ''}
                    onChange={(e) => setAddress((a) => ({ ...a, [field.key]: e.target.value }))}
                  />
                </div>
              ))}
            </div>
            <StatusLine status={addressStatus} />
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={savingAddress} className="btn-primary">
                {savingAddress ? <Spinner /> : 'Guardar dirección'}
              </button>
              {user.default_shipping_address && (
                <button type="button" onClick={handleRemoveAddress} disabled={savingAddress} className="btn-outline">
                  Eliminar dirección
                </button>
              )}
            </div>
          </form>
        </Card>

        <Card title="Cambiar contraseña">
          <form onSubmit={handlePassword} className="space-y-3">
            <div>
              <label htmlFor="current-password" className="label">
                Contraseña actual
              </label>
              <input
                id="current-password"
                type="password"
                autoComplete="current-password"
                className="input"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="new-password" className="label">
                Nueva contraseña
              </label>
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                className="input"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
              <p className="mt-1 text-xs text-ink-400">Mínimo 8 caracteres, con al menos una letra y un número.</p>
            </div>
            <StatusLine status={passwordStatus} />
            <button type="submit" disabled={savingPassword} className="btn-primary">
              {savingPassword ? <Spinner /> : 'Actualizar contraseña'}
            </button>
          </form>
        </Card>

        <Card title="Eliminar mi cuenta">
          <form onSubmit={handleDelete} className="space-y-3">
            <p className="text-sm text-ink-600">
              Borramos tu nombre, correo, dirección guardada, carrito y lista de deseos. Conservamos tus pedidos
              anteriores de forma anónima porque la ley nos obliga a guardar los registros de ventas.
            </p>
            <div>
              <label htmlFor="delete-password" className="label">
                Confirma con tu contraseña
              </label>
              <input
                id="delete-password"
                type="password"
                autoComplete="current-password"
                className="input"
                required
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
              />
            </div>
            <StatusLine status={deleteStatus} />
            <button type="submit" disabled={deleting} className="btn-outline text-blush-700">
              {deleting ? <Spinner /> : 'Eliminar mi cuenta definitivamente'}
            </button>
          </form>
        </Card>
      </div>
    </div>
  )
}
