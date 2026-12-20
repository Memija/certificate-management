import { describe, expect, it, vi } from 'vitest'

import { invokeTranslate, translateWithFallback } from './i18n-helpers'

describe('i18n-helpers', () => {
  it('invokes translator with string default, string default + options, or options object', () => {
    const t = vi.fn((key: string, defaultOrOpts?: string | Record<string, unknown>) =>
      typeof defaultOrOpts === 'string'
        ? defaultOrOpts
        : String(defaultOrOpts?.defaultValue ?? key),
    )

    expect(invokeTranslate(t, 'app.title', 'Fallback Title')).toBe('Fallback Title')
    expect(t).toHaveBeenLastCalledWith('app.title', 'Fallback Title')

    expect(invokeTranslate(t, 'app.count', 'Count {{n}}', { n: 5 })).toBe('Count {{n}}')
    expect(t).toHaveBeenLastCalledWith('app.count', 'Count {{n}}', { n: 5 })

    expect(invokeTranslate(t, 'app.opt', { defaultValue: 'From Opts', n: 3 })).toBe('From Opts')
    expect(t).toHaveBeenLastCalledWith('app.opt', { defaultValue: 'From Opts', n: 3 })
  })

  it('delegates to t when provided and interpolates all {{param}} tokens when t is omitted', () => {
    const t = vi.fn(
      (_key: string, opts?: string | Record<string, unknown>) =>
        `translated:${typeof opts === 'object' ? String(opts.count) : ''}`,
    )

    expect(translateWithFallback(t, 'app.items', '{{count}} items', { count: 7 })).toBe(
      'translated:7',
    )
    expect(translateWithFallback(undefined, 'app.plain', 'Plain fallback')).toBe('Plain fallback')
    expect(
      translateWithFallback(undefined, 'app.repeat', '{{name}} -> {{name}} ({{count}})', {
        name: 'CN',
        count: 2,
      }),
    ).toBe('CN -> CN (2)')
  })
})
