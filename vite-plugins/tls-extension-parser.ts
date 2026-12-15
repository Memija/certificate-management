import forge from 'node-forge'

import {
  ASN1_CLASS_CONTEXT_SPECIFIC,
  type Asn1Node,
  type ForgeCertificateExtension,
  formatAuthorityInfoAccess,
  formatAuthorityKeyIdentifier,
  formatCertificatePolicies,
  formatCrlDistributionPoints,
  formatExtKeyUsage,
  formatFallbackExtension,
  formatSubjectKeyIdentifier,
  formatTimestampList,
} from './tls-extension-asn1.ts'

export interface ParsedTlsExtension {
  id: string
  oid: string
  name: string
  critical: boolean
  value: string
}

interface ForgePkiWithExtensionParser {
  certificateExtensionFromAsn1?: (node: Asn1Node) => ForgeCertificateExtension
}

const KEY_USAGE_FLAGS: ReadonlyArray<readonly [keyof ForgeCertificateExtension, string]> = [
  ['digitalSignature', 'Digital Signature'],
  ['nonRepudiation', 'Non-Repudiation'],
  ['keyEncipherment', 'Key Encipherment'],
  ['dataEncipherment', 'Data Encipherment'],
  ['keyAgreement', 'Key Agreement'],
  ['keyCertSign', 'Certificate Signing'],
  ['cRLSign', 'CRL Signing'],
  ['encipherOnly', 'Encipher Only'],
  ['decipherOnly', 'Decipher Only'],
]

const SAN_PREFIXES: Record<number, string> = { 1: 'email:', 2: 'DNS:', 6: 'URI:', 7: 'IP:' }

function formatKeyUsage(ext: ForgeCertificateExtension): string {
  return KEY_USAGE_FLAGS.filter(([flag]) => Boolean(ext[flag]))
    .map(([, label]) => label)
    .join(', ')
}

function formatBasicConstraints(ext: ForgeCertificateExtension): string {
  const caLabel = ext.cA ? 'Yes' : 'No'
  const pathLenSuffix =
    ext.pathLenConstraint !== undefined ? `, Path Length Constraint: ${ext.pathLenConstraint}` : ''
  return `Is CA: ${caLabel}${pathLenSuffix}`
}

function formatSubjectAltName(ext: ForgeCertificateExtension): string {
  if (!ext.altNames || ext.altNames.length === 0) {
    return ''
  }
  return ext.altNames
    .map((an) => {
      const displayVal = an.type === 7 && an.ip ? an.ip : an.value
      return `${SAN_PREFIXES[an.type] ?? ''}${displayVal}`
    })
    .join(', ')
}

interface ExtensionFormatterSpec {
  oid: string
  name: string
  format: (ext: ForgeCertificateExtension, node: Asn1Node) => string
}

const EXTENSION_FORMATTERS: readonly ExtensionFormatterSpec[] = [
  { oid: '2.5.29.15', name: 'keyUsage', format: (ext) => formatKeyUsage(ext) },
  { oid: '2.5.29.37', name: 'extKeyUsage', format: formatExtKeyUsage },
  { oid: '2.5.29.19', name: 'basicConstraints', format: (ext) => formatBasicConstraints(ext) },
  { oid: '2.5.29.17', name: 'subjectAltName', format: (ext) => formatSubjectAltName(ext) },
  { oid: '2.5.29.14', name: 'subjectKeyIdentifier', format: formatSubjectKeyIdentifier },
  { oid: '2.5.29.35', name: 'authorityKeyIdentifier', format: formatAuthorityKeyIdentifier },
  { oid: '1.3.6.1.5.5.7.1.1', name: 'authorityInfoAccess', format: formatAuthorityInfoAccess },
  { oid: '2.5.29.31', name: 'cRLDistributionPoints', format: formatCrlDistributionPoints },
  { oid: '2.5.29.32', name: 'certificatePolicies', format: formatCertificatePolicies },
  {
    oid: '1.3.6.1.4.1.11129.2.4.2',
    name: 'timestampList',
    format: (_ext, n) => formatTimestampList(n),
  },
]

function parseExtensionNode(node: Asn1Node): ParsedTlsExtension {
  const rawOidBytes =
    Array.isArray(node.value) && typeof node.value[0]?.value === 'string' ? node.value[0].value : ''
  const fallbackOid = rawOidBytes ? forge.asn1.derToOid(rawOidBytes) : ''

  let ext: ForgeCertificateExtension
  try {
    const parser = (forge.pki as unknown as ForgePkiWithExtensionParser)
      .certificateExtensionFromAsn1
    ext = parser ? parser(node) : { id: fallbackOid }
  } catch {
    ext = { id: fallbackOid }
  }

  const oid = ext.id || fallbackOid
  const rawCritical =
    Array.isArray(node.value) && node.value.length === 3 ? node.value[1]?.value : undefined
  const critical =
    typeof ext.critical === 'boolean'
      ? ext.critical
      : typeof rawCritical === 'string'
        ? rawCritical.length > 0 && rawCritical.charCodeAt(0) !== 0
        : Boolean(rawCritical)

  const matched = EXTENSION_FORMATTERS.find((spec) => ext.name === spec.name || oid === spec.oid)
  if (matched) {
    return { id: oid, oid, name: matched.name, critical, value: matched.format(ext, node) }
  }

  const name = ext.name || forge.pki.oids[oid] || oid
  return { id: oid, oid, name, critical, value: formatFallbackExtension(ext, node) }
}

export function parseExtensionsFromRaw(rawBuffer: Buffer): ParsedTlsExtension[] {
  try {
    const asn1 = forge.asn1.fromDer(rawBuffer.toString('binary'))
    const tbsCert = Array.isArray(asn1.value) ? asn1.value[0] : undefined
    if (!tbsCert || !Array.isArray(tbsCert.value)) {
      return []
    }
    const extWrapper = tbsCert.value.find(
      (el) => el.tagClass === ASN1_CLASS_CONTEXT_SPECIFIC && el.type === 3,
    )
    const extSeq = extWrapper && Array.isArray(extWrapper.value) ? extWrapper.value[0] : undefined
    return extSeq && Array.isArray(extSeq.value) ? extSeq.value.map(parseExtensionNode) : []
  } catch {
    return []
  }
}
