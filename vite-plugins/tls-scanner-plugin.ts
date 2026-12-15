import * as net from 'node:net'
import * as tls from 'node:tls'
import type { Plugin } from 'vite'

import { createAsyncCache } from './async-cache.ts'
import {
  createApiMiddlewarePlugin,
  ensureHttpMethod,
  getErrorMessage,
  getErrorStatusCode,
  HttpRequestError,
  parseRequestUrl,
  sendJson,
  sendOperationalError,
} from './http-helpers.ts'
import {
  extractCertificateChain,
  sanitizeHostAndPort,
  type TlsChainCertificate,
} from './tls-scanner-helpers.ts'

export type { TlsChainCertificate }

export interface TlsScanResult {
  chain: TlsChainCertificate[]
  protocol: string | null
  cipher: tls.CipherNameAndProtocol
  authorized: boolean
  authorizationError: string | null
  host: string
  port: number
}

function scanTlsEndpoint(host: string, port: number): Promise<TlsScanResult> {
  const isIp = net.isIP(host) !== 0
  const options: tls.ConnectionOptions = {
    host,
    port,
    rejectUnauthorized: false,
    ...(isIp ? {} : { servername: host }),
  }

  return new Promise<TlsScanResult>((resolve, reject) => {
    let finished = false

    const socket = tls.connect(options, () => {
      if (finished) {
        return
      }
      finished = true

      try {
        const peerCert = socket.getPeerCertificate(true)
        if (!peerCert || !Buffer.isBuffer(peerCert.raw) || peerCert.raw.length === 0) {
          socket.destroy()
          reject(new Error('Remote server did not present a certificate'))
          return
        }

        const chain = extractCertificateChain(peerCert)
        const protocol = socket.getProtocol()
        const cipher = socket.getCipher()
        const authorized = socket.authorized
        const authorizationError = socket.authorizationError
          ? String(socket.authorizationError)
          : null

        socket.setTimeout(0)
        socket.end()

        resolve({
          chain,
          protocol,
          cipher,
          authorized,
          authorizationError,
          host,
          port,
        })
      } catch (error: unknown) {
        socket.destroy()
        reject(new Error(`Failed to process certificate: ${getErrorMessage(error)}`))
      }
    })

    socket.on('error', (err: Error) => {
      if (finished) {
        return
      }
      finished = true
      socket.destroy()
      reject(new Error(`Connection failed: ${err.message}`))
    })

    socket.once('close', () => {
      if (finished) {
        return
      }
      finished = true
      reject(new Error(`Connection to ${host}:${port} closed before TLS handshake completed`))
    })

    socket.setTimeout(10_000, () => {
      if (finished) {
        return
      }
      finished = true
      socket.destroy()
      reject(new HttpRequestError(504, `Connection to ${host}:${port} timed out after 10s`))
    })
  })
}

export function tlsScannerApiPlugin(): Plugin {
  const cache = createAsyncCache<TlsScanResult>(15_000)

  return createApiMiddlewarePlugin('tls-scanner-api', '/api/tlsscanner', async (req, res) => {
    if (!ensureHttpMethod(req, res, 'GET')) {
      return
    }

    const url = parseRequestUrl(req)
    const rawHost = url.searchParams.get('host') || ''
    const rawPort = url.searchParams.get('port') || '443'
    const refresh = url.searchParams.get('refresh') === 'true'

    if (!rawHost.trim()) {
      sendJson(res, 400, { ok: false, error: 'Missing "host" query parameter', statusCode: 400 })
      return
    }

    const sanitized = sanitizeHostAndPort(rawHost, rawPort)
    if (!sanitized) {
      sendJson(res, 400, { ok: false, error: 'Invalid hostname provided', statusCode: 400 })
      return
    }

    try {
      const cacheKey = `tls:${sanitized.host}:${sanitized.port}`
      const resultPayload = await cache.getOrLoad(cacheKey, refresh, () =>
        scanTlsEndpoint(sanitized.host, sanitized.port),
      )
      sendJson(res, 200, { ok: true, data: resultPayload })
    } catch (error: unknown) {
      const message = getErrorMessage(error, 'Failed to scan TLS.')
      const statusCode = getErrorStatusCode(error, 500)
      sendOperationalError(res, message, statusCode)
    }
  })
}
