import { describe, expect, it } from 'vitest'

import { formatExpiry, formatExpiryTooltip, getExpiryBreakdown } from './expiry-formatter'

const passthroughT = (key: string, defaultOrOpts?: string | Record<string, unknown>): string => {
  if (typeof defaultOrOpts === 'string') {
    return defaultOrOpts
  }
  if (defaultOrOpts && typeof defaultOrOpts.defaultValue === 'string') {
    let out = defaultOrOpts.defaultValue
    for (const [k, v] of Object.entries(defaultOrOpts)) {
      if (k !== 'defaultValue') {
        out = out.replaceAll(`{{${k}}}`, String(v))
      }
    }
    return out
  }
  return key
}

describe('expiry-formatter', () => {
  it('computes calendar breakdown across years, months, days, borrows, past, today, and invalid dates', () => {
    const base = new Date('2026-06-15T12:00:00Z')

    const futureYearsMonths = getExpiryBreakdown(new Date('2027-08-20T12:00:00Z'), base)
    expect(futureYearsMonths.isExpired).toBe(false)
    expect(futureYearsMonths.years).toBe(1)
    expect(futureYearsMonths.months).toBe(2)
    expect(futureYearsMonths.days).toBe(5)

    // Borrow days across month boundary and months across year boundary
    const borrow = getExpiryBreakdown(new Date('2027-02-05T12:00:00Z'), base)
    expect(borrow.years).toBe(0)
    expect(borrow.months).toBe(7)
    expect(borrow.days).toBeGreaterThan(0)

    const past = getExpiryBreakdown(new Date('2026-05-10T12:00:00Z'), base)
    expect(past.isExpired).toBe(true)
    expect(past.months).toBe(1)

    const sameInstant = getExpiryBreakdown(base, base)
    expect(sameInstant).toEqual({ years: 0, months: 0, days: 0, totalDays: 0, isExpired: false })

    const invalid = getExpiryBreakdown('not-a-date', base)
    expect(invalid).toEqual({ years: 0, months: 0, days: 0, totalDays: 0, isExpired: false })
  })

  it('formats relative durations, prefixes/suffixes, today states, and returns empty string on invalid dates', () => {
    const base = new Date('2026-06-01T00:00:00Z')

    expect(formatExpiry('not-a-valid-date', passthroughT, 'en', { baseDate: base })).toBe('')
    expect(formatExpiry(base, passthroughT, 'en', { baseDate: base })).toBe('expires today')
    expect(
      formatExpiry(base, passthroughT, 'en', { baseDate: base, includePrefixSuffix: false }),
    ).toBe('today')

    expect(
      formatExpiry(new Date('2027-08-15T00:00:00Z'), passthroughT, 'en', { baseDate: base }),
    ).toBe('in 1 year, 2 months')
    expect(
      formatExpiry(new Date('2027-06-05T00:00:00Z'), passthroughT, 'en', { baseDate: base }),
    ).toBe('in 1 year, 4 days')
    expect(
      formatExpiry(new Date('2026-07-06T00:00:00Z'), passthroughT, 'en', { baseDate: base }),
    ).toBe('in 1 month, 5 days')
    expect(
      formatExpiry(new Date('2026-06-04T00:00:00Z'), passthroughT, 'en', {
        baseDate: base,
        includePrefixSuffix: false,
      }),
    ).toBe('3 days')
    expect(
      formatExpiry(new Date('2026-05-10T00:00:00Z'), passthroughT, 'en', { baseDate: base }),
    ).toContain('ago')

    // Invalid BCP-47 locale falls back cleanly without throwing
    expect(
      formatExpiry(new Date('2026-06-02T00:00:00Z'), passthroughT, 'invalid_LOCALE!!!', {
        baseDate: base,
      }),
    ).toBe('in 1 day')
  })

  it('formats future, past, invalid, and fallback-locale expiry tooltips', () => {
    const base = new Date('2026-06-01T00:00:00Z')
    expect(formatExpiryTooltip('not-a-date', passthroughT, 'en', base)).toBe('')

    const futureTip = formatExpiryTooltip(
      new Date('2026-06-11T00:00:00Z'),
      passthroughT,
      'en',
      base,
    )
    expect(futureTip).toContain('in 10 days')
    expect(futureTip).toContain('•')

    const pastTip = formatExpiryTooltip(new Date('2026-05-20T00:00:00Z'), passthroughT, 'en', base)
    expect(pastTip).toContain('12 days ago')

    const fallbackLocaleTip = formatExpiryTooltip(
      new Date('2026-06-11T00:00:00Z'),
      passthroughT,
      'bad_locale!!!',
      base,
    )
    expect(fallbackLocaleTip).toContain('in 10 days')
  })
})
