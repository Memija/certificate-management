import forge from 'node-forge'

import { isValidIpv4, isValidIpv6 } from '@/utils/csr-validation'
import { downloadTextFile } from '@/utils/file-download'
import { generateRsaKeyPairAsync } from '@/utils/rsa-key-generator'
import { buildSubjectAttributes } from '@/utils/x509-parser'

export type KeyGeneratorOutputType = 'csr' | 'self-signed'

export interface KeyGeneratorSubjectInput {
  cn: string
  org: string
  ou: string
  locality: string
  state: string
  country: string
}

export interface GeneratedKeyPairBundle {
  privateKeyPem: string
  outputPem: string
}

export interface KeyGeneratorPreset {
  id: 'web-tls-csr' | 'enterprise-wildcard-csr' | 'self-signed-dev-cert'
  nameKey: string
  defaultName: string
  badgeKey: string
  defaultBadge: string
  cn: string
  org: string
  ou: string
  locality: string
  state: string
  country: string
  keySize: number
  outputType: KeyGeneratorOutputType
}

export const KEY_GENERATOR_PRESETS: readonly KeyGeneratorPreset[] = [
  {
    id: 'web-tls-csr',
    nameKey: 'app.keyGenerator.presets.webTlsCsr.name',
    defaultName: 'Web Server TLS CSR',
    badgeKey: 'app.keyGenerator.presets.webTlsCsr.badge',
    defaultBadge: 'RSA 2048 · CSR',
    cn: 'api.acme-cloud.io',
    org: 'Acme Cloud Systems',
    ou: 'Platform Security',
    locality: 'Zurich',
    state: 'Zurich',
    country: 'CH',
    keySize: 2048,
    outputType: 'csr',
  },
  {
    id: 'enterprise-wildcard-csr',
    nameKey: 'app.keyGenerator.presets.enterpriseWildcardCsr.name',
    defaultName: 'Enterprise Wildcard CSR',
    badgeKey: 'app.keyGenerator.presets.enterpriseWildcardCsr.badge',
    defaultBadge: 'RSA 4096 · CSR',
    cn: '*.vault.acme-cloud.io',
    org: 'Acme Cloud Systems',
    ou: 'Core PKI Operations',
    locality: 'Frankfurt',
    state: 'Hesse',
    country: 'DE',
    keySize: 4096,
    outputType: 'csr',
  },
  {
    id: 'self-signed-dev-cert',
    nameKey: 'app.keyGenerator.presets.selfSignedDevCert.name',
    defaultName: 'Self-Signed Dev Cert',
    badgeKey: 'app.keyGenerator.presets.selfSignedDevCert.badge',
    defaultBadge: 'RSA 2048 · Cert',
    cn: 'dev-gateway.acme-cloud.internal',
    org: 'Acme Cloud Systems',
    ou: 'DevOps Engineering',
    locality: 'Austin',
    state: 'Texas',
    country: 'US',
    keySize: 2048,
    outputType: 'self-signed',
  },
]

export async function generateKeyPairAndOutput(
  subject: KeyGeneratorSubjectInput,
  keySize: number,
  outputType: KeyGeneratorOutputType,
): Promise<GeneratedKeyPairBundle> {
  const keys = await generateRsaKeyPairAsync(keySize)
  const privateKeyPem = forge.pki.privateKeyToPem(keys.privateKey)
  const attrs = buildSubjectAttributes(subject)
  const trimmedCn = subject.cn.trim()

  if (outputType === 'csr') {
    const csr = forge.pki.createCertificationRequest()
    csr.publicKey = keys.publicKey
    csr.setSubject(attrs)
    csr.sign(keys.privateKey, forge.md.sha256.create())
    return {
      privateKeyPem,
      outputPem: forge.pki.certificationRequestToPem(csr),
    }
  }

  const cert = forge.pki.createCertificate()
  cert.publicKey = keys.publicKey
  cert.serialNumber = `01${forge.util.bytesToHex(forge.random.getBytesSync(8))}`
  const notBefore = new Date()
  const notAfter = new Date(notBefore.getTime())
  notAfter.setFullYear(notBefore.getFullYear() + 1)
  cert.validity.notBefore = notBefore
  cert.validity.notAfter = notAfter
  cert.setSubject(attrs)
  cert.setIssuer(attrs)
  cert.setExtensions([
    { name: 'basicConstraints', cA: true },
    {
      name: 'keyUsage',
      keyCertSign: true,
      digitalSignature: true,
      nonRepudiation: true,
      keyEncipherment: true,
      dataEncipherment: true,
    },
    {
      name: 'extKeyUsage',
      serverAuth: true,
      clientAuth: true,
      codeSigning: true,
      emailProtection: true,
      timeStamping: true,
    },
    {
      name: 'nsCertType',
      client: true,
      server: true,
      email: true,
      objsign: true,
      sslCA: true,
      emailCA: true,
      objCA: true,
    },
    {
      name: 'subjectAltName',
      altNames: [
        isValidIpv4(trimmedCn) || isValidIpv6(trimmedCn)
          ? { type: 7, ip: trimmedCn }
          : { type: 2, value: trimmedCn },
      ],
    },
    { name: 'subjectKeyIdentifier' },
  ])
  cert.sign(keys.privateKey, forge.md.sha256.create())

  return {
    privateKeyPem,
    outputPem: forge.pki.certificateToPem(cert),
  }
}

export function triggerTextDownload(content: string, filename: string, mime: string): void {
  downloadTextFile(content, filename, mime)
}
