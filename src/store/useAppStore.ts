import { create } from 'zustand'

import { APP_MODE_STORAGE_KEY, isValidAppMode } from '@/config'
import type { AppMode } from '@/types'

export interface RouteNotFoundState {
  isNotFound: boolean
  notFoundPath: string | null
}

export interface AppState extends RouteNotFoundState {
  mode: AppMode
  sidebarOpen: boolean
  setMode: (mode: AppMode) => void
  setSidebarOpen: (open: boolean) => void
  toggleSidebar: () => void
  syncModeFromUrl: () => void
}

const VALID_BASE_PATHNAMES: ReadonlySet<string> = new Set([
  '',
  '/',
  '/index.html',
  '/certificate-management',
  '/certificate-management/',
])

function isValidBasePathname(pathname: string): boolean {
  return VALID_BASE_PATHNAMES.has(pathname)
}

function resolveRecoveryPathname(pathname: string): string {
  if (pathname === '/certificate-management' || pathname.startsWith('/certificate-management/')) {
    return '/certificate-management'
  }
  return '/'
}

export function resolveRouteNotFoundState(): RouteNotFoundState {
  if (typeof window !== 'undefined') {
    try {
      const { pathname, search } = window.location
      if (!isValidBasePathname(pathname)) {
        return { isNotFound: true, notFoundPath: `${pathname}${search}` }
      }

      const params = new URLSearchParams(search)
      if (params.has('mode') && !isValidAppMode(params.get('mode'))) {
        return { isNotFound: true, notFoundPath: `${pathname}${search}` }
      }
    } catch {
      // ignore URL parsing issues
    }
  }
  return { isNotFound: false, notFoundPath: null }
}

export function resolveInitialAppMode(): AppMode {
  if (typeof window !== 'undefined') {
    try {
      const params = new URLSearchParams(window.location.search)
      const queryMode = params.get('mode')
      if (isValidAppMode(queryMode)) {
        return queryMode
      }
    } catch {
      // ignore URL parsing issues
    }

    try {
      const savedMode = localStorage.getItem(APP_MODE_STORAGE_KEY)
      if (isValidAppMode(savedMode)) {
        return savedMode
      }
    } catch {
      // ignore localStorage issues
    }
  }
  return 'secure-boot'
}

const initialRouteState = resolveRouteNotFoundState()

export const useAppStore = create<AppState>((set, get) => ({
  mode: resolveInitialAppMode(),
  isNotFound: initialRouteState.isNotFound,
  notFoundPath: initialRouteState.notFoundPath,
  sidebarOpen: false,
  setMode: (mode: AppMode) => {
    if (!isValidAppMode(mode)) {
      return
    }
    const wasNotFound = get().isNotFound
    set({ mode, sidebarOpen: false, isNotFound: false, notFoundPath: null })
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(APP_MODE_STORAGE_KEY, mode)
      }
    } catch {
      // ignore storage quota/privacy errors
    }
    if (typeof window !== 'undefined') {
      try {
        const nextUrl = new URL(window.location.href)
        if (wasNotFound || !isValidBasePathname(nextUrl.pathname)) {
          nextUrl.pathname = resolveRecoveryPathname(nextUrl.pathname)
          nextUrl.search = ''
        }
        nextUrl.searchParams.set('mode', mode)
        window.history.replaceState(window.history.state, '', nextUrl)
      } catch {
        // ignore history API errors
      }
    }
  },
  setSidebarOpen: (open: boolean) => {
    set({ sidebarOpen: open })
  },
  toggleSidebar: () => {
    set((state) => ({ sidebarOpen: !state.sidebarOpen }))
  },
  syncModeFromUrl: () => {
    if (typeof window === 'undefined') {
      return
    }
    try {
      const routeState = resolveRouteNotFoundState()
      if (routeState.isNotFound) {
        set({
          isNotFound: true,
          notFoundPath: routeState.notFoundPath,
          sidebarOpen: false,
        })
        return
      }

      const params = new URLSearchParams(window.location.search)
      const queryMode = params.get('mode')
      if (isValidAppMode(queryMode)) {
        set((state) =>
          state.mode === queryMode && !state.isNotFound
            ? state
            : { mode: queryMode, isNotFound: false, notFoundPath: null },
        )
        localStorage.setItem(APP_MODE_STORAGE_KEY, queryMode)
      } else {
        set((state) => (state.isNotFound ? { isNotFound: false, notFoundPath: null } : state))
      }
    } catch {
      // ignore URL/storage errors
    }
  },
}))

declare global {
  interface Window {
    __store?: typeof useAppStore
  }
}

if (typeof window !== 'undefined') {
  window.__store = useAppStore
}
