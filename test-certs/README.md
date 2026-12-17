# Synthetic PKI Test Fixtures (`test-certs/`)

Synthetic, non-production certificates, CSRs, CRLs, key pairs, PKCS#7 chains, PKCS#12/PFX bundles, and Java KeyStores used by automated Vitest suites and manual browser testing.

> **Security Note:** All keys and certificates in this folder are **100% synthetic test fixtures**—never real production credentials.

---

## Fixture Categories

| Category                  | Files                                                                                                                | Notes                                                                                                                                 |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **X.509 Certificates**    | `test.pem`, `test.crt`, `test-pem.cer` (PEM); `test.der`, `test-der.cer` (DER)                                       | Extension-alias pairs (`CN=Antigravity Test Cert`, valid through Aug 2027) for testing `.pem` / `.crt` / `.cer` / `.der` file uploads |
| **CRLs**                  | `test.crl` (DER); `test-crl.pem`, `test-pem.crl` (PEM)                                                               | X.509 CRL fixtures for the CRL Inspector                                                                                              |
| **PKCS#7 Chains**         | `test.p7b`, `test.p7c` (1-cert PEM); `sample-chain.p7b` (3-cert PEM); `sample-chain-der.p7b` (3-cert DER)            | Single-cert and 3-cert chain bundles for Trust Store & Chain Validator                                                                |
| **PKCS#12 / PFX**         | `test.p12`, `test.pfx` (password: `test`, 1 cert + 1 key); `test-windows.pfx`                                        | Encrypted PKCS#12 archives for Trust Store & Format Converter                                                                         |
| **Java KeyStores**        | `test.jks`, `test.keystore` (`trustedCert` alias `my-test-alias`); `test_keystore.jks` (`privateKey` alias `jks-js`) | JKS v2 (`0xfeedfeed`) binary keystores                                                                                                |
| **CSRs (14 files)**       | `test*.csr`, `test-csr.der`, `test-new-header.req`                                                                   | Full matrix documented in [README_CSR.md](./README_CSR.md)                                                                            |
| **Key Matcher (9 files)** | `matcher-*.pem`, `matcher-samples.json`                                                                              | RSA-2048/4096 & PKCS#1/PKCS#8 test pairs documented in [README_KEY_MATCHER.md](./README_KEY_MATCHER.md)                               |

---

## Verification & Regeneration

Run the automated test suites that consume fixtures from this folder:

```bash
npx vitest run src/utils/csr-parser.test.ts src/utils/key-matcher.test.ts src/utils/parsers-and-formatters.test.ts
```

Regenerate synthetic CSR or Key Matcher fixtures:

```bash
node scripts/generate-csr-test-files.mjs
node scripts/generate-matcher-test-files.mjs
```
