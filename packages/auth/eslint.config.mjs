import base from '@capricorn/eslint-config'

const boundary = (files, forbidden, message) => ({
  files: [files],
  rules: {
    'no-restricted-imports': [
      'error',
      { patterns: [{ group: forbidden, message }] },
    ],
  },
})

// Regra de dependência da arquitetura hexagonal:
// adapters → application → domain (nunca o contrário).
export default [
  ...base,
  boundary(
    'src/domain/**/*.ts',
    ['**/application/**', '**/adapters/**'],
    'O domínio não pode depender de application nem de adapters.',
  ),
  boundary(
    'src/application/**/*.ts',
    ['**/adapters/**'],
    'Application só conhece o domínio e as portas; adapters entram pela composição.',
  ),
]
