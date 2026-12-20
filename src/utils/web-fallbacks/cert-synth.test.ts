import { describe, expect, it } from 'vitest'

import { parseX509FromDer } from '../x509-parser'
import { buildDerAndPemCert, getFallbackKeyPair } from './cert-synth'

describe('web-fallbacks/cert-synth', () => {
  it('returns a cached deterministic RSA keypair for fast in-browser synthesis', () => {
    const first = getFallbackKeyPair()
    const second = getFallbackKeyPair()
    expect(second).toBe(first)
    expect(first.privateKey.n.bitLength()).toBe(1024)
    expect(first.publicKey.n.bitLength()).toBe(1024)
  })

  it('synthesizes parseable X.509 CA and leaf certificates with DER, PEM, SANs, EKU, and fingerprints', () => {
    const caBuilt = buildDerAndPemCert({
      serialHex: '01aa',
      subject: [{ shortName: 'CN', value: 'Synth Root CA' }],
      issuer: [{ shortName: 'CN', value: 'Synth Root CA' }],
      notBefore: new Date('2025-01-01T00:00:00Z'),
      notAfter: new Date('2035-01-01T00:00:00Z'),
      isCA: true,
    })

    expect(caBuilt.pem).toContain('-----BEGIN CERTIFICATE-----')
    expect(caBuilt.certB64.length).toBeGreaterThan(0)
    expect(caBuilt.thumbprintSha1).toMatch(/^[0-9A-F]{40}$/)
    expect(caBuilt.fingerprintSha1Colon).toMatch(/^([0-9A-F]{2}:){19}[0-9A-F]{2}$/)
    expect(caBuilt.fingerprintSha256Colon).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/)

    const parsedCa = parseX509FromDer(caBuilt.derBytes.buffer as ArrayBuffer)
    expect(parsedCa?.isRoot).toBe(true)
    expect(parsedCa?.subject).toContain('CN=Synth Root CA')

    const leafBuilt = buildDerAndPemCert({
      serialHex: '02bb',
      subject: [{ shortName: 'CN', value: 'app.synth.local' }],
      issuer: [{ shortName: 'CN', value: 'Synth Root CA' }],
      notBefore: new Date('2025-01-01T00:00:00Z'),
      notAfter: new Date('2027-01-01T00:00:00Z'),
      isCA: false,
      extKeyUsage: { serverAuth: true, clientAuth: true },
      sanDns: ['app.synth.local', '*.app.synth.local'],
    })

    const parsedLeaf = parseX509FromDer(leafBuilt.derBytes.buffer as ArrayBuffer)
    expect(parsedLeaf?.isLeaf).toBe(true)
    expect(parsedLeaf?.purposes).toContain('Server Authentication')
    expect(parsedLeaf?.purposes).toContain('Client Authentication')
  })
})
