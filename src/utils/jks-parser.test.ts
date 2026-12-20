import fs from 'node:fs'
import path from 'node:path'
import forge from 'node-forge'
import { describe, expect, it } from 'vitest'

import { decryptJKSPrivateKey, JKS_MAGIC, parseJks } from './jks-parser'

const testCertsDir = path.resolve(process.cwd(), 'test-certs')

function encryptSunJceKey(plainDer: Uint8Array, password: string): Uint8Array {
  const salt = Uint8Array.from({ length: 20 }, (_, i) => i + 1)
  const passwdBytes = new Uint8Array(password.length * 2)
  for (let i = 0; i < password.length; i++) {
    const code = password.charCodeAt(i)
    passwdBytes[i * 2] = code >> 8
    passwdBytes[i * 2 + 1] = code & 0xff
  }
  const passwdStr = String.fromCharCode(...passwdBytes)

  const numRounds = Math.ceil(plainDer.length / 20)
  const xorKey = new Uint8Array(numRounds * 20)
  let digest = salt
  for (let i = 0; i < numRounds; i++) {
    const md = forge.md.sha1.create()
    md.update(passwdStr)
    md.update(String.fromCharCode(...digest))
    const dStr = md.digest().getBytes()
    digest = Uint8Array.from(dStr, (c) => c.charCodeAt(0))
    xorKey.set(digest, i * 20)
  }

  const encrKey = new Uint8Array(plainDer.length)
  for (let i = 0; i < plainDer.length; i++) {
    encrKey[i] = plainDer[i] ^ xorKey[i]
  }

  const checkMd = forge.md.sha1.create()
  checkMd.update(passwdStr)
  checkMd.update(String.fromCharCode(...plainDer))
  const checkStr = checkMd.digest().getBytes()
  const checkDigest = Uint8Array.from(checkStr, (c) => c.charCodeAt(0))

  const protectedKey = new Uint8Array(20 + encrKey.length + 20)
  protectedKey.set(salt, 0)
  protectedKey.set(encrKey, 20)
  protectedKey.set(checkDigest, 20 + encrKey.length)

  const epki = forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
    forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, []),
    forge.asn1.create(
      forge.asn1.Class.UNIVERSAL,
      forge.asn1.Type.OCTETSTRING,
      false,
      String.fromCharCode(...protectedKey),
    ),
  ])
  const epkiDer = forge.asn1.toDer(epki).getBytes()
  return Uint8Array.from(epkiDer, (c) => c.charCodeAt(0))
}

