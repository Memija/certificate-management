import forge from 'node-forge'
import { describe, expect, it } from 'vitest'

import {
  ASN1_CLASS_CONTEXT_SPECIFIC,
  type Asn1Node,
  formatAuthorityInfoAccess,
  formatAuthorityKeyIdentifier,
  formatCertificatePolicies,
  formatCrlDistributionPoints,
  formatExtKeyUsage,
  formatFallbackExtension,
  formatSubjectKeyIdentifier,
  formatTimestampList,
} from './tls-extension-asn1.ts'

function wrapExtensionNode(oid: string, innerDerBytes: string, critical?: boolean): Asn1Node {
  const children: Asn1Node[] = [
    forge.asn1.create(
      forge.asn1.Class.UNIVERSAL,
      forge.asn1.Type.OID,
      false,
      forge.asn1.oidToDer(oid).getBytes(),
    ),
  ]
  if (critical !== undefined) {
    children.push(
      forge.asn1.create(
        forge.asn1.Class.UNIVERSAL,
        forge.asn1.Type.BOOLEAN,
        false,
        critical ? '\xff' : '\x00',
      ),
    )
  }
  children.push(
    forge.asn1.create(
      forge.asn1.Class.UNIVERSAL,
      forge.asn1.Type.OCTETSTRING,
      false,
      innerDerBytes,
    ),
  )
  return forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, children)
}

