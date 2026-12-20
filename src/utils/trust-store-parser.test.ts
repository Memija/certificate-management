import fs from 'node:fs'
import path from 'node:path'
import forge from 'node-forge'
import { describe, expect, it } from 'vitest'

import { SAMPLE_CRL_PEM } from './crl-parser'
import { createCryptographicChain } from './sample-chain-generator'
import { parsePemToCerts, parseTrustStoreFile } from './trust-store-parser'

const testCertsDir = path.resolve(process.cwd(), 'test-certs')

describe('trust-store-parser', () => {
  it('parses PEM, TRUSTED CERTIFICATE PEM, DER, PKCS#7, PKCS#12, and JKS fixtures', async () => {
    const pemBuf = fs.readFileSync(path.join(testCertsDir, 'test.pem'))
    const pemRes = await parseTrustStoreFile(new File([new Uint8Array(pemBuf)], 'test.pem'))
    expect(pemRes.entries.length).toBeGreaterThan(0)

    const webChain = createCryptographicChain('3-tier-web')
    const trustedPem = webChain[0].pem
      .replace('BEGIN CERTIFICATE', 'BEGIN TRUSTED CERTIFICATE')
      .replace('END CERTIFICATE', 'END TRUSTED CERTIFICATE')
    expect(parsePemToCerts(trustedPem)).toHaveLength(1)

    const bundleRes = await parseTrustStoreFile(
      new File([`${webChain[0].pem}\n${webChain[1].pem}`], 'bundle.pem'),
    )
    expect(bundleRes.format).toBe('PEM-Bundle')
    expect(bundleRes.entries).toHaveLength(2)

    const derBuf = fs.readFileSync(path.join(testCertsDir, 'test.der'))
    const derRes = await parseTrustStoreFile(new File([new Uint8Array(derBuf)], 'test.der'))
    expect(derRes.format).toBe('X509-DER')
    expect(derRes.entries).toHaveLength(1)

    const p7bBuf = fs.readFileSync(path.join(testCertsDir, 'test.p7b'))
    const p7bRes = await parseTrustStoreFile(new File([new Uint8Array(p7bBuf)], 'test.p7b'))
    expect(p7bRes.format).toBe('PKCS7')
    expect(p7bRes.entries.length).toBeGreaterThan(0)

    const p12Buf = fs.readFileSync(path.join(testCertsDir, 'test.p12'))
    const p12NoPass = await parseTrustStoreFile(new File([new Uint8Array(p12Buf)], 'test.p12'), '')
    expect(p12NoPass.format).toBe('PKCS12')

    const jksBuf = fs.readFileSync(path.join(testCertsDir, 'test.jks'))
    const jksRes = await parseTrustStoreFile(new File([new Uint8Array(jksBuf)], 'test.jks'))
    expect(jksRes.format).toBe('JKS')
    expect(jksRes.entries.length).toBeGreaterThan(0)
  })

  it('matches PKCS#12 private key to the leaf certificate by RSA modulus and handles wrong/missing passwords', async () => {
    const caKeys = forge.pki.rsa.generateKeyPair(1024)
    const leafKeys = forge.pki.rsa.generateKeyPair(1024)

    const caCert = forge.pki.createCertificate()
    caCert.publicKey = caKeys.publicKey
    caCert.serialNumber = '01'
    caCert.validity.notBefore = new Date('2025-01-01T00:00:00Z')
    caCert.validity.notAfter = new Date('2030-01-01T00:00:00Z')
    caCert.setSubject([{ name: 'commonName', value: 'P12 Root CA' }])
    caCert.setIssuer([{ name: 'commonName', value: 'P12 Root CA' }])
    caCert.setExtensions([{ name: 'basicConstraints', cA: true }])
    caCert.sign(caKeys.privateKey, forge.md.sha256.create())

    const leafCert = forge.pki.createCertificate()
    leafCert.publicKey = leafKeys.publicKey
    leafCert.serialNumber = '02'
    leafCert.validity.notBefore = new Date('2025-01-01T00:00:00Z')
    leafCert.validity.notAfter = new Date('2030-01-01T00:00:00Z')
    leafCert.setSubject([{ name: 'commonName', value: 'leaf.p12.local' }])
    leafCert.setIssuer([{ name: 'commonName', value: 'P12 Root CA' }])
    leafCert.setExtensions([{ name: 'basicConstraints', cA: false }])
    leafCert.sign(caKeys.privateKey, forge.md.sha256.create())

    const p12Asn1 = forge.pkcs12.toPkcs12Asn1(leafKeys.privateKey, [caCert, leafCert], 'secret', {
      algorithm: '3des',
    })
    const p12Der = forge.asn1.toDer(p12Asn1).getBytes()
    const p12Bytes = Uint8Array.from(p12Der, (c) => c.charCodeAt(0))
    const p12File = new File([p12Bytes], 'chain.p12')

    const missingPw = await parseTrustStoreFile(p12File, '')
    expect(missingPw.needsPassword).toBe(true)

    const wrongPw = await parseTrustStoreFile(p12File, 'bad-password')
    expect(wrongPw.needsPassword).toBe(true)
    expect(wrongPw.warnings[0]).toBe('Incorrect password.')

    const unlocked = await parseTrustStoreFile(p12File, 'secret')
    expect(unlocked.needsPassword).toBe(false)
    expect(unlocked.entries).toHaveLength(2)
    const rootEntry = unlocked.entries.find((e) => e.certificate.subject.includes('P12 Root CA'))
    const leafEntry = unlocked.entries.find((e) => e.certificate.subject.includes('leaf.p12.local'))
    expect(rootEntry?.privateKeyPem).toBeUndefined()
    expect(leafEntry?.privateKeyPem).toContain('PRIVATE KEY')

    // Corrupt PFX file
    const badPfx = await parseTrustStoreFile(new File([new Uint8Array([0x01, 0x02])], 'bad.pfx'))
    expect(badPfx.format).toBe('PKCS12')
    expect(badPfx.warnings[0]).toContain('Invalid PKCS#12 DER structure')
  })

  it('classifies CRL, CSR, private key, invalid PEM, invalid DER, and unknown files accurately', async () => {
    const pemCrl = await parseTrustStoreFile(new File([SAMPLE_CRL_PEM], 'revoked.crl'))
    expect(pemCrl.format).toBe('CRL')
    expect(pemCrl.warnings).toEqual(['ERR_CRL_FILE'])

    const derCrlBuf = fs.readFileSync(path.join(testCertsDir, 'test.crl'))
    const derCrl = await parseTrustStoreFile(new File([new Uint8Array(derCrlBuf)], 'revoked.der'))
    expect(derCrl.format).toBe('CRL')
    expect(derCrl.warnings).toEqual(['ERR_CRL_FILE'])

    const csrFile = await parseTrustStoreFile(
      new File(
        ['-----BEGIN CERTIFICATE REQUEST-----\nAAAA\n-----END CERTIFICATE REQUEST-----'],
        'req.csr',
      ),
    )
    expect(csrFile.warnings).toEqual(['ERR_CSR_FILE'])

    const keyFile = await parseTrustStoreFile(
      new File(
        ['-----BEGIN RSA PRIVATE KEY-----\nAAAA\n-----END RSA PRIVATE KEY-----'],
        'priv.key',
      ),
    )
    expect(keyFile.warnings).toEqual(['ERR_PRIVATE_KEY_FILE'])

    const badPem = await parseTrustStoreFile(
      new File(['-----BEGIN UNKNOWN-----\nAAAA\n-----END UNKNOWN-----'], 'bad.pem'),
    )
    expect(badPem.warnings).toEqual(['ERR_COULD_NOT_PARSE_PEM'])

    const badDer = await parseTrustStoreFile(
      new File([new Uint8Array([0x30, 0x03, 0x01, 0x02, 0x03])], 'bad.der'),
    )
    expect(badDer.warnings).toEqual(['ERR_COULD_NOT_PARSE_DER'])

    const unknown = await parseTrustStoreFile(new File(['plain random text'], 'notes.txt'))
    expect(unknown.format).toBe('Unknown')
    expect(unknown.warnings).toEqual(['ERR_UNRECOGNIZED_FORMAT'])
  })
})
