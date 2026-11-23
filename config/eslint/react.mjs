import eslint from '@eslint/js'
import eslintConfigPrettier from 'eslint-config-prettier'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'

import { ignores, projectRules } from './base.mjs'

/** Config para pacotes React sem framework (ex.: composições do Remotion). */
export default tseslint.config(
  ignores,
  eslint.configs.recommended,
  tseslint.configs.recommended,
  reactHooks.configs.flat['recommended-latest'],
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
  },
  // desliga regras de estilo conflitantes — precisa vir depois dos presets
  eslintConfigPrettier,
  projectRules,
)
