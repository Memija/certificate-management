import type React from 'react'
import { memo } from 'react'

import styles from './CipherRelic.module.css'

export interface CipherRelicGraphicProps {
  isLocked: boolean
  opticRef: React.RefObject<SVGGElement | null>
  coreIrisRef: React.RefObject<SVGGElement | null>
}

function RelicDefs() {
  return (
    <defs>
      <linearGradient
        id="cr-vault"
        x1="160"
        y1="60"
        x2="160"
        y2="246"
        gradientUnits="userSpaceOnUse"
      >
        <stop offset="0%" stopColor="#26354d" />
        <stop offset="50%" stopColor="#141d2c" />
        <stop offset="100%" stopColor="#070b12" />
      </linearGradient>
      <linearGradient
        id="cr-pewter"
        x1="160"
        y1="86"
        x2="160"
        y2="218"
        gradientUnits="userSpaceOnUse"
      >
        <stop offset="0%" stopColor="#9aa8bc" />
        <stop offset="48%" stopColor="#5e6f86" />
        <stop offset="100%" stopColor="#2c3748" />
      </linearGradient>
      <linearGradient
        id="cr-brass"
        x1="70"
        y1="48"
        x2="250"
        y2="260"
        gradientUnits="userSpaceOnUse"
      >
        <stop offset="0%" stopColor="#f3cf7a" />
        <stop offset="50%" stopColor="#c8943c" />
        <stop offset="100%" stopColor="#855a1c" />
      </linearGradient>
      <radialGradient id="cr-optic-teal" cx="46%" cy="44%" r="54%">
        <stop offset="0%" stopColor="#ecfeff" />
        <stop offset="32%" stopColor="#2dd4bf" />
        <stop offset="74%" stopColor="#0f766e" />
        <stop offset="100%" stopColor="#042f2e" />
      </radialGradient>
      <radialGradient id="cr-optic-alert" cx="46%" cy="44%" r="54%">
        <stop offset="0%" stopColor="#fef2f2" />
        <stop offset="34%" stopColor="#f87171" />
        <stop offset="76%" stopColor="#b91c1c" />
        <stop offset="100%" stopColor="#450a0a" />
      </radialGradient>
      <linearGradient id="cr-strip" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#222a3a" />
        <stop offset="100%" stopColor="#0d121c" />
      </linearGradient>
      <linearGradient id="cr-beam" x1="0" y1="0.5" x2="1" y2="0.5">
        <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.46" />
        <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0" />
      </linearGradient>
    </defs>
  )
}

