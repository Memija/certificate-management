import { memo, useEffect, useRef } from 'react'

import { CipherRelicGraphic } from './CipherRelicGraphic'

import styles from './CipherRelic.module.css'

export interface CipherRelicProps {
  /** Highlights the central aperture lens in locked-teal scan mode when hovering a recovery route */
  isLocked?: boolean
}

/**
 * Floating armored X.509 Cipher Astrolabe & Vault Reliquary in the obsidian/brass/teal Sanctum style.
 * Smoothly tilts and aims its central brass optic aperture toward the pointer via rAF,
 * with automatic reduced-motion fallback.
 */
export const CipherRelic = memo(function CipherRelic({ isLocked = false }: CipherRelicProps) {
  const stageRef = useRef<HTMLDivElement | null>(null)
  const tiltRef = useRef<HTMLDivElement | null>(null)
  const opticRef = useRef<SVGGElement | null>(null)
  const coreIrisRef = useRef<SVGGElement | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined') {
      return
    }
    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reducedMotion) {
      return
    }

    let rafId: number | null = null
    let targetX = 0
    let targetY = 0
    let currentX = 0
    let currentY = 0

    const animate = () => {
      currentX += (targetX - currentX) * 0.14
      currentY += (targetY - currentY) * 0.14

      if (tiltRef.current) {
        const rotY = currentX * 12
        const rotX = -currentY * 9
        tiltRef.current.style.transform = `perspective(720px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`
      }
      if (opticRef.current) {
        opticRef.current.setAttribute(
          'transform',
          `translate(${(currentX * 4.5).toFixed(2)}, ${(currentY * 3.5).toFixed(2)})`,
        )
      }
      if (coreIrisRef.current) {
        coreIrisRef.current.setAttribute(
          'transform',
          `translate(${(currentX * 3.4).toFixed(2)}, ${(currentY * 2.8).toFixed(2)})`,
        )
      }

      if (Math.abs(targetX - currentX) > 0.004 || Math.abs(targetY - currentY) > 0.004) {
        rafId = window.requestAnimationFrame(animate)
      } else {
        rafId = null
      }
    }

    const scheduleFrame = () => {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(animate)
      }
    }

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerType === 'touch') {
        return
      }
      const box = stageRef.current?.getBoundingClientRect()
      if (!box || box.width === 0 || box.height === 0) {
        return
      }
      if (window.innerWidth <= 0 || window.innerHeight <= 0) {
        return
      }
      const cx = box.left + box.width / 2
      const cy = box.top + box.height * 0.42
      targetX = Math.max(-1, Math.min(1, (event.clientX - cx) / (window.innerWidth * 0.45)))
      targetY = Math.max(-1, Math.min(1, (event.clientY - cy) / (window.innerHeight * 0.45)))
      scheduleFrame()
    }

    const handlePointerLeave = () => {
      targetX = 0
      targetY = 0
      scheduleFrame()
    }

    window.addEventListener('pointermove', handlePointerMove, { passive: true })
    document.addEventListener('pointerleave', handlePointerLeave)

    return () => {
      window.removeEventListener('pointermove', handlePointerMove)
      document.removeEventListener('pointerleave', handlePointerLeave)
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId)
      }
    }
  }, [])

  return (
    <div
      ref={stageRef}
      className={`${styles.relicStage} ${isLocked ? styles.isLocked : ''}`}
      aria-hidden="true"
    >
      <div className={styles.auraGlow} />
      <div className={styles.floatBob}>
        <div ref={tiltRef} className={styles.tiltShell}>
          <CipherRelicGraphic isLocked={isLocked} opticRef={opticRef} coreIrisRef={coreIrisRef} />
        </div>
      </div>
    </div>
  )
})
