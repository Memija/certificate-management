import js from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import eslintConfigPrettier from 'eslint-config-prettier'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import security from 'eslint-plugin-security'
import simpleImportSort from 'eslint-plugin-simple-import-sort'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default defineConfig([
  globalIgnores([
    'dist',
    'dist-ssr',
    'coverage',
    'coverage-ts',
    '.firebase',
    '.lighthouseci',
    'lighthouse-reports',
    '.scannerwork',
    'zap-reports',
    'sarif-results',
    'codeql-db',
    'test-certs',
    'test-samples',
  ]),
  {
    name: 'project/base',
    files: ['**/*.{ts,tsx,js,mjs}'],
    extends: [js.configs.recommended, tseslint.configs.recommended, security.configs.recommended],
    plugins: {
      'simple-import-sort': simpleImportSort,
    },
    linterOptions: {
      reportUnusedDisableDirectives: 'error',
      reportUnusedInlineConfigs: 'error',
    },
    languageOptions: {
      ecmaVersion: 'latest',
    },
    rules: {
      'security/detect-object-injection': 'off',
      'security/detect-non-literal-fs-filename': 'off',
      'security/detect-non-literal-regexp': 'off',
      'security/detect-unsafe-regex': 'off',
      'default-case-last': 'error',
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-script-url': 'error',
      'no-self-compare': 'error',
      'no-throw-literal': 'error',
      'no-var': 'error',
      'prefer-const': 'error',
      'max-depth': ['error', 4],
      'max-params': ['error', 6],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', disallowTypeAnnotations: false },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
        },
      ],
      'simple-import-sort/imports': [
        'error',
        {
          groups: [
            // 1. React, Core Libraries, and Third-Party Packages
            ['^react', '^node:', '^@?\\w'],
            // 2. Absolute Internal Imports (configured with @/ alias)
            ['^@/'],
            // 3. Relative Internal Imports
            ['^\\.'],
            // 4. Styles
            ['^.+\\.s?css$'],
          ],
        },
      ],
      'simple-import-sort/exports': 'error',
    },
  },
  {
    name: 'project/app-react',
    files: ['src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat.recommended],
    languageOptions: {
      globals: globals.browser,
    },
  },
  {
    name: 'project/app-react-refresh',
    files: ['src/**/*.tsx'],
    ignores: ['**/*.test.tsx', '**/*.spec.tsx'],
    extends: [reactRefresh.configs.vite],
  },
  {
    name: 'project/app-no-console',
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['**/*.test.{ts,tsx}', '**/*.spec.{ts,tsx}'],
    rules: {
      'no-console': ['error', { allow: ['warn', 'error', 'debug'] }],
    },
  },
  {
    name: 'project/app-component-limits',
    files: ['src/**/*.tsx'],
    ignores: ['**/*.test.tsx', '**/*.spec.tsx'],
    rules: {
      'max-lines': ['error', { max: 500, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': ['error', { max: 420, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    name: 'project/app-module-limits',
    files: ['src/{components,config,data,hooks,i18n,store,utils}/**/*.ts'],
    ignores: ['**/*.test.ts', '**/*.spec.ts'],
    rules: {
      'max-lines': ['error', { max: 400, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': ['error', { max: 350, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    name: 'project/vite-plugins-env',
    files: ['vite-plugins/**/*.ts'],
    languageOptions: {
      globals: globals.node,
    },
    rules: {
      'security/detect-child-process': 'off',
    },
  },
  {
    name: 'project/vite-plugins-limits',
    files: ['vite-plugins/**/*.ts'],
    ignores: ['**/*.test.ts', '**/*.spec.ts'],
    rules: {
      'no-console': ['error', { allow: ['warn', 'error'] }],
      'max-lines': ['error', { max: 400, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': ['error', { max: 350, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    name: 'project/node-scripts-and-configs',
    files: ['scripts/**/*.{js,mjs}', '*.config.{js,ts}'],
    languageOptions: {
      globals: globals.node,
    },
  },
  {
    name: 'project/lighthouse-flow-browser-eval',
    files: ['scripts/lighthouse-flow.mjs'],
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.browser,
      },
    },
  },
  {
    name: 'project/scripts-limits',
    files: ['scripts/**/*.{js,mjs}'],
    ignores: ['**/*.test.{js,mjs}', '**/*.spec.{js,mjs}'],
    rules: {
      'no-console': 'off',
      'max-lines': ['error', { max: 400, skipBlankLines: true, skipComments: true }],
      'max-lines-per-function': ['error', { max: 80, skipBlankLines: true, skipComments: true }],
      complexity: ['error', 15],
    },
  },
  eslintConfigPrettier,
  {
    // Re-enabled after eslint-config-prettier, which disables `curly` by default.
    name: 'project/enforce-curly',
    files: ['**/*.{ts,tsx,js,mjs}'],
    rules: {
      curly: ['error', 'all'],
    },
  },
])
