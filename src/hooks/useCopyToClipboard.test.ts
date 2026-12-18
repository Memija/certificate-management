import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { useCopyToClipboard } from './useCopyToClipboard'

describe('useCopyToClipboard', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('copies text, tracks copiedKey, resets after timeout, and supports manual resetCopied', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })

    const { result } = renderHook(() => useCopyToClipboard(1500))
    expect(result.current.isCopied).toBe(false)
    expect(result.current.copiedKey).toBeNull()

    let ok = false
    await act(async () => {
      ok = await result.current.copy('abc-123', 'serial')
    })
    expect(ok).toBe(true)
    expect(writeText).toHaveBeenCalledWith('abc-123')
    expect(result.current.isCopied).toBe(true)
    expect(result.current.copiedKey).toBe('serial')

    act(() => {
      vi.advanceTimersByTime(1500)
    })
    expect(result.current.isCopied).toBe(false)
    expect(result.current.copiedKey).toBeNull()

    // Manual resetCopied clears pending timer immediately
    await act(async () => {
      await result.current.copy('pem-data')
    })
    expect(result.current.copiedKey).toBe('default')
    act(() => {
      result.current.resetCopied()
    })
    expect(result.current.isCopied).toBe(false)
  })

  it('logs error and returns false when clipboard API rejects', async () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error('Permission denied')) },
    })

    const { result } = renderHook(() => useCopyToClipboard())
    let ok = true
    await act(async () => {
      ok = await result.current.copy('secret')
    })
    expect(ok).toBe(false)
    expect(result.current.isCopied).toBe(false)
    expect(errSpy).toHaveBeenCalled()
  })

  it('does not update state or throw if unmounted before async clipboard resolution completes', async () => {
    let resolveWrite!: () => void
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn(
          () =>
            new Promise<void>((resolve) => {
              resolveWrite = resolve
            }),
        ),
      },
    })

    const { result, unmount } = renderHook(() => useCopyToClipboard(1000))
    const copyPromise = result.current.copy('late-value')
    unmount()

    resolveWrite()
    expect(await copyPromise).toBe(true)
  })
})
