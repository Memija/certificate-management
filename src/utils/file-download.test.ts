import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  base64ToUint8Array,
  binaryStringToBytes,
  downloadTextFile,
  pemToDerBytes,
  sanitizeFilename,
  triggerBlobDownload,
} from './file-download'

describe('file-download utilities', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('sanitizes unsafe filename characters, strips leading/trailing dots, and falls back cleanly', () => {
    expect(sanitizeFilename('  *.example.com / prod  ')).toBe('example.com_prod')
    expect(sanitizeFilename('my-cert_01.pem')).toBe('my-cert_01.pem')
    expect(sanitizeFilename('..')).toBe('certificate')
    expect(sanitizeFilename('...')).toBe('certificate')
    expect(sanitizeFilename('***///   ', 'fallback-cert')).toBe('fallback-cert')
    expect(sanitizeFilename('')).toBe('certificate')
  })

  it('converts binary strings, base64 payloads, and PEM blocks to Uint8Array bytes', () => {
    expect(Array.from(binaryStringToBytes('\x00\x41\xff'))).toEqual([0x00, 0x41, 0xff])
    expect(Array.from(base64ToUint8Array(' SGVs\nbG8= '))).toEqual([72, 101, 108, 108, 111])
    expect(() => base64ToUint8Array('   \n  ')).toThrow('Empty Base64 payload')

    const pem = '-----BEGIN CERTIFICATE-----\nSGVsbG8=\n-----END CERTIFICATE-----'
    expect(Array.from(pemToDerBytes(pem))).toEqual([72, 101, 108, 108, 111])
    expect(() => pemToDerBytes('-----BEGIN CERTIFICATE-----\n-----END CERTIFICATE-----')).toThrow(
      'Empty PEM payload',
    )
  })

  it('triggers blob downloads and always revokes the object URL even if anchor click fails', () => {
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-file')
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    downloadTextFile('hello', 'sample.pem')

    expect(createUrlSpy).toHaveBeenCalledTimes(1)
    expect(clickSpy).toHaveBeenCalledTimes(1)
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:mock-file')

    clickSpy.mockImplementationOnce(() => {
      throw new Error('click blocked')
    })
    expect(() => triggerBlobDownload(new Blob(['x']), 'fail.der')).toThrow('click blocked')
    expect(revokeUrlSpy).toHaveBeenCalledTimes(2)
  })
})
