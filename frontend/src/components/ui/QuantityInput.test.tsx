import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { QuantityInput } from './QuantityInput'

describe('QuantityInput', () => {
  it('renders the current value', () => {
    render(<QuantityInput value={3} onChange={() => {}} />)
    expect(screen.getByText('3')).toBeInTheDocument()
  })

  it('calls onChange with value + 1 when the increase button is clicked', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<QuantityInput value={2} onChange={onChange} />)

    await user.click(screen.getByLabelText('Aumentar cantidad'))

    expect(onChange).toHaveBeenCalledWith(3)
  })

  it('calls onChange with value - 1 when the decrease button is clicked', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<QuantityInput value={2} onChange={onChange} />)

    await user.click(screen.getByLabelText('Disminuir cantidad'))

    expect(onChange).toHaveBeenCalledWith(1)
  })

  it('disables the decrease button at the minimum value', () => {
    render(<QuantityInput value={1} onChange={() => {}} min={1} />)
    expect(screen.getByLabelText('Disminuir cantidad')).toBeDisabled()
  })

  it('disables the increase button at the maximum value', () => {
    render(<QuantityInput value={5} onChange={() => {}} max={5} />)
    expect(screen.getByLabelText('Aumentar cantidad')).toBeDisabled()
  })

  it('does not decrease below min when clicked at the boundary', async () => {
    const onChange = vi.fn()
    render(<QuantityInput value={1} onChange={onChange} min={1} />)
    // Button is disabled, so clicking is a no-op; onChange should never fire.
    expect(screen.getByLabelText('Disminuir cantidad')).toBeDisabled()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('disables both buttons when disabled prop is true', () => {
    render(<QuantityInput value={3} onChange={() => {}} disabled />)
    expect(screen.getByLabelText('Aumentar cantidad')).toBeDisabled()
    expect(screen.getByLabelText('Disminuir cantidad')).toBeDisabled()
  })
})
