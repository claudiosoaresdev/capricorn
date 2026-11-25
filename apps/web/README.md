# @capricorn/web

App web do Capricorn (Next.js 16, App Router, React 19): entrada (login com
senha ou código, duas etapas, cadastro, senha, e-mail, convite), área logada
(início, configurações, aparelhos, pareamento do celular, segurança) e empresa
(pessoas, papéis, convites, permissões dos agentes). Consome a API de
`apps/api`.

## Rodando

```bash
docker compose up -d                     # Postgres, na raiz do repo
npm run dev -w @capricorn/api            # API em http://localhost:3333
cp .env.example .env                     # na raiz; ajuste se a API estiver em outro lugar
npm run dev -w @capricorn/web            # http://localhost:3000
```

Na API, `APP_URL` deve ser a origem deste app (base dos links dos e-mails) e
`CORS_ORIGIN` precisa incluí-la (o navegador chama a API direto, com o cookie
do refresh).

### Scripts

| Script              | O que faz                                               |
| ------------------- | ------------------------------------------------------- |
| `dev`               | `next dev` na porta 3000                                |
| `build` · `start`   | build de produção e servidor (`next start`, porta 3000) |
| `lint`              | ESLint (`@capricorn/eslint-config`, preset `next`)      |
| `check-types`       | `next typegen` + `tsc --noEmit`                         |
| `test` · `test:cov` | Vitest (jsdom) para hooks, libs, schemas e componentes  |

Na raiz: `npx turbo run lint check-types test build --filter=@capricorn/web`.

### Variáveis

| Variável         | Para quê                                                                                                                                                              |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PUBLIC_API_URL` | URL da API que o navegador e o celular alcançam (padrão `http://localhost:3333`): o axios chama aqui e ela vai no QR do pareamento (`capricorn://pair?code=…&api=…`). |

O servidor do Next não chama a API: não há route handlers nem Server Actions.
Na API, `CORS_ORIGIN` precisa ter a origem deste app (o navegador chama a API
direto, com credenciais).

As variáveis ficam no `.env` da raiz do monorepo (o `next.config.ts` o carrega) e são validadas com `@t3-oss/env-nextjs` no pacote `@capricorn/env` (`@capricorn/env/web`); valor inválido derruba
o build.

## Sessão

Tudo no navegador, com axios + TanStack Query:

```
componente ─► hook (useQuery/useMutation, src/hooks) ─► service (src/services) ─► api (axios) ─► API
```

- **Tokens**: login, código, duas etapas e convite com conta nova devolvem o
  access token (JWT de 15 min) no corpo; ele fica só em memória
  (`stores/auth-store.ts`, zustand). O refresh token vai no cookie httpOnly
  `cap_refresh` que a própria API grava (`SameSite=Lax`, `Secure` em produção,
  `Path=/auth`): o JavaScript da página nunca o vê.
- **axios** (`lib/api/client.ts`): instância única com
  `baseURL = PUBLIC_API_URL` e `withCredentials: true`. Põe
  `Authorization: Bearer` (rotas públicas vão sem); access perto de vencer →
  renova antes. Um 401 `invalid_token`/`session_expired` chama
  `POST /auth/refresh` uma vez só para todos os pedidos que estiverem
  esperando (single-flight) e repete o pedido original. Renovação recusada ou
  401 `session_revoked` → `SessionEndedListener` esquece a conta e manda ao
  login com o motivo.
- **Área logada** (`components/session-gate.tsx`): ao abrir, o `useSession`
  usa o access em memória ou tenta o refresh pelo cookie e busca o `/me`; sem
  sessão → `/sign-in?next=…`. Telas de empresa sem vínculo → 404
  (`CompanyGuard`). O login manda ao início quem já tem sessão.
- **Duas etapas**: o desafio do login fica em memória (`ui-store`) até o
  código; recarregar a página pede para entrar de novo.
- **Sair** (`useLogout`): `POST /auth/logout`; a API revoga a sessão e apaga o
  cookie. O access, o cache da conta, o estado em memória e a empresa guardada
  (`capricorn.company` no localStorage) são esquecidos.
- **CSRF**: a API só lê o cookie em `/auth/refresh` com `Origin` igual a
  `CORS_ORIGIN`; as demais rotas usam só Bearer.
- **Links dos e-mails** apontam direto para as páginas (`/confirm-email`,
  `/reset-password` e `/invites` com `?token=`, `/sign-in`,
  `/forgot-password`); as páginas com token respondem
  `Referrer-Policy: no-referrer`. Todas as rotas respondem
  `X-Frame-Options: DENY`, CSP `frame-ancestors 'none'` e
  `X-Content-Type-Options: nosniff` (`lib/security-headers.ts`).
- **Erros**: `[locale]/error.tsx` (traduzido, "Tentar de novo" e volta ao
  início) cobre as páginas; `global-error.tsx` cobre o layout raiz.

## i18n

next-intl com `pt-BR` (padrão, sem prefixo), `en` e `es` no prefixo da URL
(`/sign-in`, `/en/sign-in`, `/es/sign-in`). Catálogos em `messages/{pt-BR,en,es}.json`
(o teste `src/i18n/messages.spec.ts` exige as mesmas chaves nos três). Os
códigos de erro da API (`{ code, message }`) viram texto em `common.errors`.

## Pastas e regras

- `src/app/[locale]/(public)/…`: telas de entrada; `(protected)/…`: área logada
  (`SessionGate` no layout). Sem route handlers: todo o backend é a API.
- Componentes usados por uma rota só ficam em `_components` dentro dela; os
  globais em `src/components` (shadcn em `src/components/ui`).
- Dados só por hooks em `src/hooks` (`useQuery`/`useMutation`), que chamam os
  services de `src/services` (uma função axios por rota da API); componentes
  não chamam services nem axios. Mutações que levam segredo (senha, código, token) usam
  `gcTime: 0`.
- Formulários: zod + react-hook-form, mensagens traduzidas.
- Nada de Server Actions. Nomes de arquivo em kebab-case; código em inglês, texto
  da interface do design (Paper) em pt-BR com en/es.
- Estado de UI que atravessa telas: zustand em `src/stores`; filtros e
  diálogos na URL com nuqs.

## Lacunas conhecidas da API

- **Projetos**: não há API de projetos. Convites saem com `projectIds: []`, a
  regra "Membro precisa de pelo menos 1 projeto" não é aplicada e a tabela de
  pessoas mostra só a contagem de projetos.
- **Restrições por projeto e exceções dos agentes**
  (`ProjectRankRestriction`, `AgentPermissionException`): sem API. A matriz de
  permissões mostra só o padrão de cada rank, só leitura.
- **Reenviar convite**: não há rota própria. "Reenviar" cria um convite novo
  igual (a API invalida o anterior); o id muda e a auditoria registra
  `invite.created`. Sem e-mail confirmado o botão fica desligado.
- **Tentativas restantes**: os códigos (por e-mail e das duas etapas) não dizem
  quantas tentativas sobram; a tela só mostra "código inválido" até o código ou
  o desafio vencer.
