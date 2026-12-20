import forge from 'node-forge'
import { describe, expect, it } from 'vitest'

import {
  buildSubjectAttributes,
  extractDnDisplayName,
  extractParsedCertificate,
  extractSubjectCn,
  formatColonFingerprint,
  parseX509FromDer,
  parseX509FromForgeCert,
  parseX509FromPemBlock,
  uint8ToBinaryString,
} from './x509-parser'

function makeTestCert(options: {
  cn?: string
  issuerCn?: string
  isCA?: boolean
  expired?: boolean
  includeAllUsages?: boolean
  omitBasicConstraints?: boolean
  includeCustomMsOid?: boolean
}): { cert: forge.pki.Certificate; pem: string; derBuffer: ArrayBuffer } {
  const keys = forge.pki.rsa.generateKeyPair(1024)
  const cert = forge.pki.createCertificate()
  cert.publicKey = keys.publicKey
  cert.serialNumber = '01ab'
  cert.validity.notBefore = new Date('2020-01-01T00:00:00Z')
  cert.validity.notAfter = options.expired
    ? new Date('2021-01-01T00:00:00Z')
    : new Date('2035-01-01T00:00:00Z')

  const subject = options.cn ? [{ name: 'commonName', value: options.cn }] : []
  const issuer = options.issuerCn ? [{ name: 'commonName', value: options.issuerCn }] : []
  cert.setSubject(subject)
  cert.setIssuer(issuer)

  const exts: Record<string, unknown>[] = []
  if (!options.omitBasicConstraints) {
    exts.push({ name: 'basicConstraints', cA: Boolean(options.isCA), critical: true })
  }
  if (options.includeAllUsages) {
    exts.push({
      name: 'keyUsage',
      digitalSignature: true,
      keyCertSign: true,
      cRLSign: true,
      critical: true,
    })
    exts.push({
      name: 'extKeyUsage',
      codeSigning: true,
      serverAuth: true,
      clientAuth: true,
      emailProtection: true,
      timeStamping: true,
    })
  }
  if (options.includeCustomMsOid) {
    exts.push({ id: '1.3.6.1.4.1.311.21.1', value: '\x02\x01\x01' })
    exts.push({ id: '1.3.6.1.4.1.311.20.2', value: '\x1e\x04\x00A\x00B' })
  }
  cert.setExtensions(exts)
  cert.sign(keys.privateKey, forge.md.sha256.create())

  const pem = forge.pki.certificateToPem(cert)
  const derStr = forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes()
  const derBytes = Uint8Array.from(derStr, (c) => c.charCodeAt(0))
  return { cert, pem, derBuffer: derBytes.buffer }
}

