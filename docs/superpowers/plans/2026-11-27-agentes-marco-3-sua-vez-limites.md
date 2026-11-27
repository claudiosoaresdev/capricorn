# Agentes · Marco 3 (Sua vez e limites) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pedidos "Sua vez" de verdade (a Capri propõe uma contratação, uma pessoa aprova, recusa ou desfaz, e o
pedido expira em 24 h) e limites mensais em dólar para a empresa e para cada squad, com aviso em 80% e
"Sem crédito" em 100%.

**Architecture:** A Capri ganha a tool `propose_hire` pela mesma ponte MCP da `update_profile`; o runner manda
`approval.requested` pelo outbox e não espera a decisão. A API grava um `ApprovalRequest`, sorteia o candidato
(nome, rosto, personalidade), deixa decidir quem pode aprovar no projeto e, depois de passar a janela de Desfazer
de 30 s, um varredor da API executa a contratação. Os limites são `SpendingLimit` (empresa e squad); o gasto é a
soma de `Run.costUsd` no mês do fuso da empresa, e a API recusa mensagem nova com 402 quando o limite bate 100%.

**Tech Stack:** Fastify 5, Prisma 7 (Postgres), zod, Mastra + `ai-sdk-provider-claude-code` (ponte MCP),
Next 16 + TanStack Query + shadcn customizado conforme o Paper, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-26-agentes-design.md` (§15 Sua vez e limites, §14.1 códigos de erro,
"Decisões do marco 3"). Regras de produto: `docs/produto.md` (Aprovações, Dinheiro e limites). Telas e textos
exatos: Paper, arquivo **Capricorn**, páginas "Agentes - Sua vez (aprovações)" e "Agentes - Limites do mês"
(artboard "E · Regras e textos" de cada uma) e "Agentes - Contratar agente" (artboard
"Contratar · Sua vez · Aguardando aprovação").

## Global Constraints

- Tudo do repo: Node ≥ 24, ESM, TS 6, hexagonal com ESLint barrando imports, **100% de cobertura** com
  `*.spec.ts` ao lado e `*.int.spec.ts` contra `capricorn_test`. Ler os `docs/` do turbo instalado antes de mexer
  em `turbo.json` (`AGENTS.md`).
- Textos em pt-BR, código em inglês. Telas compõem componentes do shadcn customizados conforme o Paper.
- Erros da API no formato `{ code, message }`. Códigos deste marco: `403 forbidden`, `404 not_found`,
  `409 approval_already_decided`, `410 approval_expired`, `409 approval_undo_closed`,
  `402 spending_limit_reached`, `422 limit_above_company`.
- Prazos: expira em **24 h** (`APPROVAL_TTL_MS = 86_400_000`), aviso em **20 h** (`APPROVAL_WARN_MS = 72_000_000`),
  Desfazer por **30 s** (`UNDO_WINDOW_MS = 30_000`).
- Limites: aviso em **80%** (`SPENDING_WARN_RATIO = 0.8`), pausa em **100%**. Valores em USD com 2 casas, de
  0,01 a 1.000.000. O mês vira no dia 1, no fuso da empresa (`Company.timeZone`, padrão `America/Sao_Paulo`).
- Só Dono e Admin mudam limite (`ability.can('update', 'Budget')`). Aprova quem tem
  `ability.can('approve', subject('Approval', { projectId }))`: Dono, Admin e Membros do projeto.
- Toda decisão, expiração, execução e mudança de limite vai para o `AuditEvent` (Histórico).
- A Capri pode só **propor** contratação; quem contrata é a API, depois da aprovação. O agente contratado assim
  tem `hiredByUserId = null` (sistema/Capri) e nasce Recruta com `defaultModelFor('recruit')`.
- O runner não recebe credencial do banco. Nunca `--dangerously-skip-permissions`. Nada de chave da Anthropic.
- Fora deste marco: pedido de permissão e o `--permission-prompt-tool` (marco 4), "Sempre para {agente}" (marco
  4), plano que pausa por falta de aprovação e "Retomar e pedir de novo" (marco 5), skill compartilhada (marco 6),
  `PUBLISH`/`SPEND` e verba de mídia (marco 8), notificação push (apps), histórico de meses anteriores, limite por
  agente, versões 375 que o Paper ainda não desenhou (a tela se ajusta como a 375 que existe).

## Review Focus

1. Duas pessoas aprovam o mesmo pedido ao mesmo tempo: só uma decisão vale; a outra recebe 409
   `approval_already_decided` com quem decidiu e quando. Teste na Task 4 (corrida com a transição condicional).
2. O runner reenvia o mesmo `approval.requested` (o `ack` se perdeu): continua existindo um pedido só. Teste na
   Task 3.
3. O nome sorteado no pedido foi usado por outra contratação antes da execução: a execução sorteia outro nome e
   contrata, em vez de falhar. Teste na Task 4.
4. Execução às 02h00 UTC de 1º de dezembro numa empresa de São Paulo (ainda 30 de novembro lá): o gasto conta em
   novembro. Teste na Task 5.
5. Só um squad bateu 100%: os agentes dele recebem 402 e os de outro squad (e a Capri, sem squad) continuam
   conversando. Teste na Task 5.

---

## File Structure

- `packages/agents/src/approvals.ts` (novo): prazos, tipos de pedido, `hireProposalSchema`.
- `packages/agents/src/spending.ts` (novo): `SPENDING_WARN_RATIO`, `spendingState`.
- `packages/agents/src/instructions.ts`: `AgentBrief.hiring` opcional e a seção de contratação nas instruções.
- `packages/agents/src/protocol.ts`: evento `approval.requested`.
- `packages/database/prisma/schema.prisma` + migração `*_approvals_spending`: `ApprovalRequest`, `SpendingLimit`,
  `Company.timeZone`, `Run.squadId`.
- `packages/database/src/repositories/prisma-approval.repository.ts` e `prisma-spending.repository.ts` (novos).
- `apps/api/src/application/services/hire-candidate.ts` (novo, sai do `DrawHire`), `month-window.ts` (novo),
  `spending-gate.ts` (novo).
- `apps/api/src/application/use-cases/`: `list-approvals`, `decide-approval`, `undo-approval`,
  `process-due-approvals`, `get-spending`, `set-spending-limit` (novos); `record-runner-event`,
  `send-chat-message`, `draw-hire` (mudam).
- `apps/api/src/adapters/inbound/http/routes/approval.routes.ts`, `spending.routes.ts` (novos).
- `apps/api/src/adapters/inbound/jobs/approval-sweeper.ts` (novo).
- `apps/runner/src/adapters/outbound/mastra/propose-hire.tool.ts` (novo); `agent-model.ts`,
  `mastra-agent-brain.adapter.ts`, `agent-brain.port.ts`, `handle-chat-message.use-case.ts` (mudam).
- `apps/web`: `services/approvals.service.ts`, `services/spending.service.ts`, hooks, páginas
  `(protected)/approvals` e `(protected)/limits`, entradas na barra lateral, aviso de 402 no chat.

---

### Task 1: Regras compartilhadas em `@capricorn/agents`

**Files:**

- Create: `packages/agents/src/approvals.ts`, `packages/agents/src/approvals.spec.ts`
- Create: `packages/agents/src/spending.ts`, `packages/agents/src/spending.spec.ts`
- Modify: `packages/agents/src/instructions.ts`, `packages/agents/src/instructions.spec.ts`
- Modify: `packages/agents/src/protocol.ts`, `packages/agents/src/protocol.spec.ts`
- Modify: `packages/agents/src/index.ts`

**Interfaces:**

- Produces (`approvals.ts`):
  - `APPROVAL_TTL_MS = 86_400_000`, `APPROVAL_WARN_MS = 72_000_000`, `UNDO_WINDOW_MS = 30_000`
  - `APPROVAL_TYPES = ['permission', 'hire', 'skill_share', 'publish', 'spend'] as const`;
    `type ApprovalType = (typeof APPROVAL_TYPES)[number]`
  - `APPROVAL_STATUSES = ['pending', 'approved', 'rejected', 'expired', 'executed', 'failed'] as const`;
    `type ApprovalStatus`
  - `HIRE_REASON_MAX_CHARS = 500`, `SQUAD_NAME_MAX_CHARS = 40`
  - `hireProposalSchema = z.object({ roleId: z.string().min(1), squad: z.union([z.object({ id: z.string().min(1) }), z.object({ newName: z.string().trim().min(1).max(40) })]), reason: z.string().trim().min(1).max(500) })`;
    `type HireProposal = z.infer<typeof hireProposalSchema>`
- Produces (`spending.ts`):
  - `SPENDING_WARN_RATIO = 0.8`
  - `type SpendingState = 'unlimited' | 'ok' | 'warning' | 'exhausted'`
  - `spendingState(spentUsd: number, limitUsd: number | null): SpendingState`: `null` → `unlimited`;
    `spent >= limit` → `exhausted`; `spent >= 0.8 * limit` → `warning`; senão `ok`.
- Produces (`instructions.ts`):
  - `interface AgentHiring { roles: { id: string; title: string; sector: Sector }[]; squads: { id: string; name: string; sector: Sector }[] }`
  - `AgentBrief.hiring?: AgentHiring` (no `agentBriefSchema`: `.optional()`). Só vem para agente que pode
    contratar (rank com a ação `hire`).
- Produces (`protocol.ts`): evento runner → nuvem
  `approval.requested` com payload `{ type: 'approval.requested', runId: string, agentId: string, kind: 'hire', request: unknown }`
  (`request` sem validar no protocolo, como o `profile` do `agent.profile`: a API valida com
  `hireProposalSchema` e confirma de qualquer jeito). Tipo exportado `ApprovalRequestedEvent`.

- [ ] **Step 1: Write the failing tests**

```ts
// approvals.spec.ts
it('aceita squad existente ou novo e recusa os dois juntos ou nenhum', () => {
  expect(
    hireProposalSchema.safeParse({
      roleId: 'marketing.copywriter',
      squad: { id: 's1' },
      reason: 'Falta redator',
    }).success,
  ).toBe(true)
  expect(
    hireProposalSchema.safeParse({
      roleId: 'marketing.copywriter',
      squad: { newName: ' Squad Docs ' },
      reason: 'x',
    }).data?.squad,
  ).toEqual({ newName: 'Squad Docs' })
  expect(
    hireProposalSchema.safeParse({ roleId: 'r', squad: {}, reason: 'x' })
      .success,
  ).toBe(false)
  expect(
    hireProposalSchema.safeParse({
      roleId: 'r',
      squad: { id: 's1' },
      reason: 'a'.repeat(501),
    }).success,
  ).toBe(false)
})
it('prazos do Paper', () => {
  expect(APPROVAL_TTL_MS).toBe(24 * 3600_000)
  expect(APPROVAL_WARN_MS).toBe(20 * 3600_000)
  expect(UNDO_WINDOW_MS).toBe(30_000)
})

