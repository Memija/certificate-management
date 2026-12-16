import { describe, expect, it } from 'vitest'

import { parseExpiryBatchOutput, parseLocationBatchOutput } from './cert-store-helpers.ts'

describe('cert-store-helpers', () => {
  it('parses expiry batch JSON output including empty, single-object, array, and errors', () => {
    expect(parseExpiryBatchOutput('')).toEqual([])
    expect(parseExpiryBatchOutput('[]')).toEqual([])

    const single = {
      thumbprint: 'AA11',
      subject: 'CN=Test',
      issuer: 'CN=CA',
      notBefore: '2025-01-01T00:00:00Z',
      notAfter: '2026-01-01T00:00:00Z',
      isExpired: true,
      isExpiringSoon: false,
      storeName: 'My',
      location: 'CurrentUser',
    }
    expect(parseExpiryBatchOutput(JSON.stringify(single))).toEqual([single])
    expect(parseExpiryBatchOutput(JSON.stringify([single]))).toEqual([single])

    expect(() => parseExpiryBatchOutput('{"error":"Store access denied"}')).toThrow(
      'Store access denied',
    )
    expect(() => parseExpiryBatchOutput('not valid json')).toThrow(
      /Could not parse PowerShell output/,
    )
  })

  it('parses location batch output, wraps PEM at 64 chars, and filters unknown stores', () => {
    expect(parseLocationBatchOutput('')).toEqual({})

    const rawB64 = 'A'.repeat(70)
    const payload = {
      Root: {
        ok: true,
        items: [
          {
            thumbprint: '1234',
            subject: 'CN=Root CA',
            issuer: 'CN=Root CA',
            isRoot: true,
            certB64: rawB64,
            purposes: ['Server Authentication'],
          },
        ],
      },
      My: {
        ok: false,
        error: 'Access denied',
      },
      InjectedStore: {
        ok: true,
        items: [],
      },
    }

    const parsed = parseLocationBatchOutput(JSON.stringify(payload))
    expect(Object.keys(parsed)).toEqual(['Root', 'My'])
    expect(parsed.Root?.ok).toBe(true)
    if (parsed.Root?.ok) {
      expect(parsed.Root.data).toHaveLength(1)
      expect(parsed.Root.data[0].pem).toBe(
        `-----BEGIN CERTIFICATE-----\n${'A'.repeat(64)}\n${'A'.repeat(6)}\n-----END CERTIFICATE-----\n`,
      )
      expect(parsed.Root.data[0].publicKeySize).toBeNull()
    }
    expect(parsed.My).toEqual({ ok: false, error: 'Access denied' })

    expect(() => parseLocationBatchOutput('[]')).toThrow(
      'Unexpected PowerShell store batch payload',
    )
    expect(() => parseLocationBatchOutput('{"error":"Fatal"}')).toThrow('Fatal')
    expect(() => parseLocationBatchOutput('bad')).toThrow(/Could not parse PowerShell output/)
  })
})
