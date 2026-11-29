import type React from 'react'
import { memo, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Check } from 'lucide-react'

import { type CountryCodeOption, searchCountryOptions } from './country-code-search'

import styles from './CountryCodeAutocomplete.module.css'

export interface CountryCodeAutocompleteProps {
  id: string
  value: string
  placeholder: string
  className?: string
  onChange: (nextValue: string) => void
}

const MAX_SUGGESTIONS = 12

export const CountryCodeAutocomplete = memo(function CountryCodeAutocomplete({
  id,
  value,
  placeholder,
  className,
  onChange,
}: CountryCodeAutocompleteProps) {
  const { t, i18n } = useTranslation()
  const listboxId = useId()
  const wrapperRef = useRef<HTMLDivElement>(null)

  const [isOpen, setIsOpen] = useState(false)
  const [highlightedIndex, setHighlightedIndex] = useState(0)

  const matches = useMemo(
    () => searchCountryOptions(value, i18n.language, MAX_SUGGESTIONS),
    [value, i18n.language],
  )

  const trimmedUpper = value.trim().toUpperCase()
  const showDropdown = isOpen && matches.length > 0
  const safeHighlightIndex =
    highlightedIndex >= 0 && highlightedIndex < matches.length ? highlightedIndex : 0
  const activeOption = showDropdown ? matches[safeHighlightIndex] : undefined

  const handleSelect = (option: CountryCodeOption): void => {
    onChange(option.code)
    setIsOpen(false)
    setHighlightedIndex(0)
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    const raw = e.target.value
    const nextValue = /^[a-zA-Z]{1,2}$/.test(raw) ? raw.toUpperCase() : raw
    onChange(nextValue)
    setHighlightedIndex(0)
    if (document.activeElement === e.target) {
      setIsOpen(true)
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (!isOpen) {
        setIsOpen(true)
        setHighlightedIndex(0)
      } else if (matches.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % matches.length)
      }
      return
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (!isOpen) {
        setIsOpen(true)
        setHighlightedIndex(Math.max(0, matches.length - 1))
      } else if (matches.length > 0) {
        setHighlightedIndex((prev) => (prev - 1 + matches.length) % matches.length)
      }
      return
    }

    if (e.key === 'Enter' && showDropdown && activeOption) {
      e.preventDefault()
      handleSelect(activeOption)
      return
    }

    if (e.key === 'Escape' && isOpen) {
      e.preventDefault()
      e.nativeEvent.stopPropagation()
      setIsOpen(false)
    }
  }

  const handleBlur = (e: React.FocusEvent<HTMLDivElement>): void => {
    const nextFocus = e.relatedTarget as Node | null
    if (nextFocus && wrapperRef.current?.contains(nextFocus)) {
      return
    }
    setIsOpen(false)
  }

  const inputClasses = className ? `form-input ${className}` : 'form-input'

  return (
    <div ref={wrapperRef} className={styles.wrapper} onBlur={handleBlur}>
      <input
        id={id}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showDropdown}
        aria-controls={showDropdown ? listboxId : undefined}
        aria-activedescendant={activeOption ? `${listboxId}-${activeOption.code}` : undefined}
        autoComplete="off"
        spellCheck={false}
        maxLength={64}
        value={value}
        placeholder={placeholder}
        className={inputClasses}
        onFocus={() => {
          setIsOpen(true)
          setHighlightedIndex(0)
        }}
        onChange={handleInputChange}
        onKeyDown={handleKeyDown}
      />

      {showDropdown && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={t('common.countrySuggestions', 'Country code suggestions')}
          className={styles.dropdown}
        >
          {matches.map((option, idx) => {
            const isHighlighted = idx === safeHighlightIndex
            const isSelected = trimmedUpper === option.code
            return (
              <li
                key={option.code}
                id={`${listboxId}-${option.code}`}
                role="option"
                aria-selected={isSelected}
                className={`${styles.option} ${isHighlighted ? styles.optionHighlighted : ''} ${
                  isSelected ? styles.optionSelected : ''
                }`}
                onMouseEnter={() => setHighlightedIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault()
                  handleSelect(option)
                }}
              >
                <span className={`mono ${styles.codeBadge}`}>{option.code}</span>
                <span className={styles.countryName}>{option.name}</span>
                {isSelected && (
                  <Check size={13} className={styles.selectedIcon} aria-hidden="true" />
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
})
