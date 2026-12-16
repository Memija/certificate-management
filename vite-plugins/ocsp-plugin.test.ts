import forge from 'node-forge'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const execFileAsyncMock = vi.hoisted(() => vi.fn())
const safeUnlinkMock = vi.hoisted(() => vi.fn())
const writeFileMock = vi.hoisted(() => vi.fn())

vi.mock('node:fs/promises', () => ({
  writeFile: writeFileMock,
}))

vi.mock('./powershell.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./powershell.ts')>()
  return {
    ...actual,
    execFileAsync: execFileAsyncMock,
    safeUnlink: safeUnlinkMock,
  }
})

import { ocspApiPlugin } from './ocsp-plugin.ts'
import { invokePluginMiddleware } from './test-helpers/mock-http.ts'

function generateValidCertB64(): string {
  const keys = forge.pki.rsa.generateKeyPair(512)
  const cert = forge.pki.createCertificate()
  cert.publicKey = keys.publicKey
  cert.serialNumber = '01'
  cert.validity.notBefore = new Date('2025-01-01T00:00:00Z')
  cert.validity.notAfter = new Date('2027-01-01T00:00:00Z')
  cert.setSubject([{ name: 'commonName', value: 'ocsp-test.example.com' }])
  cert.setIssuer([{ name: 'commonName', value: 'ocsp-test.example.com' }])
  cert.sign(keys.privateKey, forge.md.sha256.create())
  return Buffer.from(
    forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes(),
    'binary',
  ).toString('base64')
}

describe('ocspApiPlugin', () => {
  beforeEach(() => {
    execFileAsyncMock.mockReset()
    safeUnlinkMock.mockReset().mockResolvedValue(undefined)
    writeFileMock.mockReset().mockResolvedValue(undefined)
  })

  it('enforces POST and rejects missing, invalid JSON, CSR, Private Key, and CRL inputs', async () => {
    const plugin = ocspApiPlugin()

    const getRes = await invokePluginMiddleware(plugin, { method: 'GET' })
    expect(getRes.statusCode).toBe(405)
    expect(getRes.headers.allow).toBe('POST')

    const badJson = await invokePluginMiddleware(plugin, { method: 'POST', body: '{bad' })
    expect(badJson.statusCode).toBe(400)

    const missingB64 = await invokePluginMiddleware(plugin, { method: 'POST', body: '{}' })
    expect(missingB64.statusCode).toBe(400)
    expect(missingB64.json?.error).toBe('certB64 is required')

    const csrRes = await invokePluginMiddleware(plugin, {
      method: 'POST',
      body: JSON.stringify({
        certB64: Buffer.from('SYNTHETIC CERTIFICATE REQUEST DATA').toString('base64'),
      }),
    })
    expect(csrRes.statusCode).toBe(400)
    expect(String(csrRes.json?.error)).toContain('Certificate Signing Request')

    const keyRes = await invokePluginMiddleware(plugin, {
      method: 'POST',
      body: JSON.stringify({
        certB64: Buffer.from('SYNTHETIC PRIVATE KEY DATA').toString('base64'),
      }),
    })
    expect(keyRes.statusCode).toBe(400)
    expect(String(keyRes.json?.error)).toContain('Private Key')

    const crlRes = await invokePluginMiddleware(plugin, {
      method: 'POST',
      body: JSON.stringify({
        certB64: Buffer.from('SYNTHETIC X509 CRL DATA').toString('base64'),
      }),
    })
    expect(crlRes.statusCode).toBe(400)
    expect(String(crlRes.json?.error)).toContain('CRL')
  })

  it('parses good OCSP/CDP certutil output, caches by canonical DER hash, and cleans up temp file', async () => {
    const certB64 = generateValidCertB64()
    const plugin = ocspApiPlugin()

    if (process.platform !== 'win32') {
      const res = await invokePluginMiddleware(plugin, {
        method: 'POST',
        body: JSON.stringify({ certB64 }),
      })
      expect(res.json).toMatchObject({ ok: false, webFallback: true })
      return
    }

    const goodStdout = [
      'Certificate OCSP ----------------',
      '  Verified "OCSP" Time: 0',
      '    [0.0] http://ocsp.example.com/responder',
      'Certificate CDP ----------------',
      '  Verified "Base CRL (01)" Time: 0',
      '    [0.0] http://crl.example.com/ca.crl',
      'Leaf certificate revocation check passed',
    ].join('\n')
    execFileAsyncMock.mockResolvedValue({ stdout: goodStdout, stderr: '' })

    const first = await invokePluginMiddleware(plugin, {
      method: 'POST',
      body: JSON.stringify({ certB64 }),
    })
    expect(first.statusCode).toBe(200)
    expect(first.json).toMatchObject({
      ok: true,
      data: {
        status: 'good',
        ocspVerified: true,
        crlVerified: true,
        ocspUrl: 'http://ocsp.example.com/responder',
        crlUrl: 'http://crl.example.com/ca.crl',
      },
    })
    expect(writeFileMock).toHaveBeenCalledWith(
      expect.stringMatching(/ocsp_check_.*\.cer$/),
      expect.any(Buffer),
      {
        mode: 0o600,
      },
    )
    expect(safeUnlinkMock).toHaveBeenCalledTimes(1)

    // Same cert with whitespace hits the canonical DER SHA-256 cache
    await invokePluginMiddleware(plugin, {
      method: 'POST',
      body: JSON.stringify({ certB64: `${certB64.slice(0, 64)}\n${certB64.slice(64)}` }),
    })
    expect(execFileAsyncMock).toHaveBeenCalledTimes(1)

    // refresh: true bypasses cache
    await invokePluginMiddleware(plugin, {
      method: 'POST',
      body: JSON.stringify({ certB64, refresh: true }),
    })
    expect(execFileAsyncMock).toHaveBeenCalledTimes(2)
  })

  it('parses revoked status from non-zero certutil stdout and falls back to stderr when stdout is empty', async () => {
    if (process.platform !== 'win32') {
      return
    }

    const certB64 = generateValidCertB64()
    const plugin = ocspApiPlugin()

    execFileAsyncMock.mockRejectedValueOnce(
      Object.assign(new Error('Command failed'), {
        stdout: 'CertContext[0][0]: CERT_TRUST_IS_REVOKED (0x4)\nCertificate is REVOKED',
        stderr: '',
      }),
    )

    const revokedRes = await invokePluginMiddleware(plugin, {
      method: 'POST',
      body: JSON.stringify({ certB64 }),
    })
    expect(revokedRes.json).toMatchObject({
      ok: true,
      data: { status: 'revoked' },
    })

    execFileAsyncMock.mockRejectedValueOnce(
      Object.assign(new Error('Command failed'), {
        stdout: '',
        stderr: 'CRYPT_E_REVOCATION_OFFLINE',
      }),
    )

    const unknownRes = await invokePluginMiddleware(plugin, {
      method: 'POST',
      body: JSON.stringify({ certB64, refresh: true }),
    })
    expect(unknownRes.json).toMatchObject({
      ok: true,
      data: { status: 'unknown', output: 'CRYPT_E_REVOCATION_OFFLINE' },
    })
  })
})
