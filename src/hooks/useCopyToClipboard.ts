import { useCallback, useEffect, useRef, useState } from 'react'

export interface UseCopyToClipboardResult {
  copiedKey: string | null
  isCopied: boolean
  copy: (text: string, key?: string) => Promise<boolean>
  resetCopied: () => void
}

/**
 * Copies text to the clipboard with timed visual feedback, automatic timer cleanup,
 * and unmount safety so async clipboard promises never update state after unmount.
 */
export function useCopyToClipboard(resetMs = 2000): UseCopyToClipboardResult {
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const isMountedRef = useRef(true)

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const resetCopied = useCallback(() => {
    clearTimer()
    if (isMountedRef.current) {
      setCopiedKey(null)
    }
  }, [clearTimer])

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      clearTimer()
    }
  }, [clearTimer])

  const copy = useCallback(
    async (text: string, key = 'default'): Promise<boolean> => {
      try {
        await navigator.clipboard.writeText(text)
        if (!isMountedRef.current) {
          return true
        }
        setCopiedKey(key)
        clearTimer()
        if (resetMs > 0) {
          timerRef.current = setTimeout(() => {
            timerRef.current = null
            if (isMountedRef.current) {
              setCopiedKey(null)
            }
          }, resetMs)
        }
        return true
      } catch (err: unknown) {
        console.error('Clipboard copy failed:', err)
        return false
      }
    },
    [clearTimer, resetMs],
  )

  return {
    copiedKey,
    isCopied: copiedKey !== null,
    copy,
    resetCopied,
  }
}
