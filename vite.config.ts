import type { OutgoingHttpHeaders } from 'node:http'
import process from 'node:process'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

import { localApiPlugins } from './vite-plugins/index.ts'

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
} as const satisfies OutgoingHttpHeaders

const WATCH_IGNORED = [
  '**/coverage/**',
  '**/coverage-ts/**',
  '**/.lighthouseci/**',
  '**/lighthouse-reports/**',
  '**/zap-reports/**',
  '**/sarif-results/**',
  '**/codeql-db/**',
  '**/.firebase/**',
  '**/test-certs/**',
  '**/test-samples/**',
]

const LAZY_LOCALE_REGEX =
  /[\\/]src[\\/]i18n[\\/]locales[\\/](?!en[\\/])([^\\/]+)[\\/]translation\.json$/

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  const isTest = mode === 'test' || Boolean(process.env.VITEST)
  const isServe = command === 'serve' && !isTest

  return {
    plugins: [react(), ...(isServe ? localApiPlugins() : [])],
    resolve: {
      tsconfigPaths: true,
    },
    css: {
      devSourcemap: true,
    },
    server: {
      port: 5173,
      headers: SECURITY_HEADERS,
      warmup: {
        clientFiles: ['./index.html', './src/main.tsx', './src/App.tsx'],
      },
      watch: {
        ignored: WATCH_IGNORED,
      },
    },
    preview: {
      port: 4173,
      strictPort: true,
      headers: SECURITY_HEADERS,
    },
    build: {
      target: 'baseline-widely-available',
      cssCodeSplit: true,
      chunkSizeWarningLimit: 400,
      sourcemap: false,
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'react-vendor',
                test: /node_modules[\\/](?:react|react-dom|scheduler|zustand)[\\/]/,
                priority: 30,
              },
              {
                name: 'i18n-vendor',
                test: /node_modules[\\/](?:i18next|react-i18next|i18next-browser-languagedetector)[\\/]/,
                priority: 25,
              },
              {
                name: 'forge-vendor',
                test: /node_modules[\\/]node-forge[\\/]/,
                priority: 20,
              },
              {
                name: 'icons-vendor',
                test: /node_modules[\\/]lucide-react[\\/]/,
                priority: 15,
              },
              {
                debugName: 'lazy-locales',
                name(moduleId) {
                  const match = LAZY_LOCALE_REGEX.exec(moduleId)
                  return match ? `locale-${match[1]}` : null
                },
                test: LAZY_LOCALE_REGEX,
                priority: 10,
              },
            ],
          },
        },
      },
    },
    test: {
      globals: true,
      css: false,
      clearMocks: true,
      restoreMocks: true,
      unstubGlobals: true,
      unstubEnvs: true,
      testTimeout: 15_000,
      reporters: [
        'default',
        ...(process.env.GITHUB_ACTIONS ? (['github-actions'] as const) : []),
        ['vitest-sonar-reporter', { outputFile: './coverage/sonar-report.xml' }],
      ],
      projects: [
        {
          extends: true,
          test: {
            name: 'app',
            environment: 'jsdom',
            setupFiles: ['./src/test/setup.ts'],
            include: ['src/**/*.{test,spec}.{ts,tsx}'],
          },
        },
        {
          extends: true,
          test: {
            name: 'scripts',
            environment: 'node',
            include: ['scripts/**/*.{test,spec}.{js,mjs}'],
          },
        },
        {
          extends: true,
          test: {
            name: 'vite-plugins',
            environment: 'node',
            include: ['vite-plugins/**/*.{test,spec}.ts'],
          },
        },
      ],
      coverage: {
        provider: 'v8',
        include: ['src/**/*.{ts,tsx}'],
        reporter: ['text', 'text-summary', 'lcov', 'json-summary'],
        reportsDirectory: './coverage',
        thresholds: {
          lines: 80,
          statements: 80,
          functions: 80,
          branches: 70,
        },
        exclude: [
          'src/test/**',
          'src/types/**',
          'src/data/**',
          '**/*.{test,spec}.{ts,tsx}',
          '**/*.d.ts',
        ],
      },
    },
  }
})
