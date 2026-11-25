# Autenticação e autorização · Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for
> tracking.

**Goal:** criar os pacotes `@capricorn/authz`, `@capricorn/mailer`, `@capricorn/auth` e `@capricorn/database` e
ligá-los ao `apps/api`, com login por e-mail e senha, refresh rotativo, esqueci a senha, convites, pareamento por QR
e regras CASL de pessoas e agentes.

**Architecture:** hexagonal, como o `apps/api`. `authz` é puro (CASL). `auth` tem domínio, casos de uso e portas, e
uma entrada `@capricorn/auth/node` com os adapters de cripto. `database` implementa as portas com Prisma/Postgres.
`mailer` é genérico. A `api` só compõe e expõe HTTP.

**Tech Stack:** TypeScript 6 (ESM), Node ≥ 24, Fastify 5, Zod 4, Vitest 5, `@casl/ability`, `bcryptjs`,
`jsonwebtoken`, Prisma + PostgreSQL, `resend`, `nodemailer` (Ethereal).

**Spec:** [`docs/superpowers/specs/2026-11-25-autenticacao-autorizacao-design.md`](../specs/2026-11-25-autenticacao-autorizacao-design.md)
— ler inteiro antes da primeira tarefa. Regras de produto: [`docs/produto.md`](../../produto.md).

## Global Constraints

- Node ≥ 24, `"type": "module"`, TypeScript 6, npm workspaces; nada de pnpm/yarn.
- Antes de mexer em `turbo.json`, ler `docs/README.md` do pacote `turbo` instalado e as páginas relevantes
  (`AGENTS.md`).
- Pacotes novos seguem o molde de `packages/design-tokens`: `exports` apontando para `./src/*.ts`, `tsconfig`
  estendendo `@capricorn/typescript-config/library.json`, `eslint.config.mjs` e `vitest.config.mjs` compartilhados,
  scripts `lint`, `check-types`, `test`, `test:cov`.
- Dentro dos pacotes: imports relativos com extensão `.ts`; só sintaxe TypeScript apagável (sem `enum`, sem
  `namespace`, sem parameter properties no construtor), para rodar com type stripping do Node e no Metro/Hermes.
- Cada pacote com regra de camadas no ESLint igual ao `apps/api` (`domain` ← `application` ← `adapters`) e
  cobertura **100%** (lines, functions, statements, branches), excluindo `ports/**` e `testing/**`.
- `@capricorn/authz` sem nenhuma API do Node (`node:*`, `Buffer`, `process`).
- Textos de tela, e-mail e mensagens de erro em pt-BR; nomes no código em inglês.
- Commits em Conventional Commits, em pt-BR, escopo = pacote (`feat(authz): ...`), terminando com
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Valores fixos do spec (usar exatamente):

  | Constante                      | Valor                                                                          |
  | ------------------------------ | ------------------------------------------------------------------------------ |
  | `ACCESS_TOKEN_TTL_SECONDS`     | 900                                                                            |
  | `REFRESH_IDLE_TTL_DAYS`        | 30                                                                             |
  | `SESSION_ABSOLUTE_TTL_DAYS`    | 90                                                                             |
  | `REFRESH_GRACE_SECONDS`        | 30                                                                             |
  | `EMAIL_VERIFICATION_TTL_HOURS` | 24                                                                             |
  | `PASSWORD_RESET_TTL_HOURS`     | 1                                                                              |
  | `INVITE_TTL_DAYS`              | 7                                                                              |
  | `PAIRING_TTL_SECONDS`          | 120                                                                            |
  | `PASSWORD_MIN_CHARS`           | 12 (code points)                                                               |
  | `PASSWORD_MAX_BYTES`           | 72 (UTF-8)                                                                     |
  | `BCRYPT_COST`                  | 12                                                                             |
  | `SECURE_TOKEN_BYTES`           | 32                                                                             |
  | JWT                            | HS256, `iss: "capricorn-api"`, `aud: "capricorn-clients"`, claims `sub`, `sid` |

- Expiração: um token/sessão vale enquanto `now < expiresAt` (no instante `expiresAt` já expirou).

## Review Focus

1. **Duas renovações simultâneas com o mesmo refresh token** chegando ao banco ao mesmo tempo: só uma pode
   rotacionar; a outra cai na janela de graça. Nunca duas cadeias válidas nem revogação falsa. → Task 12
   (`markUsed` atômico) e Task 7 (`markUsed` retornando `false`).
2. **E-mail com espaços e maiúsculas** (`" Ana@Exemplo.COM "`): é a mesma conta em cadastro, login, esqueci a
   senha e convite. → Task 5 (`normalizeEmail`), usado nas Tasks 6, 7, 8 e 9.
3. **Senha com acentos ou emoji**: o mínimo conta caracteres (code points) e o máximo conta bytes. `"ç".repeat(40)`
   (80 bytes) é recusada com `password_too_long`; 12 emoji passam no mínimo. → Task 5.
4. **Revogar sessão de outra pessoa** (`DELETE /auth/sessions/:id` com id alheio): 404, nada muda. → Tasks 7 e 14.
5. **Aceitar convite de empresa da qual já é membro**: 409 `already_member`, sem segundo vínculo. → Tasks 9 e 14.

---

## Mapa de arquivos

```
packages/authz/
  package.json, tsconfig.json, eslint.config.mjs, vitest.config.mjs
  src/index.ts
  src/constants.ts            ROLES, RANKS, RANK_ORDER, AGENT_ACTIONS, RANK_DEFAULT_ACTIONS
  src/types.ts                PersonContext, AgentContext, AppAbility, PersonAction, PersonSubject
  src/person-ability.ts       defineAbilityForPerson
  src/agent-ability.ts        defineAbilityForAgent, decideAgentAction
  src/*.spec.ts

packages/mailer/
  src/index.ts
  src/mailer.ts               Mailer, MailMessage, createMailer
  src/templates/*.ts          um arquivo por modelo + index
  src/transports/in-memory.transport.ts
  src/transports/resend.transport.ts
  src/transports/ethereal.transport.ts

packages/auth/
  src/index.ts                domínio + casos de uso + tipos das portas
  src/node.ts                 entrada @capricorn/auth/node
  src/testing.ts              entrada @capricorn/auth/testing (fakes em memória)
  src/domain/errors.ts        AuthError, AuthErrorCode
  src/domain/policies.ts      constantes + normalizeEmail + validatePassword
  src/domain/entities.ts      User, Session, RefreshToken, VerificationToken, PairingCode, Invite, Membership
  src/application/ports/*.port.ts
  src/application/use-cases/<nome>.use-case.ts (+ .spec.ts)
  src/adapters/crypto/*.ts    bcrypt, jwt, secure token, sha256
  src/testing/*.ts            repositórios em memória, FakeClock, SequentialIds, RecordingEmailSender, RecordingAuditLog

packages/database/
  prisma/schema.prisma, prisma/migrations/**, prisma.config.ts
  src/index.ts                createPrismaClient, repositórios
  src/repositories/prisma-*.repository.ts (+ .int.spec.ts)
  src/testing/global-setup.ts

docker-compose.yml            Postgres local
.github/workflows/ci.yml      serviço Postgres
apps/api/src/config/env.ts, container.ts
apps/api/src/adapters/inbound/http/plugins/authenticate.ts, authorize.ts
apps/api/src/adapters/inbound/http/routes/auth.routes.ts, company.routes.ts, invite.routes.ts
apps/api/src/adapters/inbound/http/error-handler.ts
apps/api/src/adapters/outbound/email/mailer-auth-email-sender.adapter.ts
```

