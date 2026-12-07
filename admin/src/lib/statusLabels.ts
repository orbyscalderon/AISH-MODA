import type { OrderStatus, ProductStatus } from '@/types';

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: 'Pendiente de pago',
  paid: 'Pagado',
  processing: 'En proceso',
  shipped: 'Enviado',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
};

export const PRODUCT_STATUS_LABEL: Record<ProductStatus, string> = {
  active: 'Activo',
  inactive: 'Inactivo',
  out_of_stock: 'Agotado',
};
