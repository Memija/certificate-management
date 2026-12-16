import * as crypto from 'node:crypto'
import { EventEmitter } from 'node:events'
import type * as tls from 'node:tls'
import forge from 'node-forge'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const tlsConnectMock = vi.hoisted(() => vi.fn())

vi.mock('node:tls', () => ({
  connect: tlsConnectMock,
}))

import { invokePluginMiddleware } from './test-helpers/mock-http.ts'
import { tlsScannerApiPlugin } from './tls-scanner-plugin.ts'

interface MockTlsSocket extends EventEmitter {
  authorized: boolean
  authorizationError: Error | null
  getPeerCertificate: ReturnType<typeof vi.fn>
  getProtocol: ReturnType<typeof vi.fn>
  getCipher: ReturnType<typeof vi.fn>
  setTimeout: ReturnType<typeof vi.fn>
  end: ReturnType<typeof vi.fn>
  destroy: ReturnType<typeof vi.fn>
  triggerTimeout: () => void
}

function createMockTlsSocket(peerCert: unknown): MockTlsSocket {
  let timeoutHandler: (() => void) | null = null
  const socket = Object.assign(new EventEmitter(), {
    authorized: true,
    authorizationError: null as Error | null,
    getPeerCertificate: vi.fn(() => peerCert),
    getProtocol: vi.fn(() => 'TLSv1.3'),
    getCipher: vi.fn(() => ({
      name: 'TLS_AES_256_GCM_SHA384',
      standardName: 'TLS_AES_256_GCM_SHA384',
      version: 'TLSv1.3',
    })),
    setTimeout: vi.fn((ms: number, cb?: () => void) => {
      timeoutHandler = ms > 0 && cb ? cb : null
      return socket
    }),
    end: vi.fn(),
    destroy: vi.fn(),
    triggerTimeout: () => {
      timeoutHandler?.()
    },
  })
  return socket
}

function createPeerCertFixture(): tls.DetailedPeerCertificate {
  const keys = forge.pki.rsa.generateKeyPair(512)
  const cert = forge.pki.createCertificate()
  cert.publicKey = keys.publicKey
  cert.serialNumber = '01'
  cert.validity.notBefore = new Date('2025-01-01T00:00:00Z')
  cert.validity.notAfter = new Date('2027-01-01T00:00:00Z')
  cert.setSubject([{ name: 'commonName', value: 'example.com' }])
  cert.setIssuer([{ name: 'commonName', value: 'Example Root CA' }])
  cert.setExtensions([
    {
      name: 'subjectAltName',
      altNames: [
        { type: 2, value: 'example.com' },
        { type: 7, ip: '1.1.1.1' },
      ],
    },
  ])
  cert.sign(keys.privateKey, forge.md.sha256.create())

  const raw = Buffer.from(forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes(), 'binary')
  const x509 = new crypto.X509Certificate(raw)

  const peer = {
    raw,
    subject: { CN: 'example.com' },
    issuer: { CN: 'Example Root CA' },
    valid_from: x509.validFrom,
    valid_to: x509.validTo,
    fingerprint: x509.fingerprint,
    fingerprint256: x509.fingerprint256,
    serialNumber: x509.serialNumber,
    ca: false,
  } as unknown as tls.DetailedPeerCertificate
  peer.issuerCertificate = peer
  return peer
}

function callTlsPlugin(
  plugin: ReturnType<typeof tlsScannerApiPlugin>,
  method: string,
  url: string,
  hook: 'configureServer' | 'configurePreviewServer' = 'configureServer',
) {
  return invokePluginMiddleware(plugin, { method, url, hook })
}