// spending.spec.ts
it.each([
  [0, null, 'unlimited'],
  [79.99, 100, 'ok'],
  [80, 100, 'warning'],
  [99.99, 100, 'warning'],
  [100, 100, 'exhausted'],
  [140, 100, 'exhausted'],
])('gasto %s de limite %s → %s', (spent, limit, state) => {
  expect(spendingState(spent, limit)).toBe(state)
})

// instructions.spec.ts
it('a Capri com hiring recebe as funções, os squads e a regra de só propor', () => {
  const text = buildAgentInstructions({
    ...capriBrief,
    hiring: {
      roles: [
        { id: 'marketing.copywriter', title: 'Redator', sector: 'marketing' },
      ],
      squads: [{ id: 's1', name: 'Squad Lançamentos', sector: 'marketing' }],
    },
  })
  expect(text).toContain('propose_hire')
  expect(text).toContain('marketing.copywriter: Redator (Marketing)')
  expect(text).toContain('s1: Squad Lançamentos (Marketing)')
  expect(text).toContain(
    'A contratação só acontece se uma pessoa aprovar no Sua vez',
  )
})
it('sem hiring, nada sobre contratação', () => {
  expect(buildAgentInstructions(agentBrief)).not.toContain('propose_hire')
})

// protocol.spec.ts
it('approval.requested passa com request qualquer', () => {
  expect(
    runnerEventSchema.safeParse({
      id: 'e1',
      type: 'approval.requested',
      payload: {
        type: 'approval.requested',
        runId: 'r1',
        agentId: 'a1',
        kind: 'hire',
        request: { anything: true },
      },
    }).success,
  ).toBe(true)
})
```

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -w @capricorn/agents`
Expected: FAIL (`hireProposalSchema`, `spendingState` e `approval.requested` não existem).

- [ ] **Step 3: Implement**

A seção de contratação nas instruções (só com `brief.hiring`) diz, em pt-BR: para contratar, chame a tool
`propose_hire` com o `roleId` de uma das funções listadas (formato `id: Título (Setor)`), um squad existente
(`squadId` de um dos squads listados, do mesmo setor da função) ou o nome de um squad novo, e o motivo em uma
ou duas frases; a contratação só acontece se uma pessoa aprovar no Sua vez; diga à pessoa que o pedido foi para
o Sua vez e não afirme que contratou.

