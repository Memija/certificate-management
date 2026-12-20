import { describe, expect, it } from 'vitest'

import {
  cyrillicToLatin,
  latinToCyrillic,
  matchesPreparedSearch,
  matchesSearch,
  normalizeForSearch,
  prepareSearchQuery,
  stripDiacritics,
} from './text-search'

describe('text-search', () => {
  it('transliterates bidirectionally between Cyrillic and Latin including digraphs and case', () => {
    expect(cyrillicToLatin('')).toBe('')
    expect(cyrillicToLatin('Plain ASCII')).toBe('Plain ASCII')
    expect(cyrillicToLatin('Сертификат Ђорђе Љубљана Његош Џеп')).toBe(
      'Sertifikat Đorđe Ljubljana Njegoš Džep',
    )

    expect(latinToCyrillic('')).toBe('')
    expect(latinToCyrillic('Sertifikat')).toBe('Сертификат')
    expect(latinToCyrillic('Ljubljana Njegoš Džep Djordje')).toBe('Љубљана Његош Џеп Ђорђе')
  })

  it('strips diacritics including Gaj Latin, Polish ł/Ł, and German ß', () => {
    expect(stripDiacritics('')).toBe('')
    expect(stripDiacritics('plain-ascii')).toBe('plain-ascii')
    expect(stripDiacritics('Čćžšđ')).toBe('Cczsdj')
    expect(stripDiacritics('Łódź Straße')).toBe('Lodz Strasse')
    expect(stripDiacritics('DŽEP')).toBe('DZEP')
    expect(normalizeForSearch('  Сертификат  ')).toBe('sertifikat')
    expect(normalizeForSearch('')).toBe('')
  })

  it('prepares cached queries and matches cross-script, inflected, Polish, and German targets', () => {
    const emptyQ = prepareSearchQuery('   ')
    expect(emptyQ.empty).toBe(true)
    expect(matchesPreparedSearch('anything', emptyQ)).toBe(true)
    expect(matchesSearch('anything', '')).toBe(true)

    const q1 = prepareSearchQuery('sertifikat dorde')
    const q2 = prepareSearchQuery('sertifikat dorde')
    expect(q2).toBe(q1)

    expect(matchesSearch('Сертификат Ђорђе', 'sertifikat dorde')).toBe(true)
    expect(matchesSearch('Certyfikat Główny Łódź', 'glowny lodz')).toBe(true)
    expect(matchesSearch('Hauptstraße Zertifikat', 'hauptstrasse')).toBe(true)
    expect(matchesSearch(['CN=DigiCert Global Root G2', null, undefined], 'digicert root')).toBe(
      true,
    )
    // Slavic inflection suffix matching
    expect(matchesSearch('Sertifikat za potpisivanje', 'sertifikatima')).toBe(true)
    // Cyrillic target matched via Latin-to-Cyrillic path
    expect(matchesSearch('Сертификат за потписивање', 'потписивање')).toBe(true)
    expect(matchesSearch('CN=DigiCert Global Root G2', 'nonexistent-xyz')).toBe(false)
    expect(matchesSearch('', 'digicert')).toBe(false)
  })
})
