import { readFileSync } from 'node:fs'

import eslint from '@eslint/js'
import eslintConfigPrettier from 'eslint-config-prettier'
import eslintPluginPrettier from 'eslint-plugin-prettier'
import simpleImportSort from 'eslint-plugin-simple-import-sort'
import globals from 'globals'
import tseslint from 'typescript-eslint'

// Escopo dos pacotes do monorepo (ex.: '@acme'), lido do próprio package.json:
// os imports internos ganham um grupo próprio, e a ordem não depende do nome.
const { name: packageName } = JSON.parse(
  readFileSync(new URL('./package.json', import.meta.url), 'utf8'),
)
export const workspaceScope = packageName.split('/')[0]
export const internalImports = `^${workspaceScope}/`

export const ignores = {
  ignores: [
    '**/node_modules/**',
    '**/dist/**',
    '**/build/**',
    '**/.next/**',
    '**/.next-e2e-*/**',
    '**/out/**',
    '**/storybook-static/**',
    '**/.turbo/**',
    '**/coverage/**',
    '**/*.min.js',
    '**/*.min.css',
    '**/eslint.config.mjs',
    '**/prettier.config.mjs',
    '**/lint-staged.config.mjs',
    '**/commitlint.config.mjs',
    '**/vitest.config.*',
    '**/src/generated/**',
  ],
}

/**
 * Bloco de regras comum a todos os tipos de projeto.
 * Presets de framework (Next, NestJS, Expo) entram antes dele.
 */
export const projectRules = {
  plugins: {
    prettier: eslintPluginPrettier,
    'simple-import-sort': simpleImportSort,
  },
  rules: {
    'no-unused-vars': 'off',
    '@typescript-eslint/no-unused-vars': [
      'error',
      {
        args: 'all',
        argsIgnorePattern: '^_',
        vars: 'all',
        varsIgnorePattern: '^_',
        caughtErrors: 'all',
        caughtErrorsIgnorePattern: '^_',
      },
    ],
    '@typescript-eslint/no-explicit-any': 'off',
    'prettier/prettier': ['error', { endOfLine: 'auto' }],
    'simple-import-sort/imports': [
      'error',
      {
        groups: [
          // side-effect imports
          ['^\\u0000'],
          // node builtins
          ['^node:'],
          // pacotes externos
          ['^@?\\w'],
          // pacotes do monorepo
          [internalImports],
          // alias interno
          ['^@/'],
          // imports relativos
          ['^\\.'],
        ],
      },
    ],
    'simple-import-sort/exports': 'error',
  },
}

/** Config base: JS + TypeScript sem framework. */
export default tseslint.config(
  ignores,
  eslint.configs.recommended,
  tseslint.configs.recommended,
  {
    languageOptions: {
      globals: { ...globals.node },
    },
  },
  // desliga regras de estilo conflitantes — precisa vir depois dos presets
  eslintConfigPrettier,
  projectRules,
)