- [ ] **Step 4: Run to verify they pass**

Run: `npm test -w @capricorn/agents && npm run check-types -w @capricorn/agents`
Expected: PASS, 100% de cobertura.

- [ ] **Step 5: Commit**

```bash
git add packages/agents
git commit -m "feat(agents): pedidos de contratação, estado do limite e evento approval.requested"
```

---

### Task 2: Banco: pedidos, limites e o squad de cada execução

**Files:**

- Modify: `packages/database/prisma/schema.prisma`
- Create: `packages/database/prisma/migrations/<timestamp>_approvals_spending/migration.sql`
- Create: `packages/database/src/repositories/prisma-approval.repository.ts` (+ `.int.spec.ts`)
- Create: `packages/database/src/repositories/prisma-spending.repository.ts` (+ `.int.spec.ts`)
- Modify: `packages/database/src/repositories/prisma-run.repository.ts` (+ `.int.spec.ts`), `prisma-company.repository.ts`
- Modify: `packages/database/src/create-prisma-agent-repositories.ts`, `src/index.ts`, `src/testing/fixtures.ts`
- Modify: `apps/api/src/testing/in-memory-agent-repositories.ts` (mesmos contratos em memória)

**Interfaces:**

- Consumes: `ApprovalType`, `ApprovalStatus` (Task 1).
- Produces (schema):
  - `enum ApprovalType { PERMISSION HIRE SKILL_SHARE PUBLISH SPEND }`,
    `enum ApprovalStatus { PENDING APPROVED REJECTED EXPIRED EXECUTED FAILED }`
  - `model ApprovalRequest { id, companyId, projectId, type ApprovalType, status ApprovalStatus @default(PENDING), requestedByAgentId, runId String?, payload Json, optional Boolean @default(true), createdAt, expiresAt, decidedByUserId String?, decidedAt DateTime?, undoUntil DateTime?, rejectReason String?, executedAt DateTime?, failureReason String?, resultAgentId String? }`
    com `@@index([companyId, status, createdAt])` e `@@index([projectId, status])`; relações com Company,
    Project (cascade) e Agent (`requestedByAgentId`, cascade).
  - `model SpendingLimit { id, companyId, squadId String?, amountUsd Decimal @db.Decimal(12, 2), updatedAt, updatedByUserId }`
    com `@@unique([companyId, squadId])` e, à mão na migração, `CREATE UNIQUE INDEX "SpendingLimit_one_company_limit" ON "SpendingLimit"("companyId") WHERE "squadId" IS NULL`
    (mesmo jeito do índice da Lenda). Squad apagado → limite apagado (cascade).
  - `Company.timeZone String @default("America/Sao_Paulo")`.
  - `Run.squadId String?` (squad do agente quando a mensagem foi mandada; `onDelete: SetNull`) e
    `@@index([companyId, createdAt])`. A migração preenche `squadId` das execuções antigas com o squad atual do
    agente.
- Produces (repositórios, nomes de domínio em minúsculas como os existentes):
  - `approvals.create(record: NewApprovalRecord): Promise<ApprovalRecord>`
  - `approvals.findById(id): Promise<ApprovalRecord | null>`
  - `approvals.listForCompany(companyId, { projectIds: readonly string[] | null; decidedSince: Date }): Promise<ApprovalView[]>`:
    `projectIds` `null` = todos; traz os `pending` e os que saíram de `pending` depois de `decidedSince`, com o
    `payload`, o agente que pediu (`name`, `iconFace`, `iconScheme`, `rank`, `roleId`), o projeto (`id`, `name`) e quem decidiu
    (`userId`, `name`). Pendentes primeiro, depois do mais novo para o mais antigo.
  - `approvals.transition(id, from: readonly ApprovalStatusName[], patch, where?: { undoUntilBefore?: Date; decidedByUserId?: string }): Promise<ApprovalRecord | null>`:
    `updateMany` condicional; `null` quando outra transição chegou antes.
  - `approvals.listDue(now): Promise<{ expired: string[]; toExecute: string[] }>`: `pending` com
    `expiresAt <= now`; `approved` com `undoUntil <= now`.
  - `spending.listLimits(companyId): Promise<{ squadId: string | null; amountUsd: number }[]>`
  - `spending.setLimit({ companyId, squadId, amountUsd, userId, now }): Promise<{ previousUsd: number | null }>`
    (`amountUsd: null` apaga)
  - `spending.sumByCompany(companyId, from, to): Promise<number>`, `spending.sumBySquad(companyId, from, to): Promise<Map<string, number>>`,
    `spending.topAgents(companyId, from, to, limit): Promise<{ agentId: string; name: string; iconFace: number | null; iconScheme: string | null; spentUsd: number }[]>`
    (somam `Run.costUsd` com `createdAt` em `[from, to)`).
  - `runs.create` aceita `squadId: string | null`. `companies.findById` devolve `timeZone`.
  - `AgentTransactionRepositories` ganha `approvals`.

- [ ] **Step 1: Write the failing integration tests**

```ts
// prisma-approval.repository.int.spec.ts
it('transition só vale saindo do status esperado (a corrida tem um vencedor)', async () => {
  const id = await seedPendingHire()
  const [a, b] = await Promise.all([
    repos.approvals.transition(id, ['pending'], {
      status: 'approved',
      decidedByUserId: ana,
      decidedAt: now,
      undoUntil: plus(now, 30_000),
    }),
    repos.approvals.transition(id, ['pending'], {
      status: 'rejected',
      decidedByUserId: bruno,
      decidedAt: now,
      undoUntil: plus(now, 30_000),
    }),
  ])
  expect([a, b].filter(Boolean)).toHaveLength(1)
})
it('listForCompany filtra pelos projetos da pessoa e traz decididos recentes', async () => {
  /* membro de p1 não vê p2; decidido há 25 h some com decidedSince = now - 24 h */
})
it('listDue separa expirados e prontos para executar', async () => {
  /* pending expirado, approved com undoUntil passado, approved ainda na janela */
})

// prisma-spending.repository.int.spec.ts
it('um limite de empresa só, apesar do squadId nulo', async () => {
  await repos.spending.setLimit({
    companyId,
    squadId: null,
    amountUsd: 100,
    userId,
    now,
  })
  await repos.spending.setLimit({
    companyId,
    squadId: null,
    amountUsd: 200,
    userId,
    now,
  })
  expect(await repos.spending.listLimits(companyId)).toEqual([
    { squadId: null, amountUsd: 200 },
  ])
})
it('soma por empresa e por squad dentro da janela [from, to)', async () => {
  /* run em to não entra; run sem squad entra só na empresa */
})
```

