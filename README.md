# capricorn

Monorepo [Turborepo](https://turborepo.dev) com npm workspaces.

## Estrutura

```
apps/       # aplicações (web, api, mobile...)
packages/   # bibliotecas compartilhadas (ui, utils...)
config/     # configurações compartilhadas (eslint, typescript, prettier...)
```

## Scripts

```sh
npm run dev          # turbo run dev
npm run build        # turbo run build
npm run lint         # turbo run lint
npm run check-types  # turbo run check-types
npm run test         # turbo run test (vitest)
npm run test:cov     # turbo run test:cov
npm run test:e2e     # turbo run test:e2e (playwright)
npm run format       # prettier --write
npm run format:check # prettier --check
npm run commit       # commitizen (conventional commits)
```

## Qualidade

Configs compartilhadas em `config/`, consumidas por cada app/pacote:

| Pacote                          | Uso                                                                    |
| ------------------------------- | ---------------------------------------------------------------------- |
| `@capricorn/eslint-config`      | `eslint.config.mjs` — presets `base`, `react` e `next`                 |
| `@capricorn/prettier-config`    | `prettier.config.mjs`                                                  |
| `@capricorn/typescript-config`  | `tsconfig.json` — `base`, `node`, `library`, `react-library`, `nextjs` |
| `@capricorn/vitest-config`      | `vitest.config.mjs` — presets `node` e `react`                         |
| `@capricorn/playwright-config`  | `playwright.config.mjs` — `createPlaywrightConfig({ port, command })`  |
| `@capricorn/commitlint-config`  | `commitlint.config.mjs` da raiz                                        |
| `@capricorn/lint-staged-config` | `lint-staged.config.mjs` da raiz                                       |

Hooks do git ficam em `config/husky` (instalados pelo `prepare`): `pre-commit` roda o
lint-staged e `commit-msg` valida a mensagem com o commitlint. O CI
(`.github/workflows/ci.yml`) roda format:check, lint, check-types, test e build.
