import { afterEach, describe, expect, it, vi } from 'vitest'

import { createCryptographicChain } from './sample-chain-generator'

describe('sample-chain-generator', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('generates all 6 cryptographic chain presets with accurate structure and flags', () => {
    const web3 = createCryptographicChain('3-tier-web')
    expect(web3).toHaveLength(3)
    expect(web3[0].isRoot).toBe(true)
    expect(web3[1].isIntermediate).toBe(true)
    expect(web3[2].isLeaf).toBe(true)
    expect(web3[2].subject).toContain('*.cloudsecurity.io')

    const enterprise4 = createCryptographicChain('4-tier-enterprise')
    expect(enterprise4).toHaveLength(4)
    expect(enterprise4[3].subject).toContain('identity.secure-enterprise.net')

    const multiLeaf = createCryptographicChain('multi-leaf-branch')
    expect(multiLeaf).toHaveLength(4)
    expect(multiLeaf[2].subject).toContain('app.cybercloud.io')
    expect(multiLeaf[3].subject).toContain('api.cybercloud.io')

    const broken = createCryptographicChain('broken-intermediate')
    expect(broken).toHaveLength(2)

    const expired = createCryptographicChain('expired-chain')
    expect(expired).toHaveLength(3)
    expect(expired[2].isExpired).toBe(true)

    const invalidSig = createCryptographicChain('invalid-signature')
    expect(invalidSig).toHaveLength(3)
    expect(invalidSig[2].subject).toContain('tampered.cloudsecurity.io')
  })

  it('returns defensive clones from cache and refreshes cache across day boundaries', () => {
    const first = createCryptographicChain('3-tier-web')
    first[0].purposes.push('Mutated')
    const second = createCryptographicChain('3-tier-web')
    expect(second[0].purposes).not.toContain('Mutated')
    expect(second[0].fingerprintSha256).toBe(first[0].fingerprintSha256)

    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-21T12:00:00Z'))
    const nextDay = createCryptographicChain('3-tier-web')
    expect(nextDay).toHaveLength(3)
    expect(nextDay[0].fingerprintSha256).not.toBe(first[0].fingerprintSha256)
  })
})