function RelicOrbitsAndTethers() {
  return (
    <>
      <g className={styles.orbitAura}>
        <ellipse
          cx="160"
          cy="152"
          rx="142"
          ry="42"
          stroke="#2dd4bf"
          strokeWidth="1.2"
          strokeDasharray="8 6"
          opacity="0.4"
          transform="rotate(-17 160 152)"
        />
        <ellipse
          cx="160"
          cy="152"
          rx="126"
          ry="34"
          stroke="#d49b3d"
          strokeWidth="1"
          strokeDasharray="4 7"
          opacity="0.44"
          transform="rotate(15 160 152)"
        />
        <polygon points="36,92 41,97 36,102 31,97" fill="#2dd4bf" opacity="0.65" />
        <polygon points="282,102 287,107 282,112 277,107" fill="#d49b3d" opacity="0.7" />
        <polygon points="46,216 50,220 46,224 42,220" fill="#d49b3d" opacity="0.6" />
        <polygon points="274,212 278,216 274,220 270,216" fill="#2dd4bf" opacity="0.6" />
      </g>

      <g className={styles.cableSwayA}>
        <path
          d="M114 236 C100 280, 86 310, 94 352"
          stroke="#1c2637"
          strokeWidth="8.5"
          strokeLinecap="round"
        />
        <path
          d="M114 236 C100 280, 86 310, 94 352"
          stroke="#475569"
          strokeWidth="2.2"
          strokeDasharray="4 6"
          strokeLinecap="round"
        />
        <circle cx="94" cy="354" r="5" fill="#1b283d" stroke="#c8943c" strokeWidth="1.6" />
        <circle cx="94" cy="354" r="2" fill="#2dd4bf" />
      </g>

      <g className={styles.cableSwayB}>
        <path
          d="M206 236 C222 278, 234 310, 224 350"
          stroke="#1c2637"
          strokeWidth="8.5"
          strokeLinecap="round"
        />
        <path
          d="M206 236 C222 278, 234 310, 224 350"
          stroke="#475569"
          strokeWidth="2.2"
          strokeDasharray="4 6"
          strokeLinecap="round"
        />
        <circle cx="224" cy="352" r="5" fill="#1b283d" stroke="#c8943c" strokeWidth="1.6" />
        <circle cx="224" cy="352" r="2" fill="#2dd4bf" />
      </g>

      <g className={styles.stripSwayLeft}>
        <rect
          x="118"
          y="246"
          width="26"
          height="96"
          rx="3"
          fill="url(#cr-strip)"
          stroke="url(#cr-brass)"
          strokeWidth="1.8"
        />
        <circle cx="131" cy="260" r="3" fill="#34d399" />
        <path
          d="M124 274h14M124 284h10M124 294h14M124 304h8M124 314h13M124 324h11"
          stroke="#94a3b8"
          strokeWidth="2"
          strokeLinecap="round"
          opacity="0.72"
        />
      </g>

      <g className={styles.stripSwayRight}>
        <rect
          x="176"
          y="246"
          width="26"
          height="104"
          rx="3"
          fill="url(#cr-strip)"
          stroke="url(#cr-brass)"
          strokeWidth="1.8"
        />
        <circle cx="189" cy="260" r="3" fill="#2dd4bf" />
        <path
          d="M182 274h14M182 284h12M182 294h9M182 304h14M182 314h10M182 324h14M182 334h8"
          stroke="#94a3b8"
          strokeWidth="2"
          strokeLinecap="round"
          opacity="0.72"
        />
      </g>

      <g className={styles.cableSwayCenter}>
        <path d="M160 242 L160 326" stroke="#182233" strokeWidth="10" strokeLinecap="round" />
        <path d="M160 242 L160 326" stroke="#c8943c" strokeWidth="1.8" strokeDasharray="3 7" />
        <polygon
          points="160,318 172,334 160,350 148,334"
          fill="#0d1422"
          stroke="url(#cr-brass)"
          strokeWidth="1.8"
        />
        <circle cx="160" cy="334" r="4.5" className={styles.coreLamp} />
      </g>
    </>
  )
}

function RelicAstrolabeChassis() {
  return (
    <>
      {/* Counter-rotating brass & steel armillary / astrolabe gimbal rings */}
      <g className={styles.outerGimbal}>
        <circle
          cx="160"
          cy="152"
          r="106"
          stroke="url(#cr-brass)"
          strokeWidth="2.4"
          strokeDasharray="38 10 14 10"
        />
        <circle
          cx="160"
          cy="152"
          r="99"
          stroke="#64748b"
          strokeWidth="1"
          strokeDasharray="2 8"
          opacity="0.75"
        />
        <path
          d="M160 41v11M160 252v11M49 152h11M260 152h11"
          stroke="#f3cf7a"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M84 76l8 8M236 76l-8 8M84 228l8-8M236 228l-8-8"
          stroke="#2dd4bf"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </g>

      <g className={styles.innerGimbal}>
        <circle cx="160" cy="152" r="88" stroke="#1e293b" strokeWidth="6" />
        <circle
          cx="160"
          cy="152"
          r="88"
          stroke="url(#cr-brass)"
          strokeWidth="1.6"
          strokeDasharray="18 8"
        />
        <polygon points="160,60 166,70 154,70" fill="#d49b3d" />
        <polygon points="160,244 166,234 154,234" fill="#d49b3d" />
        <polygon points="68,152 78,146 78,158" fill="#2dd4bf" />
        <polygon points="252,152 242,146 242,158" fill="#2dd4bf" />
      </g>

      {/* Top telemetry crown & twin needles */}
      <line
        x1="154"
        y1="54"
        x2="150"
        y2="18"
        stroke="#64748b"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <line
        x1="166"
        y1="54"
        x2="171"
        y2="26"
        stroke="#c8943c"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="150" cy="16" r="4.6" className={styles.antennaBeacon} />
      <circle cx="171" cy="24" r="3" fill="#2dd4bf" />

      {/* Lateral armored coolant vials */}
      <rect
        x="52"
        y="130"
        width="14"
        height="44"
        rx="5"
        fill="#0c1320"
        stroke="#c8943c"
        strokeWidth="1.6"
      />
      <rect x="55" y="138" width="8" height="28" rx="3" fill="#14b8a6" opacity="0.72" />
      <rect
        x="254"
        y="130"
        width="14"
        height="44"
        rx="5"
        fill="#0c1320"
        stroke="#c8943c"
        strokeWidth="1.6"
      />
      <rect x="257" y="138" width="8" height="28" rx="3" fill="#14b8a6" opacity="0.72" />

      {/* Central hexagonal obsidian & pewter X.509 Vault Core */}
      <polygon
        points="160,66 232,108 232,196 160,238 88,196 88,108"
        fill="url(#cr-vault)"
        stroke="url(#cr-brass)"
        strokeWidth="3.2"
      />
      {/* Beveled corner plates & emerald PCB via-nodes */}
      <polygon
        points="160,78 221,114 221,190 160,226 99,190 99,114"
        fill="none"
        stroke="#c8943c"
        strokeWidth="1.3"
        strokeDasharray="12 5"
        opacity="0.82"
      />
      <circle cx="160" cy="76" r="2.8" fill="#10b981" />
      <circle cx="222" cy="113" r="2.8" fill="#10b981" />
      <circle cx="222" cy="191" r="2.8" fill="#10b981" />
      <circle cx="160" cy="228" r="2.8" fill="#10b981" />
      <circle cx="98" cy="191" r="2.8" fill="#10b981" />
      <circle cx="98" cy="113" r="2.8" fill="#10b981" />

      {/* Inner machined pewter octagonal aperture housing */}
      <polygon
        points="134,94 186,94 218,126 218,178 186,210 134,210 102,178 102,126"
        fill="url(#cr-pewter)"
        stroke="#1e293b"
        strokeWidth="2"
      />
      <circle cx="160" cy="152" r="50" fill="#090e17" stroke="url(#cr-brass)" strokeWidth="2.6" />

      {/* Lower collar flange with glowing coolant slits */}
      <path
        d="M118 228 L202 228 L194 248 L126 248 Z"
        fill="#111827"
        stroke="url(#cr-brass)"
        strokeWidth="2"
      />
      <g className={styles.coolantSlits}>
        <rect x="138" y="233" width="4" height="10" rx="1.5" fill="#14b8a6" />
        <rect x="148" y="233" width="4" height="10" rx="1.5" fill="#14b8a6" />
        <rect x="158" y="233" width="4" height="10" rx="1.5" fill="#14b8a6" />
        <rect x="168" y="233" width="4" height="10" rx="1.5" fill="#14b8a6" />
        <rect x="178" y="233" width="4" height="10" rx="1.5" fill="#14b8a6" />
      </g>
    </>
  )
}