- [ ] **Step 2: Run to verify they fail**

Run: `npm run test:int -w @capricorn/database`
Expected: FAIL (modelos e repositórios não existem).

- [ ] **Step 3: Schema, migração e repositórios**

Gerar a migração com `npx prisma migrate dev --name approvals_spending --create-only` e acrescentar à mão o
índice parcial e o `UPDATE "Run" r SET "squadId" = a."squadId" FROM "Agent" a WHERE r."agentId" = a.id`.
`amountUsd` e `costUsd` saem como `number` (converter o `Decimal`). As versões em memória do
`in-memory-agent-repositories.ts` seguem os mesmos contratos, inclusive a transição condicional.

- [ ] **Step 4: Run to verify they pass**

Run: `npm run test:int -w @capricorn/database && npm test -w @capricorn/database && npm run check-types`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/database apps/api/src/testing
git commit -m "feat(database): pedidos do Sua vez, limites do mês e squad da execução"
```

---

### Task 3: API: a Capri pede, o pedido aparece

**Files:**

- Create: `apps/api/src/application/services/hire-candidate.ts` (+ spec)
- Modify: `apps/api/src/application/use-cases/draw-hire.use-case.ts` (usa `drawHireCandidate`)
- Modify: `apps/api/src/application/use-cases/record-runner-event.use-case.ts` (+ spec)
- Modify: `apps/api/src/application/use-cases/send-chat-message.use-case.ts` (+ spec): `brief.hiring` e `Run.squadId`
- Modify: `apps/api/src/application/services/agent-brief.ts` (+ spec): parâmetro `hiring`
- Create: `apps/api/src/application/use-cases/list-approvals.use-case.ts` (+ spec)
- Create: `apps/api/src/adapters/inbound/http/routes/approval.routes.ts` (+ spec, só o `GET` nesta task)
- Modify: `apps/api/src/adapters/inbound/http/build-app.ts`, `apps/api/src/config/container.ts`

**Interfaces:**

- Consumes: `hireProposalSchema`, `APPROVAL_TTL_MS`, `AgentHiring`, `ApprovalRequestedEvent` (Task 1);
  `approvals.*`, `runs.create({ squadId })` (Task 2).
- Produces:
  - `drawHireCandidate(taken: ReadonlySet<string>, random: RandomPort, role: AgentRole): HireCandidate` com
    `HireCandidate = { name, iconFace, iconScheme, personality, reportSample, modelId }` (o `HireDraw` de hoje).
  - Payload gravado no pedido de contratação:
    `HireApprovalPayload = { proposal: HireProposal; candidate: HireCandidate; role: { id; title; sector }; squadName: string }`
    (`squadName` é o do squad existente ou o novo).
  - `buildBrief(detail, role, hiring?: AgentHiring)`. `SendChatMessage` monta `hiring` (funções contratáveis do
    catálogo + as da empresa; squads de `teams.listTree`) só quando
    `RANK_DEFAULT_ACTIONS[detail.rank].includes('hire')`, e grava `squadId: detail.squadId` na execução.
  - `RecordRunnerEvent` trata `approval.requested` → `RecordOutcome`.
  - `ListApprovals.execute({ person: PersonContext, ability, companyId, projectId?: string }): Promise<ApprovalListView>`
    com `ApprovalListView = { items: ApprovalItem[]; pendingCount: number }`.
    `ApprovalItem = { id, type, status, optional, project: { id, name }, requestedBy: { agentId, name, iconFace, iconScheme, rank, roleTitle }, hire?: { name, iconFace, iconScheme, roleTitle, sector, squadName, personality, reportSample, reason, modelId }, createdAt, expiresAt, decidedBy?: { userId, name }, decidedAt?, undoUntil?, rejectReason?, failureReason?, approvers: { userId, name, role }[] }`
    (datas em ISO). `approvers` = Dono e Admins da empresa + Membros do projeto.
  - Rota `GET /companies/:companyId/approvals?projectId=` → `200 ApprovalListView`. Membro vê só os projetos
    dele (`person.projectIds`); `projectId` fora do alcance → 404 `not_found`. Mostra pendentes e decididos nas
    últimas 24 h.

`approval.requested` só vira pedido se: a execução existe, é desse agente e de um projeto deste runner (mesmas
checagens do `agent.profile`); o rank do agente tem a ação `hire`; o `request` passa no `hireProposalSchema`; a
função existe e é contratável; o squad existe na equipe do setor da função (ou é um nome novo livre). Senão,
`ignored` (com `ack`). O pedido nasce `pending`, `optional: true`, `expiresAt = now + APPROVAL_TTL_MS`, no
projeto da execução, com o candidato sorteado na hora (nome livre na empresa). Grava o `RunEvent` com
`seq = -1` (como o perfil) e o pedido na mesma transação, para o reenvio pelo mesmo `id` virar `duplicate`.
Auditoria: `approval.requested`, `actorType: 'agent'`, `subjectType: 'ApprovalRequest'`.

- [ ] **Step 1: Write the failing tests**

```ts
// record-runner-event.use-case.spec.ts
it('approval.requested da Capri vira pedido pendente com candidato sorteado', async () => {
  expect(
    await record.execute(
      runnerId,
      hireRequested({
        roleId: 'marketing.copywriter',
        squad: { id: squadId },
        reason: 'Falta redator',
      }),
    ),
  ).toBe('applied')
  const [request] = await repos.approvals.listForCompany(companyId, {
    projectIds: null,
    decidedSince: now,
  })
  expect(request).toMatchObject({
    type: 'hire',
    status: 'pending',
    optional: true,
    expiresAt: plus(now, 86_400_000),
  })
  expect(request.payload.candidate.name).not.toBe('')
})
it('o mesmo evento reenviado não cria outro pedido', async () => {
  await record.execute(runnerId, event)
  expect(await record.execute(runnerId, event)).toBe('duplicate')
  expect(await countApprovals()).toBe(1)
})
it.each([
  ['agente sem a ação hire', recruitRun],
  ['função que não existe', { roleId: 'nope' }],
  ['squad de outro setor', { squad: { id: techSquadId } }],
  ['execução de projeto de outro runner', otherRunnerRun],
])('ignora: %s', async (_, override) => {
  expect(await record.execute(runnerId, build(override))).toBe('ignored')
})

// send-chat-message.use-case.spec.ts
it('manda hiring só para quem pode contratar e grava o squad na execução', async () => {
  /* Capri: brief.hiring com funções e squads; recruta: sem hiring; run.squadId = squad do agente */
})

