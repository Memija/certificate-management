import forge from 'node-forge'
import { describe, expect, it } from 'vitest'

import { parseExtensionsFromRaw } from './tls-extension-parser.ts'

function generateCertDerWithExtensions(): Buffer {
  const keys = forge.pki.rsa.generateKeyPair(512)
  const cert = forge.pki.createCertificate()
  cert.publicKey = keys.publicKey
  cert.serialNumber = '010203'
  cert.validity.notBefore = new Date('2025-01-01T00:00:00Z')
  cert.validity.notAfter = new Date('2027-01-01T00:00:00Z')
  cert.setSubject([{ name: 'commonName', value: 'test.example.com' }])
  cert.setIssuer([{ name: 'commonName', value: 'Test Root CA' }])

  cert.setExtensions([
    { name: 'basicConstraints', cA: true, pathLenConstraint: 1, critical: true },
    { name: 'keyUsage', digitalSignature: true, keyCertSign: true, critical: true },
    { name: 'extKeyUsage', serverAuth: true, clientAuth: true },
    {
      name: 'subjectAltName',
      altNames: [
        { type: 2, value: 'test.example.com' },
        { type: 7, ip: '1.1.1.1' },
        { type: 1, value: 'ops@example.com' },
        { type: 6, value: 'https://example.com' },
      ],
    },
    { name: 'subjectKeyIdentifier' },
    { id: '1.2.3.4.5.6', value: '\x01\x02\x03' },
  ])

  cert.sign(keys.privateKey, forge.md.sha256.create())
  return Buffer.from(forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes(), 'binary')
}

describe('tls-extension-parser', () => {
  it('parses Basic Constraints, Key Usage, EKU, SAN IPv4, SKI, and custom extensions', () => {
    const exts = parseExtensionsFromRaw(generateCertDerWithExtensions())

    expect(exts.find((e) => e.name === 'basicConstraints')).toMatchObject({
      critical: true,
      value: 'Is CA: Yes, Path Length Constraint: 1',
    })

    const ku = exts.find((e) => e.name === 'keyUsage')
    expect(ku?.critical).toBe(true)
    expect(ku?.value).toContain('Digital Signature')
    expect(ku?.value).toContain('Certificate Signing')

    const eku = exts.find((e) => e.name === 'extKeyUsage')
    expect(eku?.value).toContain('Server Authentication (1.3.6.1.5.5.7.3.1)')

    const san = exts.find((e) => e.name === 'subjectAltName')
    expect(san?.critical).toBe(false)
    expect(san?.value).toBe(
      'DNS:test.example.com, IP:1.1.1.1, email:ops@example.com, URI:https://example.com',
    )

    const ski = exts.find((e) => e.name === 'subjectKeyIdentifier')
    expect(ski?.value).toMatch(/^[0-9A-F]{2}(:[0-9A-F]{2})+$/)

    const custom = exts.find((e) => e.oid === '1.2.3.4.5.6')
    expect(custom).toMatchObject({ critical: false, value: '01 02 03' })
  })

  it('decodes explicit DER BOOLEAN false (0x00) as critical: false', () => {
    // Construct a synthetic ASN.1 certificate with an explicit critical=false (0x00) extension
    const extNode = forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
      forge.asn1.create(
        forge.asn1.Class.UNIVERSAL,
        forge.asn1.Type.OID,
        false,
        forge.asn1.oidToDer('1.2.999.1').getBytes(),
      ),
      forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.BOOLEAN, false, '\x00'),
      forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.OCTETSTRING, false, 'hello'),
    ])
    const certAsn1 = forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
      forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
        forge.asn1.create(forge.asn1.Class.CONTEXT_SPECIFIC, 3, true, [
          forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [extNode]),
        ]),
      ]),
    ])
    const der = Buffer.from(forge.asn1.toDer(certAsn1).getBytes(), 'binary')

    const exts = parseExtensionsFromRaw(der)
    expect(exts).toHaveLength(1)
    expect(exts[0]).toMatchObject({ oid: '1.2.999.1', critical: false, value: 'hello' })
  })

  it('returns an empty list for malformed DER buffers', () => {
    expect(parseExtensionsFromRaw(Buffer.from('not-valid-der'))).toEqual([])
  })
})
