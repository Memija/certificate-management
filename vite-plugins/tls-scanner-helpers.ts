import * as crypto from 'node:crypto'
import * as net from 'node:net'
import type * as tls from 'node:tls'

import { type ParsedTlsExtension, parseExtensionsFromRaw } from './tls-extension-parser.ts'

export interface TlsChainCertificate {
  subject: string
  issuer: string
  subjectCN: string
  issuerCN: string
  valid_from: string
  valid_to: string
  fingerprint: string
  fingerprint256: string
  serialNumber: string
  rawB64: string
  pem: string
  keyType: string
  keyDetails: Record<string, unknown> | null
  ca: boolean
  subjectAltNames: string[]
  extensions: ParsedTlsExtension[]
}

const DEFAULT_TLS_PORT = 443
const MAX_PORT = 65535
const MAX_HOSTNAME_LENGTH = 253
const MAX_CHAIN_LENGTH = 32
const VALID_HOSTNAME_RE =
  /^[a-z0-9](?:[a-z0-9_-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9_-]{0,61}[a-z0-9])?)*$/i

function parseValidPort(raw: string): number | null {
  if (!/^\d+$/.test(raw)) {
    return null
  }
  const parsed = Number.parseInt(raw, 10)
  return parsed > 0 && parsed <= MAX_PORT ? parsed : null
}

function isValidTargetHost(host: string): boolean {
  if (!host || host.length > MAX_HOSTNAME_LENGTH) {
    return false
  }
  if (net.isIP(host) !== 0) {
    return true
  }
  return VALID_HOSTNAME_RE.test(host)
}

export function sanitizeHostAndPort(
  rawHost: string,
  rawPort: string,
): { host: string; port: number } | null {
  let host = rawHost.trim()
  let port = parseValidPort(rawPort.trim()) ?? DEFAULT_TLS_PORT

  if (host.includes('://')) {
    try {
      const parsed = new URL(host)
      host = parsed.hostname
      port = (parsed.port ? parseValidPort(parsed.port) : null) ?? port
    } catch {
      host = host.replace(/^[a-zA-Z]+:\/\//, '')
    }
  }

  const slashIdx = host.indexOf('/')
  if (slashIdx !== -1) {
    host = host.substring(0, slashIdx)
  }

  if (host.startsWith('[')) {
    const endBracket = host.indexOf(']')
    if (endBracket !== -1) {
      const portPart = host.substring(endBracket + 1)
      if (portPart.startsWith(':')) {
        port = parseValidPort(portPart.substring(1)) ?? port
      }
      host = host.substring(1, endBracket)
    }
  } else if (host.includes(':')) {
    const parts = host.split(':')
    if (parts.length === 2) {
      const hostPort = parseValidPort(parts[1])
      if (hostPort !== null) {
        host = parts[0]
        port = hostPort
      }
    }
  }

  host = host.trim().replace(/\.$/, '').toLowerCase()
  if (!isValidTargetHost(host)) {
    return null
  }

  return { host, port }
}

function serializeKeyDetails(
  details: crypto.KeyObject['asymmetricKeyDetails'],
): Record<string, unknown> | null {
  if (!details) {
    return null
  }
  const clean: Record<string, unknown> = {}
  for (const [key, val] of Object.entries(details)) {
    clean[key] = typeof val === 'bigint' ? val.toString() : val
  }
  return clean
}

function formatPeerDnFallback(dn: tls.Certificate | undefined): string {
  if (!dn) {
    return ''
  }
  if (typeof dn === 'object') {
    return Object.entries(dn)
      .map(([key, val]) => `${key}=${Array.isArray(val) ? val.join(', ') : String(val ?? '')}`)
      .join(', ')
  }
  return String(dn)
}

function extractCommonName(dn: tls.Certificate | undefined, dnStr: string): string {
  const cnValue = dn?.CN
  if (typeof cnValue === 'string' && cnValue) {
    return cnValue
  }
  if (Array.isArray(cnValue) && cnValue[0]) {
    return cnValue[0]
  }
  return dnStr.match(/CN=([^,]+)/)?.[1] || dnStr || 'Unknown'
}

function buildChainCertificate(currentCert: tls.DetailedPeerCertificate): TlsChainCertificate {
  let x509: crypto.X509Certificate | null = null
  let pem = ''
  let subjectStr = ''
  let issuerStr = ''
  let keyType = ''
  let keyDetails: Record<string, unknown> | null = null

  try {
    x509 = new crypto.X509Certificate(currentCert.raw)
    pem = x509.toString()
    subjectStr = x509.subject ? x509.subject.split('\n').filter(Boolean).join(', ') : ''
    issuerStr = x509.issuer ? x509.issuer.split('\n').filter(Boolean).join(', ') : ''
    keyType = x509.publicKey.asymmetricKeyType || ''
    keyDetails = serializeKeyDetails(x509.publicKey.asymmetricKeyDetails)
  } catch {
    // Fall back to peerCert properties when Node X509Certificate parsing fails
  }

  if (!subjectStr) {
    subjectStr = formatPeerDnFallback(currentCert.subject)
  }
  if (!issuerStr) {
    issuerStr = formatPeerDnFallback(currentCert.issuer)
  }

  const subjectCN = extractCommonName(currentCert.subject, subjectStr)
  const issuerCN = extractCommonName(currentCert.issuer, issuerStr)
  const extensions = parseExtensionsFromRaw(currentCert.raw)

  const rawSan = x509?.subjectAltName || currentCert.subjectaltname || ''
  const subjectAltNames = rawSan
    ? rawSan
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean)
    : []

  return {
    subject: subjectStr,
    issuer: issuerStr,
    subjectCN,
    issuerCN,
    valid_from: currentCert.valid_from || (x509 ? x509.validFrom : ''),
    valid_to: currentCert.valid_to || (x509 ? x509.validTo : ''),
    fingerprint: currentCert.fingerprint || (x509 ? x509.fingerprint : ''),
    fingerprint256: currentCert.fingerprint256 || (x509 ? x509.fingerprint256 : ''),
    serialNumber: currentCert.serialNumber || (x509 ? x509.serialNumber : ''),
    rawB64: currentCert.raw.toString('base64'),
    pem,
    keyType,
    keyDetails,
    ca: x509 ? x509.ca : Boolean(currentCert.ca),
    subjectAltNames,
    extensions,
  }
}

export function extractCertificateChain(
  peerCert: tls.DetailedPeerCertificate,
): TlsChainCertificate[] {
  const seen = new Set<string>()
  const chain: TlsChainCertificate[] = []
  let currentCert: tls.DetailedPeerCertificate | undefined = peerCert

  while (
    currentCert &&
    Buffer.isBuffer(currentCert.raw) &&
    currentCert.raw.length > 0 &&
    chain.length < MAX_CHAIN_LENGTH
  ) {
    const certKey =
      currentCert.fingerprint256 ||
      crypto.createHash('sha256').update(currentCert.raw).digest('hex')
    if (seen.has(certKey)) {
      break
    }
    seen.add(certKey)
    chain.push(buildChainCertificate(currentCert))

    if (!currentCert.issuerCertificate || currentCert.issuerCertificate === currentCert) {
      break
    }
    currentCert = currentCert.issuerCertificate
  }

  return chain
}
