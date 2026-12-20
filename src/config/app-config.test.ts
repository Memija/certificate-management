import { describe, expect, it } from 'vitest'

import { ALL_APP_MODES, getCategoryForMode, isValidAppMode } from './app-config'

describe('app-config', () => {
  it('validates every AppMode and maps each mode to a navigation category', () => {
    expect(ALL_APP_MODES.length).toBeGreaterThan(0)
    for (const mode of ALL_APP_MODES) {
      expect(isValidAppMode(mode)).toBe(true)
      expect(getCategoryForMode(mode)).toBeTruthy()
    }

    expect(isValidAppMode('not-a-real-mode')).toBe(false)
    expect(isValidAppMode('')).toBe(false)
  })
})