describe('jks-parser', () => {
  it('parses a real Java KeyStore fixture and validates header errors and version warnings', () => {
    const jksBuf = fs.readFileSync(path.join(testCertsDir, 'test.jks'))
    const parsed = parseJks(new Uint8Array(jksBuf))
    expect(parsed.entries.length).toBeGreaterThan(0)

    expect(parseJks(new Uint8Array(4)).warnings[0]).toContain('too short')

    const badMagic = new Uint8Array(12)
    expect(parseJks(badMagic).warnings[0]).toContain('bad magic number')

    // Unexpected version 99 with 0 entries
    const oddVer = new Uint8Array(12)
    const oddView = new DataView(oddVer.buffer)
    oddView.setUint32(0, JKS_MAGIC, false)
    oddView.setUint32(4, 99, false)
    oddView.setUint32(8, 0, false)
    const oddRes = parseJks(oddVer)
    expect(oddRes.entries).toEqual([])
    expect(oddRes.warnings[0]).toContain('Unexpected JKS version 99')
  })

  it('reports truncation and accurate entry offset on unknown tags cleanly', () => {
    // Truncated alias length
    const truncAlias = new Uint8Array(20)
    const v1 = new DataView(truncAlias.buffer)
    v1.setUint32(0, JKS_MAGIC, false)
    v1.setUint32(4, 2, false)
    v1.setUint32(8, 1, false)
    v1.setUint32(12, 2, false)
    v1.setUint16(16, 500, false)
    const res1 = parseJks(truncAlias)
    expect(res1.entries).toEqual([])
    expect(res1.warnings[0]).toContain('truncated')

    // Unknown tag 99 at offset 12 with 4-byte alias
    const unknownTag = new Uint8Array(32)
    const v2 = new DataView(unknownTag.buffer)
    v2.setUint32(0, JKS_MAGIC, false)
    v2.setUint32(4, 2, false)
    v2.setUint32(8, 1, false)
    v2.setUint32(12, 99, false) // tag = 99 at offset 12
    v2.setUint16(16, 4, false) // aliasLen = 4
    unknownTag.set(new TextEncoder().encode('test'), 18)
    const res2 = parseJks(unknownTag)
    expect(res2.warnings[0]).toContain('Unknown JKS entry tag 99 at offset 12')

    // Truncated tag 1 (private key entry) at keyLen
    const truncKey = new Uint8Array(34)
    const v3 = new DataView(truncKey.buffer)
    v3.setUint32(0, JKS_MAGIC, false)
    v3.setUint32(4, 2, false)
    v3.setUint32(8, 1, false)
    v3.setUint32(12, 1, false)
    v3.setUint16(16, 2, false)
    truncKey.set(new TextEncoder().encode('pk'), 18)
    v3.setUint32(28, 9999, false) // oversized keyLen
    const res3 = parseJks(truncKey)
    expect(res3.warnings[0]).toContain('truncated')

    // Truncated tag 2 (trusted cert) at certLen
    const truncCert = new Uint8Array(36)
    const v4 = new DataView(truncCert.buffer)
    v4.setUint32(0, JKS_MAGIC, false)
    v4.setUint32(4, 2, false)
    v4.setUint32(8, 1, false)
    v4.setUint32(12, 2, false)
    v4.setUint16(16, 2, false)
    truncCert.set(new TextEncoder().encode('ca'), 18)
    v4.setUint16(28, 0, false) // typeLen = 0
    v4.setUint32(30, 9999, false) // oversized certLen
    const res4 = parseJks(truncCert)
    expect(res4.warnings[0]).toContain('truncated')
  })

  it('decrypts SunJCE-encrypted private keys and rejects wrong passwords or malformed blocks', () => {
    const keys = forge.pki.rsa.generateKeyPair(1024)
    const plainAsn1 = forge.pki.wrapRsaPrivateKey(forge.pki.privateKeyToAsn1(keys.privateKey))
    const plainDerStr = forge.asn1.toDer(plainAsn1).getBytes()
    const plainDer = Uint8Array.from(plainDerStr, (c) => c.charCodeAt(0))

    const encrypted = encryptSunJceKey(plainDer, 'changeit')
    const decryptedPem = decryptJKSPrivateKey(encrypted, 'changeit')
    expect(decryptedPem).toContain('-----BEGIN RSA PRIVATE KEY-----')

    expect(() => decryptJKSPrivateKey(encrypted, 'wrong-password')).toThrow('Incorrect password')

    // Malformed ASN.1 (not a 2-element sequence)
    const badSeqDer = forge.asn1
      .toDer(forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, []))
      .getBytes()
    expect(() =>
      decryptJKSPrivateKey(
        Uint8Array.from(badSeqDer, (c) => c.charCodeAt(0)),
        'pw',
      ),
    ).toThrow('Invalid EncryptedPrivateKeyInfo ASN.1 structure')

    // Short protected key (< 40 bytes)
    const shortEpki = forge.asn1.create(
      forge.asn1.Class.UNIVERSAL,
      forge.asn1.Type.SEQUENCE,
      true,
      [
        forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, []),
        forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.OCTETSTRING, false, 'short'),
      ],
    )
    const shortDer = forge.asn1.toDer(shortEpki).getBytes()
    expect(() =>
      decryptJKSPrivateKey(
        Uint8Array.from(shortDer, (c) => c.charCodeAt(0)),
        'pw',
      ),
    ).toThrow('Invalid protected key block length')
  })
})
