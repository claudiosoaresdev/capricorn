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
`CORS_ORIGIN` precisa incluí-la (o navegador chama a API direto).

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

| Variável             | Para quê                                                                                                                                                                                  |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `API_URL`            | Base da API para o servidor do Next (padrão `http://localhost:3333`): next-auth (login, duas etapas, convite, renovação) e o `/me` dos layouts.                                           |
| `PUBLIC_API_URL`     | URL da API que o navegador e o celular alcançam: o axios do navegador chama aqui e ela vai no QR do pareamento (`capricorn://pair?code=…&api=…`). Vazia = `API_URL`.                      |
| `AUTH_SECRET`        | Segredo do next-auth (criptografa o cookie da sessão). Obrigatório para subir; gere com `openssl rand -base64 32`.                                                                        |
| `TRUSTED_IP_HEADER`  | Cabeçalho com o IP do cliente gravado pela plataforma (ex.: `x-real-ip` na Vercel). Vai como `X-Forwarded-For` nas chamadas que o servidor do Next faz em nome do navegador (login etc.). |
| `TRUSTED_PROXY_HOPS` | Ou: quantos proxies confiáveis ficam na frente do Next; o IP é a n-ésima entrada da direita do `X-Forwarded-For`.                                                                         |

Use no máximo uma de `TRUSTED_IP_HEADER` e `TRUSTED_PROXY_HOPS`. Sem nenhuma,
os logins (que passam pelo servidor do Next) chegam à API com o IP do servidor
web e os limites por IP do login, do código por e-mail e das duas etapas
passam a valer para todos juntos. Em produção o servidor avisa isso ao subir
(`src/instrumentation.ts`). Na API, `TRUST_PROXY` recebe o IP/CIDR deste
servidor (ver o README da API). As demais chamadas vão do navegador direto à
API, com o IP real.

As variáveis ficam no `.env` da raiz do monorepo (o `next.config.ts` o carrega) e são validadas com `@t3-oss/env-nextjs` no pacote `@capricorn/env` (`@capricorn/env/web`); valor inválido derruba
o build.

## Sessão (next-auth)

A sessão é do [next-auth](https://authjs.dev) v5 (`src/auth.ts`), com
estratégia JWT: um cookie criptografado e httpOnly (`authjs.session-token`,
`SameSite=Lax`, `Secure` em produção, 30 dias) guarda o access token, o
refresh token e o vencimento. As rotas do next-auth ficam em `/auth/*`
(`src/app/auth/[...nextauth]/route.ts`, a única rota de servidor do app: ela
não repassa nada da API).

```
navegador
  ├─ login ─────► signIn('credentials') ─► /auth/callback/credentials
  │                 └─ authorize (servidor) ─► API: /auth/login, /auth/login/code/verify,
  │                                            /auth/2fa/verify, /invites/accept (conta nova)
  ├─ páginas ───► proxy.ts ─ auth() renova o access perto de vencer e grava o cookie novo
  │                 │        página protegida sem sessão → /sign-in?next=…&reason=…
  │                 └─► (protected)/layout.tsx: GET /me com o access → 401 → login?reason=…
  └─ dados ─────► axios (Bearer = access da sessão) ─► API (PUBLIC_API_URL), direto
```

- **Login** (`lib/auth/credentials.ts`): o provider Credentials recebe um
  `kind` (`password`, `code`, `two-factor`, `invite`) e chama a rota da API
  certa. Erro da API → `CredentialsSignin` com o código (`invalid_credentials`,
  `rate_limited:<segundos>`…), que o cliente transforma em `SignInError`
  (`lib/auth/sign-in.ts`). Com duas etapas, o desafio fica no cookie httpOnly
  `cap_mfa` (path `/auth`, 5 min) e o login responde `mfa_required`.
- **Renovação** (`lib/auth/jwt.ts`): no callback `jwt`, com menos de 60 s para
  o access (15 min) vencer, troca o refresh token em `POST /auth/refresh`
  (opaco e rotativo; trocas simultâneas no processo compartilham uma chamada,
  `lib/auth/refresh.ts`). Recusa da API → a sessão fica só com `error` e o
  proxy/cliente mandam para o login com o motivo. API fora do ar → nada muda.
- **No navegador**, a sessão só traz o access token e o vencimento; o refresh
  nunca sai do servidor. `lib/api/access-token.ts` guarda o access em memória
  e pede a sessão de novo perto de vencer; o axios (`lib/api/client.ts`) põe o
  `Authorization: Bearer`, e um 401 `invalid_token`/`session_expired` força a
  renovação (`POST /auth/session` com `{ refresh: true }`) e repete uma vez.
  `session_revoked` ou renovação recusada → `SessionEndedListener` sai do
  next-auth e manda ao login. Rotas públicas da API (cadastro, confirmar
  e-mail, senha, código, prévia do convite) vão sem Bearer.
- **CSRF**: o next-auth protege as próprias rotas (token CSRF de cookie duplo).
  A API não usa cookies (só Bearer), então não há CSRF a proteger nela; o CORS
  da API libera só `CORS_ORIGIN`.
- **Links dos e-mails** apontam direto para as páginas (`/confirm-email`,
  `/reset-password` e `/invites` com `?token=`, `/sign-in`,
  `/forgot-password`); as páginas com token respondem
  `Referrer-Policy: no-referrer`. Todas as rotas respondem
  `X-Frame-Options: DENY`, CSP `frame-ancestors 'none'` e
  `X-Content-Type-Options: nosniff` (`lib/security-headers.ts`).
- **No cliente**, `useSession` (TanStack Query, `GET /me`) é a fonte da conta.
  Sair (`useLogout`) chama `POST /auth/logout` na API, sai do next-auth e
  esquece o cache, o estado em memória (`ui-store`) e a empresa guardada
  (`capricorn.company` no localStorage).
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
  (proxy + conferência no layout). Única rota de servidor:
  `src/app/auth/[...nextauth]` (next-auth); todo o resto do backend é a API.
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
