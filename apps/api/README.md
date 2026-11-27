# @capricorn/api

API do agente pessoal em arquitetura hexagonal (ports & adapters). Fastify na
borda; Claude Code (modo não interativo) como executor de tarefas; o cérebro
conversacional é um stub (`EchoAgentBrain`) até o Mastra entrar.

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
| `CLAUDE_BIN` · `CLAUDE_WORKDIR`                      | Executor do Claude Code                                                                                                     |
| `AGENT_ALLOWED_EMAILS`                               | E-mails (separados por vírgula) que podem usar `/messages` e `/tasks`; vazio (padrão) = ninguém                             |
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
| `POST /messages` · `POST /tasks` · `POST /tasks/:id/approval` (ver "Agentes")                     |                        |                                       |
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

### Agentes

`/messages` e `/tasks*` rodam o Claude Code no host. Além do token, exigem e-mail confirmado e
presente em `AGENT_ALLOWED_EMAILS` (comparado sem diferenciar caixa nem espaços). Fora disso → 403
`{ code: 'forbidden', message: 'Você não tem acesso aos agentes.' }`, a mesma resposta para não
confirmado e fora da lista. A lista vem vazia por padrão em todo ambiente: ninguém usa os agentes
até alguém ser liberado (mudar a lista pede restart).

Tarefas só com ferramentas de leitura (`Read`, `Grep`, `Glob`) executam na hora.
Qualquer outra (`Edit`, `Bash`...) fica `pending_approval` até o `POST
/tasks/:id/approval`.

## Estrutura

```
src/
├── domain/        núcleo puro (entidades, value objects, política de risco)
├── application/   casos de uso + portas (inbound/outbound)
├── adapters/
│   ├── inbound/   http (Fastify)
│   └── outbound/  claude-code, mastra, chat, persistence, system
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

- `MastraAgentBrain` em `adapters/outbound/mastra/` e troca no container.
- Repositório persistente (Prisma) no lugar do `InMemoryTaskRepository` (auth já usa Prisma).
- Notificador real (Telegram/Slack) no lugar do `LogNotifier`.
- Adapter inbound de cron (`adapters/inbound/cron/`) para a proatividade.
- Rodar o Claude Code dentro do container de `apps/runner/sandbox/`.
