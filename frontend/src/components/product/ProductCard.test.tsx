import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import type { ReactNode } from 'react'
import { ProductCard } from './ProductCard'
import { AuthProvider } from '../../context/AuthContext'
import { WishlistProvider } from '../../context/WishlistContext'
import type { Product, Variant } from '../../types'

function wrapper({ children }: { children: ReactNode }) {
  return (
    <MemoryRouter>
      <AuthProvider>
        <WishlistProvider>{children}</WishlistProvider>
      </AuthProvider>
    </MemoryRouter>
  )
}

function makeVariant(overrides: Partial<Variant> = {}): Variant {
  return {
    id: 1,
    sku: 'SKU-1',
    sale_price: 30,
    stock: 5,
    ...overrides,
  }
}

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 42,
    external_id: 'ext-42',
    source: 'aliexpress',
    title: 'Blusa de seda',
    status: 'active',
    variants: [makeVariant()],
    ...overrides,
  }
}

describe('ProductCard', () => {
  it('renders the product title and a single price when all variants share a price', () => {
    render(<ProductCard product={makeProduct()} />, { wrapper })
    expect(screen.getByText('Blusa de seda')).toBeInTheDocument()
    expect(screen.getByText(/30\.00/)).toBeInTheDocument()
  })

  it('renders a price range when variants have different prices', () => {
    const product = makeProduct({
      variants: [makeVariant({ id: 1, sale_price: 20 }), makeVariant({ id: 2, sale_price: 40 })],
    })
    render(<ProductCard product={product} />, { wrapper })
    expect(screen.getByText(/20\.00/)).toBeInTheDocument()
    expect(screen.getByText(/40\.00/)).toBeInTheDocument()
  })

  it('links to the product detail page', () => {
    render(<ProductCard product={makeProduct({ id: 99 })} />, { wrapper })
    expect(screen.getByRole('link')).toHaveAttribute('href', '/product/99')
  })

  it('shows the source label badge', () => {
    render(<ProductCard product={makeProduct({ source: 'shein' })} />, { wrapper })
    expect(screen.getByText('Shein')).toBeInTheDocument()
  })

  it('shows an "Agotado" badge when the product status is out_of_stock', () => {
    const product = makeProduct({ status: 'out_of_stock', variants: [makeVariant({ stock: 0 })] })
    render(<ProductCard product={product} />, { wrapper })
    expect(screen.getByText('Agotado')).toBeInTheDocument()
  })

  it('shows an "Agotado" badge when total stock across variants is zero, even if status is active', () => {
    const product = makeProduct({ status: 'active', variants: [makeVariant({ stock: 0 })] })
    render(<ProductCard product={product} />, { wrapper })
    expect(screen.getByText('Agotado')).toBeInTheDocument()
  })

  it('does not show the "Agotado" badge for an in-stock, active product', () => {
    render(<ProductCard product={makeProduct()} />, { wrapper })
    expect(screen.queryByText('Agotado')).not.toBeInTheDocument()
  })

  it('renders the brand name when present', () => {
    render(<ProductCard product={makeProduct({ brand: 'AISH Label' })} />, { wrapper })
    expect(screen.getByText('AISH Label')).toBeInTheDocument()
  })
})
