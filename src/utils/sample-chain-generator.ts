import forge from 'node-forge'

import type { ChainPreset, ParsedCertificate } from '@/types'

import { parsePemToCerts } from './trust-store-parser'

export type { ChainPreset }

interface ForgeSkiExtension {
  value?: string
}

interface SampleCertOptions {
  serialPrefix: string
  publicKey: forge.pki.rsa.PublicKey
  signingKey: forge.pki.rsa.PrivateKey
  subject: forge.pki.CertificateField[]
  issuer: forge.pki.CertificateField[]
  notBefore: Date
  notAfter: Date
  isCA: boolean
  authorityKeyId?: string
  sanDns?: string[]
  includeClientAuth?: boolean
}

const DAY_MS = 24 * 3600 * 1000
const cachedKeyPool: forge.pki.rsa.KeyPair[] = []
const chainCache = new Map<string, ParsedCertificate[]>()
let cachedDayKey = ''

function getPooledKeyPair(index: number): forge.pki.rsa.KeyPair {
  while (cachedKeyPool.length <= index) {
    cachedKeyPool.push(forge.pki.rsa.generateKeyPair(1024))
  }
  return cachedKeyPool[index]
}

function makeSubject(cn: string, org: string): forge.pki.CertificateField[] {
  return [
    { name: 'commonName', value: cn },
    { name: 'organizationName', value: org },
    { name: 'countryName', value: 'US' },
  ]
}

function signSampleCert(opts: SampleCertOptions): {
  cert: forge.pki.Certificate
  pem: string
  skiValue: string | undefined
} {
  const cert = forge.pki.createCertificate()
  cert.publicKey = opts.publicKey
  cert.serialNumber = opts.serialPrefix + forge.util.bytesToHex(forge.random.getBytesSync(8))
  cert.validity.notBefore = opts.notBefore
  cert.validity.notAfter = opts.notAfter
  cert.setSubject(opts.subject)
  cert.setIssuer(opts.issuer)

  const extensions: Record<string, unknown>[] = opts.isCA
    ? [
        { name: 'basicConstraints', cA: true, critical: true },
        { name: 'keyUsage', keyCertSign: true, cRLSign: true, critical: true },
        { name: 'subjectKeyIdentifier' },
      ]
    : [
        { name: 'basicConstraints', cA: false, critical: true },
        { name: 'keyUsage', digitalSignature: true, keyEncipherment: true, critical: true },
        {
          name: 'extKeyUsage',
          serverAuth: true,
          ...(opts.includeClientAuth ? { clientAuth: true } : {}),
        },
        ...(opts.sanDns && opts.sanDns.length > 0
          ? [{ name: 'subjectAltName', altNames: opts.sanDns.map((d) => ({ type: 2, value: d })) }]
          : []),
        { name: 'subjectKeyIdentifier' },
      ]

  if (opts.authorityKeyId) {
    extensions.push({ name: 'authorityKeyIdentifier', keyIdentifier: opts.authorityKeyId })
  }

  cert.setExtensions(extensions)
  cert.sign(opts.signingKey, forge.md.sha256.create())

  const ski = cert.getExtension('subjectKeyIdentifier') as ForgeSkiExtension | null
  return { cert, pem: forge.pki.certificateToPem(cert), skiValue: ski?.value }
}

export function createCryptographicChain(preset: ChainPreset): ParsedCertificate[] {
  const dayKey = new Date().toISOString().slice(0, 10)
  if (cachedDayKey !== dayKey) {
    chainCache.clear()
    cachedDayKey = dayKey
  }

  const cached = chainCache.get(preset)
  if (cached) {
    return cached.map((c) => ({ ...c, purposes: [...c.purposes], extensions: [...c.extensions] }))
  }

  const built = buildChainUncached(preset)
  chainCache.set(preset, built)
  return built.map((c) => ({ ...c, purposes: [...c.purposes], extensions: [...c.extensions] }))
}

