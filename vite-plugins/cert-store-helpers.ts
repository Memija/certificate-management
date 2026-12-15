import {
  buildExpiryBatchPsScript,
  buildLocationBatchPsBody,
  type CertStoreLocation,
  type CertStoreName,
  isValidCertLocation,
  isValidCertStore,
  VALID_CERT_LOCATIONS,
  VALID_CERT_STORES,
} from './cert-store-scripts.ts'

export {
  buildExpiryBatchPsScript,
  buildLocationBatchPsBody,
  type CertStoreLocation,
  type CertStoreName,
  isValidCertLocation,
  isValidCertStore,
  VALID_CERT_LOCATIONS,
  VALID_CERT_STORES,
}

export interface CertExtensionItem {
  name: string
  oid: string
  critical: boolean
  value: string
}

interface RawCertStoreEntry {
  thumbprint?: string
  subject?: string
  issuer?: string
  notBefore?: string
  notAfter?: string
  serialNumber?: string
  signatureAlgorithm?: string
  publicKeyAlgorithm?: string
  publicKeySize?: number | null
  friendlyName?: string
  purposes?: string[]
  isRoot?: boolean
  isIntermediate?: boolean
  isExpired?: boolean
  isExpiringSoon?: boolean
  certB64?: string
  extensions?: CertExtensionItem[]
}

export interface EnrichedCertStoreEntry {
  thumbprint: string
  subject: string
  issuer: string
  notBefore: string
  notAfter: string
  serialNumber: string
  signatureAlgorithm: string
  publicKeyAlgorithm: string
  publicKeySize: number | null
  friendlyName: string
  purposes: string[]
  isRoot: boolean
  isIntermediate: boolean
  isExpired: boolean
  isExpiringSoon: boolean
  pem: string
  certB64: string
  extensions: CertExtensionItem[]
}

export interface ExpiryBatchEntry {
  thumbprint: string
  subject: string
  issuer: string
  notBefore: string
  notAfter: string
  isExpired: boolean
  isExpiringSoon: boolean
  storeName: string
  location: string
}

export type LocationStoreOutcome =
  { ok: true; data: EnrichedCertStoreEntry[] } | { ok: false; error: string }

export type LocationBatchMap = Partial<Record<CertStoreName, LocationStoreOutcome>>

interface RawLocationStoreResult {
  ok?: boolean
  items?: RawCertStoreEntry[]
  error?: string
}

function mapRawCertEntry(entry: RawCertStoreEntry): EnrichedCertStoreEntry {
  const b64 = entry.certB64 || ''
  const wrapped = b64 ? (b64.match(/.{1,64}/g)?.join('\n') ?? b64) : ''
  const pem = wrapped ? `-----BEGIN CERTIFICATE-----\n${wrapped}\n-----END CERTIFICATE-----\n` : ''

  return {
    thumbprint: entry.thumbprint || '',
    subject: entry.subject || '',
    issuer: entry.issuer || '',
    notBefore: entry.notBefore || '',
    notAfter: entry.notAfter || '',
    serialNumber: entry.serialNumber || '',
    signatureAlgorithm: entry.signatureAlgorithm || '',
    publicKeyAlgorithm: entry.publicKeyAlgorithm || '',
    publicKeySize: entry.publicKeySize ?? null,
    friendlyName: entry.friendlyName || '',
    purposes: Array.isArray(entry.purposes) ? entry.purposes : [],
    isRoot: Boolean(entry.isRoot),
    isIntermediate: Boolean(entry.isIntermediate),
    isExpired: Boolean(entry.isExpired),
    isExpiringSoon: Boolean(entry.isExpiringSoon),
    pem,
    certB64: b64,
    extensions: Array.isArray(entry.extensions) ? entry.extensions : [],
  }
}

export function parseExpiryBatchOutput(clean: string): ExpiryBatchEntry[] {
  if (!clean) {
    return []
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(clean)
  } catch {
    throw new Error(`Could not parse PowerShell output: ${clean.substring(0, 200)}`)
  }

  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && 'error' in parsed) {
    const errorVal = (parsed as { error?: unknown }).error
    if (errorVal) {
      throw new Error(String(errorVal))
    }
  }

  if (Array.isArray(parsed)) {
    return parsed as ExpiryBatchEntry[]
  }
  if (parsed && typeof parsed === 'object') {
    return [parsed as ExpiryBatchEntry]
  }
  return []
}

export function parseLocationBatchOutput(clean: string): LocationBatchMap {
  if (!clean) {
    return {}
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(clean)
  } catch {
    throw new Error(`Could not parse PowerShell output: ${clean.substring(0, 200)}`)
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Unexpected PowerShell store batch payload')
  }

  if ('error' in parsed && typeof (parsed as { error?: unknown }).error === 'string') {
    throw new Error((parsed as { error: string }).error)
  }

  const record = parsed as Record<string, RawLocationStoreResult | undefined>
  const out: LocationBatchMap = {}

  for (const storeName of VALID_CERT_STORES) {
    const rawStore = record[storeName]
    if (!rawStore) {
      continue
    }
    if (rawStore.ok) {
      const items = Array.isArray(rawStore.items) ? rawStore.items : []
      out[storeName] = { ok: true, data: items.map(mapRawCertEntry) }
    } else {
      out[storeName] = {
        ok: false,
        error: rawStore.error || `Failed to read ${storeName} certificate store`,
      }
    }
  }

  return out
}
