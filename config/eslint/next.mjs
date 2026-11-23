import { defineConfig, globalIgnores } from 'eslint/config'
import nextVitals from 'eslint-config-next/core-web-vitals'
import nextTs from 'eslint-config-next/typescript'
import eslintConfigPrettier from 'eslint-config-prettier'

import { ignores, internalImports, projectRules } from './base.mjs'

/** Config para apps Next.js: core-web-vitals + typescript do eslint-config-next. */
export default defineConfig(
  ignores,
  globalIgnores(['**/next-env.d.ts']),
  ...nextVitals,
  ...nextTs,
  // desliga regras de estilo conflitantes — precisa vir depois dos presets
  eslintConfigPrettier,
  projectRules,
  {
    rules: {
      'simple-import-sort/imports': [
        'error',
        {
          groups: [
            // side-effect imports
            ['^\\u0000'],
            // react e next primeiro
            ['^react', '^next'],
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
            // estilos por último
            ['^\\u0000.+\\.s?css$', '\\.s?css$'],
          ],
        },
      ],
    },
  },
)
