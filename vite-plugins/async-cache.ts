export interface AsyncCache<T> {
  getOrLoad: (key: string, bypassCache: boolean, loader: () => Promise<T>) => Promise<T>
  set: (key: string, value: T) => void
  clear: () => void
}

interface CacheEntry<T> {
  value: T
  expiresAt: number
}

const DEFAULT_MAX_ENTRIES = 200

export function createAsyncCache<T>(
  ttlMs: number,
  maxEntries = DEFAULT_MAX_ENTRIES,
): AsyncCache<T> {
  const store = new Map<string, CacheEntry<T>>()
  const inflight = new Map<string, Promise<T>>()
  let generation = 0

  const writeEntry = (key: string, value: T): void => {
    const now = Date.now()
    if (store.has(key)) {
      store.delete(key)
    } else if (store.size >= maxEntries) {
      for (const [entryKey, entry] of store) {
        if (entry.expiresAt <= now) {
          store.delete(entryKey)
        }
      }
      while (store.size >= maxEntries) {
        const oldestKey = store.keys().next().value
        if (oldestKey === undefined) {
          break
        }
        store.delete(oldestKey)
      }
    }
    store.set(key, { value, expiresAt: now + ttlMs })
  }

  return {
    getOrLoad(key: string, bypassCache: boolean, loader: () => Promise<T>): Promise<T> {
      const now = Date.now()
      if (!bypassCache) {
        const hit = store.get(key)
        if (hit) {
          if (hit.expiresAt > now) {
            store.delete(key)
            store.set(key, hit)
            return Promise.resolve(hit.value)
          }
          store.delete(key)
        }
        const pending = inflight.get(key)
        if (pending) {
          return pending
        }
      }

      const loadGen = generation
      const promise = loader()
        .then((value) => {
          if (generation === loadGen && inflight.get(key) === promise) {
            writeEntry(key, value)
          }
          return value
        })
        .finally(() => {
          if (inflight.get(key) === promise) {
            inflight.delete(key)
          }
        })

      inflight.set(key, promise)
      return promise
    },
    set(key: string, value: T): void {
      writeEntry(key, value)
    },
    clear(): void {
      generation += 1
      store.clear()
      inflight.clear()
    },
  }
}
