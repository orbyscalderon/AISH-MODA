import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OrdersPage } from './OrdersPage';
import { ToastProvider } from '@/context/ToastContext';
import type { Order } from '@/types';

const fetchOrdersMock = vi.fn();
const retryFulfillmentMock = vi.fn();
const updateOrderMock = vi.fn();

vi.mock('@/api/admin', () => ({
  fetchOrders: (...args: unknown[]) => fetchOrdersMock(...args),
  retryFulfillment: (...args: unknown[]) => retryFulfillmentMock(...args),
  updateOrder: (...args: unknown[]) => updateOrderMock(...args),
  refundOrder: vi.fn(),
}));

function renderOrdersPage() {
  return render(
    <ToastProvider>
      <OrdersPage />
    </ToastProvider>,
  );
}

function makeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 'order-abcdef123456',
    user_id: 'user-1',
    guest_email: null,
    status: 'paid',
    payment_method: 'card',
    tracking_number: null,
    // Decimal, serialized as a string by the backend - kept as a string here
    // too so this fixture matches the real wire format rather than the
    // shape a naive TS type would suggest.
    total_amount: '59.99',
    created_at: '2024-05-01T10:00:00Z',
    items: [],
    ...overrides,
  };
}

describe('OrdersPage', () => {
  beforeEach(() => {
    fetchOrdersMock.mockReset();
    retryFulfillmentMock.mockReset();
    updateOrderMock.mockReset();
  });

  it('shows a loading state while orders are being fetched', async () => {
    let resolveFn: (orders: Order[]) => void = () => {};
    fetchOrdersMock.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveFn = resolve;
      }),
    );

    renderOrdersPage();

    expect(screen.getByText('Cargando pedidos…')).toBeInTheDocument();

    resolveFn([]);
    await waitFor(() => expect(screen.queryByText('Cargando pedidos…')).not.toBeInTheDocument());
  });

  it('shows an empty state when there are no orders', async () => {
    fetchOrdersMock.mockResolvedValueOnce([]);
    renderOrdersPage();

    expect(await screen.findByText('No se encontraron pedidos')).toBeInTheDocument();
    expect(screen.getByText('Prueba con otro filtro de estado.')).toBeInTheDocument();
  });

  it('renders a table row per order once loaded', async () => {
    fetchOrdersMock.mockResolvedValueOnce([
      makeOrder({ id: 'order-111111111111', status: 'paid' }),
      makeOrder({ id: 'order-222222222222', status: 'shipped' }),
    ]);
    renderOrdersPage();

    await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(3)); // 1 header + 2 data rows
    expect(screen.getByText('#order-11')).toBeInTheDocument();
    expect(screen.getByText('#order-22')).toBeInTheDocument();
    expect(screen.getByText('2 of 2 orders')).toBeInTheDocument();
  });

  it('shows an error banner when the fetch fails', async () => {
    fetchOrdersMock.mockRejectedValueOnce(new Error('Network down'));
    renderOrdersPage();

    expect(await screen.findByText('Network down')).toBeInTheDocument();
  });

  it('filters the visible orders by status', async () => {
    fetchOrdersMock.mockResolvedValueOnce([
      makeOrder({ id: 'order-111111111111', status: 'paid' }),
      makeOrder({ id: 'order-222222222222', status: 'shipped' }),
    ]);
    const user = userEvent.setup();
    renderOrdersPage();

    await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(3));

    // The "Status" <label> isn't wired to the <select> via htmlFor/id, so it's
    // not associated for accessible-name lookups; select it by role instead
    // since it's the only <select> on the page.
    const select = screen.getByRole('combobox');
    await user.selectOptions(select, 'shipped');

    await waitFor(() => expect(screen.getAllByRole('row')).toHaveLength(2)); // header + 1 filtered row
    expect(screen.queryByText('#order-11')).not.toBeInTheDocument();
    expect(screen.getByText('#order-22')).toBeInTheDocument();
    expect(screen.getByText('1 of 2 orders')).toBeInTheDocument();
  });

  it('opens the order detail modal when a row is clicked', async () => {
    fetchOrdersMock.mockResolvedValueOnce([makeOrder({ id: 'order-333333333333' })]);
    const user = userEvent.setup();
    renderOrdersPage();

    await waitFor(() => expect(screen.getByText('#order-33')).toBeInTheDocument());
    await user.click(screen.getByText('#order-33'));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Pedido #order-33')).toBeInTheDocument();
  });

  it('formats decimal money fields (sent as strings by the backend) without throwing', async () => {
    // Regression test: total_amount/unit_price arrive as JSON strings (Decimal
    // serialization), not numbers - formatMoney previously assumed a number and
    // called .toFixed directly, which throws on a string and crashed this page
    // for any order with items.
    fetchOrdersMock.mockResolvedValueOnce([
      makeOrder({
        id: 'order-444444444444',
        total_amount: '38.00',
        items: [
          {
            id: 'item-1',
            variant_id: 'variant-abcdef12',
            quantity: 2,
            unit_price: '19.50',
            fulfillment_dispatched: false,
          },
        ],
      }),
    ]);
    const user = userEvent.setup();
    renderOrdersPage();

    await waitFor(() => expect(screen.getByText('#order-44')).toBeInTheDocument());
    expect(screen.getByText('$38.00')).toBeInTheDocument();

    await user.click(screen.getByText('#order-44'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('$19.50')).toBeInTheDocument();
    expect(within(dialog).getByText('$39.00')).toBeInTheDocument(); // 19.50 * 2 subtotal
  });
});
