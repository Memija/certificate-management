import * as crypto from 'node:crypto'
import type * as tls from 'node:tls'
import forge from 'node-forge'
import { describe, expect, it } from 'vitest'

import { extractCertificateChain, sanitizeHostAndPort } from './tls-scanner-helpers.ts'

function generateDerCert(commonName: string, isCa: boolean): Buffer {
  const keys = forge.pki.rsa.generateKeyPair(512)
  const cert = forge.pki.createCertificate()
  cert.publicKey = keys.publicKey
  cert.serialNumber = crypto.randomBytes(4).toString('hex')
  cert.validity.notBefore = new Date('2025-01-01T00:00:00Z')
  cert.validity.notAfter = new Date('2027-01-01T00:00:00Z')
  cert.setSubject([{ name: 'commonName', value: commonName }])
  cert.setIssuer([{ name: 'commonName', value: 'Test Root CA' }])
  cert.setExtensions([
    { name: 'basicConstraints', cA: isCa, critical: true },
    {
      name: 'subjectAltName',
      altNames: [
        { type: 2, value: commonName },
        { type: 7, ip: '1.1.1.1' },
      ],
    },
  ])
  cert.sign(keys.privateKey, forge.md.sha256.create())
  return Buffer.from(forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes(), 'binary')
}

describe('tls-scanner-helpers', () => {
  it('sanitizes hostnames, URLs, IPv4, IPv6, bracketed IPv6, trailing dots, and ports', () => {
    expect(sanitizeHostAndPort('https://Example.COM.:8443/path', '443')).toEqual({
      host: 'example.com',
      port: 8443,
    })
    expect(sanitizeHostAndPort('[2001:db8::1]:8443', '443')).toEqual({
      host: '2001:db8::1',
      port: 8443,
    })
    expect(sanitizeHostAndPort('2001:db8::1', '443')).toEqual({
      host: '2001:db8::1',
      port: 443,
    })
    expect(sanitizeHostAndPort('1.1.1.1', '443')).toEqual({
      host: '1.1.1.1',
      port: 443,
    })
    expect(sanitizeHostAndPort('github.com:8443', '443')).toEqual({
      host: 'github.com',
      port: 8443,
    })
    expect(sanitizeHostAndPort('github.com', '99999')).toEqual({
      host: 'github.com',
      port: 443,
    })
  })

  it('rejects malformed, empty, or over-long hostnames and non-numeric port suffixes', () => {
    expect(sanitizeHostAndPort('', '443')).toBeNull()
    expect(sanitizeHostAndPort('...', '443')).toBeNull()
    expect(sanitizeHostAndPort('a..b', '443')).toBeNull()
    expect(sanitizeHostAndPort('bad host', '443')).toBeNull()
    expect(sanitizeHostAndPort('example.com:443abc', '443')).toBeNull()
    expect(sanitizeHostAndPort(`${'a'.repeat(254)}.com`, '443')).toBeNull()
  })

  it('extracts multi-cert chains, falls back on missing fingerprint256, and stops on cycles', () => {
    const leafRaw = generateDerCert('leaf.example.com', false)
    const rootRaw = generateDerCert('Test Root CA', true)
    const leafX509 = new crypto.X509Certificate(leafRaw)
    const rootX509 = new crypto.X509Certificate(rootRaw)

    const rootPeer = {
      raw: rootRaw,
      subject: { CN: 'Test Root CA' },
      issuer: { CN: 'Test Root CA' },
      valid_from: rootX509.validFrom,
      valid_to: rootX509.validTo,
      fingerprint: rootX509.fingerprint,
      fingerprint256: '',
      serialNumber: rootX509.serialNumber,
      ca: true,
    } as unknown as tls.DetailedPeerCertificate
    rootPeer.issuerCertificate = rootPeer

    const leafPeer = {
      raw: leafRaw,
      subject: { CN: 'leaf.example.com' },
      issuer: { CN: 'Test Root CA' },
      valid_from: leafX509.validFrom,
      valid_to: leafX509.validTo,
      fingerprint: leafX509.fingerprint,
      fingerprint256: '',
      serialNumber: leafX509.serialNumber,
      ca: false,
      issuerCertificate: rootPeer,
    } as unknown as tls.DetailedPeerCertificate

    const chain = extractCertificateChain(leafPeer)
    expect(chain).toHaveLength(2)
    expect(chain[0]).toMatchObject({
      subjectCN: 'leaf.example.com',
      issuerCN: 'Test Root CA',
      ca: false,
      keyType: 'rsa',
    })
    expect(chain[0].pem).toContain('-----BEGIN CERTIFICATE-----')
    expect(chain[0].subjectAltNames).toContain('IP Address:1.1.1.1')
    expect(chain[0].keyDetails).toMatchObject({ modulusLength: 512 })
    expect(chain[1]).toMatchObject({ subjectCN: 'Test Root CA', ca: true })
  })

  it('falls back gracefully when raw bytes are not parseable by Node X509Certificate', () => {
    const peer = {
      raw: Buffer.from('non-der-bytes'),
      subject: { CN: ['Fallback CN'], O: 'Org' },
      issuer: { CN: 'Fallback Issuer' },
      valid_from: 'Jan 1 2025',
      valid_to: 'Jan 1 2026',
      fingerprint: 'AA',
      fingerprint256: 'BB',
      serialNumber: '01',
      ca: false,
    } as unknown as tls.DetailedPeerCertificate
    peer.issuerCertificate = peer

    const chain = extractCertificateChain(peer)
    expect(chain).toHaveLength(1)
    expect(chain[0].subjectCN).toBe('Fallback CN')
    expect(chain[0].subject).toContain('O=Org')
    expect(chain[0].extensions).toEqual([])
  })
})
