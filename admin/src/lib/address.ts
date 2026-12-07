import type { ShippingAddress } from '@/types';

/** One line per part of a shipping address, ready to show or paste into a supplier's checkout. */
export function addressLines(address: Partial<ShippingAddress>): string[] {
  const cityLine = [address.city, address.state, address.postal_code].filter(Boolean).join(', ');
  return [
    address.full_name,
    address.address_line1,
    address.address_line2,
    cityLine,
    address.country,
    address.phone ? `Tel: ${address.phone}` : null,
  ].filter((line): line is string => Boolean(line));
}