describe('tlsScannerApiPlugin', () => {
  beforeEach(() => {
    tlsConnectMock.mockReset()
  })

  it('rejects non-GET requests with 405 and Allow: GET', async () => {
    const plugin = tlsScannerApiPlugin()
    const result = await callTlsPlugin(plugin, 'POST', '/?host=example.com')

    expect(result.statusCode).toBe(405)
    expect(result.headers.allow).toBe('GET')
    expect(result.headers['cache-control']).toBe('no-store')
    expect(tlsConnectMock).not.toHaveBeenCalled()
  })

  it('rejects missing or invalid host query parameters with 400', async () => {
    const plugin = tlsScannerApiPlugin()

    const missing = await callTlsPlugin(plugin, 'GET', '/')
    expect(missing.statusCode).toBe(400)
    expect(missing.json?.error).toBe('Missing "host" query parameter')

    const invalid = await callTlsPlugin(plugin, 'GET', '/?host=...')
    expect(invalid.statusCode).toBe(400)
    expect(invalid.json?.error).toBe('Invalid hostname provided')
    expect(tlsConnectMock).not.toHaveBeenCalled()
  })

  it('scans a hostname with SNI, clears timeout on success, caches, and supports refresh=true', async () => {
    const peerCert = createPeerCertFixture()
    let latestSocket!: MockTlsSocket

    tlsConnectMock.mockImplementation((_opts: tls.ConnectionOptions, onConnect: () => void) => {
      latestSocket = createMockTlsSocket(peerCert)
      queueMicrotask(onConnect)
      return latestSocket
    })

    const plugin = tlsScannerApiPlugin()
    const first = await callTlsPlugin(plugin, 'GET', '/?host=Example.COM&port=8443')

    expect(first.statusCode).toBe(200)
    expect(first.headers['cache-control']).toBe('no-store')
    expect(tlsConnectMock).toHaveBeenCalledTimes(1)
    expect(tlsConnectMock).toHaveBeenCalledWith(
      expect.objectContaining({
        host: 'example.com',
        port: 8443,
        servername: 'example.com',
        rejectUnauthorized: false,
      }),
      expect.any(Function),
    )
    expect(latestSocket.setTimeout).toHaveBeenCalledWith(0)
    expect(latestSocket.end).toHaveBeenCalledTimes(1)

    const data = first.json?.data as Record<string, unknown>
    expect(first.json?.ok).toBe(true)
    expect(data).toMatchObject({
      host: 'example.com',
      port: 8443,
      protocol: 'TLSv1.3',
      authorized: true,
      authorizationError: null,
    })
    expect((data.chain as unknown[]).length).toBe(1)

    // Subsequent identical request hits cache
    const cached = await callTlsPlugin(plugin, 'GET', '/?host=example.com&port=8443')
    expect(cached.statusCode).toBe(200)
    expect(tlsConnectMock).toHaveBeenCalledTimes(1)

    // refresh=true bypasses cache
    const refreshed = await callTlsPlugin(
      plugin,
      'GET',
      '/?host=example.com&port=8443&refresh=true',
    )
    expect(refreshed.statusCode).toBe(200)
    expect(tlsConnectMock).toHaveBeenCalledTimes(2)
  })

  it('omits SNI servername when scanning IP literals and works in preview server', async () => {
    const peerCert = createPeerCertFixture()
    tlsConnectMock.mockImplementation((_opts: tls.ConnectionOptions, onConnect: () => void) => {
      const socket = createMockTlsSocket(peerCert)
      socket.authorized = false
      socket.authorizationError = new Error('DEPTH_ZERO_SELF_SIGNED_CERT')
      queueMicrotask(onConnect)
      return socket
    })

    const plugin = tlsScannerApiPlugin()
    const res = await callTlsPlugin(plugin, 'GET', '/?host=1.1.1.1', 'configurePreviewServer')

    expect(res.statusCode).toBe(200)
    const connectOpts = tlsConnectMock.mock.calls[0][0] as tls.ConnectionOptions
    expect(connectOpts.host).toBe('1.1.1.1')
    expect(connectOpts.port).toBe(443)
    expect('servername' in connectOpts).toBe(false)
    expect(res.json?.data).toMatchObject({
      authorized: false,
      authorizationError: 'Error: DEPTH_ZERO_SELF_SIGNED_CERT',
    })
  })

  it('returns an operational 500 error when the remote peer presents no certificate', async () => {
    let latestSocket!: MockTlsSocket
    tlsConnectMock.mockImplementation((_opts: tls.ConnectionOptions, onConnect: () => void) => {
      latestSocket = createMockTlsSocket({})
      queueMicrotask(onConnect)
      return latestSocket
    })

    const plugin = tlsScannerApiPlugin()
    const res = await callTlsPlugin(plugin, 'GET', '/?host=nocert.example.com')

    expect(res.statusCode).toBe(200)
    expect(res.json).toMatchObject({
      ok: false,
      statusCode: 500,
      error: 'Remote server did not present a certificate',
    })
    expect(latestSocket.destroy).toHaveBeenCalledTimes(1)
  })

  it('returns an operational 500 error on socket connection errors', async () => {
    let latestSocket!: MockTlsSocket
    tlsConnectMock.mockImplementation(() => {
      latestSocket = createMockTlsSocket({})
      queueMicrotask(() => {
        latestSocket.emit('error', new Error('connect ECONNREFUSED 127.0.0.1:443'))
      })
      return latestSocket
    })

    const plugin = tlsScannerApiPlugin()
    const res = await callTlsPlugin(plugin, 'GET', '/?host=down.example.com')

    expect(res.statusCode).toBe(200)
    expect(res.json).toMatchObject({
      ok: false,
      statusCode: 500,
      error: 'Connection failed: connect ECONNREFUSED 127.0.0.1:443',
    })
    expect(latestSocket.destroy).toHaveBeenCalledTimes(1)
  })

  it('fails fast when the peer closes before completing the TLS handshake', async () => {
    let latestSocket!: MockTlsSocket
    tlsConnectMock.mockImplementation(() => {
      latestSocket = createMockTlsSocket({})
      queueMicrotask(() => {
        latestSocket.emit('close')
      })
      return latestSocket
    })

    const plugin = tlsScannerApiPlugin()
    const res = await callTlsPlugin(plugin, 'GET', '/?host=closed.example.com&port=8443')

    expect(res.statusCode).toBe(200)
    expect(res.json).toMatchObject({
      ok: false,
      statusCode: 500,
      error: 'Connection to closed.example.com:8443 closed before TLS handshake completed',
    })
  })

  it('returns an operational 504 error and destroys the socket on 10s timeout', async () => {
    let latestSocket!: MockTlsSocket
    tlsConnectMock.mockImplementation(() => {
      latestSocket = createMockTlsSocket({})
      queueMicrotask(() => {
        latestSocket.triggerTimeout()
      })
      return latestSocket
    })

    const plugin = tlsScannerApiPlugin()
    const res = await callTlsPlugin(plugin, 'GET', '/?host=slow.example.com')

    expect(res.statusCode).toBe(200)
    expect(res.json).toMatchObject({
      ok: false,
      statusCode: 504,
      error: 'Connection to slow.example.com:443 timed out after 10s',
    })
    expect(latestSocket.destroy).toHaveBeenCalledTimes(1)
  })
})