**Fora deste plano** (o spec deixa para outros designs): ligar `decideAgentAction` ao `/tasks`; rotas de projeto,
agentes, exceções e restrições de rank (só o schema entra); telas Electron/React Native; página estática de
`APP_URL`.

---

## Fase 1 · `@capricorn/authz`

### Task 1: Regras dos agentes

**Files:**

- Create: `packages/authz/{package.json,tsconfig.json,eslint.config.mjs,vitest.config.mjs}`
- Create: `packages/authz/src/{index.ts,constants.ts,types.ts,agent-ability.ts}`
- Test: `packages/authz/src/agent-ability.spec.ts`, `packages/authz/src/constants.spec.ts`

**Interfaces:**

- Produces:
  - `type Role = 'owner' | 'admin' | 'member'`; `ROLES: readonly Role[]`
  - `type Rank = 'recruit' | 'operator' | 'specialist' | 'elite' | 'legend'`; `RANKS`; `RANK_ORDER: Record<Rank, number>` (0…4)
  - `type AgentAction = 'read' | 'edit' | 'run_command' | 'push' | 'merge' | 'plan' | 'hire'`; `AGENT_ACTIONS`
  - `RANK_DEFAULT_ACTIONS: Record<Rank, readonly AgentAction[]>` (cumulativo, tabela 6.3 do spec)
  - `interface AgentContext { kind: 'agent'; agentId: string; companyId: string; rank: Rank; projectRestrictions: Readonly<Record<string, readonly AgentAction[]>>; exceptions: readonly { projectId: string; action: AgentAction; grantedAtRank: Rank }[] }`
  - `type AgentAbility = MongoAbility<[AgentAction, 'Project' | ForcedSubject<'Project'> & { id: string }]>`
  - `defineAbilityForAgent(ctx: AgentContext): AgentAbility`
  - `decideAgentAction(ctx: AgentContext, action: AgentAction, projectId: string): 'allow' | 'ask'`

- [ ] **Step 1: Criar o pacote** com `dependencies: { "@casl/ability": "^6" }` e devDeps iguais às de
      `design-tokens`; `vitest.config.mjs` com `mergeConfig` e thresholds 100 como `apps/api/vitest.config.mjs`.
      Rodar `npm install` na raiz. Esperado: `node_modules/@capricorn/authz` existe.

- [ ] **Step 2: Escrever os testes que falham** (`it.each` em tabela):

```ts
// constants.spec.ts
expect(RANK_DEFAULT_ACTIONS.recruit).toEqual(['read'])
expect(RANK_DEFAULT_ACTIONS.specialist).toEqual(['read', 'edit', 'run_command'])
expect(RANK_DEFAULT_ACTIONS.legend).toEqual(['read', 'edit', 'run_command', 'push', 'merge', 'plan', 'hire'])

// agent-ability.spec.ts — ctx base: rank, sem restrições, sem exceções, projectId 'p1'
'operador edita'                                → decideAgentAction(operator, 'edit', 'p1') === 'allow'
'operador faz push → ask'                       → decideAgentAction(operator, 'push', 'p1') === 'ask'
'restrição do projeto remove ação do rank'      → elite + projectRestrictions { p1: ['push'] } → 'push' em p1 'ask', em p2 'allow'
'exceção libera ação acima do rank no projeto'  → operator + exception {p1, run_command, grantedAtRank: operator} → p1 'allow', p2 'ask'
'exceção cai se o rank ficar abaixo do concedido' → recruit + exception {p1, edit, grantedAtRank: operator} → 'ask'
'exceção concedida em rank menor continua válida após subir' → specialist + exception {p1, push, grantedAtRank: operator} → 'allow'
'hire é sempre ask, inclusive para a Lenda'     → decideAgentAction(legend, 'hire', 'p1') === 'ask'
'hire não aceita exceção'                       → elite + exception {p1, hire, grantedAtRank: elite} → 'ask'
'merge aceita exceção'                          → elite + exception {p1, merge, grantedAtRank: elite} → 'allow'
```

- [ ] **Step 3: Rodar** `npm test -w @capricorn/authz`. Esperado: FAIL (módulos inexistentes).

- [ ] **Step 4: Implementar** `constants.ts`, `types.ts` e `agent-ability.ts`. `defineAbilityForAgent` usa
      `AbilityBuilder(createMongoAbility)` nesta ordem (no CASL a regra posterior vence): `can(defaults, 'Project')`;
      `cannot(acoes, 'Project', { id: projectId })` para cada restrição; `can(action, 'Project', { id })` para cada
      exceção com `RANK_ORDER[rank] >= RANK_ORDER[grantedAtRank]`; por último `cannot('hire', 'Project')`.
      `decideAgentAction` = `ability.can(action, subject('Project', { id: projectId })) ? 'allow' : 'ask'`.
      `index.ts` reexporta tudo.

- [ ] **Step 5: Rodar** `npx turbo run lint check-types test:cov --filter=@capricorn/authz`. Esperado: PASS,
      cobertura 100%.

- [ ] **Step 6: Commit** `feat(authz): regras de permissão dos agentes por rank`.

### Task 2: Regras das pessoas

**Files:**

- Create: `packages/authz/src/person-ability.ts`
- Modify: `packages/authz/src/{types.ts,index.ts}`
- Test: `packages/authz/src/person-ability.spec.ts`

**Interfaces:**

- Consumes: `Role` (Task 1).
- Produces:
  - `interface PersonContext { kind: 'person'; userId: string; companyId: string; role: Role; projectIds: readonly string[] }`
  - `type PersonAction = 'manage' | 'read' | 'create' | 'update' | 'delete' | 'approve' | 'reject' | 'revoke' | 'hire' | 'lock' | 'choose'`
  - `type PersonSubject = 'Billing' | 'Company' | 'Project' | 'ProjectMember' | 'Approval' | 'Invite' | 'Membership' | 'Agent' | 'Rank' | 'Legend' | 'PermissionException' | 'ProjectRankRestriction' | 'Budget' | 'AuditLog' | 'ModelRankTable'`
  - `type PersonAbility = MongoAbility<[PersonAction, PersonSubject | ForcedSubject<PersonSubject>]>`
  - `defineAbilityForPerson(ctx: PersonContext): PersonAbility`

