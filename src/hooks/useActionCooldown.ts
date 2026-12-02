import { useCallback, useEffect, useRef, useState } from 'react'

export interface UseActionCooldownResult {
  cooldownTargetKey: string | null
  cooldownSeconds: number
  isTargetCoolingDown: (targetKey: string | null) => boolean
  startCooldown: (targetKey: string) => void
  clearCooldown: () => void
}

/**
 * Tracks a target-scoped cooldown countdown (in whole seconds) to prevent
 * rapid repeated triggering of network or cryptographic actions on the same target.
 */
export function useActionCooldown(durationSeconds: number): UseActionCooldownResult {
  const [cooldownTargetKey, setCooldownTargetKey] = useState<string | null>(null)
  const [cooldownSeconds, setCooldownSeconds] = useState(0)

  const targetRef = useRef<string | null>(null)
  const untilRef = useRef(0)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const clearCooldown = useCallback(() => {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current)
      intervalRef.current = null
    }
    targetRef.current = null
    untilRef.current = 0
    setCooldownTargetKey(null)
    setCooldownSeconds(0)
  }, [])

  const startCooldown = useCallback(
    (targetKey: string) => {
      clearCooldown()
      targetRef.current = targetKey
      untilRef.current = Date.now() + durationSeconds * 1000
      setCooldownTargetKey(targetKey)
      setCooldownSeconds(durationSeconds)

      intervalRef.current = setInterval(() => {
        const remaining = Math.max(0, Math.ceil((untilRef.current - Date.now()) / 1000))
        if (remaining <= 0) {
          clearCooldown()
          return
        }
        setCooldownSeconds(remaining)
      }, 1000)
    },
    [clearCooldown, durationSeconds],
  )

  const isTargetCoolingDown = useCallback((targetKey: string | null): boolean => {
    return targetKey !== null && targetRef.current === targetKey && Date.now() < untilRef.current
  }, [])

  useEffect(() => {
    return () => {
      if (intervalRef.current !== null) {
        clearInterval(intervalRef.current)
      }
    }
  }, [])

  return {
    cooldownTargetKey,
    cooldownSeconds,
    isTargetCoolingDown,
    startCooldown,
    clearCooldown,
  }
}
