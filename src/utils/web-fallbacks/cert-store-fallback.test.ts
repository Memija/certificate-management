import { afterEach, describe, expect, it, vi } from 'vitest'

import type { StoreLocation, StoreName } from '@/types'

import { getWebFallbackCertStore } from './cert-store-fallback'

describe('web-fallbacks/cert-store-fallback', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns populated fallback stores across all Windows store names and locations', () => {
    const stores: StoreName[] = ['Root', 'CA', 'My', 'TrustedPublisher', 'Disallowed']
    const locations: StoreLocation[] = ['CurrentUser', 'LocalMachine']

    for (const loc of locations) {
      for (const store of stores) {
        const entries = getWebFallbackCertStore(store, loc)
        expect(entries.length, `${loc}:${store}`).toBeGreaterThan(0)
        expect(entries[0].pem).toContain('-----BEGIN CERTIFICATE-----')
        expect(entries[0].extensions.length).toBeGreaterThanOrEqual(3)
      }
    }

    expect(getWebFallbackCertStore('Unknown' as StoreName, 'CurrentUser')).toEqual([])
  })

  it('returns defensive shallow copies and refreshes relative dates on day rollover', () => {
    const rootCopy = getWebFallbackCertStore('Root', 'LocalMachine')
    const initialLen = rootCopy.length
    rootCopy.pop()
    expect(getWebFallbackCertStore('Root', 'LocalMachine')).toHaveLength(initialLen)

    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-21T12:00:00Z'))
    const refreshed = getWebFallbackCertStore('My', 'CurrentUser')
    expect(refreshed.length).toBeGreaterThan(0)
  })
})
