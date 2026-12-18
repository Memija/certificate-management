import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { SystemSettingsPayload } from '@/types'

import {
  detectSystemLanguage,
  getInitialLanguage,
  getInitialThemePreference,
  isLanguageCustomized,
  isThemeCustomized,
  LANG_CUSTOMIZED_KEY,
  LANG_STORAGE_KEY,
  normalizeLanguageTag,
  resolveEffectiveTheme,
  setUserLanguagePreference,
  setUserThemePreference,
  syncSystemSettingsFromApi,
  THEME_CHANGED_EVENT,
  THEME_CUSTOMIZED_KEY,
  THEME_STORAGE_KEY,
} from './system-settings'

describe('system-settings', () => {
  const originalLocationHref = window.location.href

  beforeEach(() => {
    localStorage.clear()
    delete window.__SYSTEM_SETTINGS__
    window.history.replaceState({}, '', '/')
  })

  afterEach(() => {
    localStorage.clear()
    delete window.__SYSTEM_SETTINGS__
    window.history.replaceState({}, '', originalLocationHref)
    vi.restoreAllMocks()
  })

  it('normalizes BCP-47 language tags and underscores accurately', () => {
    expect(normalizeLanguageTag(null)).toBeNull()
    expect(normalizeLanguageTag(undefined)).toBeNull()
    expect(normalizeLanguageTag('   ')).toBeNull()
    expect(normalizeLanguageTag('sr-Cyrl')).toBe('sr-Cyrl')
    expect(normalizeLanguageTag('sr_Cyrl_RS')).toBe('sr-Cyrl')
    expect(normalizeLanguageTag('sr-Latn')).toBe('bs')
    expect(normalizeLanguageTag('sr-Latn-BA')).toBe('bs')
    expect(normalizeLanguageTag('sr-RS')).toBe('sr-Cyrl')
    expect(normalizeLanguageTag('hr-HR')).toBe('bs')
    expect(normalizeLanguageTag('bs-BA')).toBe('bs')
    expect(normalizeLanguageTag('de-AT')).toBe('de')
    expect(normalizeLanguageTag('id-ID')).toBe('id')
    expect(normalizeLanguageTag('in-ID')).toBe('id')
    expect(normalizeLanguageTag('pl-PL')).toBe('pl')
    expect(normalizeLanguageTag('en-GB')).toBe('en')
    expect(normalizeLanguageTag('fr-FR')).toBeNull()
  })

  it('detects system language across OS languages, browser locales, Intl, and region fallbacks', () => {
    // 1. OS primary non-English userLanguage wins immediately
    expect(detectSystemLanguage({ userLanguages: ['de-DE', 'en-US'] })).toBe('de')

    // 2. Browser primary non-English language when OS primary is English/absent
    const navLangsSpy = vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['pl-PL', 'en-US'])
    expect(detectSystemLanguage({ userLanguages: ['en-US'] })).toBe('pl')

    // 3. Full OS userLanguages list when browser primary is English
    navLangsSpy.mockReturnValue(['en-US'])
    expect(detectSystemLanguage({ userLanguages: ['fr-FR', 'bs-BA'] })).toBe('bs')

    // 4. preferredAppLanguage fallback
    expect(detectSystemLanguage({ preferredAppLanguage: 'id' })).toBe('id')

    // 5. OS regional locale & uiLanguages (excluding English)
    expect(detectSystemLanguage({ locale: 'sr-Cyrl-RS' })).toBe('sr-Cyrl')
    expect(detectSystemLanguage({ locale: 'en-US', uiLanguages: ['en-US', 'de-AT'] })).toBe('de')

    // 6. Browser languages fallback (when OS has no matches)
    navLangsSpy.mockReturnValue(['fr-FR', 'hr-HR'])
    expect(detectSystemLanguage({})).toBe('bs')

    // 7. Region fallback when navigator & Intl do not resolve to a supported language
    navLangsSpy.mockReturnValue(['fr-FR'])
    const dtfSpy = vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(
      () =>
        ({
          resolvedOptions: () => ({ locale: 'ja-JP' }),
        }) as Intl.DateTimeFormat,
    )

    expect(detectSystemLanguage({ region: 'AT' })).toBe('de')
    expect(detectSystemLanguage({ region: 'BA' })).toBe('bs')
    expect(detectSystemLanguage({ region: 'RS' })).toBe('sr-Cyrl')
    expect(detectSystemLanguage({ region: 'ID' })).toBe('id')
    expect(detectSystemLanguage({ region: 'PL' })).toBe('pl')
    expect(detectSystemLanguage({ region: 'US' })).toBe('en')
    expect(detectSystemLanguage({ region: 'JP' })).toBe('en')

    // Also covers Intl throwing
    dtfSpy.mockImplementation(() => {
      throw new Error('Intl unavailable')
    })
    expect(detectSystemLanguage({})).toBe('en')
  })

  it('resolves and persists language preferences from query string, customization, and auto-detection', () => {
    expect(isLanguageCustomized()).toBe(false)

    // Query parameter override takes precedence
    window.history.replaceState({}, '', '/?lng=pl')
    expect(getInitialLanguage()).toBe('pl')

    window.history.replaceState({}, '', '/?lang=de-CH')
    expect(getInitialLanguage()).toBe('de')

    // Explicit user preference persisted in localStorage
    window.history.replaceState({}, '', '/')
    setUserLanguagePreference('sr-Cyrl')
    expect(isLanguageCustomized()).toBe(true)
    expect(localStorage.getItem(LANG_CUSTOMIZED_KEY)).toBe('true')
    expect(localStorage.getItem(LANG_STORAGE_KEY)).toBe('sr-Cyrl')
    expect(getInitialLanguage()).toBe('sr-Cyrl')

    // Auto-detection writes detected value to localStorage when not customized
    localStorage.clear()
    window.__SYSTEM_SETTINGS__ = { userLanguages: ['bs-BA'] }
    expect(getInitialLanguage()).toBe('bs')
    expect(localStorage.getItem(LANG_STORAGE_KEY)).toBe('bs')
  })

  it('resolves, persists, and broadcasts theme preferences and effective theme', () => {
    expect(isThemeCustomized()).toBe(false)
    expect(getInitialThemePreference()).toBe('system')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('system')

    const eventListener = vi.fn()
    window.addEventListener(THEME_CHANGED_EVENT, eventListener)
    setUserThemePreference('light')
    window.removeEventListener(THEME_CHANGED_EVENT, eventListener)

    expect(isThemeCustomized()).toBe(true)
    expect(localStorage.getItem(THEME_CUSTOMIZED_KEY)).toBe('true')
    expect(getInitialThemePreference()).toBe('light')
    expect(eventListener).toHaveBeenCalledTimes(1)

    // Invalid stored value falls back to system
    localStorage.setItem(THEME_STORAGE_KEY, 'neon-invalid')
    expect(getInitialThemePreference()).toBe('system')

    // Effective theme resolution
    expect(resolveEffectiveTheme('dark')).toBe('dark')
    expect(resolveEffectiveTheme('light')).toBe('light')
    expect(resolveEffectiveTheme('system', { colorScheme: 'light' })).toBe('light')
    expect(resolveEffectiveTheme('system', { colorScheme: 'dark' })).toBe('dark')

    const matchMediaSpy = vi.spyOn(window, 'matchMedia').mockReturnValue({
      matches: true,
    } as MediaQueryList)
    expect(resolveEffectiveTheme('system', {})).toBe('dark')

    matchMediaSpy.mockReturnValue({ matches: false } as MediaQueryList)
    expect(resolveEffectiveTheme('system', {})).toBe('light')
  })

  it('handles syncSystemSettingsFromApi caching, deduplication, force overlap, and fallback responses', async () => {
    // 1. Returns pre-injected settings without fetching when force=false
    const injected: SystemSettingsPayload = { colorScheme: 'light', region: 'DE' }
    window.__SYSTEM_SETTINGS__ = injected
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    expect(await syncSystemSettingsFromApi()).toBe(injected)
    expect(fetchSpy).not.toHaveBeenCalled()

    // 2. Non-OK, non-JSON, and network failures gracefully fall back
    delete window.__SYSTEM_SETTINGS__
    fetchSpy.mockResolvedValueOnce(new Response('not found', { status: 404 }))
    expect(await syncSystemSettingsFromApi()).toBeNull()

    fetchSpy.mockResolvedValueOnce(
      new Response('<html>spa</html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      }),
    )
    expect(await syncSystemSettingsFromApi()).toBeNull()

    fetchSpy.mockRejectedValueOnce(new Error('offline'))
    expect(await syncSystemSettingsFromApi()).toBeNull()

    // 3. Deduplicates concurrent non-forced calls and handles overlapping force=true cleanly
    let resolveFirst!: (res: Response) => void
    let resolveSecond!: (res: Response) => void
    fetchSpy
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveFirst = resolve
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveSecond = resolve
          }),
      )

    const p1 = syncSystemSettingsFromApi(false)
    const p1Dup = syncSystemSettingsFromApi(false)
    expect(fetchSpy).toHaveBeenCalledTimes(4) // 3 earlier + 1 deduplicated

    const pForced = syncSystemSettingsFromApi(true)
    expect(fetchSpy).toHaveBeenCalledTimes(5)

    // First resolves BEFORE forced call; must not clear inflight tracker for pForced
    resolveFirst(
      new Response(JSON.stringify({ data: { colorScheme: 'dark', region: 'US' } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )
    const [firstPayload, dupPayload] = await Promise.all([p1, p1Dup])
    expect(firstPayload).toEqual({ colorScheme: 'dark', region: 'US' })
    expect(dupPayload).toEqual(firstPayload)

    resolveSecond(
      new Response(JSON.stringify({ data: { colorScheme: 'light', region: 'BA' } }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    )
    const forcedPayload = await pForced
    expect(forcedPayload).toEqual({ colorScheme: 'light', region: 'BA' })
    expect(window.__SYSTEM_SETTINGS__).toEqual({ colorScheme: 'light', region: 'BA' })
  })
})