// list-approvals.use-case.spec.ts
it('membro só vê pedidos dos projetos dele; outro projeto → 404', async () => {
  /* … */
})
it('lista quem pode aprovar: Dono, Admins e membros do projeto', async () => {
  /* … */
})
```

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -w @capricorn/api`
Expected: FAIL.

- [ ] **Step 3: Implement** (assinaturas acima; `DrawHire` passa a chamar `drawHireCandidate`, sem mudar a resposta)

- [ ] **Step 4: Run to verify they pass**

Run: `npm test -w @capricorn/api && npm run test:int -w @capricorn/api && npm run check-types`
Expected: PASS, 100% de cobertura.

- [ ] **Step 5: Commit**

```bash
git add apps/api
git commit -m "feat(api): pedido de contratação da Capri no Sua vez"
```

---

### Task 4: API: decidir, desfazer, expirar e executar

**Files:**

- Create: `apps/api/src/application/use-cases/decide-approval.use-case.ts` (+ spec)
- Create: `apps/api/src/application/use-cases/undo-approval.use-case.ts` (+ spec)
- Create: `apps/api/src/application/use-cases/process-due-approvals.use-case.ts` (+ spec)
- Create: `apps/api/src/adapters/inbound/jobs/approval-sweeper.ts` (+ spec)
- Modify: `apps/api/src/application/errors.ts` (`GoneError` 410), `apps/api/src/adapters/inbound/http/error-handler.ts`
- Modify: `apps/api/src/adapters/inbound/http/routes/approval.routes.ts` (+ spec), `apps/api/src/config/container.ts`, `apps/api/src/main.ts`

**Interfaces:**

- Consumes: `UNDO_WINDOW_MS` (Task 1); `approvals.transition`, `approvals.listDue`, `agents.hire` (Task 2);
  `HireApprovalPayload`, `drawHireCandidate`, `ListApprovals` (Task 3).
- Produces:
  - `DecideApproval.execute({ ability, userId, companyId, approvalId, decision: 'approve' | 'reject', reason?: string }): Promise<ApprovalItem>`
    - não existe, de outra empresa ou fora do alcance da pessoa → 404 `not_found`
    - `pending` com `expiresAt <= now` → vira `expired` (auditoria `approval.expired`) e 410
      `approval_expired` "Este pedido expirou."
    - já decidido → 409 `approval_already_decided` "Outra pessoa já decidiu este pedido." (o item atualizado vem
      do `GET`, com `decidedBy` e `decidedAt` para a tela montar "{pessoa} aprovou às {hora}.")
    - senão `transition(['pending'] → approved|rejected)` com `decidedByUserId`, `decidedAt`,
      `undoUntil = now + UNDO_WINDOW_MS`, `rejectReason` (até 500 caracteres, opcional). Perdeu a corrida → 409.
      Auditoria `approval.approved` / `approval.rejected`.
  - `UndoApproval.execute({ userId, companyId, approvalId }): Promise<ApprovalItem>`: só quem decidiu, só
    `approved`/`rejected` com `now < undoUntil` → volta a `pending` (limpa `decided*`, `undoUntil`,
    `rejectReason`). Fora disso → 409 `approval_undo_closed` "Não dá mais para desfazer.". Auditoria
    `approval.undone`.
  - `ProcessDueApprovals.execute(): Promise<{ expired: number; executed: number; failed: number }>`:
    expira os `pending` vencidos (auditoria `approval.expired`, `actorType: 'system'`) e executa os `approved`
    com `undoUntil <= now`: primeiro `transition(['approved'] → executed)`, depois contrata com `agents.hire`
    (`hiredByUserId: null`, Recruta, `defaultModelFor('recruit')`, rosto e personalidade do candidato; nome
    sorteado de novo com `drawHireCandidate` se o do pedido já foi usado; squad do pedido ou novo). Grava
    `resultAgentId` e `executedAt`. Falha (função sumiu, squad sumiu, nome de squad novo já usado) → `failed`
    com `failureReason` em pt-BR. Auditoria `agent.hired` (`actorType: 'system'`, `metadata: { approvalId, approvedBy }`)
    ou `approval.failed`.
  - `startApprovalSweeper(process: Pick<ProcessDueApprovals, 'execute'>, intervalMs = 5_000, log): { stop(): void }`:
    `setInterval` que não sobrepõe rodadas e registra erro sem derrubar a API; `stop` no `onClose`.
  - Rotas: `POST /companies/:companyId/approvals/:approvalId/approve`,
    `POST …/reject` (body `{ reason?: string }`), `POST …/undo` → `200 { approval: ApprovalItem }`.

- [ ] **Step 1: Write the failing tests**

