import { afterEach, describe, expect, it, vi } from 'vitest'

import { parseEfiSignatureLists, parseRawX509 } from './efi-parser'
import { getWebFallbackSecureBootVars } from './web-fallbacks'

function decodeB64ToBuffer(b64: string): ArrayBuffer {
  const bin = atob(b64)
  const arr = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) {
    arr[i] = bin.charCodeAt(i)
  }
  return arr.buffer
}

describe('efi-parser', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('parses X.509 and SHA-256 EFI Signature Lists from Secure Boot variables', () => {
    const vars = getWebFallbackSecureBootVars()

    const dbLists = parseEfiSignatureLists(decodeB64ToBuffer(vars.db))
    expect(dbLists.length).toBeGreaterThan(0)
    expect(dbLists[0].signatureTypeName).toBe('EFI_CERT_X509_GUID')
    expect(dbLists[0].signatures[0].certificate?.subject).toContain('UEFI')

    const dbxLists = parseEfiSignatureLists(decodeB64ToBuffer(vars.dbx))
    expect(dbxLists[0].signatureTypeName).toBe('EFI_CERT_SHA256_GUID')
    expect(dbxLists[0].signatures.length).toBeGreaterThan(0)
    expect(dbxLists[0].signatures[0].hashData).toMatch(/^[0-9a-f]{64}$/)

    // parseRawX509 parses raw DER certificate bytes cleanly
    const rawCertBytes = dbLists[0].signatures[0].rawData
    const rawBuf = rawCertBytes.buffer.slice(
      rawCertBytes.byteOffset,
      rawCertBytes.byteOffset + rawCertBytes.byteLength,
    ) as ArrayBuffer
    expect(parseRawX509(rawBuf)?.subject).toContain('UEFI')
    expect(parseRawX509(new Uint8Array([0x01, 0x02]).buffer)).toBeNull()
  })

  it('handles unknown GUIDs, non-zero signatureHeaderSize, and malformed/truncated headers safely', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

    // Valid custom list with unknown GUID and 4-byte header + 1 20-byte signature entry (16 owner + 4 data)
    const customBuf = new ArrayBuffer(28 + 4 + 20)
    const view = new DataView(customBuf)
    view.setUint32(16, 52, true) // signatureListSize
    view.setUint32(20, 4, true) // signatureHeaderSize
    view.setUint32(24, 20, true) // signatureSize
    new Uint8Array(customBuf, 48, 4).set([0xde, 0xad, 0xbe, 0xef])

    const customLists = parseEfiSignatureLists(customBuf)
    expect(customLists).toHaveLength(1)
    expect(customLists[0].signatureTypeName).toBe('UNKNOWN_GUID')
    expect(customLists[0].signatures[0].hashData).toBe('deadbeef')

    // signatureListSize < 28
    const badBuf = new ArrayBuffer(32)
    const badView = new DataView(badBuf)
    badView.setUint32(16, 16, true)
    badView.setUint32(24, 16, true)
    expect(parseEfiSignatureLists(badBuf)).toEqual([])

    // signatureSize < 16
    badView.setUint32(16, 32, true)
    badView.setUint32(20, 0, true)
    badView.setUint32(24, 8, true)
    expect(parseEfiSignatureLists(badBuf)).toEqual([])

    // 28 + signatureHeaderSize > signatureListSize
    badView.setUint32(16, 32, true)
    badView.setUint32(20, 100, true)
    badView.setUint32(24, 16, true)
    expect(parseEfiSignatureLists(badBuf)).toEqual([])

    // signatureListSize extends beyond buffer length
    badView.setUint32(16, 999, true)
    badView.setUint32(20, 0, true)
    badView.setUint32(24, 16, true)
    expect(parseEfiSignatureLists(badBuf)).toEqual([])
    expect(warnSpy).toHaveBeenCalledTimes(4)
  })
})
