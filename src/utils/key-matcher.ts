import forge from 'node-forge'

import type { KeyMatchResult, PrivateKeyModulusInfo, PublicKeyModulusInfo } from '@/types'

export type { KeyMatchResult, PrivateKeyModulusInfo, PublicKeyModulusInfo }

interface ForgeRsaModulusKey {
  n?: {
    toString: (radix?: number) => string
    bitLength: () => number
  }
}

/**
 * Computes the SHA-256 hex digest of an RSA modulus hex string.
 */
export function computeModulusSha256(modulusHex: string): string {
  try {
    const paddedHex = modulusHex.length % 2 === 1 ? `0${modulusHex}` : modulusHex
    const md = forge.md.sha256.create()
    md.update(forge.util.hexToBytes(paddedHex))
    return md.digest().toHex()
  } catch {
    return ''
  }
}

function buildModulusInfo<TType extends 'Certificate' | 'CSR' | 'PrivateKey'>(
  type: TType,
  key: ForgeRsaModulusKey,
): { type: TType; modulus: string; modulusHex: string; bits: number; sha256: string } {
  const n = key.n!
  const modulus = n.toString(16).toLowerCase().replace(/^0+/, '') || '0'
  return {
    type,
    modulus,
    modulusHex: modulus,
    bits: n.bitLength(),
    sha256: computeModulusSha256(modulus),
  }
}

/**
 * Extracts the RSA modulus and bit length from a PEM-encoded X.509 Certificate or PKCS#10 CSR.
 */
export function extractCertOrCsrModulus(input: string): PublicKeyModulusInfo {
  const trimmed = input.trim()
  if (!trimmed) {
    throw new Error('Certificate or CSR input is empty.')
  }

  if (trimmed.includes('CERTIFICATE REQUEST')) {
    const normalizedPem = trimmed.replace(/NEW CERTIFICATE REQUEST/g, 'CERTIFICATE REQUEST')
    const csr = forge.pki.certificationRequestFromPem(normalizedPem)
    const pubKey = csr.publicKey as ForgeRsaModulusKey | null
    if (pubKey?.n) {
      return buildModulusInfo('CSR', pubKey)
    }
    throw new Error('No RSA public key found in CSR.')
  }

  const cert = forge.pki.certificateFromPem(trimmed)
  const pubKey = cert.publicKey as ForgeRsaModulusKey | null
  if (pubKey?.n) {
    return buildModulusInfo('Certificate', pubKey)
  }
  throw new Error('No RSA public key found in Certificate.')
}

/**
 * Extracts the RSA modulus and bit length from a PEM-encoded PKCS#1 or PKCS#8 Private Key.
 */
export function extractPrivateKeyModulus(input: string): PrivateKeyModulusInfo {
  const trimmed = input.trim()
  if (!trimmed) {
    throw new Error('Private key input is empty.')
  }

  const privateKey = forge.pki.privateKeyFromPem(trimmed) as unknown as ForgeRsaModulusKey | null
  if (privateKey?.n) {
    return buildModulusInfo('PrivateKey', privateKey)
  }
  throw new Error('Only RSA keys are currently supported for matching.')
}

/**
 * Compares the RSA modulus of an X.509 Certificate or CSR against a Private Key.
 */
export function matchKeyPair(publicInput: string, privateKeyInput: string): KeyMatchResult {
  const publicInfo = extractCertOrCsrModulus(publicInput)
  const privateInfo = extractPrivateKeyModulus(privateKeyInput)

  return {
    matched: publicInfo.modulus === privateInfo.modulus,
    publicInfo,
    privateInfo,
  }
}
