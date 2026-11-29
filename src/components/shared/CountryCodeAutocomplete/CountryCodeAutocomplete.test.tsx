import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { searchCountryOptions } from './country-code-search'
import { CountryCodeAutocomplete } from './CountryCodeAutocomplete'

function ControlledAutocomplete({ initialValue = '' }: { initialValue?: string }) {
  const [val, setVal] = useState(initialValue)
  return (
    <div>
      <label htmlFor="test-country">Country Code</label>
      <CountryCodeAutocomplete id="test-country" value={val} placeholder="US" onChange={setVal} />
    </div>
  )
}

describe('CountryCodeAutocomplete', () => {
  it('ranks exact codes, code prefixes, and diacritic-insensitive country names cleanly', () => {
    const deMatches = searchCountryOptions('de', 'en')
    expect(deMatches[0]?.code).toBe('DE')

    const switzMatches = searchCountryOptions('switz', 'en')
    expect(switzMatches[0]?.code).toBe('CH')

    const turkiyeMatches = searchCountryOptions('turk', 'en')
    expect(turkiyeMatches.some((opt) => opt.code === 'TR')).toBe(true)

    const germanLocalized = searchCountryOptions('deutsch', 'de')
    expect(germanLocalized[0]?.code).toBe('DE')

    // Serbian Cyrillic locale filtered using Latin (ASCII & diacritics) and Cyrillic
    const srNemackaLatin = searchCountryOptions('nemack', 'sr-Cyrl')
    expect(srNemackaLatin[0]?.code).toBe('DE')

    const srSvajcLatin = searchCountryOptions('svajc', 'sr-Cyrl')
    expect(srSvajcLatin[0]?.code).toBe('CH')

    const srSvajcDiacritic = searchCountryOptions('švajc', 'sr-Cyrl')
    expect(srSvajcDiacritic[0]?.code).toBe('CH')

    const srSrbijaLatin = searchCountryOptions('srbija', 'sr-Cyrl')
    expect(srSrbijaLatin[0]?.code).toBe('RS')

    const srBosnaMultiWord = searchCountryOptions('bosna herc', 'sr-Cyrl')
    expect(srBosnaMultiWord[0]?.code).toBe('BA')

    const srSrbijaCyrillic = searchCountryOptions('Србиј', 'sr-Cyrl')
    expect(srSrbijaCyrillic[0]?.code).toBe('RS')
  })

  it('filters by country name on focus/input and selects ISO code via click or keyboard', () => {
    const { container } = render(<ControlledAutocomplete />)
    const input = screen.getByRole('combobox', { name: 'Country Code' })

    expect(input).toHaveAttribute('aria-expanded', 'false')

    fireEvent.focus(input)
    expect(input).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('listbox', { name: 'Country code suggestions' })).toBeInTheDocument()

    // Search by full/partial country name and select with Enter
    fireEvent.change(input, { target: { value: 'Switz' } })
    const chOption = screen.getByRole('option', { name: /CH.*Switzerland/i })
    expect(chOption).toBeInTheDocument()

    fireEvent.keyDown(input, { key: 'Enter' })
    expect(input).toHaveValue('CH')
    expect(input).toHaveAttribute('aria-expanded', 'false')

    // Re-open with ArrowDown, navigate with ArrowDown/ArrowUp, and close with Escape
    fireEvent.change(input, { target: { value: '' } })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(input).toHaveAttribute('aria-expanded', 'true')
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'ArrowUp' })
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(input).toHaveAttribute('aria-expanded', 'false')

    // Click selection by mouseDown
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'bosn' } })
    const baOption = screen.getByRole('option', { name: /BA.*Bosnia/i })
    fireEvent.mouseDown(baOption)
    expect(input).toHaveValue('BA')
    expect(input).toHaveAttribute('aria-expanded', 'false')

    expect(container.querySelector('[style]')).toBeNull()
  })
})