```ts
// decide-approval.use-case.spec.ts
it('duas aprovações ao mesmo tempo: uma vale, a outra recebe 409', async () => {
  const results = await Promise.allSettled([
    decide(ana, 'approve'),
    decide(bruno, 'approve'),
  ])
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
  expect(results.find((r) => r.status === 'rejected')).toMatchObject({
    reason: { code: 'approval_already_decided' },
  })
})
it('aprovar depois de 24 h → 410 e o pedido fica expirado, mesmo sem o varredor ter passado', async () => {
  clock.set(plus(createdAt, 86_400_000))
  await expect(decide(ana, 'approve')).rejects.toMatchObject({
    code: 'approval_expired',
  })
  expect((await repos.approvals.findById(id))?.status).toBe('expired')
})
it('membro de outro projeto → 404', async () => {
  /* … */
})

// undo-approval.use-case.spec.ts
it('desfaz em 29 s e volta a pendente; em 30 s → 409 approval_undo_closed', async () => {
  /* … */
})
it('só quem decidiu desfaz', async () => {
  /* bruno tenta desfazer a decisão da ana → 409 */
})

// process-due-approvals.use-case.spec.ts
it('executa a contratação depois da janela: agente Recruta, sem hiredByUserId, no squad do pedido', async () => {
  /* … */
})
it('nome sorteado já usado na execução: sorteia outro e contrata', async () => {
  await hireDirectly({ name: payload.candidate.name })
  expect(await process.execute()).toMatchObject({ executed: 1 })
  expect((await agentOf(id)).name).not.toBe(payload.candidate.name)
})
it('aprovado ainda na janela não executa; executado não executa de novo', async () => {
  /* … */
})
it('função apagada → failed com motivo', async () => {
  /* … */
})
```

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -w @capricorn/api`
Expected: FAIL.

- [ ] **Step 3: Implement** (assinaturas acima; `GoneError` mapeado para 410 no `error-handler.ts` como o
      `ConflictError`)

- [ ] **Step 4: Run to verify they pass**

Run: `npm test -w @capricorn/api && npm run test:int -w @capricorn/api && npm run check-types`
Expected: PASS, 100% de cobertura.

- [ ] **Step 5: Commit**

```bash
git add apps/api
git commit -m "feat(api): aprovar, recusar, desfazer e executar pedidos do Sua vez"
```

---

### Task 5: API: limites do mês e o "Sem crédito"

**Files:**

- Create: `apps/api/src/application/services/month-window.ts` (+ spec)
- Create: `apps/api/src/application/services/spending-gate.ts` (+ spec)
- Create: `apps/api/src/application/use-cases/get-spending.use-case.ts` (+ spec)
- Create: `apps/api/src/application/use-cases/set-spending-limit.use-case.ts` (+ spec)
- Create: `apps/api/src/adapters/inbound/http/routes/spending.routes.ts` (+ spec)
- Modify: `apps/api/src/application/errors.ts` (`PaymentRequiredError` 402), `error-handler.ts`
- Modify: `apps/api/src/application/use-cases/send-chat-message.use-case.ts` (+ spec), `build-app.ts`, `container.ts`

**Interfaces:**

- Consumes: `spendingState`, `SPENDING_WARN_RATIO` (Task 1); `spending.*`, `companies.findById().timeZone`,
  `Run.squadId` (Task 2).
- Produces:
  - `monthWindow(now: Date, timeZone: string): { start: Date; end: Date; label: string; daysLeft: number }`:
    `start` = dia 1 às 00h00 no fuso, `end` = dia 1 do mês seguinte, `label` = `'2026-11'`, `daysLeft` = dias
    inteiros até `end` arredondados para cima. Só `Intl.DateTimeFormat` (sem biblioteca nova).
  - `assertCanSpend(deps, { companyId, squadId: string | null, squadName: string | null, now }): Promise<void>`:
    empresa em `exhausted` → 402 `spending_limit_reached` "Os agentes pararam: o limite do mês da empresa
    acabou."; squad do agente em `exhausted` → 402 com "Os agentes de {squad} pararam: o limite do mês
    acabou.". Chamado no `SendChatMessage` antes de gravar qualquer coisa.
  - `GetSpending.execute({ companyId }): Promise<SpendingView>`:
    `SpendingView = { month: { label, startsAt, renewsAt, daysLeft }, company: { name, limitUsd: number | null, spentUsd, state, averagePerDayUsd }, byKind: { models: number; claudeCli: number; media: number }, squads: { id, name, sector, limitUsd: number | null, spentUsd, state }[], topAgents: { id, name, iconFace, iconScheme, spentUsd }[] }`.
    Todo o custo de hoje vai em `claudeCli` (o pensamento e a tool rodam pelo Claude Code com o login do
    terminal: tudo é estimativa); `models` e `media` ficam 0 até os marcos 7/8. `topAgents` = 3. Qualquer
    pessoa da empresa lê (Membro vê os mesmos números).
  - `SetSpendingLimit.execute({ ability, userId, companyId, squadId: string | null, amountUsd: number | null }): Promise<SpendingView>`:
    sem `update Budget` → 403 `forbidden` "Só Dono ou Admin mudam limites."; squad de outra empresa → 404; limite
    de squad maior que o da empresa → 422 `limit_above_company` "Não pode passar de US$ {limiteEmpresa}, o
    limite da empresa."; baixar o da empresa abaixo de algum squad é permitido (vale o primeiro que bater).
    Auditoria `limit.updated` com `{ scope: 'company' | 'squad', squadId?, fromUsd, toUsd }`.
  - Rotas: `GET /companies/:companyId/spending`, `PUT /companies/:companyId/spending/limit`,
    `PUT /companies/:companyId/squads/:squadId/spending/limit`, body `{ amountUsd: number | null }`
    (0,01 a 1.000.000, no máximo 2 casas).

- [ ] **Step 1: Write the failing tests**

```ts
// month-window.spec.ts
it('02h00 UTC de 1º/12 ainda é novembro em São Paulo', () => {
  const w = monthWindow(new Date('2026-12-01T02:00:00Z'), 'America/Sao_Paulo')
  expect(w.label).toBe('2026-11')
  expect(w.start.toISOString()).toBe('2026-11-01T03:00:00.000Z')
  expect(w.end.toISOString()).toBe('2026-12-01T03:00:00.000Z')
})
it('daysLeft arredonda para cima', () => {
  /* 2026-11-25T12:00-03:00 → 6 */
})

// spending-gate.spec.ts / send-chat-message.use-case.spec.ts
it('squad em 100% → 402 para os agentes dele; outro squad e a Capri seguem', async () => {
  await setLimit({ squadId: docs, amountUsd: 10 })
  await spend({ squadId: docs, usd: 10 })
  await expect(send(docsAgent)).rejects.toMatchObject({
    code: 'spending_limit_reached',
    message: 'Os agentes de Squad Docs pararam: o limite do mês acabou.',
  })
  await expect(send(buscaAgent)).resolves.toBeDefined()
  await expect(send(capri)).resolves.toBeDefined()
})
it('empresa em 100% → 402 para todos, sem gravar mensagem nem comando', async () => {
  /* … */
})
it('gasto do mês passado não conta', async () => {
  /* … */
})

// set-spending-limit.use-case.spec.ts
it('membro → 403; squad acima da empresa → 422 limit_above_company; null apaga; auditoria com de/para', async () => {
  /* … */
})
```

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -w @capricorn/api`
Expected: FAIL.

- [ ] **Step 3: Implement** (assinaturas acima; `PaymentRequiredError` mapeado para 402)

- [ ] **Step 4: Run to verify they pass**

Run: `npm test -w @capricorn/api && npm run test:int -w @capricorn/api && npm run check-types`
Expected: PASS, 100% de cobertura.

- [ ] **Step 5: Commit**

```bash
git add apps/api
git commit -m "feat(api): limites do mês por empresa e squad, com Sem crédito em 100%"
```

---

### Task 6: Runner: tool `propose_hire`

**Files:**

- Create: `apps/runner/src/adapters/outbound/mastra/propose-hire.tool.ts` (+ spec)
- Modify: `apps/runner/src/application/ports/outbound/agent-brain.port.ts`
- Modify: `apps/runner/src/adapters/outbound/mastra/agent-model.ts` (+ spec)
- Modify: `apps/runner/src/adapters/outbound/mastra/mastra-agent-brain.adapter.ts` (+ spec)
- Modify: `apps/runner/src/application/use-cases/handle-chat-message.use-case.ts` (+ spec)
- Modify: `apps/runner/src/testing/*` se os fakes precisarem do novo chunk

