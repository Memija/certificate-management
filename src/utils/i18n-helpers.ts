import type { SimpleTranslateFn, TranslateFn } from '@/types'

/**
 * Invokes an `i18next` `TFunction` or lightweight `SimpleTranslateFn` safely
 * without repeating type assertions across utility modules.
 */
export function invokeTranslate(
  t: TranslateFn,
  key: string,
  defaultValueOrOptions?: string | Record<string, unknown>,
  options?: Record<string, unknown>,
): string {
  const fn = t as SimpleTranslateFn
  if (typeof defaultValueOrOptions === 'string') {
    if (options) {
      return fn(key, defaultValueOrOptions, options)
    }
    return fn(key, defaultValueOrOptions)
  }
  return fn(key, defaultValueOrOptions)
}

/**
 * Translates a key using an optional `TranslateFn`, falling back to interpolating
 * `{{param}}` placeholders in `fallback` when `t` is omitted.
 */
export function translateWithFallback(
  t: TranslateFn | undefined,
  key: string,
  fallback: string,
  params?: Record<string, string | number>,
): string {
  if (t) {
    return invokeTranslate(t, key, { defaultValue: fallback, ...params })
  }
  let msg = fallback
  if (params) {
    for (const [paramKey, paramValue] of Object.entries(params)) {
      msg = msg.replaceAll(`{{${paramKey}}}`, String(paramValue))
    }
  }
  return msg
}
