import type { IndexHtmlTransformContext, ViteDevServer } from 'vite'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const execFileAsyncMock = vi.hoisted(() => vi.fn())

vi.mock('./powershell.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./powershell.ts')>()
  return {
    ...actual,
    execFileAsync: execFileAsyncMock,
  }
})

import { systemSettingsApiPlugin } from './system-settings-plugin.ts'
import { invokePluginMiddleware } from './test-helpers/mock-http.ts'

describe('systemSettingsApiPlugin', () => {
  beforeEach(() => {
    execFileAsyncMock.mockReset()
  })

  it('enforces GET and returns cached Windows registry settings with refresh=true support', async () => {
    execFileAsyncMock.mockImplementation(async (_cmd: string, args: string[]) => {
      const valName = args[3]
      switch (valName) {
        case 'Languages':
          return { stdout: '    Languages    REG_MULTI_SZ    sr-Latn-RS\\0en-US\r\n' }
        case 'PreferredUILanguages':
          return { stdout: '    PreferredUILanguages    REG_MULTI_SZ    de-DE\r\n' }
        case 'LocaleName':
          return { stdout: '    LocaleName    REG_SZ    sr-Latn-RS\r\n' }
        case 'Name':
          return { stdout: '    Name    REG_SZ    BA\r\n' }
        case 'AppsUseLightTheme':
          return { stdout: '    AppsUseLightTheme    REG_DWORD    0x1\r\n' }
        case 'SystemUsesLightTheme':
          return { stdout: '    SystemUsesLightTheme    REG_DWORD    0x0\r\n' }
        default:
          return { stdout: '' }
      }
    })

    const plugin = systemSettingsApiPlugin()

    const wrongMethod = await invokePluginMiddleware(plugin, { method: 'POST' })
    expect(wrongMethod.statusCode).toBe(405)
    expect(wrongMethod.headers.allow).toBe('GET')

    const res = await invokePluginMiddleware(plugin, { method: 'GET' })
    expect(res.statusCode).toBe(200)
    expect(res.headers['cache-control']).toBe('no-store')
    expect(res.json?.ok).toBe(true)

    if (process.platform === 'win32') {
      expect(res.json?.data).toEqual({
        userLanguages: ['sr-Latn-RS', 'en-US'],
        uiLanguages: ['de-DE'],
        locale: 'sr-Latn-RS',
        region: 'BA',
        preferredAppLanguage: 'bs',
        colorScheme: 'light',
      })

      // Cached call avoids extra reg queries
      await invokePluginMiddleware(plugin, { method: 'GET' })
      expect(execFileAsyncMock).toHaveBeenCalledTimes(6)

      // refresh=true re-queries registry
      await invokePluginMiddleware(plugin, { method: 'GET', url: '/?refresh=true' })
      expect(execFileAsyncMock).toHaveBeenCalledTimes(12)
    }
  })

  it('escapes HTML-unsafe characters and $ replacement sequences in transformIndexHtml', async () => {
    execFileAsyncMock.mockImplementation(async (_cmd: string, args: string[]) => {
      if (args[3] === 'LocaleName') {
        return { stdout: '    LocaleName    REG_SZ    </script>$&de-DE\r\n' }
      }
      if (args[3] === 'AppsUseLightTheme') {
        return { stdout: '    AppsUseLightTheme    REG_DWORD    0x0\r\n' }
      }
      return { stdout: '' }
    })

    const plugin = systemSettingsApiPlugin()
    const transform = plugin.transformIndexHtml
    expect(typeof transform).toBe('function')
    if (typeof transform !== 'function') {
      return
    }

    const baseHtml = '<html><head><title>App</title></head><body></body></html>'
    const buildOut = await transform.call({} as never, baseHtml, {
      path: '/index.html',
      filename: 'index.html',
    } as IndexHtmlTransformContext)
    expect(buildOut).toBe(baseHtml)

    const devOut = await transform.call({} as never, baseHtml, {
      path: '/index.html',
      filename: 'index.html',
      server: {} as ViteDevServer,
    } as IndexHtmlTransformContext)
    expect(typeof devOut).toBe('string')
    if (typeof devOut === 'string') {
      expect(devOut).toContain('window.__SYSTEM_SETTINGS__ = ')
      expect(devOut).not.toContain('</script>$&')
      // Closing </head> appears exactly once (not duplicated by $& replacement)
      expect(devOut.match(/<\/head>/g)).toHaveLength(1)
    }
  })
})
