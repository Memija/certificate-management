import { afterEach, describe, expect, it, vi } from 'vitest'

import { ctSearchApiPlugin } from './ct-search-plugin.ts'
import { invokePluginMiddleware } from './test-helpers/mock-http.ts'

describe('ctSearchApiPlugin', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('rejects non-GET requests and missing or invalid domains', async () => {
    const plugin = ctSearchApiPlugin()

    const wrongMethod = await invokePluginMiddleware(plugin, {
      method: 'POST',
      url: '/?domain=example.com',
    })
    expect(wrongMethod.statusCode).toBe(405)
    expect(wrongMethod.headers.allow).toBe('GET')

    const missing = await invokePluginMiddleware(plugin, { url: '/' })
    expect(missing.statusCode).toBe(400)

    const invalid = await invokePluginMiddleware(plugin, {
      url: '/?domain=not%20a%20valid%20domain',
    })
    expect(invalid.statusCode).toBe(400)
  })

  it('returns crt.sh results, caches responses, and supports refresh=true', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              id: 101,
              issuer_ca_id: 1,
              issuer_name: 'C=US, O=Example CA',
              common_name: 'example.com',
              name_value: 'example.com',
              entry_timestamp: '2026-01-01T00:00:00',
              not_before: '2026-01-01T00:00:00',
              not_after: '2026-04-01T00:00:00',
              serial_number: '01',
            },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              id: 202,
              issuer_ca_id: 1,
              issuer_name: 'C=US, O=Example CA',
              common_name: 'example.com',
              name_value: 'example.com',
              entry_timestamp: '2026-02-01T00:00:00',
              not_before: '2026-02-01T00:00:00',
              not_after: '2026-05-01T00:00:00',
              serial_number: '02',
            },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
    vi.stubGlobal('fetch', fetchMock)

    const plugin = ctSearchApiPlugin()
    const first = await invokePluginMiddleware(plugin, { url: '/?domain=Example.COM.' })
    expect(first.statusCode).toBe(200)
    expect(first.headers['cache-control']).toBe('no-store')
    expect(first.json).toMatchObject({ ok: true, provider: 'crt.sh', rateLimited: false })

    const cached = await invokePluginMiddleware(plugin, { url: '/?domain=example.com' })
    expect((cached.json?.data as { id: number }[])[0].id).toBe(101)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    const refreshed = await invokePluginMiddleware(plugin, {
      url: '/?domain=example.com&refresh=true',
    })
    expect((refreshed.json?.data as { id: number }[])[0].id).toBe(202)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('falls back to CertSpotter stripping wildcard prefix and reports primary error', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('rate limited', { status: 429 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              id: '12345',
              issuer: { name: 'Example CA' },
              dns_names: ['www.example.org'],
              not_before: '2026-01-01T00:00:00Z',
              not_after: '2026-04-01T00:00:00Z',
              cert_sha256: 'abc123',
            },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      )
    vi.stubGlobal('fetch', fetchMock)
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const plugin = ctSearchApiPlugin()
    const result = await invokePluginMiddleware(plugin, { url: '/?domain=*.example.org.' })

    expect(result.statusCode).toBe(200)
    expect(result.json).toMatchObject({
      ok: true,
      provider: 'certspotter',
      rateLimited: true,
      primaryError: 'crt.sh unavailable (HTTP 429)',
    })
    expect(String(fetchMock.mock.calls[1][0])).toContain('domain=example.org&')
    expect(warnSpy).toHaveBeenCalled()
  })

  it('returns an operational 502 error when both providers fail', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>().mockResolvedValue(new Response('error', { status: 503 })),
    )
    vi.spyOn(console, 'warn').mockImplementation(() => {})

    const plugin = ctSearchApiPlugin()
    const result = await invokePluginMiddleware(plugin, { url: '/?domain=example.com' })
    expect(result.statusCode).toBe(200)
    expect(result.json).toMatchObject({
      ok: false,
      statusCode: 502,
    })
  })
})
