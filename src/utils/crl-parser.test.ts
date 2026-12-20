import fs from 'node:fs'
import path from 'node:path'
import forge from 'node-forge'
import { describe, expect, it } from 'vitest'

import {
  CRL_REASON_CODES,
  isCrlPem,
  isDerCrl,
  parseCrlFile,
  parseCrlText,
  parseDerCrl,
  SAMPLE_CRL_PEM,
} from './crl-parser'

const testCertsDir = path.resolve(process.cwd(), 'test-certs')

function buildCustomDerCrl(options: {
  includeVersion?: boolean
  crlNumberHex?: string
  includeUnknownExt?: boolean
  includeInvalidReason?: boolean
  includeUnknownReasonCode?: boolean
  invalidThisUpdate?: boolean
}): string {
  const tbsChildren: forge.asn1.Asn1[] = []

  if (options.includeVersion !== false) {
    tbsChildren.push(
      forge.asn1.create(
        forge.asn1.Class.UNIVERSAL,
        forge.asn1.Type.INTEGER,
        false,
        forge.util.hexToBytes('01'),
      ),
    )
  }

  // Signature algorithm
  tbsChildren.push(
    forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
      forge.asn1.create(
        forge.asn1.Class.UNIVERSAL,
        forge.asn1.Type.OID,
        false,
        forge.asn1.oidToDer('1.2.840.113549.1.1.11').getBytes(),
      ),
    ]),
  )

  // Empty issuer sequence -> falls back to Unknown Issuer
  tbsChildren.push(
    forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, []),
  )

  // thisUpdate
  tbsChildren.push(
    forge.asn1.create(
      forge.asn1.Class.UNIVERSAL,
      options.invalidThisUpdate ? forge.asn1.Type.GENERALIZEDTIME : forge.asn1.Type.UTCTIME,
      false,
      options.invalidThisUpdate ? 'not-a-timestamp' : '260101000000Z',
    ),
  )

  // Revoked entries
  if (options.includeInvalidReason || options.includeUnknownReasonCode) {
    const reasonOctet = options.includeInvalidReason
      ? '\xff\xff'
      : forge.asn1
          .toDer(
            forge.asn1.create(
              forge.asn1.Class.UNIVERSAL,
              forge.asn1.Type.ENUMERATED,
              false,
              forge.util.hexToBytes('63'), // 99 -> Unknown (99)
            ),
          )
          .getBytes()

    tbsChildren.push(
      forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
        forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
          forge.asn1.create(
            forge.asn1.Class.UNIVERSAL,
            forge.asn1.Type.INTEGER,
            false,
            forge.util.hexToBytes('0a0b'),
          ),
          forge.asn1.create(
            forge.asn1.Class.UNIVERSAL,
            forge.asn1.Type.UTCTIME,
            false,
            '260101000000Z',
          ),
          forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
            forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
              forge.asn1.create(
                forge.asn1.Class.UNIVERSAL,
                forge.asn1.Type.OID,
                false,
                forge.asn1.oidToDer('2.5.29.21').getBytes(),
              ),
              forge.asn1.create(
                forge.asn1.Class.UNIVERSAL,
                forge.asn1.Type.OCTETSTRING,
                false,
                reasonOctet,
              ),
            ]),
          ]),
        ]),
      ]),
    )
  }

  // Extensions
  const extSeq: forge.asn1.Asn1[] = []
  if (options.crlNumberHex) {
    const crlNumAsn1 = forge.asn1.create(
      forge.asn1.Class.UNIVERSAL,
      forge.asn1.Type.INTEGER,
      false,
      forge.util.hexToBytes(options.crlNumberHex),
    )
    extSeq.push(
      forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
        forge.asn1.create(
          forge.asn1.Class.UNIVERSAL,
          forge.asn1.Type.OID,
          false,
          forge.asn1.oidToDer('2.5.29.20').getBytes(),
        ),
        forge.asn1.create(
          forge.asn1.Class.UNIVERSAL,
          forge.asn1.Type.OCTETSTRING,
          false,
          forge.asn1.toDer(crlNumAsn1).getBytes(),
        ),
      ]),
    )
  }
  if (options.includeUnknownExt) {
    extSeq.push(
      forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
        forge.asn1.create(
          forge.asn1.Class.UNIVERSAL,
          forge.asn1.Type.OID,
          false,
          forge.asn1.oidToDer('2.5.29.28').getBytes(),
        ),
        forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.BOOLEAN, false, '\xff'),
        forge.asn1.create(
          forge.asn1.Class.UNIVERSAL,
          forge.asn1.Type.OCTETSTRING,
          false,
          forge.asn1
            .toDer(
              forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, []),
            )
            .getBytes(),
        ),
      ]),
    )
  }
  if (extSeq.length > 0) {
    tbsChildren.push(
      forge.asn1.create(forge.asn1.Class.CONTEXT_SPECIFIC, 0, true, [
        forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, extSeq),
      ]),
    )
  }

  const crlAsn1 = forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
    forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, tbsChildren),
    forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, []),
    forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.BITSTRING, false, '\x00\x01'),
  ])

  return forge.asn1.toDer(crlAsn1).getBytes()
}

