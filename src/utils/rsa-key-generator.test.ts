import forge from 'node-forge'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { generateRsaKeyPairAsync } from './rsa-key-generator'

describe('rsa-key-generator', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('generates RSA key pairs via WebCrypto when available', async () => {
    const kp = await generateRsaKeyPairAsync(2048)
    expect(kp.privateKey.n.bitLength()).toBe(2048)
    expect(kp.publicKey.n.bitLength()).toBe(2048)
  })

  it('falls back to node-forge async generation when WebCrypto throws and propagates forge errors', async () => {
    vi.spyOn(globalThis.crypto.subtle, 'generateKey').mockRejectedValueOnce(
      new Error('subtle unavailable'),
    )
    const fallbackKp = await generateRsaKeyPairAsync(1024)
    expect(fallbackKp.privateKey.n.bitLength()).toBe(1024)

    vi.spyOn(globalThis.crypto.subtle, 'generateKey').mockRejectedValueOnce(
      new Error('subtle unavailable'),
    )
    vi.spyOn(forge.pki.rsa, 'generateKeyPair').mockImplementationOnce(((
      _opts: unknown,
      cb: (err: Error | null, keypair?: forge.pki.rsa.KeyPair) => void,
    ) => {
      cb(new Error('worker failure'))
    }) as typeof forge.pki.rsa.generateKeyPair)

    await expect(generateRsaKeyPairAsync(1024)).rejects.toThrow('worker failure')
  })
})
