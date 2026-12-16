import { describe, expect, it } from 'vitest'

import {
  buildExpiryBatchPsScript,
  buildLocationBatchPsBody,
  isValidCertLocation,
  isValidCertStore,
  VALID_CERT_LOCATIONS,
  VALID_CERT_STORES,
} from './cert-store-scripts.ts'

describe('cert-store-scripts', () => {
  it('validates allowed store names and locations strictly', () => {
    for (const store of VALID_CERT_STORES) {
      expect(isValidCertStore(store)).toBe(true)
    }
    for (const loc of VALID_CERT_LOCATIONS) {
      expect(isValidCertLocation(loc)).toBe(true)
    }

    expect(isValidCertStore('Root; whoami')).toBe(false)
    expect(isValidCertStore('')).toBe(false)
    expect(isValidCertLocation('LocalMachine; calc')).toBe(false)
    expect(isValidCertLocation('')).toBe(false)
  })

  it('builds the location batch script deriving stores from VALID_CERT_STORES', () => {
    const ps = buildLocationBatchPsBody('LocalMachine')
    expect(ps).toContain('Cert:\\\\LocalMachine\\\\$st')
    for (const store of VALID_CERT_STORES) {
      expect(ps).toContain(`'${store}'`)
    }
    expect(ps).toContain('JavaScriptSerializer')
    expect(ps).toContain('MaxJsonLength = 67108864')
  })

  it('builds the expiry batch script scanning both locations', () => {
    const ps = buildExpiryBatchPsScript()
    expect(ps).toContain("foreach ($loc in @('CurrentUser', 'LocalMachine'))")
    expect(ps).toContain("foreach ($st in @('My', 'Root', 'CA'))")
    expect(ps).toContain('MaxJsonLength = 67108864')
  })
})