- [ ] **Step 1: Escrever os testes que falham**: um `it.each` com a tabela 6.2 do spec inteira
      (papel × ação × sujeito → esperado), mais:

```ts
'membro lê só projeto de que é membro'   → member{projectIds:['p1']}.can('read', subject('Project',{id:'p1'})) true; 'p2' false
'membro aprova só nos seus projetos'     → can('approve', subject('Approval',{projectId:'p1'})) true; p2 false
'admin não altera nem remove Dono'       → admin.can('update', subject('Membership',{role:'owner'})) false; role 'member' true; idem 'delete'
'admin não mexe em cobrança'             → admin.can('manage','Billing') false; owner true
'membro não lê Histórico'                → member.can('read','AuditLog') false
```

- [ ] **Step 2: Rodar** `npm test -w @capricorn/authz`. Esperado: FAIL.
- [ ] **Step 3: Implementar** `defineAbilityForPerson`: owner = `can('manage','all')`; admin = tudo da tabela
      menos `Billing`, com `cannot(['update','delete'],'Membership',{ role: 'owner' })`; member =
      `can('read','Company')`, `can('read','Project',{ id: { $in: projectIds } })`,
      `can(['approve','reject'],'Approval',{ projectId: { $in: projectIds } })`.
- [ ] **Step 4: Rodar** `npx turbo run lint check-types test:cov --filter=@capricorn/authz`. Esperado: PASS, 100%.
- [ ] **Step 5: Commit** `feat(authz): regras de permissão das pessoas por papel`.

---

## Fase 2 · `@capricorn/mailer`

### Task 3: Mailer, modelos e transporte em memória

**Files:**

- Create: `packages/mailer/{package.json,tsconfig.json,eslint.config.mjs,vitest.config.mjs}`
- Create: `packages/mailer/src/{index.ts,mailer.ts}`, `src/templates/{index.ts,email-verification.ts,password-reset.ts,password-changed.ts,account-already-exists.ts,invite.ts,device-paired.ts}`, `src/transports/in-memory.transport.ts`
- Test: `src/mailer.spec.ts`, `src/templates/templates.spec.ts`

**Interfaces:**

- Produces:
  - `type TemplateName = 'email-verification' | 'password-reset' | 'password-changed' | 'account-already-exists' | 'invite' | 'device-paired'`
  - `type TemplateData = { 'email-verification': { name: string; url: string }; 'password-reset': { name: string; url: string }; 'password-changed': { name: string }; 'account-already-exists': { name: string; loginUrl: string; resetUrl: string }; invite: { inviterName: string; companyName: string; role: 'admin' | 'member'; url: string }; 'device-paired': { name: string; deviceName: string } }`
  - `interface MailMessage<T extends TemplateName = TemplateName> { to: string; template: T; data: TemplateData[T] }`
  - `interface RenderedEmail { subject: string; html: string; text: string }`; `renderTemplate<T>(name: T, data: TemplateData[T]): RenderedEmail`
  - `interface MailTransport { deliver(input: { from: string; to: string } & RenderedEmail): Promise<{ id: string; previewUrl?: string }> }`
  - `interface Mailer { send<T extends TemplateName>(message: MailMessage<T>): Promise<{ id: string; previewUrl?: string }> }`
  - `createMailer(options: { transport: MailTransport; from: string }): Mailer`
  - `class InMemoryTransport implements MailTransport { readonly sent: ({ from: string; to: string } & RenderedEmail)[] }`

- [ ] **Step 1: Escrever os testes que falham:**

```ts
'renderiza cada modelo com assunto, html e texto não vazios'   → it.each(TEMPLATE_NAMES)
'link aparece no html e no texto'                              → renderTemplate('password-reset', {name:'Ana', url:'https://x/l/reset?token=abc'}) contém a url nos dois
'escapa html dos dados'                                        → name '<b>' vira '&lt;b&gt;' no html
'convite diz o papel em pt-BR'                                 → role 'admin' → texto contém 'Admin'; 'member' → 'Membro'
'createMailer renderiza e entrega com o remetente'             → InMemoryTransport.sent[0] tem from, to, subject
```

- [ ] **Step 2: Rodar** `npm test -w @capricorn/mailer`. Esperado: FAIL.
- [ ] **Step 3: Implementar.** Modelos em template literal com função `escapeHtml`; textos curtos em pt-BR no tom
      do `produto.md` (sem emoji). Assuntos: "Confirme seu e-mail", "Redefina sua senha", "Sua senha foi
      alterada", "Você já tem uma conta no Capricorn", "{inviterName} convidou você para {companyName}", "Novo
      celular conectado".
- [ ] **Step 4: Rodar** `npx turbo run lint check-types test:cov --filter=@capricorn/mailer`. Esperado: PASS, 100%.
- [ ] **Step 5: Commit** `feat(mailer): modelos de e-mail e transporte em memória`.

### Task 4: Transportes Resend e Ethereal

**Files:**

- Create: `packages/mailer/src/transports/{resend.transport.ts,ethereal.transport.ts}`, `src/create-transport.ts`
- Test: `src/transports/resend.transport.spec.ts`, `src/transports/ethereal.transport.spec.ts`, `src/create-transport.spec.ts`

**Interfaces:**

- Consumes: `MailTransport` (Task 3).
- Produces:
  - `class ResendTransport implements MailTransport` — `constructor(client: Pick<Resend, 'emails'>)`
  - `class EtherealTransport implements MailTransport` — `constructor(deps: { transporter: Pick<Transporter, 'sendMail'>; getPreviewUrl: (info: SentMessageInfo) => string | false })`
  - `createEtherealTransport(credentials?: { user: string; pass: string }): Promise<EtherealTransport>` (sem credenciais usa `nodemailer.createTestAccount()`; host `smtp.ethereal.email`, porta 587)
  - `createTransport(config: { kind: 'resend'; apiKey: string } | { kind: 'ethereal'; user?: string; pass?: string } | { kind: 'memory' }): Promise<MailTransport>`

- [ ] **Step 1: Escrever os testes que falham** com clientes falsos (nada de rede):

```ts
'resend envia from/to/subject/html/text e devolve o id'      → client.emails.send chamado com esses campos; retorno { id: 're_1' }
'resend lança quando a API devolve error'                     → { data: null, error: { message: 'x' } } → rejects.toThrow('x')
'ethereal devolve previewUrl'                                 → getPreviewUrl → 'https://ethereal.email/message/1'
'createTransport memory devolve InMemoryTransport'
```

