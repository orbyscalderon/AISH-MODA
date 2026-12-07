import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FulfillmentQueuePage } from './FulfillmentQueuePage';
import { ToastProvider } from '@/context/ToastContext';
import type { FulfillmentQueueItem } from '@/types';

const fetchQueueMock = vi.fn();
const markPurchasedMock = vi.fn();

vi.mock('@/api/admin', () => ({
  fetchFulfillmentQueue: (...args: unknown[]) => fetchQueueMock(...args),
  markItemPurchased: (...args: unknown[]) => markPurchasedMock(...args),
}));

function makeItem(overrides: Partial<FulfillmentQueueItem> = {}): FulfillmentQueueItem {
  return {
    order_item_id: 'item-1',
    order_id: 'order-12345678abc',
    order_created_at: new Date().toISOString(),
    order_status: 'processing',
    product_id: 'p1',
    product_title: 'Vestido floral',
    source: 'shein',
    external_id: '998877',
    supplier_url: 'https://us.shein.com/item-p-998877.html',
    variant_label: 'M / Rojo',
    sku: 'sku-1',
    image_url: null,
    quantity: 2,
    unit_price: '25.00',
    cost_price: '10.00',
    fulfillment_strategy: 'manual_notification',
    dispatch_failed: false,
    shipping_address: { full_name: 'Ana Cliente', address_line1: '1 Main St', city: 'Miami', state: 'FL', postal_code: '33101', country: 'US' },
    ...overrides,
  };
}

function renderPage() {
  return render(
    <ToastProvider>
      <FulfillmentQueuePage />
    </ToastProvider>,
  );
}

describe('FulfillmentQueuePage', () => {
  beforeEach(() => {
    fetchQueueMock.mockReset();
    markPurchasedMock.mockReset();
  });

  it('shows an empty state when nothing is pending', async () => {
    fetchQueueMock.mockResolvedValueOnce([]);
    renderPage();
    expect(await screen.findByText('Todo al día')).toBeInTheDocument();
  });

  it('lists items with the supplier link and ship-to address', async () => {
    fetchQueueMock.mockResolvedValueOnce([makeItem()]);
    renderPage();
    expect(await screen.findByText('Vestido floral')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Abrir en Shein/ })).toHaveAttribute(
      'href',
      'https://us.shein.com/item-p-998877.html',
    );
    expect(screen.getByText('Ana Cliente')).toBeInTheDocument();
    expect(screen.getByText('Miami, FL, 33101')).toBeInTheDocument();
  });

  it('marks an item purchased with the supplier order number and removes it', async () => {
    fetchQueueMock.mockResolvedValueOnce([makeItem()]);
    markPurchasedMock.mockResolvedValueOnce({});
    const user = userEvent.setup();
    renderPage();

    await user.type(
      await screen.findByLabelText('Número de pedido del proveedor para Vestido floral'),
      'GSH123',
    );
    await user.click(screen.getByRole('button', { name: 'Marcar comprado' }));

    await waitFor(() => expect(markPurchasedMock).toHaveBeenCalledWith('item-1', 'GSH123'));
    expect(await screen.findByText('Todo al día')).toBeInTheDocument();
  });
});
