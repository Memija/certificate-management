import { describe, expect, it, vi } from 'vitest'

import { APP_MODE_STORAGE_KEY, THEME_STORAGE_KEY } from '@/config'

import {
  resolveInitialAppMode,
  resolveRouteNotFoundState,
  useAppStore,
  useThemeStore,
  useToastStore,
} from './index'

describe('Zustand stores', () => {
  it('manages mode, URL query sync, localStorage, sidebar, and window.__store in useAppStore', () => {
    expect(window.__store).toBe(useAppStore)
    expect(useAppStore.getState().mode).toBe('secure-boot')

    useAppStore.getState().setSidebarOpen(true)
    expect(useAppStore.getState().sidebarOpen).toBe(true)

    useAppStore.getState().toggleSidebar()
    expect(useAppStore.getState().sidebarOpen).toBe(false)

    useAppStore.getState().setSidebarOpen(true)
    useAppStore.getState().setMode('chain-validator')
    expect(useAppStore.getState().mode).toBe('chain-validator')
    expect(useAppStore.getState().sidebarOpen).toBe(false)
    expect(localStorage.getItem(APP_MODE_STORAGE_KEY)).toBe('chain-validator')
    expect(window.location.search).toContain('mode=chain-validator')

    window.history.replaceState(null, '', '/?mode=csr-inspector')
    expect(resolveInitialAppMode()).toBe('csr-inspector')
    useAppStore.getState().syncModeFromUrl()
    expect(useAppStore.getState().mode).toBe('csr-inspector')
    expect(useAppStore.getState().isNotFound).toBe(false)
  })

  it('detects unknown paths and invalid mode query params and recovers cleanly via setMode', () => {
    window.history.replaceState(null, '', '/?utm_source=docs')
    expect(resolveRouteNotFoundState()).toEqual({ isNotFound: false, notFoundPath: null })

    window.history.replaceState(null, '', '/index.html')
    expect(resolveRouteNotFoundState()).toEqual({ isNotFound: false, notFoundPath: null })

    window.history.replaceState(null, '', '/missing/page?foo=bar')
    expect(resolveRouteNotFoundState()).toEqual({
      isNotFound: true,
      notFoundPath: '/missing/page?foo=bar',
    })
    useAppStore.getState().syncModeFromUrl()
    expect(useAppStore.getState().isNotFound).toBe(true)
    expect(useAppStore.getState().notFoundPath).toBe('/missing/page?foo=bar')

    // Navigating via setMode resets pathname to '/' and clears 404 state
    useAppStore.getState().setMode('tls-scanner')
    expect(useAppStore.getState().isNotFound).toBe(false)
    expect(useAppStore.getState().notFoundPath).toBeNull()
    expect(window.location.pathname).toBe('/')
    expect(window.location.search).toBe('?mode=tls-scanner')

    // Invalid ?mode= query parameter also triggers 404
    window.history.replaceState(null, '', '/?mode=nonexistent-tool')
    useAppStore.getState().syncModeFromUrl()
    expect(useAppStore.getState().isNotFound).toBe(true)
    expect(useAppStore.getState().notFoundPath).toBe('/?mode=nonexistent-tool')

    // Returning to clean root URL via history clears 404 state
    window.history.replaceState(null, '', '/')
    useAppStore.getState().syncModeFromUrl()
    expect(useAppStore.getState().isNotFound).toBe(false)
    expect(useAppStore.getState().notFoundPath).toBeNull()

    // Embedded /certificate-management base path is valid and preserves mount prefix on recovery
    window.history.replaceState(null, '', '/certificate-management?mode=tls-scanner')
    expect(resolveRouteNotFoundState()).toEqual({ isNotFound: false, notFoundPath: null })

    window.history.replaceState(null, '', '/certificate-management/unknown')
    useAppStore.getState().syncModeFromUrl()
    expect(useAppStore.getState().isNotFound).toBe(true)
    useAppStore.getState().setMode('chain-validator')
    expect(useAppStore.getState().isNotFound).toBe(false)
    expect(window.location.pathname).toBe('/certificate-management')
    expect(window.location.search).toBe('?mode=chain-validator')
  })

  it('cycles themes (dark -> light -> system -> dark) and updates data-theme attribute', () => {
    useThemeStore.getState().setTheme('dark')
    expect(useThemeStore.getState().theme).toBe('dark')
    expect(useThemeStore.getState().effectiveTheme).toBe('dark')
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark')

    useThemeStore.getState().cycleTheme()
    expect(useThemeStore.getState().theme).toBe('light')
    expect(useThemeStore.getState().effectiveTheme).toBe('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')

    useThemeStore.getState().cycleTheme()
    expect(useThemeStore.getState().theme).toBe('system')

    useThemeStore.getState().syncWithSystem({ colorScheme: 'light' })
    expect(useThemeStore.getState().effectiveTheme).toBe('light')
    expect(document.documentElement.getAttribute('data-theme')).toBe('light')

    useThemeStore.getState().cycleTheme()
    expect(useThemeStore.getState().theme).toBe('dark')
  })

  it('adds, auto-removes, and clears toast notifications in useToastStore', () => {
    vi.useFakeTimers()
    try {
      const id = useToastStore.getState().showToast('Saved certificate', 'success', 1500)
      expect(useToastStore.getState().toasts).toHaveLength(1)
      expect(useToastStore.getState().toasts[0].id).toBe(id)

      vi.advanceTimersByTime(1600)
      expect(useToastStore.getState().toasts).toHaveLength(0)

      useToastStore.getState().showToast('Persistent info', 'info', 0)
      useToastStore.getState().showToast('Warning item', 'warning', 5000)
      expect(useToastStore.getState().toasts).toHaveLength(2)

      useToastStore.getState().clearToasts()
      expect(useToastStore.getState().toasts).toHaveLength(0)
    } finally {
      vi.useRealTimers()
    }
  })
})