export const CipherRelicGraphic = memo(function CipherRelicGraphic({
  isLocked,
  opticRef,
  coreIrisRef,
}: CipherRelicGraphicProps) {
  const lensFill = isLocked ? 'url(#cr-optic-teal)' : 'url(#cr-optic-alert)'

  return (
    <svg
      className={styles.relicSvg}
      viewBox="0 0 320 380"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <RelicDefs />
      <RelicOrbitsAndTethers />
      <RelicAstrolabeChassis />

      {/* Mechanical aperture shutter fins + tracking brass lens housing */}
      <g ref={opticRef}>
        <circle cx="160" cy="152" r="42" fill="#0d1522" stroke="#475569" strokeWidth="1.5" />
        <g stroke="#c8943c" strokeWidth="1.2" opacity="0.62">
          <line x1="160" y1="112" x2="184" y2="138" />
          <line x1="195" y1="132" x2="184" y2="166" />
          <line x1="195" y1="172" x2="160" y2="178" />
          <line x1="160" y1="192" x2="136" y2="166" />
          <line x1="125" y1="172" x2="136" y2="138" />
          <line x1="125" y1="132" x2="160" y2="126" />
        </g>
        <circle cx="160" cy="152" r="32" fill="#09101c" stroke="url(#cr-brass)" strokeWidth="2.4" />
        <circle
          cx="160"
          cy="152"
          r="26"
          fill="none"
          stroke="#2dd4bf"
          strokeWidth="1.3"
          strokeDasharray="6 4"
          className={styles.reticleSpin}
        />

        {/* Cursor-tracking crystal core & holographic scan cone */}
        <g ref={coreIrisRef}>
          <circle cx="160" cy="152" r="19" fill={lensFill} className={styles.lensGlow} />
          <polygon
            points="160,139 171,146 171,158 160,165 149,158 149,146"
            fill="none"
            stroke="#ffffff"
            strokeWidth="1.15"
            opacity="0.72"
          />
          <circle cx="154" cy="146" r="4" fill="#ffffff" opacity="0.88" />
          <polygon
            points="172,140 318,110 318,194 172,164"
            fill="url(#cr-beam)"
            className={styles.scanBeam}
          />
        </g>
      </g>
    </svg>
  )
})
