import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { OrderView } from './OrderView'
import type { Order } from '../../types'

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 1,
    user_id: 1,
    status: 'processing',
    payment_method: 'stripe',
    total_amount: 50,
    created_at: '2026-12-01T10:00:00Z',
    items: [{ id: 1, variant_id: 7, quantity: 2, unit_price: 25, purchased_at: null }],
    coupon_code: null,
    discount_amount: null,
    ...overrides,
  }
}

function renderView(order: Order, handlers: Partial<Parameters<typeof OrderView>[0]> = {}) {
  const props = {
    order,
    onCancel: vi.fn(async () => ({ ...order, status: 'cancelled' })),
    onRequestReturn: vi.fn(async (reason: string) => ({ ...order, return_requested_at: '2026-12-05', return_reason: reason })),
    onUpdated: vi.fn(),
    ...handlers,
  }
  render(
    <MemoryRouter>
      <OrderView {...props} />
    </MemoryRouter>,
  )
  return props
}

describe('OrderView', () => {
  it('offers cancellation while nothing has been bought from the supplier', () => {
    renderView(makeOrder())
    expect(screen.getByRole('button', { name: 'Cancelar pedido' })).toBeInTheDocument()
  })

  it('hides cancellation once an item was purchased from the supplier', () => {
    renderView(makeOrder({ items: [{ id: 1, variant_id: 7, quantity: 1, unit_price: 25, purchased_at: '2026-12-02' }] }))
    expect(screen.queryByRole('button', { name: 'Cancelar pedido' })).not.toBeInTheDocument()
    expect(screen.getByText(/ya está en camino desde el proveedor/)).toBeInTheDocument()
  })

  it('links the tracking number to the carrier-agnostic tracker', () => {
    renderView(makeOrder({ status: 'shipped', tracking_number: 'YT123' }))
    expect(screen.getByRole('link', { name: 'Rastrear paquete' })).toHaveAttribute(
      'href',
      'https://t.17track.net/en#nums=YT123',
    )
  })

  it('sends a return request for a delivered order', async () => {
    const props = renderView(makeOrder({ status: 'delivered' }))
    fireEvent.click(screen.getByRole('button', { name: 'Solicitar devolución' }))
    fireEvent.change(screen.getByLabelText('¿Por qué quieres devolverlo?'), { target: { value: 'No me quedó' } })
    fireEvent.click(screen.getByRole('button', { name: 'Enviar solicitud' }))
    await waitFor(() => expect(props.onRequestReturn).toHaveBeenCalledWith('No me quedó'))
    expect(props.onUpdated).toHaveBeenCalled()
  })

  it('shows tax and refunds in the totals', () => {
    renderView(makeOrder({ status: 'delivered', tax_amount: '3.50', refunded_amount: '10.00' }))
    expect(screen.getByText('Impuestos')).toBeInTheDocument()
    expect(screen.getByText(/Reembolsamos/)).toBeInTheDocument()
  })
})
