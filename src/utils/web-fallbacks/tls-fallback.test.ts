import { describe, expect, it } from 'vitest'

import { scanTlsClientSide } from './tls-fallback'

describe('web-fallbacks/tls-fallback', () => {
  it('synthesizes trusted 3-tier RSA and ECDSA TLS chains', () => {
    const rsaScan = scanTlsClientSide('github.com', 443)
    expect(rsaScan.authorized).toBe(true)
    expect(rsaScan.authorizationError).toBeNull()
    expect(rsaScan.chain).toHaveLength(3)
    expect(rsaScan.chain[0].keyType).toBe('rsa')
    expect(rsaScan.chain[0].subjectAltNames).toEqual(['DNS:github.com', 'DNS:*.github.com'])

    const ecScan = scanTlsClientSide('cloudflare.com', 443)
    expect(ecScan.authorized).toBe(true)
    expect(ecScan.chain[0].keyType).toBe('ec')
    expect(ecScan.cipher.name).toBe('TLS_AES_128_GCM_SHA256')
  })

  it('simulates expired, self-signed, untrusted-root, wrong-host, and IP-literal endpoints', () => {
    const expired = scanTlsClientSide('expired.badssl.com', 443)
    expect(expired.authorized).toBe(false)
    expect(expired.authorizationError).toBe('CERT_HAS_EXPIRED')

    const selfSigned = scanTlsClientSide('self-signed.badssl.com', 443)
    expect(selfSigned.authorized).toBe(false)
    expect(selfSigned.authorizationError).toBe('DEPTH_ZERO_SELF_SIGNED_CERT')
    expect(selfSigned.chain).toHaveLength(1)

    const untrusted = scanTlsClientSide('untrusted-root.badssl.com', 443)
    expect(untrusted.authorized).toBe(false)
    expect(untrusted.authorizationError).toBe('SELF_SIGNED_CERT_IN_CHAIN')

    const wrongHost = scanTlsClientSide('wrong.host.badssl.com', 443)
    expect(wrongHost.authorized).toBe(false)
    expect(wrongHost.authorizationError).toBe('ERR_TLS_CERT_ALTNAME_INVALID')
    expect(wrongHost.chain[0].subjectCN).toBe('other-domain.badssl.com')

    // IP literals emit IP SANs without bogus wildcard IPs
    const ipv4 = scanTlsClientSide('1.1.1.1', 443)
    expect(ipv4.chain[0].subjectAltNames).toEqual(['IP:1.1.1.1'])

    const ipv6 = scanTlsClientSide('::1', 8443)
    expect(ipv6.chain[0].subjectAltNames).toEqual(['IP:::1'])
    expect(ipv6.port).toBe(8443)
  })
})
