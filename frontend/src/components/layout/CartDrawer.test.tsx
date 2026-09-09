import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import type { ReactNode } from 'react'
import { CartDrawer } from './CartDrawer'
import { AuthProvider } from '../../context/AuthContext'
import { CartProvider } from '../../context/CartContext'
import type { CartItem } from '../../types'

const STORAGE_KEY = 'aish_cart'

function wrapper({ children }: { children: ReactNode }) {
  return (
    <MemoryRouter>
      <AuthProvider>
        <CartProvider>{children}</CartProvider>
      </AuthProvider>
    </MemoryRouter>
  )
}

function seedCart(items: CartItem[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
}

const sampleItem: CartItem = {
  variant_id: 1,
  product_id: 10,
  product_title: 'Falda midi',
  sku: 'SKU-1',
  size: 'M',
  color: 'Negro',
  unit_price: 20,
  quantity: 2,
  stock: 8,
}

describe('CartDrawer', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('shows an empty-cart message and a link to the catalog when there are no items', async () => {
    render(<CartDrawer />, { wrapper })
    await waitFor(() => expect(screen.getByText('Tu carrito está vacío')).toBeInTheDocument())
    expect(screen.getByRole('link', { name: 'Ver catálogo' })).toHaveAttribute('href', '/')
  })

  it('renders cart items with title, variant details, and price', async () => {
    seedCart([sampleItem])
    render(<CartDrawer />, { wrapper })

    await waitFor(() => expect(screen.getByText('Falda midi')).toBeInTheDocument())
    expect(screen.getByText('M · Negro')).toBeInTheDocument()
    // unit_price 20 * quantity 2 = 40 (shown as both the line price and the subtotal)
    expect(screen.getAllByText(/40\.00/).length).toBeGreaterThan(0)
  })

  it('shows the subtotal and checkout links when the cart has items', async () => {
    seedCart([sampleItem])
    render(<CartDrawer />, { wrapper })

    await waitFor(() => expect(screen.getByText('Subtotal')).toBeInTheDocument())
    expect(screen.getByRole('link', { name: 'Ver carrito' })).toHaveAttribute('href', '/cart')
    expect(screen.getByRole('link', { name: 'Pagar ahora' })).toHaveAttribute('href', '/checkout')
  })

  it('removes an item when its remove button is clicked', async () => {
    seedCart([sampleItem])
    const user = userEvent.setup()
    render(<CartDrawer />, { wrapper })

    await waitFor(() => expect(screen.getByText('Falda midi')).toBeInTheDocument())
    await user.click(screen.getByLabelText('Quitar del carrito'))

    await waitFor(() => expect(screen.queryByText('Falda midi')).not.toBeInTheDocument())
    expect(screen.getByText('Tu carrito está vacío')).toBeInTheDocument()
  })

  it('increases quantity and recomputes the line price when the + button is clicked', async () => {
    seedCart([sampleItem])
    const user = userEvent.setup()
    render(<CartDrawer />, { wrapper })

    await waitFor(() => expect(screen.getByText('Falda midi')).toBeInTheDocument())
    await user.click(screen.getByLabelText('Aumentar cantidad'))

    // quantity goes from 2 to 3
    await waitFor(() => expect(screen.getByText('3')).toBeInTheDocument())
    // line price (3 * 20) and subtotal both become 60.00, so two matches are expected
    await waitFor(() => expect(screen.getAllByText(/60\.00/).length).toBeGreaterThan(0))
  })

  it('renders the drawer as a dialog labeled "Carrito de compras"', async () => {
    render(<CartDrawer />, { wrapper })
    expect(screen.getByRole('dialog', { name: 'Carrito de compras' })).toBeInTheDocument()
  })
})
