import { getCountryName, ISO_3166_1_ALPHA_2 } from '@/data/country-codes'
import { matchesPreparedSearch, normalizeForSearch, prepareSearchQuery } from '@/utils/text-search'

export interface CountryCodeOption {
  code: string
  name: string
  englishName: string
  searchName: string
  searchEnglish: string
}

const ALL_CODES = Object.keys(ISO_3166_1_ALPHA_2).sort()
const optionsCache = new Map<string, readonly CountryCodeOption[]>()

export function getLocalizedCountryOptions(locale = 'en'): readonly CountryCodeOption[] {
  const cacheKey = (locale || 'en').toLowerCase()
  const cached = optionsCache.get(cacheKey)
  if (cached) {
    return cached
  }

  const options: CountryCodeOption[] = ALL_CODES.map((code) => {
    const englishName = ISO_3166_1_ALPHA_2[code] ?? code
    const name = getCountryName(code, locale) ?? englishName
    return {
      code,
      name,
      englishName,
      searchName: normalizeForSearch(name),
      searchEnglish: normalizeForSearch(englishName),
    }
  })

  optionsCache.set(cacheKey, options)
  return options
}

export function searchCountryOptions(
  query: string,
  locale = 'en',
  limit = 12,
): CountryCodeOption[] {
  const options = getLocalizedCountryOptions(locale)
  const normalized = normalizeForSearch(query)

  if (!normalized) {
    return options.slice(0, limit)
  }

  const prepared = prepareSearchQuery(query)
  const exactCode: CountryCodeOption[] = []
  const prefixCode: CountryCodeOption[] = []
  const prefixName: CountryCodeOption[] = []
  const containsName: CountryCodeOption[] = []

  for (const option of options) {
    const lowerCode = option.code.toLowerCase()
    if (lowerCode === normalized) {
      exactCode.push(option)
    } else if (lowerCode.startsWith(normalized)) {
      prefixCode.push(option)
    } else if (
      option.searchName.startsWith(normalized) ||
      option.searchEnglish.startsWith(normalized)
    ) {
      prefixName.push(option)
    } else if (
      option.searchName.includes(normalized) ||
      option.searchEnglish.includes(normalized) ||
      matchesPreparedSearch(option.name, prepared) ||
      matchesPreparedSearch(option.englishName, prepared)
    ) {
      containsName.push(option)
    }
  }

  return [...exactCode, ...prefixCode, ...prefixName, ...containsName].slice(0, limit)
}
