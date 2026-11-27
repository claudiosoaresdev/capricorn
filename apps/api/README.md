# @capricorn/api

API do Capricorn em arquitetura hexagonal (ports & adapters). Fastify na borda.
A API na nuvem **não executa código**: os agentes (Mastra + Claude Code) rodam no
`apps/runner`, no computador da pessoa, ligado à API pelo gateway `/runners/connect`.

## Rodando

```bash
docker compose up -d                       # Postgres local (porta 5433), na raiz do repo
npm run db:deploy -w @capricorn/database   # aplica as migrações
cp .env.example .env                       # na raiz; preencha os segredos (openssl rand -base64 32)
npm run dev -w @capricorn/api
```

Em desenvolvimento os e-mails saem pelo Ethereal: cada envio escreve no log
`[mail] <modelo>: https://ethereal.email/message/...` com o link para ver o e-mail.

### Variáveis

Ficam no `.env` da raiz do monorepo (modelo em `.env.example`), lido com `--env-file`.

| Variável                                             | Para quê                                                                                                                    |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                       | Postgres (obrigatória)                                                                                                      |
| `JWT_ACCESS_SECRET`                                  | HS256 do token de acesso, ≥ 32 bytes (obrigatória)                                                                          |
| `CODE_PEPPER`                                        | HMAC dos códigos por e-mail, ≥ 32 bytes (obrigatória)                                                                       |
| `TOTP_ENCRYPTION_KEY`                                | AES-256-GCM dos segredos TOTP, 32 bytes em base64 (obrigatória)                                                             |
| `APP_URL`                                            | Origem do web: base dos links dos e-mails (`/confirm-email`, `/reset-password`, `/invites`, `/sign-in`, `/forgot-password`) |
| `EMAIL_FROM`                                         | Remetente                                                                                                                   |
| `MAIL_TRANSPORT`                                     | `resend`, `ethereal` ou `memory` (padrão por `NODE_ENV`)                                                                    |
| `RESEND_API_KEY` · `ETHEREAL_USER` · `ETHEREAL_PASS` | Credenciais do transporte                                                                                                   |
| `TRUST_PROXY`                                        | `false` (padrão), `true` ou IPs/CIDRs dos proxies: em quem confiar no `X-Forwarded-For` (ver abaixo)                        |
| `HOST` · `PORT` · `LOG_LEVEL` · `CORS_ORIGIN`        | Servidor                                                                                                                    |
| `API_DOCS`                                           | `true`/`false`: Swagger em `/docs` e `/docs/json`. Padrão: ligado fora de produção, desligado em produção                   |

### Rotas

Toda rota exige `Authorization: Bearer <accessToken>`, salvo as marcadas como públicas.
Erros vêm como `{ code, message }` (pt-BR); corpo inválido → 422 `invalid_request` com
`issues`; limite estourado → 429 `rate_limited` com `Retry-After`.

| Rota                                                                                              | Pública                | Limite                                |
| ------------------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------- |
| `POST /auth/signup` → 202                                                                         | sim                    | 10/h por IP                           |
| `POST /auth/verify-email` → 204                                                                   | sim                    |                                       |
| `POST /auth/verify-email/resend` → 202                                                            |                        | 3/h por pessoa                        |
| `POST /auth/login` → 200 (tokens ou `mfaRequired`)                                                | sim                    | 5/15 min e-mail+IP e 20/15 min por IP |
| `POST /auth/login/code/request` → 202                                                             | sim                    | 3/15 min por e-mail e 20/h por IP     |
| `POST /auth/login/code/verify` → 200                                                              | sim                    | 20/15 min por IP                      |
| `POST /auth/refresh` → 200                                                                        | sim                    |                                       |
| `POST /auth/logout` → 204                                                                         |                        |                                       |
| `GET /auth/sessions` · `PATCH`/`DELETE /auth/sessions/:id` · `DELETE /auth/sessions?scope=others` |                        |                                       |
| `POST /auth/password/forgot` → 202                                                                | sim                    | 3/h por e-mail                        |
| `POST /auth/password/reset` → 204                                                                 | sim                    |                                       |
| `POST /auth/password/change` → 200 `{ revoked }`                                                  |                        | 5/15 min por pessoa                   |
| `POST /auth/pairing` → 201 · `GET /auth/pairing/:id`                                              |                        |                                       |
| `POST /auth/pairing/redeem` → 200                                                                 | sim                    | 10/min por IP                         |
| `POST /auth/2fa/setup` · `enable` · `recovery-codes` · `disable`                                  |                        | 5/15 min por pessoa, cada uma         |
| `POST /auth/2fa/verify` → 200                                                                     | sim                    | 20/15 min por IP                      |
| `GET /me` → 200 `{ user, companies, twoFactor: { enabled, recoveryCodesLeft } }`                  |                        |                                       |
| `POST /companies` → 201                                                                           |                        |                                       |
| `POST`/`GET /companies/:companyId/invites` · `DELETE …/invites/:inviteId`                         |                        |                                       |
| `GET /companies/:companyId/memberships` · `PATCH`/`DELETE …/memberships/:membershipId`            |                        |                                       |
| `POST /invites/preview` body `{ token }` → 200 `{ companyName, inviterName, role, email }`        | sim                    | 20/15 min por IP                      |
| `POST /invites/accept` → 200                                                                      | sim (com ou sem token) |                                       |
| `GET /health`                                                                                     | sim                    |                                       |
| `POST /companies/:companyId/projects` `{ name }` → 201 `{ id, name }` (Dono/Admin)                |                        |                                       |
| `GET /runners/connect` (WebSocket do runner; ver "Runners")                                       |                        |                                       |
| `GET /docs` (Swagger UI: `bearerAuth`, tags por módulo e códigos de resposta; só com `API_DOCS`)  | sim                    |                                       |

