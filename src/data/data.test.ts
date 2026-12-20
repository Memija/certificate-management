import { describe, expect, it } from 'vitest'

import { ALL_LEARNING_TERMS } from '@/types'

import {
  EDUCATION_TOPICS,
  getCountryName,
  isValidCountryCode,
  PEM_DER_PRESETS,
  PFX_PRESETS,
} from './index'

describe('static data presets and country codes', () => {
  it('validates ISO country codes and resolves localized country names', () => {
    expect(isValidCountryCode('BA')).toBe(true)
    expect(isValidCountryCode('de')).toBe(true)
    expect(isValidCountryCode('ZZZ')).toBe(false)
    expect(getCountryName('DE', 'en')).toBeTruthy()
  })

  it('maintains 1:1 parity between EDUCATION_TOPICS and ALL_LEARNING_TERMS and valid format presets', () => {
    expect(Object.keys(EDUCATION_TOPICS).sort()).toEqual([...ALL_LEARNING_TERMS].sort())
    expect(PEM_DER_PRESETS.length).toBeGreaterThan(0)
    expect(PEM_DER_PRESETS[0].createFile().name).toContain('.pem')
    expect(PFX_PRESETS.length).toBeGreaterThan(0)
  })
})
