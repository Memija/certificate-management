import type { ReactElement } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { SupportedLanguage, ThemePreference } from '@/types'

const mockRender = vi.fn()
const mockCreateRoot = vi.fn(() => ({
  render: mockRender,
}))
const mockHasResourceBundle = vi.fn<(lng: string, ns: string) => boolean>(() => true)
const mockGetInitialThemePreference = vi.fn<() => ThemePreference>(() => 'dark')
const mockResolveEffectiveTheme = vi.fn<(theme: ThemePreference) => 'dark' | 'light'>(() => 'dark')

let mockInitialLanguage: SupportedLanguage = 'en'
let mockInitialI18nReady: Promise<void> = Promise.resolve()
let shouldAppThrow = false

vi.mock('react-dom/client', () => ({
  createRoot: mockCreateRoot,
}))

vi.mock('@/App', () => ({
  default: () => {
    if (shouldAppThrow) {
      throw new Error('Fatal root render failure')
    }
    return <div data-testid="app-root" />
  },
}))

vi.mock('@/i18n', () => ({
  default: {
    hasResourceBundle: (lng: string, ns: string) => mockHasResourceBundle(lng, ns),
  },
  get initialLanguage() {
    return mockInitialLanguage
  },
  get initialI18nReady() {
    return mockInitialI18nReady
  },
}))

vi.mock('@/utils/system-settings', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/system-settings')>()
  return {
    ...actual,
    getInitialThemePreference: () => mockGetInitialThemePreference(),
    resolveEffectiveTheme: (theme: ThemePreference) => mockResolveEffectiveTheme(theme),
  }
})

describe('main entry point', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.clearAllMocks()
    document.body.innerHTML = '<div id="root"></div>'
    document.documentElement.removeAttribute('data-theme')
    mockInitialLanguage = 'en'
    mockInitialI18nReady = Promise.resolve()
    shouldAppThrow = false
    mockHasResourceBundle.mockReturnValue(true)
    mockGetInitialThemePreference.mockReturnValue('dark')
    mockResolveEffectiveTheme.mockReturnValue('dark')
  })

  afterEach(() => {
    document.documentElement.removeAttribute('data-theme')
    vi.restoreAllMocks()
  })

  it('applies initial theme and mounts App inside StrictMode and ErrorBoundary synchronously for English', async () => {
    await import('./main')

    const rootElement = document.getElementById('root')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(mockCreateRoot).toHaveBeenCalledTimes(1)
    expect(mockCreateRoot).toHaveBeenCalledWith(rootElement)
    expect(mockRender).toHaveBeenCalledTimes(1)

    const mountedTree = mockRender.mock.calls[0]?.[0] as ReactElement
    render(mountedTree)
    expect(screen.getByTestId('app-root')).toBeInTheDocument()
  })

  it('wraps App in a root ErrorBoundary that renders an h1 fallback on fatal crashes', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    shouldAppThrow = true

    await import('./main')

    const mountedTree = mockRender.mock.calls[0]?.[0] as ReactElement
    render(mountedTree)
    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument()
    expect(screen.getByText('Fatal root render failure')).toBeInTheDocument()
    errorSpy.mockRestore()
  })

  it('waits for initialI18nReady before mounting when non-English bundle is not yet loaded', async () => {
    let resolveReady: (() => void) | undefined
    mockInitialLanguage = 'de'
    mockHasResourceBundle.mockReturnValue(false)
    mockGetInitialThemePreference.mockReturnValue('light')
    mockResolveEffectiveTheme.mockReturnValue('light')
    mockInitialI18nReady = new Promise<void>((resolve) => {
      resolveReady = resolve
    })

    await import('./main')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')
    expect(mockCreateRoot).not.toHaveBeenCalled()

    resolveReady?.()
    await waitFor(() => {
      expect(mockCreateRoot).toHaveBeenCalledTimes(1)
      expect(mockRender).toHaveBeenCalledTimes(1)
    })
  })

  it('still mounts cleanly with a warning when initialI18nReady rejects', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    mockInitialLanguage = 'pl'
    mockHasResourceBundle.mockReturnValue(false)
    mockInitialI18nReady = Promise.reject(new Error('Locale chunk network failure'))

    await import('./main')

    await waitFor(() => {
      expect(mockCreateRoot).toHaveBeenCalledTimes(1)
      expect(mockRender).toHaveBeenCalledTimes(1)
    })
    expect(warnSpy).toHaveBeenCalledWith(
      'Failed to preload locale "pl", falling back to English:',
      expect.any(Error),
    )
    warnSpy.mockRestore()
  })

  it('throws a descriptive error when the #root element is missing from the DOM', async () => {
    document.body.innerHTML = ''

    await expect(import('./main')).rejects.toThrow(
      'Root element "#root" was not found in the document.',
    )
    expect(mockCreateRoot).not.toHaveBeenCalled()
  })
})