describe('tls-extension-asn1', () => {
  it('formats EKU flags plus custom OIDs without duplicates', () => {
    const ekuDer = forge.asn1
      .toDer(
        forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
          forge.asn1.create(
            forge.asn1.Class.UNIVERSAL,
            forge.asn1.Type.OID,
            false,
            forge.asn1.oidToDer('1.3.6.1.5.5.7.3.1').getBytes(),
          ),
          forge.asn1.create(
            forge.asn1.Class.UNIVERSAL,
            forge.asn1.Type.OID,
            false,
            forge.asn1.oidToDer('1.2.840.113549.1.9.1').getBytes(),
          ),
        ]),
      )
      .getBytes()
    const node = wrapExtensionNode('2.5.29.37', ekuDer)

    const formatted = formatExtKeyUsage({ serverAuth: true }, node)
    expect(formatted).toBe('Server Authentication (1.3.6.1.5.5.7.3.1), 1.2.840.113549.1.9.1')
  })

  it('formats SKI and AKI KeyID hex strings cleanly', () => {
    const skiInner = forge.asn1
      .toDer(
        forge.asn1.create(
          forge.asn1.Class.UNIVERSAL,
          forge.asn1.Type.OCTETSTRING,
          false,
          '\xaa\xbb\xcc',
        ),
      )
      .getBytes()
    expect(formatSubjectKeyIdentifier({}, wrapExtensionNode('2.5.29.14', skiInner))).toBe(
      'AA:BB:CC',
    )

    const akiInner = forge.asn1
      .toDer(
        forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
          forge.asn1.create(ASN1_CLASS_CONTEXT_SPECIFIC, 0, false, '\xde\xad\xbe\xef'),
        ]),
      )
      .getBytes()
    expect(formatAuthorityKeyIdentifier({}, wrapExtensionNode('2.5.29.35', akiInner))).toBe(
      'KeyID: DE:AD:BE:EF',
    )
  })

  it('formats AIA OCSP and CA Issuers access descriptions', () => {
    const aiaInner = forge.asn1
      .toDer(
        forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
          forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
            forge.asn1.create(
              forge.asn1.Class.UNIVERSAL,
              forge.asn1.Type.OID,
              false,
              forge.asn1.oidToDer('1.3.6.1.5.5.7.48.1').getBytes(),
            ),
            forge.asn1.create(ASN1_CLASS_CONTEXT_SPECIFIC, 6, false, 'http://ocsp.test/'),
          ]),
          forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
            forge.asn1.create(
              forge.asn1.Class.UNIVERSAL,
              forge.asn1.Type.OID,
              false,
              forge.asn1.oidToDer('1.3.6.1.5.5.7.48.2').getBytes(),
            ),
            forge.asn1.create(ASN1_CLASS_CONTEXT_SPECIFIC, 6, false, 'http://ca.test/root.crt'),
          ]),
        ]),
      )
      .getBytes()
    const out = formatAuthorityInfoAccess({}, wrapExtensionNode('1.3.6.1.5.5.7.1.1', aiaInner))
    expect(out).toBe('OCSP - URI:http://ocsp.test/\nCA Issuers - URI:http://ca.test/root.crt')
  })

  it('extracts CRL Distribution Point URIs and enforces max recursion depth', () => {
    const cdpInner = forge.asn1
      .toDer(
        forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
          forge.asn1.create(ASN1_CLASS_CONTEXT_SPECIFIC, 6, false, 'http://crl.test/a.crl'),
          forge.asn1.create(ASN1_CLASS_CONTEXT_SPECIFIC, 6, false, 'ldap://ldap.test/crl'),
        ]),
      )
      .getBytes()
    expect(formatCrlDistributionPoints({}, wrapExtensionNode('2.5.29.31', cdpInner))).toBe(
      'URI:http://crl.test/a.crl\nURI:ldap://ldap.test/crl',
    )

    // Deeply nested ASN.1 beyond depth 16 terminates safely without throwing
    let deepNode: Asn1Node = forge.asn1.create(
      ASN1_CLASS_CONTEXT_SPECIFIC,
      6,
      false,
      'http://too-deep.test/a.crl',
    )
    for (let i = 0; i < 20; i++) {
      deepNode = forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
        deepNode,
      ])
    }
    const deepDer = forge.asn1.toDer(deepNode).getBytes()
    expect(
      formatCrlDistributionPoints({ value: 'fallback' }, wrapExtensionNode('2.5.29.31', deepDer)),
    ).toBe('fallback')
  })

  it('formats certificate policies, SCT timestamp lists, and printable vs binary fallbacks', () => {
    const polInner = forge.asn1
      .toDer(
        forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
          forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
            forge.asn1.create(
              forge.asn1.Class.UNIVERSAL,
              forge.asn1.Type.OID,
              false,
              forge.asn1.oidToDer('2.23.140.1.2.2').getBytes(),
            ),
            forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
              forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
                forge.asn1.create(
                  forge.asn1.Class.UNIVERSAL,
                  forge.asn1.Type.OID,
                  false,
                  forge.asn1.oidToDer('1.3.6.1.5.5.7.2.1').getBytes(),
                ),
                forge.asn1.create(
                  forge.asn1.Class.UNIVERSAL,
                  forge.asn1.Type.IA5STRING,
                  false,
                  'https://cps.test',
                ),
              ]),
            ]),
          ]),
        ]),
      )
      .getBytes()
    expect(formatCertificatePolicies({}, wrapExtensionNode('2.5.29.32', polInner))).toBe(
      '[1]Certificate Policy: Policy Identifier=2.23.140.1.2.2\n[1,1]Policy Qualifier Info: CPS: https://cps.test',
    )

    const sctInner = forge.asn1
      .toDer(
        forge.asn1.create(
          forge.asn1.Class.UNIVERSAL,
          forge.asn1.Type.OCTETSTRING,
          false,
          '12345678',
        ),
      )
      .getBytes()
    expect(formatTimestampList(wrapExtensionNode('1.3.6.1.4.1.11129.2.4.2', sctInner))).toBe(
      'Embedded Signed Certificate Timestamps (8 bytes)',
    )

    expect(
      formatFallbackExtension({ value: 'Plain ASCII' }, wrapExtensionNode('1.2.3', 'Plain ASCII')),
    ).toBe('Plain ASCII')
    expect(
      formatFallbackExtension(
        { value: '\x00\x01\x02' },
        wrapExtensionNode('1.2.3', '\x00\x01\x02'),
      ),
    ).toBe('00 01 02')
  })
})
