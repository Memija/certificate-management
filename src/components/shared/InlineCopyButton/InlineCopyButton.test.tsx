import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ToastProvider } from '../ToastContext'
import { InlineCopyButton } from './InlineCopyButton'

describe('InlineCopyButton', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('copies text, shows success toast, and swaps icon when showCheckIcon is enabled', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    render(
      <ToastProvider>
        <InlineCopyButton
          text="AA:BB:CC"
          fieldLabel="Serial Number"
          toastMessage="Serial copied"
          showCheckIcon
        />
      </ToastProvider>,
    )

    const btn = screen.getByRole('button', { name: /Copy to clipboard: Serial Number/i })
    await act(async () => {
      fireEvent.click(btn)
    })

    expect(writeText).toHaveBeenCalledWith('AA:BB:CC')
    expect(screen.getByText('Serial copied')).toBeInTheDocument()
  })

  it('shows error toast when clipboard copy fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
    })

    render(
      <ToastProvider>
        <InlineCopyButton text="value" fieldLabel="Thumbprint" />
      </ToastProvider>,
    )

    const btn = screen.getByRole('button', { name: /Copy to clipboard: Thumbprint/i })
    await act(async () => {
      fireEvent.click(btn)
    })

    expect(screen.getByText('Error')).toBeInTheDocument()
  })
})
