import { beforeEach, describe, expect, it, vi } from 'vitest'

const runPowerShellEncodedMock = vi.hoisted(() => vi.fn())
const runElevatedPowerShellScriptMock = vi.hoisted(() => vi.fn())

vi.mock('./powershell.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./powershell.ts')>()
  return {
    ...actual,
    runPowerShellEncoded: runPowerShellEncodedMock,
    runElevatedPowerShellScript: runElevatedPowerShellScriptMock,
  }
})

import { certStoreApiPlugin } from './cert-store-plugin.ts'
import { invokePluginMiddleware } from './test-helpers/mock-http.ts'

describe('certStoreApiPlugin', () => {
  beforeEach(() => {
    runPowerShellEncodedMock.mockReset()
    runElevatedPowerShellScriptMock.mockReset()
  })

  it('rejects non-GET requests and non-allowlisted store or location params', async () => {
    const plugin = certStoreApiPlugin()

    const postRes = await invokePluginMiddleware(plugin, { method: 'POST', url: '/?store=Root' })
    expect(postRes.statusCode).toBe(405)
    expect(postRes.headers.allow).toBe('GET')

    const badStore = await invokePluginMiddleware(plugin, {
      url: '/?store=Root;calc&location=CurrentUser',
    })
    expect(badStore.statusCode).toBe(400)

    const badLoc = await invokePluginMiddleware(plugin, {
      url: '/?store=Root&location=InvalidLoc',
    })
    expect(badLoc.statusCode).toBe(400)
    expect(runPowerShellEncodedMock).not.toHaveBeenCalled()
  })

  it('serves batch=expiry with caching and refresh=true bypass', async () => {
    runPowerShellEncodedMock
      .mockResolvedValueOnce(
        JSON.stringify([
          {
            thumbprint: 'AA',
            subject: 'CN=Expiring',
            issuer: 'CN=CA',
            notBefore: '2025-01-01T00:00:00Z',
            notAfter: '2026-01-01T00:00:00Z',
            isExpired: false,
            isExpiringSoon: true,
            storeName: 'My',
            location: 'CurrentUser',
          },
        ]),
      )
      .mockResolvedValueOnce('[]')

    const plugin = certStoreApiPlugin()
    const first = await invokePluginMiddleware(plugin, { url: '/?batch=expiry' })
    expect(first.statusCode).toBe(200)
    expect(first.json?.ok).toBe(true)
    expect((first.json?.data as unknown[]).length).toBe(1)

    const cached = await invokePluginMiddleware(plugin, { url: '/?batch=expiry' })
    expect(cached.statusCode).toBe(200)
    expect(runPowerShellEncodedMock).toHaveBeenCalledTimes(1)

    const refreshed = await invokePluginMiddleware(plugin, { url: '/?batch=expiry&refresh=true' })
    expect(refreshed.json?.data).toEqual([])
    expect(runPowerShellEncodedMock).toHaveBeenCalledTimes(2)
  })

  it('warms sibling stores from a single location batch call and handles store errors', async () => {
    runPowerShellEncodedMock.mockResolvedValueOnce(
      JSON.stringify({
        Root: {
          ok: true,
          items: [{ thumbprint: '11', subject: 'CN=Root', issuer: 'CN=Root', certB64: 'AQID' }],
        },
        CA: {
          ok: true,
          items: [{ thumbprint: '22', subject: 'CN=SubCA', issuer: 'CN=Root', certB64: 'BAUG' }],
        },
        My: { ok: false, error: 'Access denied' },
      }),
    )

    const plugin = certStoreApiPlugin()
    const rootRes = await invokePluginMiddleware(plugin, {
      url: '/?store=Root&location=CurrentUser',
    })
    expect(rootRes.statusCode).toBe(200)
    expect((rootRes.json?.data as { thumbprint: string }[])[0].thumbprint).toBe('11')

    // Sibling CA store is served directly from warmed storeCache without extra PowerShell call
    const caRes = await invokePluginMiddleware(plugin, {
      url: '/?store=CA&location=CurrentUser',
    })
    expect(caRes.statusCode).toBe(200)
    expect((caRes.json?.data as { thumbprint: string }[])[0].thumbprint).toBe('22')
    expect(runPowerShellEncodedMock).toHaveBeenCalledTimes(1)

    // Store with ok:false returns an operational 500 error
    const myRes = await invokePluginMiddleware(plugin, {
      url: '/?store=My&location=CurrentUser',
    })
    expect(myRes.statusCode).toBe(200)
    expect(myRes.json).toMatchObject({ ok: false, error: 'Access denied', statusCode: 500 })
  })

  it('uses elevated PowerShell script with 60s timeout when elevate=true', async () => {
    runElevatedPowerShellScriptMock.mockResolvedValueOnce(
      JSON.stringify({
        Root: { ok: true, items: [] },
      }),
    )

    const plugin = certStoreApiPlugin()
    const res = await invokePluginMiddleware(plugin, {
      url: '/?store=Root&location=LocalMachine&elevate=true',
      hook: 'configurePreviewServer',
    })

    expect(res.statusCode).toBe(200)
    expect(res.json).toEqual({ ok: true, data: [] })
    expect(runElevatedPowerShellScriptMock).toHaveBeenCalledWith(
      expect.objectContaining({
        prefix: 'certstore',
        outputExtension: 'json',
        timeoutMs: 60_000,
      }),
    )
  })
})
