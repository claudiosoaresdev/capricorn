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

Na API, `APP_URL` deve ser a origem deste app (base dos links dos e-mails).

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

| Variável             | Para quê                                                                                                                                           |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `API_URL`            | Base da API (padrão `http://localhost:3333`). Só o servidor do Next fala com ela.                                                                  |
| `APP_URL`            | Origem pública deste app. Usada na checagem de mesma origem (CSRF) dos POST; sem ela vale o Host da requisição. Defina em produção atrás de proxy. |
| `PUBLIC_API_URL`     | URL da API que o celular alcança, posta no QR do pareamento (`capricorn://pair?code=…&api=…`). Vazia = `API_URL`.                                  |
| `TRUSTED_IP_HEADER`  | Cabeçalho com o IP do cliente gravado pela plataforma (ex.: `x-real-ip` na Vercel).                                                                |
| `TRUSTED_PROXY_HOPS` | Ou: quantos proxies confiáveis ficam na frente do Next; o IP é a n-ésima entrada da direita do `X-Forwarded-For`.                                  |

Use no máximo uma de `TRUSTED_IP_HEADER` e `TRUSTED_PROXY_HOPS`. Sem nenhuma,
o IP do cliente não vai para a API, que vê só o IP do servidor web: os limites
por IP (login, código por e-mail…) passam a valer para todos juntos. Em
produção o servidor avisa isso ao subir (`src/instrumentation.ts`). Na API,
`TRUST_PROXY` recebe o IP/CIDR deste servidor (ver o README da API).

As variáveis ficam no `.env` da raiz do monorepo (o `next.config.ts` o carrega) e são validadas com `@t3-oss/env-nextjs` no pacote `@capricorn/env` (`@capricorn/env/web`); valor inválido derruba
o build.

## Sessão e BFF

Os tokens da API nunca chegam ao JavaScript da página: ficam em cookies
httpOnly (`SameSite=Lax`, `Secure` em produção).

| Cookie    | Conteúdo                 | Path           | Validade             |
| --------- | ------------------------ | -------------- | -------------------- |
| `cap_at`  | access token             | `/`            | `expiresIn − 30 s`   |
| `cap_rt`  | refresh token (rotativo) | `/`            | 30 dias              |
| `cap_mfa` | desafio das duas etapas  | `/api/session` | o do desafio (5 min) |

```
navegador (sem tokens)
  ├─ páginas ─► proxy.ts ─ sem cap_at e com cap_rt → POST /auth/refresh, grava os cookies novos
  │               │        página protegida sem cap_at nem cap_rt → /sign-in?next=…
  │               └─► (protected)/layout.tsx: GET /me com o access → 401 → login?reason=…
  ├─ sessionApi ─► /api/session/{login,login-code,two-factor,logout,invite/accept} e GET /api/session
  └─ api ────────► /api/backend/[...path] (BFF) ─► API_URL/<path>
```

- **`/api/session/*`** (route handlers, nunca Server Actions): chamam as rotas
  da API que emitem ou encerram tokens e guardam o par nos cookies. O corpo da
  resposta é só `{ ok: true }` ou `{ mfaRequired: true }`.
- **`/api/backend/*`** (BFF): repassa método, caminho, query e corpo (até 1 MB)
  com o bearer do cookie e só cabeçalhos de uma lista fechada. Rotas que emitem
  tokens dão 404 por aqui; as públicas (cadastro, confirmar e-mail, senha,
  prévia do convite…) vão sem bearer e sem renovar.
- **Renovação** (`lib/session/call-with-session.ts`): sem `cap_at` e com
  `cap_rt` renova antes; 401 `invalid_token`/`session_expired` renova uma vez e
  repete. Renovação recusada → cookies limpos, `401` com
  `x-session-ended: <code>`, e o cliente (`SessionEndedListener`) manda para o
  login. API fora do ar → `502` e os cookies ficam.
- **CSRF**: POST/PUT/PATCH/DELETE exigem `Origin` igual à origem do app (ou
  `Sec-Fetch-Site: same-origin`).
- **IP do cliente**: o `X-Forwarded-For` do navegador é descartado; só o IP de
  uma fonte confiável (variáveis acima) vai para a API.
- **Links dos e-mails** (`/l/verify`, `/l/reset`, `/l/invite`, `/l/login`,
  `/l/forgot-password`) redirecionam para as páginas; elas e as páginas com
  token respondem `Referrer-Policy: no-referrer`. Todas as rotas respondem
  `X-Frame-Options: DENY`, CSP `frame-ancestors 'none'` e
  `X-Content-Type-Options: nosniff` (`lib/security-headers.ts`).
- **No cliente**, `useSession` (TanStack Query, `GET /api/session` → `/me`) é a
  fonte da conta. Sair (`useLogout`) esquece o cache, o estado em memória
  (`ui-store`) e a empresa guardada (`capricorn.company` no localStorage).
- **Erros**: `[locale]/error.tsx` (traduzido, "Tentar de novo" e volta ao
  início) cobre as páginas, inclusive a API fora do ar no layout da área
  logada; `global-error.tsx` cobre o layout raiz.

## i18n

next-intl com `pt-BR` (padrão, sem prefixo), `en` e `es` no prefixo da URL
(`/sign-in`, `/en/sign-in`, `/es/sign-in`). Catálogos em `messages/{pt-BR,en,es}.json`
(o teste `src/i18n/messages.spec.ts` exige as mesmas chaves nos três). Os
códigos de erro da API (`{ code, message }`) viram texto em `common.errors`.

## Pastas e regras

- `src/app/[locale]/(public)/…`: telas de entrada; `(protected)/…`: área logada
  (proxy + conferência no layout). Rotas: `src/app/api/session/*`,
  `src/app/api/backend/[...path]`, `src/app/l/[target]`.
- Componentes usados por uma rota só ficam em `_components` dentro dela; os
  globais em `src/components` (shadcn em `src/components/ui`).
- Dados só por hooks em `src/hooks` (`useQuery`/`useMutation`); componentes não
  chamam axios. Mutações que levam segredo (senha, código, token) usam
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