- [ ] **Step 2: Rodar** `npm test -w @capricorn/mailer`. Esperado: FAIL.
- [ ] **Step 3: Implementar**; adicionar `resend` e `nodemailer` (+ `@types/nodemailer`) às dependências.
      `createEtherealTransport` e o ramo `resend` de `createTransport` ficam fora da cobertura só se dependerem de
      rede; preferir injetar a fábrica para testá-los.
- [ ] **Step 4: Rodar** `npx turbo run lint check-types test:cov --filter=@capricorn/mailer`. Esperado: PASS, 100%.
- [ ] **Step 5: Commit** `feat(mailer): transportes resend e ethereal`.

---

## Fase 3 · `@capricorn/auth`

### Task 5: Domínio, portas, adapters de cripto e fakes

**Files:**

- Create: `packages/auth/{package.json,tsconfig.json,eslint.config.mjs,vitest.config.mjs}` (ESLint com as fronteiras
  de camada do `apps/api`; `exports`: `"."`, `"./node"`, `"./testing"`)
- Create: `src/domain/{errors.ts,policies.ts,entities.ts}`, `src/application/ports/*.port.ts`,
  `src/adapters/crypto/{bcrypt-password-hasher.ts,jwt-access-token-signer.ts,secure-token-generator.ts,sha256-token-digest.ts}`,
  `src/testing/*.ts`, `src/{index.ts,node.ts,testing.ts}`
- Test: `src/domain/policies.spec.ts`, `src/adapters/crypto/*.spec.ts`

**Interfaces:**

- Consumes: `Role`, `PersonContext`, `defineAbilityForPerson` de `@capricorn/authz`.
- Produces:
  - `type AuthErrorCode = 'invalid_credentials' | 'invalid_token' | 'session_expired' | 'session_revoked' | 'refresh_reuse' | 'weak_password' | 'password_too_long' | 'email_not_verified' | 'forbidden' | 'not_found' | 'last_owner' | 'invite_email_mismatch' | 'already_member'`
  - `class AuthError extends Error { readonly code: AuthErrorCode }`
  - `policies.ts`: as constantes de Global Constraints; `normalizeEmail(raw: string): string` (`trim().toLowerCase()`);
    `validatePassword(plain: string): void` (lança `weak_password` / `password_too_long`); `addDays`, `addHours`,
    `addSeconds`, `isExpired(expiresAt: Date, now: Date): boolean` (`now >= expiresAt`)
  - `entities.ts`: tipos `User`, `Company`, `Membership { id; userId; companyId; role: Role; projectIds: string[] }`,
    `Session { id; userId; deviceName; deviceKind: 'desktop' | 'mobile'; createdAt; lastUsedAt; absoluteExpiresAt; revokedAt: Date | null; revokedReason: SessionRevokedReason | null }`,
    `SessionRevokedReason = 'logout' | 'device_removed' | 'password_reset' | 'password_change' | 'refresh_reuse'`,
    `RefreshToken { id; sessionId; tokenHash; createdAt; expiresAt; usedAt: Date | null; replacedById: string | null }`,
    `VerificationToken { id; userId; purpose: 'email_verification' | 'password_reset'; tokenHash; expiresAt; usedAt }`,
    `PairingCode { id; userId; originSessionId; codeHash; expiresAt; usedAt; createdSessionId }`,
    `Invite { id; companyId; email; role: 'admin' | 'member'; projectIds: string[]; tokenHash; invitedById; expiresAt; acceptedAt; revokedAt }`,
    `TokenPair { accessToken: string; refreshToken: string; sessionId: string; expiresIn: 900 }`
  - Portas (cada uma num arquivo `*.port.ts`):
    - `PasswordHasher { hash(plain): Promise<string>; verify(plain, hash): Promise<boolean> }`
    - `AccessTokenSigner { sign(c: { userId; sessionId }): string; verify(token: string): { userId; sessionId } }` (lança `invalid_token`)
    - `SecureTokenGenerator { generate(): string }`; `TokenDigest { digest(token: string): string }`
    - `Clock { now(): Date }`; `IdGenerator { next(): string }`
    - `AuthEmailSender { sendEmailVerification(to, {name, token}); sendPasswordReset(to, {name, token}); sendPasswordChanged(to, {name}); sendAccountAlreadyExists(to, {name}); sendInvite(to, {inviterName, companyName, role, token}); sendDevicePaired(to, {name, deviceName}) }` (todos `Promise<void>`)
    - `AuditLog { record(e: { companyId?: string; actorType: 'person' | 'agent' | 'system'; actorId?: string; action: string; subjectType?: string; subjectId?: string; outcome: 'success' | 'denied' | 'asked'; metadata?: Record<string, unknown>; ip?: string }): Promise<void> }`
    - `UserRepository { findById; findByEmail; create(user: User); update(id, patch: Partial<Pick<User, 'name' | 'passwordHash' | 'emailVerifiedAt' | 'passwordChangedAt'>>) }`
    - `SessionRepository { create; findById; touch(id, at); revoke(id, reason, at); revokeAllForUser(userId, reason, at, exceptSessionId?: string); listActiveForUser(userId, now) }`
    - `RefreshTokenRepository { create; findByHash; markUsed(id, at, replacedById): Promise<boolean> }` (`false` se já estava usado)
    - `VerificationTokenRepository { create; findByHash; markUsed(id, at): Promise<boolean>; invalidateActive(userId, purpose, at) }`
    - `PairingCodeRepository { create; findById; findByHash; markUsed(id, at, createdSessionId): Promise<boolean> }`
    - `InviteRepository { create; findById; findByHash; listPending(companyId, now); revoke(id, at); markAccepted(id, at); invalidatePending(companyId, email, at) }`
    - `MembershipRepository { findById; findByUserAndCompany(userId, companyId); listForUser(userId); create(m: Membership); updateRole(id, role); remove(id); countOwners(companyId) }`
    - `CompanyRepository { findById; createWithOwnerAndCapri(input: { company: Company; ownerMembership: Membership; capriAgentId: string }) }`
  - `interface AuthDeps { users: UserRepository; sessions: SessionRepository; refreshTokens: RefreshTokenRepository; verificationTokens: VerificationTokenRepository; pairingCodes: PairingCodeRepository; invites: InviteRepository; memberships: MembershipRepository; companies: CompanyRepository; audit: AuditLog; passwords: PasswordHasher; accessTokens: AccessTokenSigner; secureTokens: SecureTokenGenerator; digest: TokenDigest; email: AuthEmailSender; clock: Clock; ids: IdGenerator }`
  - `@capricorn/auth/node`: `BcryptPasswordHasher` (custo 12), `JwtAccessTokenSigner(secret: string)`,
    `NodeSecureTokenGenerator` (32 bytes, base64url), `Sha256TokenDigest` (hex).
  - `@capricorn/auth/testing`: `createInMemoryAuthDeps(overrides?)` devolvendo `AuthDeps` com repositórios em memória,
    `FakeClock` (`set(date)`, `advance(ms)`), `SequentialIds`, `RecordingEmailSender` (`.sent`), `RecordingAuditLog`
    (`.events`), `FakePasswordHasher` (prefixo `hashed:`), `FakeAccessTokenSigner`.

