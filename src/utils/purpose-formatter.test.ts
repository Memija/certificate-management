import { describe, expect, it } from 'vitest'

import {
  formatExtensionValue,
  formatKeyUsageValue,
  formatPurposesList,
  splitPurposes,
  translateExtensionName,
  translatePurpose,
} from './purpose-formatter'

const passthroughT = (key: string, defaultOrOpts?: string | Record<string, unknown>): string => {
  if (typeof defaultOrOpts === 'string') {
    return defaultOrOpts
  }
  if (defaultOrOpts && typeof defaultOrOpts.defaultValue === 'string') {
    return defaultOrOpts.defaultValue
  }
  return key
}

describe('purpose-formatter', () => {
  it('translates extension names via name keys, OID lookup, and raw fallback', () => {
    const mockT = (key: string, fallback?: string | Record<string, unknown>): string => {
      const dict: Record<string, string> = {
        'app.winCertStore.extensions.keyUsage': 'Key Usage (Translated)',
        'app.winCertStore.extensions.2_5_29_35': 'Authority Key Identifier (OID)',
      }
      if (dict[key]) {
        return dict[key]
      }
      return typeof fallback === 'string' ? fallback : ''
    }

    expect(translateExtensionName('keyUsage', mockT)).toBe('Key Usage (Translated)')
    expect(translateExtensionName('UnknownExt', mockT, '2.5.29.35')).toBe(
      'Authority Key Identifier (OID)',
    )
    expect(translateExtensionName('CustomName', mockT, '1.2.3.4')).toBe('CustomName')
  })

  it('splits, deduplicates, translates, and formats certificate purposes and Key Usage bitmasks', () => {
    expect(splitPurposes([])).toEqual(['General Purpose'])
    expect(
      splitPurposes(['', 'Digital Signature, Key Encipherment (a0)', 'digital signature']),
    ).toEqual(['Digital Signature', 'Key Encipherment'])

    expect(translatePurpose('', passthroughT)).toBe('')
    expect(translatePurpose('Server Authentication (1.3.6.1.5.5.7.3.1)', passthroughT)).toContain(
      'Server Authentication',
    )

    expect(formatKeyUsageValue('', passthroughT)).toBe('')
    expect(formatKeyUsageValue('Digital Signature, CRL Signing (86)', passthroughT)).toBe(
      'Digital Signature, CRL Signing (86)',
    )
    // Raw hex bitmask without comma/alias is passed through unchanged
    expect(formatKeyUsageValue('03 02 01 86', passthroughT)).toBe('03 02 01 86')

    expect(
      formatPurposesList(['Server Authentication', 'Client Authentication'], passthroughT),
    ).toBe('Server Authentication, Client Authentication')
  })

  it('formats Key Usage, EKU, Basic Constraints, SCTs, Unicode strings, and binary control bytes', () => {
    expect(formatExtensionValue('keyUsage', '2.5.29.15', '', passthroughT)).toBe('')
    expect(
      formatExtensionValue(
        'keyUsage',
        '2.5.29.15',
        'Digital Signature, Key Encipherment',
        passthroughT,
      ),
    ).toBe('Digital Signature, Key Encipherment')

    expect(
      formatExtensionValue(
        'extKeyUsage',
        '2.5.29.37',
        'Server Authentication (1.3.6.1.5.5.7.3.1), Client Authentication',
        passthroughT,
      ),
    ).toBe('Server Authentication (1.3.6.1.5.5.7.3.1), Client Authentication')

    expect(
      formatExtensionValue(
        'basicConstraints',
        '2.5.29.19',
        'Is CA: Yes, Path Length Constraint: 0',
        passthroughT,
      ),
    ).toBe('Is CA: Yes, Path Length Constraint: 0')
    expect(formatExtensionValue('basicConstraints', '2.5.29.19', 'Is CA: No', passthroughT)).toBe(
      'Is CA: No',
    )
    expect(
      formatExtensionValue('basicConstraints', '2.5.29.19', '30 03 01 01 ff', passthroughT),
    ).toBe('Is CA: Yes (30 03 01 01 ff)')
    expect(formatExtensionValue('basicConstraints', '2.5.29.19', '30 00', passthroughT)).toBe(
      'Is CA: No (30 00)',
    )

    expect(
      formatExtensionValue(
        'timestampList',
        '1.3.6.1.4.1.11129.2.4.2',
        'Embedded Signed Certificate Timestamps (241 bytes)',
        passthroughT,
      ),
    ).toBe('Embedded Signed Certificate Timestamps (241 bytes)')

    // International Unicode text is preserved rather than turned into hex
    expect(
      formatExtensionValue('customExt', '1.2.3.4', 'München · Łódź · Сертификат', passthroughT),
    ).toBe('München · Łódź · Сертификат')

    // True C0/C1 binary control bytes become uppercase hex pairs
    expect(formatExtensionValue('customExt', '1.2.3.4', '\x04\x02\x7f', passthroughT)).toBe(
      '04 02 7F',
    )
  })
})
