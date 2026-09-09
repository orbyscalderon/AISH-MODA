import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { StarRating } from './StarRating'

describe('StarRating', () => {
  it('renders as a read-only image with an aria-label describing the rating', () => {
    render(<StarRating value={3.6} />)
    expect(screen.getByRole('img', { name: '3.6 de 5 estrellas' })).toBeInTheDocument()
  })

  it('renders no interactive buttons when read-only', () => {
    render(<StarRating value={4} />)
    expect(screen.queryAllByRole('button')).toHaveLength(0)
  })

  it('renders as an interactive radiogroup when onChange is provided', () => {
    render(<StarRating value={0} onChange={() => {}} />)
    expect(screen.getByRole('radiogroup')).toBeInTheDocument()
    expect(screen.getAllByRole('button')).toHaveLength(5)
  })

  it('calls onChange with the clicked star number', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<StarRating value={0} onChange={onChange} />)

    await user.click(screen.getByLabelText('4 estrellas'))

    expect(onChange).toHaveBeenCalledWith(4)
  })

  it('marks stars up to the rounded value as pressed', () => {
    render(<StarRating value={3.4} onChange={() => {}} />)
    expect(screen.getByLabelText('3 estrellas')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByLabelText('4 estrellas')).toHaveAttribute('aria-pressed', 'false')
  })
})
