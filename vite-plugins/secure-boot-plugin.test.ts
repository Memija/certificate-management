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

import { secureBootApiPlugin } from './secure-boot-plugin.ts'
import { invokePluginMiddleware } from './test-helpers/mock-http.ts'

describe('secureBootApiPlugin', () => {
  beforeEach(() => {
    runPowerShellEncodedMock.mockReset()
    runElevatedPowerShellScriptMock.mockReset()
  })

  it('enforces GET and validates var query parameter against strict allowlist', async () => {
    const plugin = secureBootApiPlugin()

    const postRes = await invokePluginMiddleware(plugin, { method: 'POST', url: '/?var=PK' })
    expect(postRes.statusCode).toBe(405)
    expect(postRes.headers.allow).toBe('GET')

    const missing = await invokePluginMiddleware(plugin, { url: '/' })
    expect(missing.statusCode).toBe(400)

    const injected = await invokePluginMiddleware(plugin, { url: '/?var=PK;whoami' })
    expect(injected.statusCode).toBe(400)
    expect(injected.json?.error).toBe('Invalid "var" query parameter')
    expect(runPowerShellEncodedMock).not.toHaveBeenCalled()
  })

  it('fetches var=all in standard mode, caches results, and handles denied/malformed responses', async () => {
    runPowerShellEncodedMock
      .mockResolvedValueOnce(JSON.stringify({ PK: 'AQID', db: 'BAUG' }))
      .mockResolvedValueOnce('{}')
      .mockResolvedValueOnce('not-json')

    const plugin = secureBootApiPlugin()
    const okRes = await invokePluginMiddleware(plugin, { url: '/?var=all' })
    expect(okRes.statusCode).toBe(200)
    expect(okRes.json).toEqual({ ok: true, data: { PK: 'AQID', db: 'BAUG' } })

    const cached = await invokePluginMiddleware(plugin, { url: '/?var=all' })
    expect(cached.json).toEqual({ ok: true, data: { PK: 'AQID', db: 'BAUG' } })
    expect(runPowerShellEncodedMock).toHaveBeenCalledTimes(1)

    const denied = await invokePluginMiddleware(plugin, { url: '/?var=all&refresh=true' })
    expect(denied.statusCode).toBe(200)
    expect(denied.json).toMatchObject({ ok: false, statusCode: 500 })
    expect(String(denied.json?.error)).toContain('Access was denied')

    const malformed = await invokePluginMiddleware(plugin, { url: '/?var=all&refresh=true' })
    expect(malformed.json).toMatchObject({ ok: false, statusCode: 500 })
    expect(String(malformed.json?.error)).toContain('Unexpected PowerShell output')
  })

  it('fetches var=all in elevated mode using WriteAllText script and rejects invalid JSON errors', async () => {
    runElevatedPowerShellScriptMock
      .mockResolvedValueOnce(JSON.stringify({ PK: 'AQID', KEK: 'BAUG' }))
      .mockResolvedValueOnce('Privilege not held')

    const plugin = secureBootApiPlugin()
    const okRes = await invokePluginMiddleware(plugin, { url: '/?var=all&elevate=true' })
    expect(okRes.statusCode).toBe(200)
    expect(okRes.json).toEqual({ ok: true, data: { PK: 'AQID', KEK: 'BAUG' } })

    const buildScript = runElevatedPowerShellScriptMock.mock.calls[0][0].buildScript as (
      outPath: string,
    ) => string
    expect(buildScript('C:\\tmp\\out.json')).toContain('[System.IO.File]::WriteAllText')

    const errRes = await invokePluginMiddleware(plugin, { url: '/?var=all&elevate=true' })
    expect(errRes.json).toMatchObject({ ok: false, statusCode: 500 })
    expect(String(errRes.json?.error)).toContain('Elevated process error: Privilege not held')
  })

  it('parses structured JSON for elevated single-variable reads and returns 404 for empty variables', async () => {
    runElevatedPowerShellScriptMock
      .mockResolvedValueOnce(JSON.stringify({ ok: true, data: 'AQID\r\nBA==' }))
      .mockResolvedValueOnce(JSON.stringify({ ok: false, error: 'Unauthorized' }))
      .mockResolvedValueOnce('Unauthorized')
      .mockResolvedValueOnce(JSON.stringify({ ok: true, data: '' }))

    const plugin = secureBootApiPlugin()
    const valid = await invokePluginMiddleware(plugin, { url: '/?var=PK&elevate=true' })
    expect(valid.statusCode).toBe(200)
    expect(valid.json).toEqual({ ok: true, data: 'AQIDBA==' })

    const structuredErr = await invokePluginMiddleware(plugin, { url: '/?var=PK&elevate=true' })
    expect(structuredErr.json).toMatchObject({ ok: false, statusCode: 500 })
    expect(String(structuredErr.json?.error)).toContain('Elevated process error: Unauthorized')

    const rawWordErr = await invokePluginMiddleware(plugin, { url: '/?var=PK&elevate=true' })
    expect(rawWordErr.json).toMatchObject({ ok: false, statusCode: 500 })
    expect(String(rawWordErr.json?.error)).toContain('Elevated process error: Unauthorized')

    const empty = await invokePluginMiddleware(plugin, { url: '/?var=dbx&elevate=true' })
    expect(empty.statusCode).toBe(200)
    expect(empty.json).toMatchObject({ ok: false, statusCode: 404 })
  })
})
