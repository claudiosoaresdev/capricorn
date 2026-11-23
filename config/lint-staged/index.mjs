/**
 * Roda a partir da raiz do repo. A flag v10_config_lookup_from_file faz o
 * ESLint 9 resolver a config a partir do diretório de cada arquivo (padrão do
 * ESLint 10), então cada app usa o seu eslint.config.mjs.
 *
 * @type {import('lint-staged').Configuration}
 */
const config = {
  '*.{js,jsx,ts,tsx,mjs,cjs}': [
    'prettier --write',
    'eslint --flag v10_config_lookup_from_file --fix --no-warn-ignored',
  ],
  '*.{json,md,yml,yaml,css,scss}': ['prettier --write'],
}

export default config
