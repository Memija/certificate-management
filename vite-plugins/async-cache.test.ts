import { afterEach, describe, expect, it, vi } from 'vitest'

import { createAsyncCache } from './async-cache.ts'

describe('createAsyncCache', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('caches resolved values until TTL expires and reloads afterwards', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))

    const cache = createAsyncCache<string>(1000)
    const loader = vi
      .fn<() => Promise<string>>()
      .mockResolvedValueOnce('v1')
      .mockResolvedValueOnce('v2')

    expect(await cache.getOrLoad('key', false, loader)).toBe('v1')
    expect(await cache.getOrLoad('key', false, loader)).toBe('v1')
    expect(loader).toHaveBeenCalledTimes(1)

    vi.advanceTimersByTime(1001)
    expect(await cache.getOrLoad('key', false, loader)).toBe('v2')
    expect(loader).toHaveBeenCalledTimes(2)
  })

  it('deduplicates concurrent in-flight requests for the same key', async () => {
    const cache = createAsyncCache<string>(5000)
    let resolveLoader!: (value: string) => void
    const loader = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          resolveLoader = resolve
        }),
    )

    const p1 = cache.getOrLoad('shared', false, loader)
    const p2 = cache.getOrLoad('shared', false, loader)
    expect(p1).toBe(p2)
    expect(loader).toHaveBeenCalledTimes(1)

    resolveLoader('shared-value')
    expect(await Promise.all([p1, p2])).toEqual(['shared-value', 'shared-value'])
  })

  it('prevents an older superseded load from clearing inflight or overwriting a newer refresh', async () => {
    const cache = createAsyncCache<string>(10_000)
    let resolveOld!: (value: string) => void
    let resolveNew!: (value: string) => void

    const pOld = cache.getOrLoad(
      'k',
      false,
      () =>
        new Promise<string>((resolve) => {
          resolveOld = resolve
        }),
    )
    const pNew = cache.getOrLoad(
      'k',
      true,
      () =>
        new Promise<string>((resolve) => {
          resolveNew = resolve
        }),
    )

    // Case 1: old finishes while new is still pending — new remains in-flight & deduped
    resolveOld('stale')
    expect(await pOld).toBe('stale')
    const pJoin = cache.getOrLoad('k', false, async () => 'unexpected')
    expect(pJoin).toBe(pNew)

    resolveNew('fresh')
    expect(await pNew).toBe('fresh')
    expect(await pJoin).toBe('fresh')
    expect(await cache.getOrLoad('k', false, async () => 'miss')).toBe('fresh')

    // Case 2: new finishes first, old settles later — stale value must not overwrite fresh
    let resolveLate!: (value: string) => void
    let resolveFast!: (value: string) => void
    const pLate = cache.getOrLoad(
      'race',
      false,
      () =>
        new Promise<string>((resolve) => {
          resolveLate = resolve
        }),
    )
    const pFast = cache.getOrLoad(
      'race',
      true,
      () =>
        new Promise<string>((resolve) => {
          resolveFast = resolve
        }),
    )

    resolveFast('winner')
    expect(await pFast).toBe('winner')
    resolveLate('late-loser')
    expect(await pLate).toBe('late-loser')
    expect(await cache.getOrLoad('race', false, async () => 'miss')).toBe('winner')
  })

  it('prevents an in-flight load started before clear() from repopulating the cache', async () => {
    const cache = createAsyncCache<string>(10_000)
    let resolveSlow!: (value: string) => void
    const pending = cache.getOrLoad(
      'k',
      false,
      () =>
        new Promise<string>((resolve) => {
          resolveSlow = resolve
        }),
    )

    cache.clear()
    resolveSlow('stale-before-clear')
    expect(await pending).toBe('stale-before-clear')

    expect(await cache.getOrLoad('k', false, async () => 'after-clear')).toBe('after-clear')
  })

  it('enforces maxEntries using LRU eviction and prunes expired entries first', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))

    const cache = createAsyncCache<number>(10_000, 2)
    cache.set('a', 1)
    cache.set('b', 2)

    // Access 'a' so 'b' becomes least-recently used
    expect(await cache.getOrLoad('a', false, async () => 99)).toBe(1)

    cache.set('c', 3)
    const loaderA = vi.fn(async () => 10)
    const loaderB = vi.fn(async () => 20)

    expect(await cache.getOrLoad('a', false, loaderA)).toBe(1)
    expect(loaderA).not.toHaveBeenCalled()
    expect(await cache.getOrLoad('b', false, loaderB)).toBe(20)
    expect(loaderB).toHaveBeenCalledTimes(1)
  })

  it('clears inflight state after a failed loader so subsequent calls can retry', async () => {
    const cache = createAsyncCache<string>(5000)
    await expect(
      cache.getOrLoad('fail', false, async () => {
        throw new Error('boom')
      }),
    ).rejects.toThrow('boom')

    expect(await cache.getOrLoad('fail', false, async () => 'recovered')).toBe('recovered')
  })
})
