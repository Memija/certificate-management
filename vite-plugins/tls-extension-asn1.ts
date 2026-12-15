import forge from 'node-forge'

export type Asn1Node = forge.asn1.Asn1

export interface ForgeAltName {
  type: number
  value: string
  ip?: string
}

export interface ForgeCertificateExtension {
  id?: string
  name?: string
  critical?: boolean
  value?: string
  digitalSignature?: boolean
  nonRepudiation?: boolean
  keyEncipherment?: boolean
  dataEncipherment?: boolean
  keyAgreement?: boolean
  keyCertSign?: boolean
  cRLSign?: boolean
  encipherOnly?: boolean
  decipherOnly?: boolean
  serverAuth?: boolean
  clientAuth?: boolean
  codeSigning?: boolean
  emailProtection?: boolean
  timeStamping?: boolean
  ocspSigning?: boolean
  cA?: boolean
  pathLenConstraint?: number
  altNames?: ForgeAltName[]
}

export const ASN1_CLASS_CONTEXT_SPECIFIC = 0x80

const MAX_ASN1_RECURSION_DEPTH = 16

const KNOWN_EKU_LABELS: Record<string, string> = {
  '1.3.6.1.5.5.7.3.1': 'Server Authentication (1.3.6.1.5.5.7.3.1)',
  '1.3.6.1.5.5.7.3.2': 'Client Authentication (1.3.6.1.5.5.7.3.2)',
  '1.3.6.1.5.5.7.3.3': 'Code Signing (1.3.6.1.5.5.7.3.3)',
  '1.3.6.1.5.5.7.3.4': 'Email Protection (1.3.6.1.5.5.7.3.4)',
  '1.3.6.1.5.5.7.3.8': 'Time Stamping (1.3.6.1.5.5.7.3.8)',
  '1.3.6.1.5.5.7.3.9': 'OCSP Signing (1.3.6.1.5.5.7.3.9)',
}

const EKU_FLAGS: ReadonlyArray<readonly [keyof ForgeCertificateExtension, string]> = [
  ['serverAuth', '1.3.6.1.5.5.7.3.1'],
  ['clientAuth', '1.3.6.1.5.5.7.3.2'],
  ['codeSigning', '1.3.6.1.5.5.7.3.3'],
  ['emailProtection', '1.3.6.1.5.5.7.3.4'],
  ['timeStamping', '1.3.6.1.5.5.7.3.8'],
  ['ocspSigning', '1.3.6.1.5.5.7.3.9'],
]

const AIA_METHOD_NAMES: Record<string, string> = {
  '1.3.6.1.5.5.7.48.1': 'OCSP',
  '1.3.6.1.5.5.7.48.2': 'CA Issuers',
}

function getExtensionValueBytes(node: Asn1Node): string | null {
  if (!Array.isArray(node.value)) {
    return null
  }
  const valNode = node.value.length === 3 ? node.value[2] : node.value[1]
  return valNode && typeof valNode.value === 'string' ? valNode.value : null
}

function parseInnerExtensionAsn1(node: Asn1Node): Asn1Node | null {
  try {
    const rawBytes = getExtensionValueBytes(node)
    return rawBytes ? forge.asn1.fromDer(rawBytes) : null
  } catch {
    return null
  }
}

function unwrapOctetStringBytes(node: Asn1Node): string | null {
  const rawBytes = getExtensionValueBytes(node)
  if (!rawBytes) {
    return null
  }
  try {
    const inner = forge.asn1.fromDer(rawBytes)
    return typeof inner.value === 'string' ? inner.value : rawBytes
  } catch {
    return rawBytes
  }
}

function formatHexWithSeparator(bytes: string, separator: string): string {
  const upperHex = forge.util.bytesToHex(bytes).toUpperCase()
  const pairs = upperHex.match(/.{2}/g)
  return pairs ? pairs.join(separator) : upperHex
}

function hasNonPrintableBytes(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if ((code >= 0x00 && code <= 0x08) || (code >= 0x0e && code <= 0x1f) || code >= 0x7f) {
      return true
    }
  }
  return false
}

export function formatExtKeyUsage(ext: ForgeCertificateExtension, node: Asn1Node): string {
  const ekus = EKU_FLAGS.filter(([flag]) => Boolean(ext[flag])).map(
    ([, oid]) => KNOWN_EKU_LABELS[oid],
  )
  const innerAsn1 = parseInnerExtensionAsn1(node)
  if (innerAsn1 && Array.isArray(innerAsn1.value)) {
    for (const item of innerAsn1.value) {
      if (typeof item.value === 'string') {
        const itemOid = forge.asn1.derToOid(item.value)
        const label = KNOWN_EKU_LABELS[itemOid] || itemOid
        if (!ekus.includes(label)) {
          ekus.push(label)
        }
      }
    }
  }
  return ekus.join(', ')
}

export function formatSubjectKeyIdentifier(ext: ForgeCertificateExtension, node: Asn1Node): string {
  const bytes = unwrapOctetStringBytes(node)
  return bytes ? formatHexWithSeparator(bytes, ':') : ext.value || ''
}