**Interfaces:**

- Consumes: `hireProposalSchema`, `HireProposal`, `AgentBrief.hiring`, `approval.requested` (Task 1).
- Produces:
  - `createProposeHireTool(onProposal: (proposal: HireProposal) => void)`: tool no formato do AI SDK, como a
    `update_profile`. Entrada plana para o MCP: `{ roleId: string; squadId?: string; newSquadName?: string; reason: string }`.
    Exatamente um entre `squadId` e `newSquadName`, senão devolve o erro como texto sem chamar `onProposal`.
    Converte para `HireProposal` e valida com `hireProposalSchema`. Sucesso → texto
    `PROPOSAL_SENT = 'Pedido de contratação enviado para o Sua vez. A contratação só acontece se uma pessoa aprovar.'`
  - `AGENT_PROPOSE_HIRE_TOOL = 'mcp__capricorn__propose_hire'`. `AgentModelRequest.tools.propose_hire?` e
    `agentModelSettings` só põem a tool no servidor MCP e no `allowedTools` quando `brief.hiring` existe.
  - `BrainChunk` ganha `{ kind: 'approval'; proposal: HireProposal }`.
  - `HandleChatMessage` manda cada `approval` como
    `{ type: 'approval.requested', runId, agentId, kind: 'hire', request: proposal }` pelo outbox (com `ack` e
    reenvio), fora da sequência do run e antes do `run.finished`, como o `agent.profile`.

- [ ] **Step 1: Write the failing tests**

```ts
// propose-hire.tool.spec.ts
it('squad existente vira { squad: { id } } e chama onProposal', async () => {
  const seen: HireProposal[] = []
  const tool = createProposeHireTool((p) => seen.push(p))
  expect(
    await tool.execute({
      roleId: 'marketing.copywriter',
      squadId: 's1',
      reason: 'Falta redator',
    }),
  ).toBe(PROPOSAL_SENT)
  expect(seen).toEqual([
    {
      roleId: 'marketing.copywriter',
      squad: { id: 's1' },
      reason: 'Falta redator',
    },
  ])
})
it('sem squad ou com os dois: devolve o erro como texto e não propõe', async () => {
  /* … */
})

// agent-model.spec.ts
it('só agente com hiring recebe propose_hire no allowedTools', () => {
  expect(
    agentModelSettings({ ...base, brief: capriWithHiring }).allowedTools,
  ).toContain(AGENT_PROPOSE_HIRE_TOOL)
  expect(
    agentModelSettings({ ...base, brief: recruit }).allowedTools,
  ).not.toContain(AGENT_PROPOSE_HIRE_TOOL)
})

// handle-chat-message.use-case.spec.ts
it('a proposta sai como approval.requested antes do run.finished', async () => {
  brain.script([{ kind: 'approval', proposal }, done()])
  await handle.execute(command)
  expect(sent.map((e) => e.type)).toEqual([
    'run.started',
    'approval.requested',
    'run.finished',
  ])
})
```

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -w @capricorn/runner`
Expected: FAIL.

- [ ] **Step 3: Implement**

Hoje `agentModelSettings` recebe o `systemPrompt` pronto; passe também `brief` (ou um booleano
`canProposeHire`) para decidir o `allowedTools`. O `MastraAgentBrain` empurra o chunk `approval` na mesma fila
do `profile`.

- [ ] **Step 4: Run to verify they pass**

Run: `npm test -w @capricorn/runner && npm run check-types`
Expected: PASS, 100% de cobertura.

- [ ] **Step 5: Commit**

```bash
git add apps/runner
git commit -m "feat(runner): tool propose_hire da Capri pela ponte MCP"
```

---

### Task 7: Web: tela Sua vez

**Files:**

- Create: `apps/web/src/services/approvals.service.ts` (+ spec), `apps/web/src/lib/api/types.ts` (tipos)
- Create: `apps/web/src/hooks/use-approvals.ts`, `use-decide-approval.ts`, `use-undo-approval.ts` (+ specs)
- Create: `apps/web/src/app/[locale]/(protected)/approvals/page.tsx` e `_components/` (`approvals-view.tsx`,
  `approval-card.tsx`, `hire-approval.tsx`, `approval-detail.tsx`, `undo-bar.tsx`) com specs
- Modify: `apps/web/src/components/app-shell/app-sidebar.tsx` (+ spec), mensagens `pt-BR.json`, `en.json`, `es.json`

**Interfaces:**

- Consumes: rotas das Tasks 3 e 4 (`ApprovalListView`, `ApprovalItem`, erros 409/410).
- Produces:
  - `listApprovals(companyId, projectId?)`, `approve(companyId, id)`, `reject(companyId, id, reason?)`,
    `undo(companyId, id)`.
  - `useApprovals(companyId, projectId?)` com `refetchInterval: 5_000` (o Sua vez se atualiza sozinho; SSE fica
    para depois).
  - Página `/approvals` (Paper "Sua vez · Fila do projeto" e "Contratar · Sua vez · Aguardando aprovação"):
    cabeçalho "Sua vez" + "{n} pedidos esperando alguém" + "Vão para todos que podem aprovar neste projeto. O
    primeiro que decidir resolve."; lista de cartões (o selecionado aberto, os outros resumidos com "Abrir");
    painel à direita com "Pedido por", "Quem pode aprovar · {n}" ("O primeiro que decidir resolve para
    todos."), prazo (Pedido, Aviso em 20 h, Expira) e "Depois de aprovar, dá para Desfazer por 30 s.".
  - Cartão de contratação: rosto, nome, "{função} · {setor} · {squad}", o motivo entre aspas,
    "Capri quer contratar", personalidade sorteada, botões **Contratar** e **Recusar** (Recusar abre campo de
    motivo opcional).
  - Estados (textos do Paper): "expira em {n} h" (em amarelo a partir de 20 h); "Você aprovou" +
    "A contratação começa em {s} s" + **Desfazer** (contagem com `useSecondsUntil`); "{pessoa} aprovou às
    {hora}. Nada para fazer aqui." / "{pessoa} recusou às {hora}. Nada para fazer aqui." (também quando a
    decisão volta 409); "Expirou" + "A Capri segue sem essa contratação." (410); "Contratado" com link para a
    ficha do agente; "Não deu para contratar: {motivo}".
  - Barra lateral: item "Sua vez" com o número de pendentes (some com 0), ativo em `/approvals`.
  - No celular (Paper "Sua vez · Celular · Todos os projetos · 375"): sem painel lateral; o detalhe abre abaixo
    do cartão; texto "Agentes parados esperando você, em todos os projetos.".

- [ ] **Step 1: Write the failing tests**

```tsx
it('aprovar mostra Desfazer com a contagem e desfazer volta os botões', async () => {
  /* … */
})
it('409 mostra quem decidiu e some com os botões', async () => {
  server.use(
    approveReturns409(),
    listReturns({
      status: 'approved',
      decidedBy: { name: 'Ana' },
      decidedAt: '2026-11-27T21:40:00Z',
    }),
  )
  await user.click(screen.getByRole('button', { name: 'Contratar' }))
  expect(
    await screen.findByText('Ana aprovou às 18h40. Nada para fazer aqui.'),
  ).toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: 'Contratar' }),
  ).not.toBeInTheDocument()
})
it('membro sem pedidos vê o estado vazio', async () => {
  /* … */
})
it('barra lateral mostra o número de pendentes', async () => {
  /* … */
})
```

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -w @capricorn/web`
Expected: FAIL.