- [ ] **Step 1: Escrever os testes que falham:**

```ts
// policies.spec.ts
normalizeEmail(' Ana@Exemplo.COM ') === 'ana@exemplo.com'
validatePassword('curta')                        → AuthError weak_password
validatePassword('😀'.repeat(12))                 → ok (12 code points, 48 bytes)
validatePassword('ç'.repeat(40))                 → AuthError password_too_long (80 bytes)
validatePassword('a'.repeat(72))                 → ok; 'a'.repeat(73) → password_too_long
isExpired(t, t) === true; isExpired(t, t - 1ms) === false

// bcrypt-password-hasher.spec.ts
hash começa com '$2' e contém '$12$'; verify(certo) true; verify(errado) false

// jwt-access-token-signer.spec.ts
verify(sign({userId:'u', sessionId:'s'})) → {userId:'u', sessionId:'s'}
token expirado (jwt.sign com exp no passado) → AuthError invalid_token
token assinado com outro segredo → invalid_token
token com alg 'none' / 'HS512' → invalid_token   // algorithms: ['HS256']
token com aud diferente → invalid_token
new JwtAccessTokenSigner('curto') → lança (segredo < 32 bytes)

// secure-token-generator / sha256
generate() tem 43 caracteres base64url e dois valores diferem; digest('abc') é o sha256 hex conhecido
```

- [ ] **Step 2: Rodar** `npm test -w @capricorn/auth`. Esperado: FAIL.
- [ ] **Step 3: Implementar.** Dependências: `@capricorn/authz`, `bcryptjs`, `jsonwebtoken`, `@types/jsonwebtoken`.
      `JwtAccessTokenSigner.verify` usa `algorithms: ['HS256']`, `issuer`, `audience`.
- [ ] **Step 4: Rodar** `npx turbo run lint check-types test:cov --filter=@capricorn/auth`. Esperado: PASS, 100%.
- [ ] **Step 5: Commit** `feat(auth): domínio, portas e adapters de cripto`.

### Task 6: Cadastro, confirmação de e-mail e empresa

**Files:**

- Create: `src/application/use-cases/{sign-up,verify-email,resend-email-verification,create-company,get-me}.use-case.ts` (+ specs)

**Interfaces:**

- Consumes: `AuthDeps`, `policies`, `AuthError` (Task 5).
- Produces (todas classes com `constructor(deps: AuthDeps)` e `execute`):
  - `SignUp.execute({ name, email, password }): Promise<void>`
  - `VerifyEmail.execute({ token }): Promise<void>`
  - `ResendEmailVerification.execute({ userId }): Promise<void>`
  - `CreateCompany.execute({ userId, name }): Promise<{ companyId: string; membershipId: string }>`
  - `GetMe.execute({ userId }): Promise<{ user: { id; name; email; emailVerified: boolean }; companies: { companyId; name; role: Role; projectIds: string[] }[] }>`

- [ ] **Step 1: Escrever os testes que falham:**

```ts
'cadastro cria usuário não confirmado e envia link'     → user.emailVerifiedAt null; sent[0] email-verification; token salvo só como hash
'cadastro normaliza o e-mail'                           → ' Ana@X.com ' grava 'ana@x.com'
'cadastro com e-mail existente não cria nem lança'      → resolve void; sent[0] account-already-exists; 1 usuário só
'cadastro recusa senha fraca'                           → rejects AuthError weak_password
'confirmação marca emailVerifiedAt e consome o token'   → segundo uso → invalid_token
'confirmação expirada (24 h)'                           → clock.advance(24h) → invalid_token
'reenvio invalida o token anterior'                     → token antigo → invalid_token; novo funciona
'criar empresa cria Company, Membership owner e Capri'  → createWithOwnerAndCapri chamado com role 'owner'
'GetMe lista empresas com papel e projectIds'
'audit: auth.signup, auth.email_verified, company.created'
```

- [ ] **Step 2: Rodar** `npm test -w @capricorn/auth`. Esperado: FAIL.
- [ ] **Step 3: Implementar.** Token = `SecureTokenGenerator.generate()`; gravar `TokenDigest.digest(token)`; mandar
      o token em claro só ao `AuthEmailSender`.
- [ ] **Step 4: Rodar** `npx turbo run lint check-types test:cov --filter=@capricorn/auth`. Esperado: PASS, 100%.
- [ ] **Step 5: Commit** `feat(auth): cadastro, confirmação de e-mail e criação de empresa`.

### Task 7: Login, refresh, saída e aparelhos

**Files:**

- Create: `src/application/use-cases/{login,refresh-session,logout,list-sessions,revoke-session,authenticate-access-token}.use-case.ts` (+ specs)
- Create: `src/application/issue-token-pair.ts` (função interna compartilhada)

**Interfaces:**

- Consumes: Task 5.
- Produces:
  - `Login.execute({ email, password, deviceName, ip? }): Promise<TokenPair>` (sempre `deviceKind: 'desktop'`)
  - `RefreshSession.execute({ refreshToken }): Promise<TokenPair>`
  - `Logout.execute({ sessionId }): Promise<void>`
  - `ListSessions.execute({ userId, currentSessionId }): Promise<{ id; deviceName; deviceKind; lastUsedAt; current: boolean }[]>`
  - `RevokeSession.execute({ userId, sessionId }): Promise<void>` (sessão de outro usuário → `not_found`)
  - `AuthenticateAccessToken.execute({ accessToken }): Promise<{ userId: string; sessionId: string }>`
  - `issueTokenPair(deps, session: Session, now: Date): Promise<TokenPair>` — refresh `expiresAt = min(now + 30 d, session.absoluteExpiresAt)`

- [ ] **Step 1: Escrever os testes que falham:**