describe('x509-parser', () => {
  it('converts Uint8Array slices (including >32KB multi-chunk buffers) and formats colon fingerprints', () => {
    const small = new Uint8Array([65, 66, 67, 68])
    expect(uint8ToBinaryString(small)).toBe('ABCD')
    expect(uint8ToBinaryString(small, 2)).toBe('CD')

    const large = new Uint8Array(40_000).fill(0x41)
    expect(uint8ToBinaryString(large)).toHaveLength(40_000)

    expect(formatColonFingerprint('aabbcc')).toBe('AA:BB:CC')
    expect(formatColonFingerprint('')).toBe('')
  })

  it('parses Root CA, Intermediate CA, and Leaf certificates from DER, PEM, and Forge objects', () => {
    const root = makeTestCert({
      cn: 'Unit Root CA',
      issuerCn: 'Unit Root CA',
      isCA: true,
      includeAllUsages: true,
      includeCustomMsOid: true,
    })
    const parsedDer = parseX509FromDer(root.derBuffer)
    expect(parsedDer).not.toBeNull()
    expect(parsedDer?.isRoot).toBe(true)
    expect(parsedDer?.isIntermediate).toBe(false)
    expect(parsedDer?.isLeaf).toBe(false)
    expect(parsedDer?.isExpired).toBe(false)
    expect(parsedDer?.publicKeyAlgorithm).toBe('RSA')
    expect(parsedDer?.publicKeySize).toBe(1024)
    expect(parsedDer?.purposes).toEqual([
      'Digital Signature',
      'Certificate Sign',
      'CRL Sign',
      'Code Signing',
      'Server Authentication',
      'Client Authentication',
      'Email Protection',
      'Time Stamping',
    ])
    expect(parsedDer?.extensions.some((e) => e.name === 'msCAVersion')).toBe(true)
    expect(parsedDer?.extensions.some((e) => e.name === 'msCertificateTemplateName')).toBe(true)
    expect(extractSubjectCn(parsedDer!)).toBe('Unit Root CA')

    const parsedPem = parseX509FromPemBlock(root.pem)
    expect(parsedPem?.fingerprintSha256).toBe(parsedDer?.fingerprintSha256)

    const parsedForge = parseX509FromForgeCert(root.cert)
    expect(parsedForge?.fingerprintSha1).toBe(parsedDer?.fingerprintSha1)

    // Intermediate CA with no explicit usages -> General Purpose fallback
    const inter = makeTestCert({
      cn: 'Unit Issuing CA',
      issuerCn: 'Unit Root CA',
      isCA: true,
    })
    const parsedInter = parseX509FromForgeCert(inter.cert)
    expect(parsedInter?.isIntermediate).toBe(true)
    expect(parsedInter?.purposes).toEqual(['General Purpose / Not Specified'])

    // Expired Leaf certificate
    const leaf = makeTestCert({
      cn: 'leaf.example.com',
      issuerCn: 'Unit Issuing CA',
      isCA: false,
      expired: true,
    })
    const parsedLeaf = parseX509FromForgeCert(leaf.cert)
    expect(parsedLeaf?.isLeaf).toBe(true)
    expect(parsedLeaf?.isExpired).toBe(true)
  })

  it('handles empty DNs without falsely marking self-signed and handles non-RSA / corrupt inputs safely', () => {
    const emptyDn = makeTestCert({ omitBasicConstraints: true })
    const derStr = forge.asn1.toDer(forge.pki.certificateToAsn1(emptyDn.cert)).getBytes()
    const parsedEmpty = extractParsedCertificate(emptyDn.cert, derStr)
    expect(parsedEmpty.isRoot).toBe(false)
    expect(parsedEmpty.isLeaf).toBe(true)

    // Non-RSA public key branch
    const ecLikeCert = {
      ...emptyDn.cert,
      publicKey: { curve: 'P-256' },
    } as unknown as forge.pki.Certificate
    expect(extractParsedCertificate(ecLikeCert, derStr).publicKeyAlgorithm).toBe('EC / Other')

    expect(parseX509FromDer(new Uint8Array([0x01, 0x02]).buffer)).toBeNull()
    expect(parseX509FromPemBlock('')).toBeNull()
    expect(
      parseX509FromPemBlock('-----BEGIN CERTIFICATE-----\n@@@\n-----END CERTIFICATE-----'),
    ).toBeNull()
  })

  it('extracts anchored DN display names and builds trimmed X.509 subject attributes', () => {
    expect(extractDnDisplayName('')).toBe('')
    expect(extractDnDisplayName('', 'Fallback')).toBe('Fallback')
    expect(extractDnDisplayName('OU=Security, CN=app.example.com, O=Acme')).toBe('app.example.com')
    expect(extractDnDisplayName('INFO=WrongOrg, O=Real Org, C=DE')).toBe('Real Org')
    expect(extractDnDisplayName('SERIALNUMBER=42', 'Default')).toBe('Default')
    expect(extractDnDisplayName('SERIALNUMBER=42')).toBe('SERIALNUMBER=42')

    const attrs = buildSubjectAttributes({
      cn: ' api.example.com ',
      country: ' de ',
      state: ' Bavaria ',
      locality: ' Munich ',
      org: ' Acme GmbH ',
      ou: ' Platform ',
      email: ' ops@example.com ',
    })
    expect(attrs).toEqual([
      { name: 'commonName', value: 'api.example.com' },
      { name: 'countryName', value: 'DE' },
      { name: 'stateOrProvinceName', value: 'Bavaria' },
      { name: 'localityName', value: 'Munich' },
      { name: 'organizationName', value: 'Acme GmbH' },
      { name: 'organizationalUnitName', value: 'Platform' },
      { name: 'emailAddress', value: 'ops@example.com' },
    ])

    expect(buildSubjectAttributes({ cn: '   ' })).toEqual([])
  })
})
