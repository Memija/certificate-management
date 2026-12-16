import { EventEmitter } from 'node:events'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin, PreviewServer, ViteDevServer } from 'vite'
import { vi } from 'vitest'

export interface MockResponseHandle {
  res: ServerResponse
  headers: Record<string, string>
  getBody: () => string
  statusCode: () => number
  ended: Promise<void>
}

export type MockRequestHandle = IncomingMessage &
  EventEmitter & {
    complete: boolean
    destroy: ReturnType<typeof vi.fn>
  }

export function createMockResponse(): MockResponseHandle {
  const headers: Record<string, string> = {}
  let body = ''
  let resolveEnded!: () => void
  const ended = new Promise<void>((resolve) => {
    resolveEnded = resolve
  })

  const raw = {
    writableEnded: false,
    headersSent: false,
    statusCode: 0,
    setHeader(name: string, value: string | number | readonly string[]) {
      headers[name.toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value)
      return this
    },
    end(chunk?: string) {
      if (chunk !== undefined) {
        body = String(chunk)
      }
      raw.writableEnded = true
      raw.headersSent = true
      resolveEnded()
      return this
    },
  }

  return {
    res: raw as unknown as ServerResponse,
    headers,
    getBody: () => body,
    statusCode: () => raw.statusCode,
    ended,
  }
}

export function createMockRequest(
  overrides: Partial<{ method: string; url: string; headers: Record<string, string> }> = {},
): MockRequestHandle {
  return Object.assign(new EventEmitter(), {
    method: overrides.method ?? 'GET',
    url: overrides.url ?? '/',
    headers: overrides.headers ?? {},
    complete: false,
    destroy: vi.fn(),
  }) as unknown as MockRequestHandle
}

export async function invokePluginMiddleware(
  plugin: Plugin,
  options: {
    method?: string
    url?: string
    body?: string
    headers?: Record<string, string>
    hook?: 'configureServer' | 'configurePreviewServer'
  } = {},
): Promise<{
  statusCode: number
  headers: Record<string, string>
  json: Record<string, unknown> | null
}> {
  let handler!: (req: IncomingMessage, res: ServerResponse) => void
  const server = {
    middlewares: {
      use(_route: string, fn: (req: IncomingMessage, res: ServerResponse) => void) {
        handler = fn
      },
    },
  } as unknown as ViteDevServer & PreviewServer

  const registerHook = plugin[options.hook ?? 'configureServer']
  if (typeof registerHook === 'function') {
    registerHook.call({} as never, server)
  }

  const mockRes = createMockResponse()
  const mockReq = createMockRequest({
    method: options.method,
    url: options.url,
    headers: options.headers,
  })

  handler(mockReq, mockRes.res)
  if (options.body !== undefined) {
    queueMicrotask(() => {
      mockReq.emit('data', Buffer.from(options.body ?? ''))
      mockReq.complete = true
      mockReq.emit('end')
    })
  }

  await mockRes.ended
  const bodyText = mockRes.getBody()
  return {
    statusCode: mockRes.statusCode(),
    headers: mockRes.headers,
    json: bodyText ? (JSON.parse(bodyText) as Record<string, unknown>) : null,
  }
}