```ts
'login certo cria sessão desktop com teto de 90 d e devolve par'
'login com senha errada e com e-mail inexistente dão o mesmo invalid_credentials'
'login com e-mail inexistente ainda chama hasher.verify (tempo constante)'   → spy chamado 1x
'login funciona com e-mail não confirmado'
'refresh rotaciona: token antigo marcado usado, novo diferente, sessão tocada'
'refresh reusado dentro de 30 s emite outro par sem revogar'                  → advance(29s)
'refresh reusado após 30 s revoga a sessão (refresh_reuse) e audita'          → advance(31s); session.revokedReason 'refresh_reuse'
'markUsed false (corrida) cai na janela de graça'                             → repo fake força false
'refresh inativo 30 d → session_expired'; 'sessão além de 90 d → session_expired' mesmo com refresh novo
'refresh de sessão revogada → session_revoked'; 'refresh desconhecido → invalid_token'
'AuthenticateAccessToken recusa sessão revogada mesmo com JWT válido'
'RevokeSession de sessão alheia → not_found e nada muda'
'audit: auth.login (success e denied), auth.logout, auth.session_revoked, auth.refresh_reuse'
```

- [ ] **Step 2: Rodar** `npm test -w @capricorn/auth`. Esperado: FAIL.
- [ ] **Step 3: Implementar** `RefreshSession` com esta ordem de decisão (o resto os testes determinam):

```
t = findByHash(digest(token))            ausente → invalid_token
s = findById(t.sessionId)                 revogada → session_revoked; isExpired(s.absoluteExpiresAt) → session_expired
t.usedAt == null:
    isExpired(t.expiresAt) → session_expired
    ok = markUsed(t.id, now, novoId);  ok → emitir par e touch;  !ok → tratar como usado agora
t.usedAt != null:
    now - usedAt <= 30 s → emitir par novo (t continua usado)
    senão → revoke(s, 'refresh_reuse'), audit, lançar refresh_reuse
```

- [ ] **Step 4: Rodar** `npx turbo run lint check-types test:cov --filter=@capricorn/auth`. Esperado: PASS, 100%.
- [ ] **Step 5: Commit** `feat(auth): login, refresh rotativo e sessões por aparelho`.

### Task 8: Esqueci, redefinir e trocar senha

**Files:**

- Create: `src/application/use-cases/{forgot-password,reset-password,change-password}.use-case.ts` (+ specs)

**Interfaces:**

- Produces:
  - `ForgotPassword.execute({ email }): Promise<void>` (nunca lança para e-mail inexistente)
  - `ResetPassword.execute({ token, newPassword }): Promise<void>`
  - `ChangePassword.execute({ userId, sessionId, currentPassword, newPassword }): Promise<void>`

- [ ] **Step 1: Escrever os testes que falham:**

```ts
'forgot com e-mail inexistente resolve sem enviar nada'
'forgot envia password-reset e invalida pedido anterior'        → token antigo → invalid_token
'reset expira em 1 h'                                           → advance(1h) → invalid_token
'reset é uso único'
'reset troca o hash, revoga TODAS as sessões (password_reset) e envia password-changed'
'reset confirma o e-mail se não estava confirmado'
'reset valida a senha nova'                                     → weak_password
'change exige senha atual'                                      → invalid_credentials
'change revoga as outras sessões (password_change) e mantém a atual'
'audit: auth.password_reset_requested (só quando existe), auth.password_reset, auth.password_changed'
```

- [ ] **Step 2: Rodar.** Esperado: FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** `npx turbo run lint check-types test:cov --filter=@capricorn/auth`. Esperado: PASS, 100%.
- [ ] **Step 5: Commit** `feat(auth): esqueci, redefinir e trocar senha`.

### Task 9: Convites e vínculos

**Files:**

- Create: `src/application/use-cases/{create-invite,revoke-invite,list-invites,accept-invite,change-member-role,remove-member}.use-case.ts` (+ specs)

**Interfaces:**

- Consumes: `PersonContext`, `defineAbilityForPerson` (Task 2).
- Produces (o ator chega como `actor: PersonContext`; o caso de uso monta a ability e lança `forbidden`):
  - `CreateInvite.execute({ actor, email, role: 'admin' | 'member', projectIds }): Promise<{ inviteId: string }>`
  - `RevokeInvite.execute({ actor, inviteId })`; `ListInvites.execute({ actor })`
  - `AcceptInvite.execute(input: { token; newUser: { name; password }; deviceName } | { token; userId }): Promise<{ membershipId: string; tokens?: TokenPair }>`
  - `ChangeMemberRole.execute({ actor, membershipId, role: Role })`; `RemoveMember.execute({ actor, membershipId })`

- [ ] **Step 1: Escrever os testes que falham:**

```ts
'membro não convida'                                → forbidden
'convidar exige e-mail confirmado do ator'          → email_not_verified
'convite envia e-mail com token; reenviar invalida o anterior'
'convite expira em 7 d'                             → advance(7d) → invalid_token
'aceitar sem conta cria usuário já confirmado, vínculo com projectIds e sessão desktop'
'aceitar com conta exige mesmo e-mail'              → invite_email_mismatch
'aceitar já sendo membro'                           → already_member, sem novo vínculo
'convite revogado → invalid_token'
'admin não promove a Dono'                          → forbidden; Dono promove → ok
'não rebaixa nem remove o último Dono'              → last_owner
'admin não altera nem remove Dono'                  → forbidden
'audit: invite.created, invite.revoked, invite.accepted, membership.role_changed, membership.removed'
```

- [ ] **Step 2: Rodar.** Esperado: FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** `npx turbo run lint check-types test:cov --filter=@capricorn/auth`. Esperado: PASS, 100%.
- [ ] **Step 5: Commit** `feat(auth): convites e gestão de vínculos`.

### Task 10: Pareamento do celular

**Files:**

- Create: `src/application/use-cases/{start-pairing,redeem-pairing,get-pairing-status}.use-case.ts` (+ specs)

**Interfaces:**

- Produces:
  - `StartPairing.execute({ userId, sessionId }): Promise<{ pairingId: string; code: string; expiresAt: Date }>`
  - `RedeemPairing.execute({ code, deviceName }): Promise<TokenPair>` (cria `Session` `mobile`)
  - `GetPairingStatus.execute({ userId, pairingId }): Promise<{ status: 'pending' | 'paired' | 'expired'; deviceName?: string }>`

- [ ] **Step 1: Escrever os testes que falham:**

```ts
'código vale 120 s'                       → advance(120s) → invalid_token; advance(119s) → ok
'código é uso único'                      → segundo redeem → invalid_token
'redeem cria sessão mobile da mesma pessoa e envia device-paired'
'status pending → paired com deviceName'; 'status de pareamento alheio → not_found'
'audit: auth.device_paired'
```

- [ ] **Step 2–4:** rodar (FAIL), implementar, rodar `npx turbo run lint check-types test:cov --filter=@capricorn/auth` (PASS, 100%).
- [ ] **Step 5: Commit** `feat(auth): pareamento do celular por código`.

---

## Fase 4 · `@capricorn/database`

