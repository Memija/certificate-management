import forge from 'node-forge'
import { describe, expect, it } from 'vitest'

import {
  isValidEmail,
  isValidIpv4,
  isValidIpv6,
  validatePrivateKeyPem,
  validateSanItem,
} from './ip-san-validation'

describe('ip-san-validation', () => {
  it('validates IPv4, IPv6 (including IPv4-embedded), and email formats strictly', () => {
    expect(isValidIpv4('10.0.0.1')).toBe(true)
    expect(isValidIpv4('255.255.255.255')).toBe(true)
    expect(isValidIpv4('256.0.0.1')).toBe(false)
    expect(isValidIpv4('10.0.0.01')).toBe(false)
    expect(isValidIpv4('10.0.0')).toBe(false)
    expect(isValidIpv4('10.0.0.abc')).toBe(false)

    expect(isValidIpv6('::1')).toBe(true)
    expect(isValidIpv6('::')).toBe(true)
    expect(isValidIpv6('fe80::1')).toBe(true)
    expect(isValidIpv6('2001:0db8:85a3:0000:0000:8a2e:0370:7334')).toBe(true)
    expect(isValidIpv6('::ffff:192.0.2.128')).toBe(true)
    expect(isValidIpv6('2001:db8:3:4::192.0.2.33')).toBe(true)
    expect(isValidIpv6('::ffff:999.0.2.128')).toBe(false)
    expect(isValidIpv6('2001::db8::1')).toBe(false)
    expect(isValidIpv6('1:2:3:4:5:6:7:8:9')).toBe(false)
    expect(isValidIpv6('gggg::1')).toBe(false)
    expect(isValidIpv6('no-colons')).toBe(false)

    expect(isValidEmail('ops@example.com')).toBe(true)
    expect(isValidEmail('first.last+tag@sub.example.org')).toBe(true)
    expect(isValidEmail('')).toBe(false)
    expect(isValidEmail('no-at-sign.com')).toBe(false)
    expect(isValidEmail('a@b@c.com')).toBe(false)
    expect(isValidEmail('a..b@example.com')).toBe(false)
    expect(isValidEmail('.lead@example.com')).toBe(false)
    expect(isValidEmail('trail.@example.com')).toBe(false)
    expect(isValidEmail('user@localhost')).toBe(false)
    expect(isValidEmail('user@bad..domain.com')).toBe(false)
  })

  it('validates DNS, wildcard, IPv4/IPv6, email, HTTP(S) URI, and URN SAN entries', () => {
    expect(validateSanItem('').valid).toBe(true)
    expect(validateSanItem('api.example.com').valid).toBe(true)
    expect(validateSanItem('*.example.com').valid).toBe(true)
    expect(validateSanItem('192.168.1.50').valid).toBe(true)
    expect(validateSanItem('2001:db8::1').valid).toBe(true)
    expect(validateSanItem('admin@example.com').valid).toBe(true)
    expect(validateSanItem('https://example.com/oauth').valid).toBe(true)
    expect(validateSanItem('HTTPS://EXAMPLE.COM/v1').valid).toBe(true)
    expect(validateSanItem('urn:uuid:12345678-1234-1234-1234-1234567890ab').valid).toBe(true)

    // Invalid IPv4/IPv6/URI/Email/DNS edge cases
    expect(validateSanItem('999.168.1.50').valid).toBe(false)
    expect(validateSanItem('192.168.1.1000').valid).toBe(false)
    expect(validateSanItem('2001::db8::1').valid).toBe(false)
    expect(validateSanItem('urn:').valid).toBe(false)
    expect(validateSanItem('https://example.com/has space').valid).toBe(false)
    expect(validateSanItem('http://').valid).toBe(false)
    expect(validateSanItem('bad..email@example.com').valid).toBe(false)
    expect(validateSanItem('has space.example.com').valid).toBe(false)
    expect(
      validateSanItem(`${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(63)}.com`)
        .valid,
    ).toBe(false)
    expect(validateSanItem('sub.*.example.com').valid).toBe(false)
    expect(validateSanItem('*.*.example.com').valid).toBe(false)
    expect(validateSanItem('*.com').valid).toBe(false)
    expect(validateSanItem('example..com').valid).toBe(false)
    expect(validateSanItem(`${'a'.repeat(64)}.example.com`).valid).toBe(false)
    expect(validateSanItem('-bad.example.com').valid).toBe(false)
    expect(validateSanItem('service.1234').valid).toBe(false)
  })

  it('validates RSA private key PEM presence, format, and minimum 2048-bit strength', () => {
    expect(validatePrivateKeyPem('').valid).toBe(false)
    expect(validatePrivateKeyPem('not-a-pem-key').valid).toBe(false)

    const k1024 = forge.pki.rsa.generateKeyPair(1024)
    const res1024 = validatePrivateKeyPem(forge.pki.privateKeyToPem(k1024.privateKey))
    expect(res1024.valid).toBe(false)
    expect(res1024.bitLength).toBe(1024)

    const k2048 = forge.pki.rsa.generateKeyPair(2048)
    const res2048 = validatePrivateKeyPem(forge.pki.privateKeyToPem(k2048.privateKey))
    expect(res2048.valid).toBe(true)
    expect(res2048.bitLength).toBe(2048)
  })
})