export function formatAuthorityKeyIdentifier(
  ext: ForgeCertificateExtension,
  node: Asn1Node,
): string {
  const rawBytes = getExtensionValueBytes(node)
  if (!rawBytes) {
    return ext.value || ''
  }
  const inner = parseInnerExtensionAsn1(node)
  const keyIdObj =
    inner && Array.isArray(inner.value)
      ? inner.value.find((item) => item.tagClass === ASN1_CLASS_CONTEXT_SPECIFIC && item.type === 0)
      : undefined
  if (keyIdObj && typeof keyIdObj.value === 'string') {
    return `KeyID: ${formatHexWithSeparator(keyIdObj.value, ':')}`
  }
  return formatHexWithSeparator(rawBytes, ':')
}

export function formatAuthorityInfoAccess(ext: ForgeCertificateExtension, node: Asn1Node): string {
  const items: string[] = []
  const inner = parseInnerExtensionAsn1(node)
  if (inner && Array.isArray(inner.value)) {
    for (const accessDesc of inner.value) {
      if (
        Array.isArray(accessDesc.value) &&
        accessDesc.value.length >= 2 &&
        typeof accessDesc.value[0].value === 'string' &&
        typeof accessDesc.value[1].value === 'string'
      ) {
        const methodOid = forge.asn1.derToOid(accessDesc.value[0].value)
        const method = AIA_METHOD_NAMES[methodOid] || methodOid
        items.push(`${method} - URI:${accessDesc.value[1].value}`)
      }
    }
  }
  return items.length > 0 ? items.join('\n') : typeof ext.value === 'string' ? ext.value : ''
}

function collectDistributionPointUris(node: Asn1Node, uris: string[], depth = 0): void {
  if (depth > MAX_ASN1_RECURSION_DEPTH) {
    return
  }
  if (
    typeof node.value === 'string' &&
    (node.value.startsWith('http') || node.value.startsWith('ldap'))
  ) {
    uris.push(`URI:${node.value}`)
    return
  }
  if (Array.isArray(node.value)) {
    for (const child of node.value) {
      collectDistributionPointUris(child, uris, depth + 1)
    }
  }
}

export function formatCrlDistributionPoints(
  ext: ForgeCertificateExtension,
  node: Asn1Node,
): string {
  const uris: string[] = []
  const inner = parseInnerExtensionAsn1(node)
  if (inner) {
    collectDistributionPointUris(inner, uris)
  }
  return uris.length > 0 ? uris.join('\n') : typeof ext.value === 'string' ? ext.value : ''
}

function formatSinglePolicyQualifiers(qualifiersNode: Asn1Node, policyIndex: number): string {
  if (!Array.isArray(qualifiersNode.value)) {
    return ''
  }
  let suffix = ''
  qualifiersNode.value.forEach((qual, qIdx) => {
    if (
      Array.isArray(qual.value) &&
      typeof qual.value[0]?.value === 'string' &&
      typeof qual.value[1]?.value === 'string' &&
      forge.asn1.derToOid(qual.value[0].value) === '1.3.6.1.5.5.7.2.1'
    ) {
      suffix += `\n[${policyIndex + 1},${qIdx + 1}]Policy Qualifier Info: CPS: ${qual.value[1].value}`
    }
  })
  return suffix
}

export function formatCertificatePolicies(ext: ForgeCertificateExtension, node: Asn1Node): string {
  const policies: string[] = []
  const inner = parseInnerExtensionAsn1(node)
  if (inner && Array.isArray(inner.value)) {
    inner.value.forEach((polInfo, idx) => {
      if (!Array.isArray(polInfo.value) || typeof polInfo.value[0]?.value !== 'string') {
        return
      }
      const polOid = forge.asn1.derToOid(polInfo.value[0].value)
      const qualifiers = polInfo.value[1] ? formatSinglePolicyQualifiers(polInfo.value[1], idx) : ''
      policies.push(`[${idx + 1}]Certificate Policy: Policy Identifier=${polOid}${qualifiers}`)
    })
  }
  return policies.length > 0 ? policies.join('\n') : typeof ext.value === 'string' ? ext.value : ''
}

export function formatTimestampList(node: Asn1Node): string {
  const bytes = unwrapOctetStringBytes(node)
  return bytes
    ? `Embedded Signed Certificate Timestamps (${bytes.length} bytes)`
    : 'Embedded Signed Certificate Timestamps'
}

export function formatFallbackExtension(ext: ForgeCertificateExtension, node: Asn1Node): string {
  const rawVal = typeof ext.value === 'string' ? ext.value : ''
  if (hasNonPrintableBytes(rawVal) || !rawVal) {
    const bytes = getExtensionValueBytes(node)
    if (bytes) {
      return formatHexWithSeparator(bytes, ' ')
    }
    return rawVal ? forge.util.bytesToHex(rawVal).toUpperCase() : ''
  }
  return rawVal
}