function buildChainUncached(preset: ChainPreset): ParsedCertificate[] {
  const now = Date.now()
  const rootKeys = getPooledKeyPair(0)
  const rootAttrs = makeSubject('CyberTrust Global Root CA R1', 'CyberTrust Global Authority')
  const root = signSampleCert({
    serialPrefix: '01',
    publicKey: rootKeys.publicKey,
    signingKey: rootKeys.privateKey,
    subject: rootAttrs,
    issuer: rootAttrs,
    notBefore: new Date(now - 365 * DAY_MS),
    notAfter: new Date(now + 10 * 365 * DAY_MS),
    isCA: true,
  })

  if (
    preset === '3-tier-web' ||
    preset === 'broken-intermediate' ||
    preset === 'expired-chain' ||
    preset === 'invalid-signature'
  ) {
    const interKeys = getPooledKeyPair(1)
    const interAttrs = makeSubject('CyberTrust TLS Issuing CA 1A', 'CyberTrust Global Authority')
    const inter = signSampleCert({
      serialPrefix: '02',
      publicKey: interKeys.publicKey,
      signingKey: rootKeys.privateKey,
      subject: interAttrs,
      issuer: rootAttrs,
      notBefore: new Date(now - 60 * DAY_MS),
      notAfter: new Date(now + 5 * 365 * DAY_MS),
      isCA: true,
      authorityKeyId: root.skiValue,
    })

    const isExpiredPreset = preset === 'expired-chain'
    const leafCn = isExpiredPreset
      ? 'expired.cloudsecurity.io'
      : preset === 'invalid-signature'
        ? 'tampered.cloudsecurity.io'
        : '*.cloudsecurity.io'
    const leafSans = isExpiredPreset
      ? ['expired.cloudsecurity.io']
      : preset === 'invalid-signature'
        ? ['tampered.cloudsecurity.io']
        : ['cloudsecurity.io', '*.cloudsecurity.io', 'api.cloudsecurity.io']

    const leaf = signSampleCert({
      serialPrefix: '03',
      publicKey: getPooledKeyPair(2).publicKey,
      signingKey:
        preset === 'invalid-signature' ? getPooledKeyPair(4).privateKey : interKeys.privateKey,
      subject: makeSubject(leafCn, 'Cloud Security Systems Corp'),
      issuer: interAttrs,
      notBefore: new Date(now - (isExpiredPreset ? 400 : 10) * DAY_MS),
      notAfter: new Date(now + (isExpiredPreset ? -30 : 355) * DAY_MS),
      isCA: false,
      authorityKeyId: inter.skiValue,
      sanDns: leafSans,
      includeClientAuth: true,
    })

    return preset === 'broken-intermediate'
      ? parsePemToCerts(`${root.pem}\n${leaf.pem}`)
      : parsePemToCerts(`${root.pem}\n${inter.pem}\n${leaf.pem}`)
  }

  if (preset === '4-tier-enterprise') {
    const policyKeys = getPooledKeyPair(1)
    const policyAttrs = makeSubject(
      'CyberTrust Enterprise Policy CA',
      'CyberTrust Global Authority',
    )
    const policy = signSampleCert({
      serialPrefix: '02',
      publicKey: policyKeys.publicKey,
      signingKey: rootKeys.privateKey,
      subject: policyAttrs,
      issuer: rootAttrs,
      notBefore: new Date(now - 120 * DAY_MS),
      notAfter: new Date(now + 8 * 365 * DAY_MS),
      isCA: true,
      authorityKeyId: root.skiValue,
    })

    const issueKeys = getPooledKeyPair(2)
    const issueAttrs = makeSubject(
      'CyberTrust North America Issuing CA 2',
      'CyberTrust Global Authority',
    )
    const issue = signSampleCert({
      serialPrefix: '03',
      publicKey: issueKeys.publicKey,
      signingKey: policyKeys.privateKey,
      subject: issueAttrs,
      issuer: policyAttrs,
      notBefore: new Date(now - 30 * DAY_MS),
      notAfter: new Date(now + 3 * 365 * DAY_MS),
      isCA: true,
      authorityKeyId: policy.skiValue,
    })

    const server = signSampleCert({
      serialPrefix: '04',
      publicKey: getPooledKeyPair(3).publicKey,
      signingKey: issueKeys.privateKey,
      subject: makeSubject('identity.secure-enterprise.net', 'Secure Enterprise Identity Ltd'),
      issuer: issueAttrs,
      notBefore: new Date(now - 5 * DAY_MS),
      notAfter: new Date(now + 360 * DAY_MS),
      isCA: false,
      authorityKeyId: issue.skiValue,
      sanDns: ['identity.secure-enterprise.net', 'auth.secure-enterprise.net'],
      includeClientAuth: true,
    })

    return parsePemToCerts(`${root.pem}\n${policy.pem}\n${issue.pem}\n${server.pem}`)
  }

  // Multi-leaf branch
  const interKeys = getPooledKeyPair(1)
  const interAttrs = makeSubject('CyberTrust Multi-Service CA', 'CyberTrust Global Authority')
  const inter = signSampleCert({
    serialPrefix: '02',
    publicKey: interKeys.publicKey,
    signingKey: rootKeys.privateKey,
    subject: interAttrs,
    issuer: rootAttrs,
    notBefore: new Date(now - 40 * DAY_MS),
    notAfter: new Date(now + 4 * 365 * DAY_MS),
    isCA: true,
    authorityKeyId: root.skiValue,
  })

  const leaf1 = signSampleCert({
    serialPrefix: '03',
    publicKey: getPooledKeyPair(2).publicKey,
    signingKey: interKeys.privateKey,
    subject: makeSubject('app.cybercloud.io', 'CyberCloud SaaS'),
    issuer: interAttrs,
    notBefore: new Date(now - 2 * DAY_MS),
    notAfter: new Date(now + 363 * DAY_MS),
    isCA: false,
    authorityKeyId: inter.skiValue,
    sanDns: ['app.cybercloud.io'],
  })

  const leaf2 = signSampleCert({
    serialPrefix: '04',
    publicKey: getPooledKeyPair(3).publicKey,
    signingKey: interKeys.privateKey,
    subject: makeSubject('api.cybercloud.io', 'CyberCloud SaaS'),
    issuer: interAttrs,
    notBefore: new Date(now - 3 * DAY_MS),
    notAfter: new Date(now + 362 * DAY_MS),
    isCA: false,
    authorityKeyId: inter.skiValue,
    sanDns: ['api.cybercloud.io'],
    includeClientAuth: true,
  })

  return parsePemToCerts(`${root.pem}\n${inter.pem}\n${leaf1.pem}\n${leaf2.pem}`)
}