Todas também passam pelo limite global de 100/min por IP. Os contadores ficam em memória
(uma instância); ao escalar, trocar o store do `@fastify/rate-limit` por Redis.

### Atrás de proxy

Os limites contam por `request.ip`. O navegador (app web), o Electron e o React Native chamam a
API direto. Se ela estiver atrás de um proxy ou balanceador, ele **precisa** repassar o IP do cliente em
`X-Forwarded-For` e a API precisa confiar nele; sem isso todo mundo compartilha o IP do proxy e
um só cliente esgota o limite de todos.

`TRUST_PROXY` aceita:

- `false` (padrão): ignora `X-Forwarded-For`; o IP é o da conexão.
- uma lista de IPs/CIDRs separados por vírgula (ex.: `10.0.0.5` ou `10.0.0.0/8, ::1`): só lê
  `X-Forwarded-For` quando a conexão vem de um desses endereços. **É o que vai em produção**:
  o(s) endereço(s) do proxy/balanceador. Quem chama a API sem passar por ele não consegue
  falsificar o IP mandando o cabeçalho.
- `true`: confia em qualquer um. Só serve quando a API não é alcançável a não ser pelo proxy;
  com cliente direto, qualquer um escolhe o próprio IP e escapa dos limites.

Número de saltos não é aceito: o Fastify o trata como "não confia em ninguém".

### Sessão do web (cookie)

Login, código, duas etapas, convite com conta nova e `POST /auth/refresh` gravam o refresh token
no cookie `cap_refresh` (httpOnly, `SameSite=Lax`, `Secure` em produção, `Path=/auth`, 30 dias) quando
o pedido traz `Origin` igual a uma de `CORS_ORIGIN`; nesse caso o refresh sai do corpo e o access
(15 min) fica só em memória no navegador. `POST /auth/refresh` sem corpo lê o cookie, mas só com
`Origin` liberada (defesa contra CSRF; outra origem ou sem `Origin` → 401). `POST /auth/logout`
revoga a sessão e apaga o cookie. Apps (Electron, React Native) não mandam `Origin` e seguem com o
refresh no corpo, como no spec. O CORS libera só `CORS_ORIGIN`, com `credentials`.

### Runners

`GET /runners/connect` é o WebSocket de saída do `apps/runner` (spec de agentes, 5.2). Autentica o
`Authorization: Bearer` e exige sessão **DESKTOP** (login por senha ou código; o pareamento por QR
cria sessão MOBILE); senão fecha com `4401`. Pessoa sem empresa → `4403`; erro nosso → `1011`.

- `runner.hello` grava o runner (um por sessão) e passa para ele os projetos de empresas em que a
  pessoa é Dono ou Admin; os outros ficam de fora e vão para o Histórico
  (`runner.project_ignored`). Depois reenvia os comandos sem `ack`.
- Cada evento `run.*` é gravado (`RunEvent`, idempotente pelo `id`), aplicado e publicado no
  `RunHub`, e recebe `ack`. Eventos de execução já terminada ou de projeto de outro runner são
  confirmados e ignorados: o chat termina com uma mensagem só do agente.
- O `ack` do runner confirma o comando (só os dele).

O `RunHub` fica em memória (uma instância da API).

## Estrutura

```
src/
├── application/   casos de uso, RunHub e portas
├── adapters/
│   ├── inbound/   http (Fastify) e ws (gateway dos runners)
│   └── outbound/  email, system
├── config/        env.ts e container.ts (composition root)
├── testing/       fakes e o app de teste (auth em memória, e-mail em memória)
└── main.ts
```

Regra de dependência: `adapters → application → domain`. O ESLint barra
imports na direção errada (`no-restricted-imports` em `eslint.config.mjs`).

## Qualidade

```bash
npx turbo run lint check-types test build --filter=@capricorn/api
npm run test:cov -w @capricorn/api   # exige 100% de cobertura
```

Specs ficam ao lado do código (`*.spec.ts`). Portas (só tipos), `main.ts` e
`testing/` ficam fora da cobertura.

## Próximos passos

- Chat com o agente e stream da execução por SSE (marco 1, task 8).
- `/tasks` volta no marco 5, executado pelo runner.
- Adapter inbound de cron (`adapters/inbound/cron/`) para a proatividade.