### Task 11: Prisma, schema e Postgres local

**Files:**

- Create: `packages/database/{package.json,tsconfig.json,eslint.config.mjs,vitest.config.mjs,prisma.config.ts}`, `prisma/schema.prisma`, `prisma/migrations/**`, `src/{index.ts,client.ts}`
- Create: `docker-compose.yml` (raiz)
- Modify: `.github/workflows/ci.yml`, `turbo.json`, `.gitignore` (cliente gerado)

**Interfaces:**

- Produces: `createPrismaClient(databaseUrl: string): PrismaClient`; tipos gerados do Prisma.

- [ ] **Step 1: Seguir a skill `prisma-orm-setup`** para a versão atual do Prisma (gerador, `prisma.config.ts`,
      driver adapter `@prisma/adapter-pg` se a versão exigir). Cliente gerado dentro do pacote, ignorado no git e
      gerado no `postinstall`/`build`.
- [ ] **Step 2: Escrever `schema.prisma`** exatamente como a seção 8 do spec, com estas traduções: enums
      Prisma em maiúsculas (`OWNER`, `RECRUIT`…); `revokedReason` de `Session` e `AgentPermissionException` como
      `String`; relações e `onDelete: Cascade` de `Session → RefreshToken`, `User → Session`,
      `Membership → ProjectMember`.
- [ ] **Step 3: `docker-compose.yml`** com `postgres:17`, porta `5433:5432`, bancos `capricorn` e `capricorn_test`
      (script de init), volume nomeado. `DATABASE_URL` em `packages/database/.env.example` e `apps/api/.env.example`.
- [ ] **Step 4: Gerar a migração** com `npx prisma migrate dev --create-only --name init`; acrescentar à mão:

```sql
CREATE UNIQUE INDEX "Agent_one_legend_per_company" ON "Agent" ("companyId") WHERE "rank" = 'LEGEND';
```

      Aplicar com `npx prisma migrate dev`. Esperado: "Your database is now in sync".

- [ ] **Step 5: Turbo e CI.** Ler os docs do turbo instalado sobre variáveis de ambiente e declarar `DATABASE_URL`
      nas tarefas `test`/`test:cov` (modo estrito). No `ci.yml`, serviço `postgres:17` com `capricorn_test` e
      `DATABASE_URL` no job, mais `npx prisma migrate deploy` antes dos testes.
- [ ] **Step 6: Rodar** `docker compose up -d && npx turbo run lint check-types --filter=@capricorn/database`.
      Esperado: PASS.
- [ ] **Step 7: Commit** `feat(database): schema prisma e postgres local`.

### Task 12: Repositórios Prisma

**Files:**

- Create: `packages/database/src/repositories/prisma-{user,session,refresh-token,verification-token,pairing-code,invite,membership,company,audit-log}.repository.ts`
- Create: `src/testing/global-setup.ts` (roda `prisma migrate reset --force --skip-seed` no `capricorn_test`), `src/create-prisma-auth-repositories.ts`
- Test: `src/repositories/*.int.spec.ts`

**Interfaces:**

- Consumes: portas de `@capricorn/auth` (Task 5).
- Produces: `createPrismaAuthRepositories(prisma: PrismaClient): Pick<AuthDeps, 'users' | 'sessions' | 'refreshTokens' | 'verificationTokens' | 'pairingCodes' | 'invites' | 'memberships' | 'companies' | 'audit'>`

- [ ] **Step 1: Escrever os testes de integração que falham** (cada spec limpa as tabelas no `beforeEach`):

```ts
'markUsed é atômico'                          → Promise.all([markUsed(id), markUsed(id)]) → exatamente um true
'findByEmail usa o e-mail normalizado'
'revokeAllForUser respeita exceptSessionId'
'createWithOwnerAndCapri é transacional'      → segunda Capri LEGEND na mesma empresa falha e não deixa Company órfã
'membership devolve projectIds'; 'countOwners'
'mapeia enums Prisma ↔ domínio'               → 'OWNER' ↔ 'owner', 'DESKTOP' ↔ 'desktop'
```

- [ ] **Step 2: Rodar** `npm test -w @capricorn/database`. Esperado: FAIL.
- [ ] **Step 3: Implementar.** `markUsed` via `updateMany({ where: { id, usedAt: null } })` e `count === 1`.
- [ ] **Step 4: Rodar** `npx turbo run lint check-types test:cov --filter=@capricorn/database`. Esperado: PASS, 100%.
- [ ] **Step 5: Commit** `feat(database): repositórios prisma das portas de auth`.

---

## Fase 5 · `apps/api`

### Task 13: Configuração, plugins de autenticação e autorização

**Files:**

- Modify: `apps/api/src/config/env.ts` (+ spec), `apps/api/.env.example`, `apps/api/package.json`
- Create: `src/adapters/inbound/http/plugins/{authenticate.ts,authorize.ts}` (+ specs), `src/adapters/inbound/http/error-handler.ts` (+ spec)
- Modify: `src/adapters/inbound/http/build-app.ts`

**Interfaces:**

- Consumes: `AuthenticateAccessToken` (Task 7), `MembershipRepository`, `defineAbilityForPerson`.
- Produces:
  - `AppConfig` ganha `databaseUrl`, `jwtAccessSecret` (≥ 32 bytes, validado no Zod), `appUrl`, `emailFrom`,
    `mailTransport: 'resend' | 'ethereal' | 'memory'` (padrão: production→resend, development→ethereal,
    test→memory), `resendApiKey?` (obrigatório se `resend`), `etherealUser?`, `etherealPass?`, `trustProxy: boolean`.
  - `request.auth: { userId: string; sessionId: string }` (decorator do plugin `authenticate`; rota com
    `config: { public: true }` pula)
  - `request.person: PersonContext` e `request.ability: PersonAbility` (plugin `authorize`, só em
    `/companies/:companyId/*`; sem vínculo → 404)
  - `mapAuthErrorToStatus(code: AuthErrorCode): number` — `invalid_credentials|invalid_token|session_expired|session_revoked|refresh_reuse` 401; `forbidden` 403; `not_found` 404; `last_owner|already_member` 409; `weak_password|password_too_long|email_not_verified|invite_email_mismatch` 422. Corpo `{ code, message }`.

- [ ] **Step 1: Escrever os testes que falham** (`app.inject`, deps de `@capricorn/auth/testing`):

```ts
'env: JWT_ACCESS_SECRET curto falha'; 'env: resend sem RESEND_API_KEY falha'; 'env: padrão por NODE_ENV'
'sem Authorization → 401'; 'Bearer inválido → 401 invalid_token'; 'sessão revogada → 401 session_revoked'
'rota pública passa sem token'
'empresa sem vínculo → 404'; 'membro em projeto alheio → 403 forbidden'
'cada AuthErrorCode vira o status da tabela'      → it.each
```

