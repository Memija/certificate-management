import { describe, expect, it } from 'vitest'

import { parseEfiSignatureLists } from '../efi-parser'
import { getWebFallbackSecureBootVars } from './secure-boot-fallback'

function decodeBase64(b64: string): ArrayBuffer {
  const bin = atob(b64)
  const arr = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) {
    arr[i] = bin.charCodeAt(i)
  }
  return arr.buffer
}

describe('web-fallbacks/secure-boot-fallback', () => {
  it('synthesizes parseable EFI Signature Lists for db, KEK, PK, and dbx', () => {
    const vars = getWebFallbackSecureBootVars()
    expect(vars.db).toBeTruthy()
    expect(vars.KEK).toBeTruthy()
    expect(vars.PK).toBeTruthy()
    expect(vars.dbx).toBeTruthy()

    const dbLists = parseEfiSignatureLists(decodeBase64(vars.db))
    expect(dbLists).toHaveLength(4)
    expect(dbLists[0].signatures[0].certificate?.subject).toContain('Windows UEFI CA 2023')

    const kekLists = parseEfiSignatureLists(decodeBase64(vars.KEK))
    expect(kekLists).toHaveLength(2)

    const pkLists = parseEfiSignatureLists(decodeBase64(vars.PK))
    expect(pkLists).toHaveLength(1)
    expect(pkLists[0].signatures[0].certificate?.isRoot).toBe(true)

    const dbxLists = parseEfiSignatureLists(decodeBase64(vars.dbx))
    expect(dbxLists).toHaveLength(1)
    expect(dbxLists[0].signatureTypeName).toBe('EFI_CERT_SHA256_GUID')
    expect(dbxLists[0].signatures).toHaveLength(6)
  })

  it('returns defensive copies so external mutation does not corrupt the cache', () => {
    const copy = getWebFallbackSecureBootVars()
    copy.db = 'mutated'
    expect(getWebFallbackSecureBootVars().db).not.toBe('mutated')
  })
})
