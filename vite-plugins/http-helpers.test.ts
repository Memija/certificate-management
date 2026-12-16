import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ViteDevServer } from 'vite'
import { describe, expect, it } from 'vitest'

import {
  createApiMiddlewarePlugin,
  ensureHttpMethod,
  getErrorMessage,
  getErrorStatusCode,
  HttpRequestError,
  parseRequestUrl,
  readJsonBody,
  registerApiMiddleware,
  sendJson,
  sendOperationalError,
} from './http-helpers.ts'
import {
  createMockRequest,
  createMockResponse,
  invokePluginMiddleware,
} from './test-helpers/mock-http.ts'

describe('http-helpers', () => {
  it('extracts error messages and status codes safely', () => {
    expect(getErrorMessage(new Error('failure'))).toBe('failure')
    expect(getErrorMessage('  trimmed error  ')).toBe('trimmed error')
    expect(getErrorMessage(null, 'fallback')).toBe('fallback')

    expect(getErrorStatusCode(new HttpRequestError(413, 'too big'))).toBe(413)
    expect(getErrorStatusCode({ statusCode: 504 })).toBe(504)
    expect(getErrorStatusCode(new Error('plain'), 502)).toBe(502)
  })

  it('parses request URLs safely even when Host header is malformed', () => {
    const req = createMockRequest({
      url: '/api/tlsscanner?host=example.com&port=8443',
      headers: { host: 'not a valid:host!' },
    })
    const url = parseRequestUrl(req)
    expect(url.pathname).toBe('/api/tlsscanner')
    expect(url.searchParams.get('host')).toBe('example.com')
    expect(url.searchParams.get('port')).toBe('8443')
  })

  it('sends JSON with Cache-Control: no-store and skips already-ended responses', () => {
    const mock = createMockResponse()
    sendJson(mock.res, 200, { ok: true, value: 42 })
    expect(mock.statusCode()).toBe(200)
    expect(mock.headers['content-type']).toBe('application/json; charset=utf-8')
    expect(mock.headers['cache-control']).toBe('no-store')
    expect(JSON.parse(mock.getBody())).toEqual({ ok: true, value: 42 })

    sendJson(mock.res, 500, { ok: false })
    expect(mock.statusCode()).toBe(200)
  })

  it('enforces allowed HTTP methods with 405 and RFC 9110 Allow header', () => {
    const okMock = createMockResponse()
    expect(ensureHttpMethod(createMockRequest({ method: 'GET' }), okMock.res, 'GET')).toBe(true)

    const badMock = createMockResponse()
    expect(ensureHttpMethod(createMockRequest({ method: 'DELETE' }), badMock.res, 'POST')).toBe(
      false,
    )
    expect(badMock.statusCode()).toBe(405)
    expect(badMock.headers.allow).toBe('POST')
    expect(badMock.headers['cache-control']).toBe('no-store')
  })

  it('emits operational errors as HTTP 200 JSON envelopes', () => {
    const mock = createMockResponse()
    sendOperationalError(mock.res, 'spawn powershell.exe ENOENT', 500)
    expect(mock.statusCode()).toBe(200)
    expect(JSON.parse(mock.getBody())).toEqual({
      ok: false,
      error: 'spawn powershell.exe ENOENT',
      statusCode: 500,
      webFallback: true,
    })
  })

  it('reads JSON request bodies and handles invalid, oversized, and aborted streams', async () => {
    const validReq = createMockRequest({ method: 'POST' })
    const validPromise = readJsonBody<{ certB64: string }>(validReq)
    validReq.emit('data', Buffer.from('{"certB64":"abc"}'))
    validReq.complete = true
    validReq.emit('end')
    expect(await validPromise).toEqual({ certB64: 'abc' })

    const emptyReq = createMockRequest({ method: 'POST' })
    const emptyPromise = readJsonBody(emptyReq)
    emptyReq.complete = true
    emptyReq.emit('end')
    await expect(emptyPromise).rejects.toMatchObject({ statusCode: 400 })

    const arrayReq = createMockRequest({ method: 'POST' })
    const arrayPromise = readJsonBody(arrayReq)
    arrayReq.emit('data', Buffer.from('[1,2,3]'))
    arrayReq.complete = true
    arrayReq.emit('end')
    await expect(arrayPromise).rejects.toMatchObject({ statusCode: 400 })

    const badJsonReq = createMockRequest({ method: 'POST' })
    const badJsonPromise = readJsonBody(badJsonReq)
    badJsonReq.emit('data', Buffer.from('{bad'))
    badJsonReq.complete = true
    badJsonReq.emit('end')
    await expect(badJsonPromise).rejects.toMatchObject({ statusCode: 400 })

    const largeReq = createMockRequest({ method: 'POST' })
    const largePromise = readJsonBody(largeReq, 8)
    largeReq.emit('data', Buffer.from('0123456789'))
    await expect(largePromise).rejects.toMatchObject({ statusCode: 413 })
    expect(largeReq.destroy).toHaveBeenCalledTimes(1)

    const abortedReq = createMockRequest({ method: 'POST' })
    const abortedPromise = readJsonBody(abortedReq)
    abortedReq.emit('close')
    await expect(abortedPromise).rejects.toMatchObject({ statusCode: 499 })

    const errReq = createMockRequest({ method: 'POST' })
    const errPromise = readJsonBody(errReq)
    errReq.emit('error', new Error('stream reset'))
    await expect(errPromise).rejects.toThrow('stream reset')
  })

  it('catches rejected middleware promises and wires dev & preview plugins', async () => {
    let middleware!: (req: IncomingMessage, res: ServerResponse) => void
    const server = {
      middlewares: {
        use(_route: string, fn: (req: IncomingMessage, res: ServerResponse) => void) {
          middleware = fn
        },
      },
    } as unknown as ViteDevServer

    registerApiMiddleware(server, '/api/test', async () => {
      throw new HttpRequestError(502, 'upstream failed')
    })

    const mock = createMockResponse()
    middleware(createMockRequest(), mock.res)
    await mock.ended
    expect(mock.statusCode()).toBe(200)
    expect(JSON.parse(mock.getBody())).toMatchObject({
      ok: false,
      error: 'upstream failed',
      statusCode: 502,
    })

    const plugin = createApiMiddlewarePlugin('demo-plugin', '/api/demo', (_req, res) => {
      sendJson(res, 200, { ok: true })
    })
    const previewRes = await invokePluginMiddleware(plugin, { hook: 'configurePreviewServer' })
    expect(previewRes.statusCode).toBe(200)
    expect(previewRes.json).toEqual({ ok: true })
  })
})