- [ ] **Step 2: Rodar** `npm test -w @capricorn/api`. Esperado: FAIL.
- [ ] **Step 3: Implementar.** `Fastify({ trustProxy: config.trustProxy })`. Antes, confirmar que `tsc -p
  tsconfig.build.json` e `node dist/main.js` aceitam importar pacotes que exportam `.ts`; se não aceitarem, parar
      e reportar (não improvisar build nos pacotes).
- [ ] **Step 4: Rodar** `npx turbo run lint check-types test:cov build --filter=@capricorn/api`. Esperado: PASS, 100%.
- [ ] **Step 5: Commit** `feat(api): autenticação e autorização por requisição`.

### Task 14: Rotas, e-mail e composição

**Files:**

- Create: `src/adapters/inbound/http/routes/{auth.routes.ts,company.routes.ts,invite.routes.ts}` (+ specs)
- Create: `src/adapters/outbound/email/mailer-auth-email-sender.adapter.ts` (+ spec)
- Modify: `src/config/container.ts` (+ spec), `src/main.ts`, `src/adapters/inbound/http/routes/{message,task}.routes.ts`, `apps/api/README.md`

**Interfaces:**

- Consumes: todos os casos de uso (Tasks 6–10), `createPrismaAuthRepositories` (Task 12), `createMailer`/`createTransport` (Tasks 3–4).
- Produces:
  - `MailerAuthEmailSender implements AuthEmailSender` — `constructor(mailer: Mailer, appUrl: string)`; links
    `${appUrl}/l/verify?token=…`, `/l/reset?token=…`, `/l/invite?token=…`.
  - `ContainerOverrides` ganha `authDeps?: AuthDeps` e `mailTransport?: MailTransport`.
  - Rotas (Zod nos corpos; respostas sem `passwordHash` nem hashes de token):

    | Método e rota                                                     | Caso de uso                               | Sucesso         | Pública                          | Limite                                |
    | ----------------------------------------------------------------- | ----------------------------------------- | --------------- | -------------------------------- | ------------------------------------- |
    | `POST /auth/signup`                                               | SignUp                                    | 202             | sim                              | 10/h IP                               |
    | `POST /auth/verify-email`                                         | VerifyEmail                               | 204             | sim                              | —                                     |
    | `POST /auth/verify-email/resend`                                  | ResendEmailVerification                   | 202             | não                              | 3/h usuário                           |
    | `POST /auth/login`                                                | Login                                     | 200             | sim                              | 5/15 min e-mail+IP **e** 20/15 min IP |
    | `POST /auth/refresh`                                              | RefreshSession                            | 200             | sim                              | —                                     |
    | `POST /auth/logout`                                               | Logout                                    | 204             | não                              | —                                     |
    | `GET /auth/sessions` · `DELETE /auth/sessions/:id`                | ListSessions · RevokeSession              | 200 · 204       | não                              | —                                     |
    | `POST /auth/password/forgot`                                      | ForgotPassword                            | 202             | sim                              | 3/h e-mail                            |
    | `POST /auth/password/reset`                                       | ResetPassword                             | 204             | sim                              | —                                     |
    | `POST /auth/password/change`                                      | ChangePassword                            | 204             | não                              | —                                     |
    | `POST /auth/pairing` · `GET /auth/pairing/:id`                    | StartPairing · GetPairingStatus           | 201 · 200       | não                              | —                                     |
    | `POST /auth/pairing/redeem`                                       | RedeemPairing                             | 200             | sim                              | 10/min IP                             |
    | `GET /me`                                                         | GetMe                                     | 200             | não                              | —                                     |
    | `POST /companies`                                                 | CreateCompany                             | 201             | não                              | —                                     |
    | `POST/GET /companies/:companyId/invites` · `DELETE …/invites/:id` | CreateInvite · ListInvites · RevokeInvite | 201 · 200 · 204 | não                              | —                                     |
    | `PATCH/DELETE /companies/:companyId/memberships/:id`              | ChangeMemberRole · RemoveMember           | 204             | não                              | —                                     |
    | `POST /invites/accept`                                            | AcceptInvite                              | 200             | sim (com ou sem token de acesso) | —                                     |

- [ ] **Step 1: Escrever os testes que falham** (`app.inject`, `InMemoryTransport`, `createInMemoryAuthDeps`):

```ts
'fluxo completo: signup 202 → login 200 → /me 200 → POST /companies 201 → convite → e-mail em memória com /l/invite?token='
'signup com e-mail existente responde igual (202, mesmo corpo)'
'login 6ª tentativa no mesmo e-mail+IP em 15 min → 429 com Retry-After'
'forgot 4º pedido na hora → 429; respostas 202 idênticas para e-mail existente e inexistente'
'pairing: start → redeem → status paired'
'DELETE /auth/sessions/:id alheio → 404'
'aceitar convite já sendo membro → 409 already_member'
'/messages e /tasks sem token → 401; com token → comportamento atual'
'nenhuma resposta contém passwordHash ou tokenHash'
```

- [ ] **Step 2: Rodar** `npm test -w @capricorn/api`. Esperado: FAIL.
- [ ] **Step 3: Implementar.** Limites com `@fastify/rate-limit` por rota (`config.rateLimit` com `keyGenerator`); no
      login, as duas regras via `fastify.rateLimit(...)` em `onRequest`. `main.ts` monta Prisma + mailer reais pelo
      `AppConfig`. Atualizar o README da API (rotas, variáveis, `docker compose up -d`).
- [ ] **Step 4: Rodar** `npx turbo run lint check-types test:cov build --filter=@capricorn/api`. Esperado: PASS, 100%.
- [ ] **Step 5: Rodar à mão:** `docker compose up -d`, `npm run dev -w @capricorn/api`, `POST /auth/signup` e
      conferir no log a `previewUrl` do Ethereal com o link. Esperado: e-mail visível no Ethereal.
- [ ] **Step 6: Commit** `feat(api): rotas de autenticação, convites e empresa`.

### Task 15: Verificação final e revisão de segurança

- [ ] **Step 1: Rodar** `npm run format:check && npx turbo run lint check-types test:cov build`. Esperado: tudo PASS.
- [ ] **Step 2: Revisão OWASP** com a skill `owasp-security` sobre `packages/auth`, `packages/database` e as rotas
      novas da API. Corrigir o que for real (com teste) ou registrar no spec por que não se aplica.
- [ ] **Step 3: Conferir o spec** item a item (seções 6, 7, 9 e 10) contra o código; atualizar o spec onde a
      implementação decidiu algo que ele deixava ao builder.
- [ ] **Step 4: Commit** `docs: registra decisões de implementação de auth`.
