import { memo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { LucideIcon } from 'lucide-react'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  FileArchive,
  FolderOpen,
  Globe,
  Layers,
  Link as LinkIcon,
  ShieldAlert,
} from 'lucide-react'

import type { AppMode } from '@/types'

import { CipherRelic } from './CipherRelic'

import styles from './NotFoundView.module.css'

export interface NotFoundViewProps {
  requestedPath?: string | null
  onNavigate: (mode: AppMode) => void
}

interface QuickLinkItem {
  mode: AppMode
  icon: LucideIcon
}

const QUICK_LINKS: readonly QuickLinkItem[] = [
  { mode: 'chain-validator', icon: LinkIcon },
  { mode: 'tls-scanner', icon: Globe },
  { mode: 'format-converter', icon: FileArchive },
  { mode: 'trust-store', icon: FolderOpen },
]

export const NotFoundView = memo(function NotFoundView({
  requestedPath,
  onNavigate,
}: NotFoundViewProps) {
  const { t } = useTranslation()
  const [hoveredTarget, setHoveredTarget] = useState<string | null>(null)

  const homeLabel = t('app.notFound.backHome', 'Return to Dashboard')
  const educationLabel = t('app.nav.education-center', 'Education Center')
  const relayText = hoveredTarget
    ? t('app.notFound.relayLock', {
        target: hoveredTarget,
        defaultValue: `Route locked: ${hoveredTarget}`,
      })
    : t('app.notFound.relayIdle', 'Target route not found — select a destination')

  const getRelayTargetProps = (label: string) => ({
    onMouseEnter: () => setHoveredTarget(label),
    onMouseLeave: () => setHoveredTarget(null),
    onFocus: () => setHoveredTarget(label),
    onBlur: () => setHoveredTarget(null),
  })

  return (
    <section className={styles.stage} aria-labelledby="not-found-heading">
      <div className={styles.gridBackdrop} aria-hidden="true" />
      <div className={styles.scanlines} aria-hidden="true" />

      <div className={styles.stageGrid}>
        <div className={styles.pedestal}>
          <CipherRelic isLocked={hoveredTarget !== null} />
          <div className={styles.relayCaption} role="status" aria-live="polite">
            <strong className={styles.relayHeader}>
              {t('app.notFound.relayHeader', 'Unit IX // Route Telemetry')}
            </strong>
            <span className={styles.relayMessage}>{relayText}</span>
          </div>
        </div>

        <div className={`animate-fade-in ${styles.sanctumPanel}`}>
          <div>
            <div className={styles.eyebrow}>
              <span className={styles.faultDot} aria-hidden="true" />
              <ShieldAlert size={13} aria-hidden="true" />
              <span>{t('app.notFound.badge', 'HTTP 404')}</span>
            </div>

            <div className={styles.headingRow}>
              <span className={styles.codeNumeral} aria-hidden="true">
                404
              </span>
              <h1 id="not-found-heading" className={styles.title}>
                {t('app.notFound.title', 'Page Not Found')}
              </h1>
            </div>

            <p className={styles.description}>
              {t(
                'app.notFound.description',
                'The page or module you requested does not exist or the link is no longer valid.',
              )}
            </p>
          </div>

          {requestedPath && (
            <div className={styles.requestedBox}>
              <strong className={styles.relayHeader}>
                {t('app.notFound.requestedRoute', 'Requested route:')}
              </strong>
              <code className={styles.relayValue}>{requestedPath}</code>
            </div>
          )}

          <div className={styles.actions}>
            <button
              type="button"
              className={styles.primaryCta}
              {...getRelayTargetProps(homeLabel)}
              onClick={() => onNavigate('secure-boot')}
            >
              <ArrowLeft size={16} aria-hidden="true" />
              <span>{homeLabel}</span>
            </button>

            <button
              type="button"
              className={styles.secondaryCta}
              {...getRelayTargetProps(educationLabel)}
              onClick={() => onNavigate('education-center')}
            >
              <BookOpen size={16} aria-hidden="true" />
              <span>{educationLabel}</span>
            </button>
          </div>

          <div className={styles.quickLinksSection}>
            <h2 className={styles.quickLinksHeading}>
              {t('app.notFound.quickLinksTitle', 'Jump directly to a tool')}
            </h2>
            <div className={styles.quickLinksGrid}>
              {QUICK_LINKS.map(({ mode, icon: Icon }) => {
                const label = t(`app.nav.${mode}`)
                const getRelayTargetProps = (label: string) => ({
                  onMouseEnter: () => setHoveredTarget(label),
                  onMouseLeave: () => setHoveredTarget(null),
                  onFocus: () => setHoveredTarget(label),
                  onBlur: () => setHoveredTarget(null),
                })

                return (
                  <button
                    key={mode}
                    type="button"
                    className={styles.routeCard}
                    {...getRelayTargetProps(label)}
                    onClick={() => onNavigate(mode)}
                  >
                    <span className={styles.routeIconBox} aria-hidden="true">
                      <Icon size={18} />
                    </span>
                    <span className={styles.routeMeta}>
                      <span className={styles.routeTitle}>{label}</span>
                      <span className={styles.routeBadge}>?mode={mode}</span>
                    </span>
                    <ArrowRight size={15} aria-hidden="true" className={styles.routeArrow} />
                  </button>
                )
              })}
            </div>
          </div>

          <div className={styles.footerBanner}>
            <span className={styles.footerBannerLead}>
              <Layers size={15} aria-hidden="true" className={styles.footerBannerIcon} />
              <span>{t('app.title', 'Certificate Management')}</span>
            </span>
            <code className={styles.footerBannerCode}>ERR_ROUTE_NOT_FOUND // 0x404</code>
          </div>
        </div>
      </div>
    </section>
  )
})

export default NotFoundView
