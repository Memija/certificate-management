import { memo, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { Check, Copy } from 'lucide-react'

import { useCopyToClipboard } from '@/hooks/useCopyToClipboard'

import { useToast } from '../ToastContext'

import styles from './InlineCopyButton.module.css'

export interface InlineCopyButtonProps {
  text: string
  fieldLabel: string
  toastMessage?: string
  showCheckIcon?: boolean
  iconSize?: number
  resetMs?: number
  className?: string
}

export const InlineCopyButton = memo(function InlineCopyButton({
  text,
  fieldLabel,
  toastMessage,
  showCheckIcon = false,
  iconSize = 12,
  resetMs = 1500,
  className,
}: InlineCopyButtonProps) {
  const { t } = useTranslation()
  const { showToast } = useToast()
  const { isCopied, copy } = useCopyToClipboard(resetMs)

  const copyLabel = `${t('common.copyToClipboard', 'Copy to clipboard')}: ${fieldLabel}`

  const handleCopy = useCallback(async () => {
    const ok = await copy(text)
    if (ok) {
      showToast(toastMessage ?? t('common.copiedToClipboard', 'Copied to clipboard'), 'success')
    } else {
      showToast(t('common.error', 'Error'), 'error')
    }
  }, [copy, showToast, t, text, toastMessage])

  const classes = [
    styles.inlineCopyBtn,
    isCopied ? styles.inlineCopyBtnCopied : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={copyLabel}
      title={copyLabel}
      className={classes}
    >
      {showCheckIcon && isCopied ? (
        <Check size={iconSize} aria-hidden="true" />
      ) : (
        <Copy size={iconSize} aria-hidden="true" />
      )}
    </button>
  )
})