describe('crl-parser', () => {
  it('parses PEM and binary DER CRLs and identifies CRL formats accurately', async () => {
    expect(CRL_REASON_CODES[1]).toBe('Key Compromise')
    expect(isCrlPem(SAMPLE_CRL_PEM)).toBe(true)
    expect(isCrlPem('plain text')).toBe(false)

    const sample = parseCrlText(SAMPLE_CRL_PEM)
    expect(sample.version).toBe(2)
    expect(sample.issuer).toContain('CN=Test Issuing CA')
    expect(sample.revokedCertificates.length).toBeGreaterThan(0)
    expect(sample.fingerprintSha256).toMatch(/^[0-9A-F:]+$/)

    const derBuf = fs.readFileSync(path.join(testCertsDir, 'test.crl'))
    const uint8 = new Uint8Array(derBuf)
    expect(isDerCrl(uint8)).toBe(true)
    expect(isDerCrl(new Uint8Array([0x01, 0x02]))).toBe(false)

    const parsedFile = await parseCrlFile(new File([uint8], 'test.crl'))
    expect(parsedFile.fingerprintSha256).toBeTruthy()

    // PEM file with UTF-8 BOM and leading whitespace
    const bomPemBytes = new Uint8Array([
      0xef,
      0xbb,
      0xbf,
      ...new TextEncoder().encode(`\n  ${SAMPLE_CRL_PEM}`),
    ])
    const parsedBomFile = await parseCrlFile(new File([bomPemBytes], 'bom.crl'))
    expect(parsedBomFile.issuer).toContain('CN=Test Issuing CA')
  })

  it('preserves >53-bit BigInt cRLNumber, critical extensions, CRL v1, unknown reason codes, and invalid timestamps', () => {
    const hugeHex = '0123456789abcdef0123456789abcdef'
    const der = buildCustomDerCrl({
      includeVersion: false,
      crlNumberHex: hugeHex,
      includeUnknownExt: true,
      includeUnknownReasonCode: true,
    })

    const parsed = parseDerCrl(der)
    expect(parsed.version).toBe(1)
    expect(parsed.issuer).toBe('Unknown Issuer')
    expect(parsed.nextUpdate).toBeNull()
    expect(parsed.isExpired).toBe(false)
    expect(parsed.revokedCertificates[0]?.reason).toBe('Unknown (99)')
    expect(parsed.extensions.find((e) => e.oid === '2.5.29.20')?.value).toBe(
      BigInt(`0x${hugeHex}`).toString(),
    )
    const idp = parsed.extensions.find((e) => e.oid === '2.5.29.28')
    expect(idp?.name).toBe('issuingDistributionPoint')
    expect(idp?.critical).toBe(true)

    const invalidReasonParsed = parseDerCrl(
      buildCustomDerCrl({ includeInvalidReason: true, invalidThisUpdate: true }),
    )
    expect(invalidReasonParsed.thisUpdate).toBe('')
    expect(invalidReasonParsed.revokedCertificates[0]?.reason).toBe('Unspecified')
  })

  it('rejects certificates, CSRs, private keys, PKCS#7/JKS stores, and malformed CRL inputs', async () => {
    expect(() =>
      parseCrlText('-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----'),
    ).toThrow('ERR_CERT_NOT_CRL')
    expect(() =>
      parseCrlText('-----BEGIN CERTIFICATE REQUEST-----\nAAAA\n-----END CERTIFICATE REQUEST-----'),
    ).toThrow('ERR_CSR_NOT_CRL')
    expect(() =>
      parseCrlText('-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----'),
    ).toThrow('ERR_KEY_NOT_CRL')
    expect(() => parseCrlText('-----BEGIN PKCS7-----\nAAAA\n-----END PKCS7-----')).toThrow(
      'ERR_TRUST_STORE_NOT_CRL',
    )
    expect(() => parseCrlText('-----BEGIN FOO-----\nAAAA\n-----END FOO-----')).toThrow(
      'ERR_PEM_NO_CRL',
    )
    expect(() => parseCrlText('not pem at all')).toThrow('ERR_INVALID_FORMAT')
    expect(() => parseDerCrl('not-valid-der')).toThrow('ERR_INVALID_FORMAT')

    // DER certificate and DER CSR rejection
    const certDer = fs.readFileSync(path.join(testCertsDir, 'test.der'))
    expect(isDerCrl(new Uint8Array(certDer))).toBe(false)
    await expect(parseCrlFile(new File([new Uint8Array(certDer)], 'cert.der'))).rejects.toThrow(
      /^ERR_CERT_DER_NOT_CRL/,
    )

    const csrDer = fs.readFileSync(path.join(testCertsDir, 'test-der.csr'))
    await expect(parseCrlFile(new File([new Uint8Array(csrDer)], 'req.csr'))).rejects.toThrow(
      'ERR_CSR_NOT_CRL',
    )

    const jksBuf = fs.readFileSync(path.join(testCertsDir, 'test.jks'))
    await expect(parseCrlFile(new File([new Uint8Array(jksBuf)], 'store.jks'))).rejects.toThrow(
      'ERR_TRUST_STORE_NOT_CRL',
    )

    await expect(
      parseCrlFile(new File([new Uint8Array([0x01, 0x02, 0x03, 0x04])], 'junk.bin')),
    ).rejects.toThrow('ERR_INVALID_FORMAT')
  })
})