- [ ] **Step 3: Implement** (compondo `Card`, `Badge`, `Button`, `Textarea`, `Sidebar*` do shadcn com as cores
      e tamanhos do Paper; ler o artboard com `get_jsx`/`get_computed_styles` para os valores exatos, nunca da
      imagem)

- [ ] **Step 4: Run to verify they pass**

Run: `npm test -w @capricorn/web && npm run lint && npm run check-types`
Expected: PASS, 100% nos arquivos tocados.

- [ ] **Step 5: Commit**

```bash
git add apps/web
git commit -m "feat(web): tela Sua vez com contratação pela Capri"
```

---

### Task 8: Web: Limites do mês, "Sem crédito" no chat e verificação ao vivo

**Files:**

- Create: `apps/web/src/services/spending.service.ts` (+ spec), tipos em `lib/api/types.ts`
- Create: `apps/web/src/hooks/use-spending.ts`, `use-set-spending-limit.ts` (+ specs)
- Create: `apps/web/src/app/[locale]/(protected)/limits/page.tsx` e `_components/` (`limits-view.tsx`,
  `company-limit-card.tsx`, `squad-limits-table.tsx`, `spending-breakdown.tsx`, `edit-limit-dialog.tsx`) com specs
- Modify: `apps/web/src/components/app-shell/app-sidebar.tsx` (item "Limites" com aviso), chat
  (`project-agent-chat.tsx` / `chat-composer.tsx`) para o 402, mensagens i18n

**Interfaces:**

- Consumes: rotas da Task 5 (`SpendingView`, 402, 403, 422).
- Produces:
  - Página `/limits` (Paper "Limites · Visão geral · Padrão"): título "Limites do mês" + "{mês} · renova em
    {n} dias"; cartão da empresa "US$ {gasto} de US$ {limite}", barra com marca em 80%, "Sobram US$ {x} · média
    de US$ {y} por dia", "aviso em 80%"; tabela de squads (uso, %, "US$ {gasto} / {limite}", lápis para
    editar; "Sem limite" + "Definir" + "usa o limite da empresa"); painel "Para onde foi" com Modelos,
    "claude -p · estimado" ("O claude -p usa o login do seu terminal; aqui é uma estimativa.") e Mídia; "Quem
    mais gastou" (3 agentes com rosto).
  - Estados: 80% → barra amarela e selo "Atenção"; 100% → "Sem crédito" + "Os agentes de {squad} pararam: o
    limite do mês acabou." + "Aumentar limite"; sem limite → "Sem limite" + "Definir limite"; Membro → mesmos
    números, sem botões de editar (e sem "Aumentar limite").
  - Diálogo "Limite do {squad}" / "Limite da empresa": campo "Limite por mês" em US$, "Não pode passar de
    US$ {limiteEmpresa}, o limite da empresa.", prévia "Com US$ {v} o squad fica em {p}%" + "Aviso em US$ {80%}
    · pausa em US$ {100%}", **Cancelar** e **Salvar limite**; 422 mostra a mensagem no campo.
  - Barra lateral: item "Limites"; com algum limite em `warning` ou `exhausted`, o item mostra o aviso
    ("Atenção" ou "Sem crédito").
  - Chat: resposta 402 mostra o aviso "Sem crédito" com a mensagem da API e, para Dono/Admin, o link "Aumentar
    limite" para `/limits`; o texto digitado fica no campo.

- [ ] **Step 1: Write the failing tests**

```tsx
it('squad em 84% mostra Atenção e a barra amarela', async () => {
  /* … */
})
it('membro vê os números sem lápis nem Aumentar limite', async () => {
  /* … */
})
it('422 limit_above_company aparece no campo do diálogo', async () => {
  /* … */
})
it('402 no chat mostra Sem crédito e mantém o texto', async () => {
  /* … */
})
```

- [ ] **Step 2: Run to verify they fail**

Run: `npm test -w @capricorn/web`
Expected: FAIL.

- [ ] **Step 3: Implement** (mesma regra de composição da Task 7)

- [ ] **Step 4: Run to verify they pass**

Run: `npm run lint && npm run check-types && npm run test:cov`
Expected: PASS em tudo; 100% de cobertura nos pacotes com essa regra.

- [ ] **Step 5: Verificação ao vivo**

Com `docker compose up -d`, API, web e runner (`npm run dev -w @capricorn/runner`, Claude Code logado no
terminal), no navegador:

1. Dono abre o chat da Capri no projeto e pede "Contrate um redator para o Squad Lançamentos, a Vera está
   sobrecarregada". A resposta diz que o pedido foi para o Sua vez, sem afirmar que contratou.
2. A barra lateral mostra "Sua vez 1". O cartão tem rosto, nome, "Redator · Marketing · Squad Lançamentos",
   o motivo e "expira em 24 h".
3. **Contratar** → "Você aprovou" com contagem; **Desfazer** em menos de 30 s volta os botões.
4. **Contratar** de novo e esperar ~35 s: o cartão vira "Contratado", o agente aparece na árvore da empresa
   como Recruta e a ficha abre.
5. Outra pessoa (Membro do projeto, outra janela anônima) vê "{Dono} aprovou às {hora}. Nada para fazer aqui."
6. Em Limites, definir US$ 0,01 para a empresa; mandar mensagem para qualquer agente → aviso "Sem crédito" no
   chat. Voltar o limite para "Sem limite" e conferir que o chat volta a responder.
7. Membro em `/limits` vê os números sem botões de editar.

Anotar o que foi visto (prints ou `read_page`) no relatório da task.

- [ ] **Step 6: Commit**

```bash
git add apps/web
git commit -m "feat(web): limites do mês e Sem crédito no chat"
```
