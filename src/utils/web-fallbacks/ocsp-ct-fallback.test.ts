import { afterEach, describe, expect, it, vi } from 'vitest'

import { searchCtLogsClientSide, verifyOcspClientSide } from './ocsp-ct-fallback'

describe('web-fallbacks/ocsp-ct-fallback', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('verifies preset and non-preset certificates client-side across good, revoked, and unknown states', () => {
    const presetRevoked = verifyOcspClientSide('', null, 'revoked-badssl')
    expect(presetRevoked.status).toBe('revoked')
    expect(presetRevoked.crlVerified).toBe(true)

    const customGood = verifyOcspClientSide(
      'custom-pem',
      {
        subject: 'CN=app.example.com',
        issuer: 'CN=Example CA',
        serialNumber: '1234',
        notBefore: new Date('2025-01-01T00:00:00Z'),
        notAfter: new Date('2030-01-01T00:00:00Z'),
        isExpired: false,
        ocspUrl: 'http://ocsp.example.com',
        crlUrl: 'http://crl.example.com/ca.crl',
      },
      null,
    )
    expect(customGood.status).toBe('good')
    expect(customGood.ocspVerified).toBe(true)
    expect(customGood.crlVerified).toBe(true)

    const customRevoked = verifyOcspClientSide(
      'custom-pem',
      {
        subject: 'CN=revoked.example.com',
        issuer: 'CN=Example CA',
        serialNumber: '9999',
        notBefore: new Date('2025-01-01T00:00:00Z'),
        notAfter: new Date('2030-01-01T00:00:00Z'),
        isExpired: false,
        ocspUrl: null,
        crlUrl: 'http://crl.example.com/ca.crl',
      },
      null,
    )
    expect(customRevoked.status).toBe('revoked')
    expect(customRevoked.ocspVerified).toBe(false)
    expect(customRevoked.crlVerified).toBe(true)

    const customUnknown = verifyOcspClientSide('custom-pem', null, null)
    expect(customUnknown.status).toBe('unknown')
    expect(customUnknown.output).toContain('Status: UNKNOWN')
  })

  it('maps live CertSpotter CT responses, falls back to preset data, and synthesizes offline snapshots', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          {
            id: '42',
            issuer: { name: 'CN=Test CA' },
            dns_names: ['api.custom-test.invalid'],
            not_before: '2026-01-01T00:00:00Z',
            not_after: '2027-01-01T00:00:00Z',
            cert_sha256: 'deadbeef',
          },
          {
            id: 'non-numeric',
            issuer: { friendly_name: 'Friendly CA' },
          },
        ]),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    )

    const liveCt = await searchCtLogsClientSide('custom-test.invalid')
    expect(liveCt.provider).toBe('certspotter')
    expect(liveCt.rateLimited).toBe(false)
    expect(liveCt.data).toHaveLength(2)
    expect(liveCt.data[0]?.common_name).toBe('api.custom-test.invalid')
    expect(liveCt.data[1]?.issuer_name).toBe('Friendly CA')

    // Non-OK response -> preset sample fallback for known preset domain
    fetchSpy.mockResolvedValueOnce(new Response('rate limited', { status: 429 }))
    const presetCt = await searchCtLogsClientSide('github.com')
    expect(presetCt.provider).toBe('sample')
    expect(presetCt.rateLimited).toBe(true)
    expect(presetCt.data.length).toBeGreaterThan(0)

    // Network rejection on unknown domain -> synthesized 3-entry fallback
    fetchSpy.mockRejectedValueOnce(new Error('network error'))
    const synthCt = await searchCtLogsClientSide('custom-offline.invalid')
    expect(synthCt.provider).toBe('sample')
    expect(synthCt.rateLimited).toBe(true)
    expect(synthCt.data).toHaveLength(3)
    expect(synthCt.data[0]?.common_name).toBe('custom-offline.invalid')
  })
})
