# Agentes · Marco 4 (Permissões no fluxo real) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O Claude Code dos agentes sai do "só leitura": cada ferramenta vira uma ação (Ler, Editar, Rodar, Push,
Merge) decidida pelo rank, pela matriz do projeto e pelas exceções; o que pede Sua vez espera a decisão no meio da
execução; "Sempre para {agente} neste projeto" grava a exceção; a tela "Permissões dos agentes" mostra a matriz do
projeto e as exceções com Revogar.

**Architecture:** A API calcula o nível (`allow | ask | deny`) de cada ação para (agente, projeto) e manda junto no
`chat.message`. O runner sobe um MCP HTTP local (`127.0.0.1`, token por execução) e passa ao `claude -p`
`--permission-mode manual --permission-prompt-tool mcp__capricorn_perm__decide`. A tool mapeia ferramenta → ação:
`allow` libera na hora, `deny` recusa com "sem permissão neste projeto", `ask` manda `approval.requested`
(`kind: 'permission'`) e segura a resposta até o comando `approval.resolved`, que a API envia pelo varredor depois
da janela de Desfazer (ou na expiração). Na aprovação com "Sempre para", a API grava `AgentPermissionException`.

**Tech Stack:** Fastify 5, Prisma 7, zod, CASL (`@capricorn/authz`), WebSocket do runner, `@modelcontextprotocol/sdk`
(servidor MCP HTTP no runner), Claude Code CLI 2.1.332, Mastra + `ai-sdk-provider-claude-code`, Next 16 + TanStack
Query + shadcn customizado conforme o Paper, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-26-agentes-design.md` — §7, §15 ("Decisões do marco 3", "Decisões do marco
3.5", **"Decisões do marco 4"**), §14.1, §16 item 4. `docs/produto.md` §Permissões e §Aprovações. Telas: Paper,
arquivo **Capricorn** (id `01M84GM5HAY8GBX0BYS09N2ZFR`): página "Agentes - Sua vez (aprovações)" (artboards
"Sua vez · Fila do projeto · Pendente · 1440", "Desfazer ativo", "Expirado", "Expirando", regras), página
"Autenticação - Permissões dos agentes" (artboard "Permissões dos agentes · Matriz · 1440" e a versão de Membro),
página "Agentes - Conversa com agente" (a linha de espera nasce lá na Task 8). Evidências técnicas do CLI:
nota `marco-4-spike.md` na pasta de notas da sessão (resumo na seção "Fatos do CLI" abaixo).

## Global Constraints

- Tudo do repo: Node ≥ 24, ESM, TS 6, hexagonal com ESLint barrando imports; **100%** de cobertura em agents,
  authz, database, api e runner (`*.spec.ts` ao lado, `*.int.spec.ts` contra `capricorn_test`); no `apps/web`, todo
  arquivo criado ou tocado fica a 100% (decisão do usuário). Ler os `docs/` do turbo instalado antes de mexer em
  `turbo.json`.
- Textos em pt-BR, código em inglês. Telas compõem componentes do shadcn customizados conforme o Paper. Textos
  visíveis exatos vêm do Paper.
- **Nunca** `--dangerously-skip-permissions` nem `bypassPermissions`. O Claude Code autentica só pelo login do
  terminal; nada de chave da Anthropic. O runner nunca recebe credencial do banco. As regras de negação do `.env`
  (`Read(./.env)`, `Read(./.env.*)`, `Read(**/.env)`, `Read(**/.env.*)`) continuam.
- Erros da API no formato `{ code, message }`. Códigos já existentes: `403 forbidden`, `404 not_found`,
  `410 approval_expired`, `409 approval_already_decided`, `409 approval_undo_closed`.
- Prazos: pedido 24 h (`APPROVAL_TTL_MS`), aviso 20 h, Desfazer 30 s (`UNDO_WINDOW_MS`), varredor 5 s.
- Níveis: `—` do projeto = não pode de vez (sem pedido); `!` do projeto ou ação acima do rank = pede Sua vez;
  exceção ativa libera o que seria `ask`; `—` ganha de exceção; `hire` sempre `ask`.
- `MCP_TOOL_TIMEOUT` do `claude -p` da tool e do Claude do pensamento: `90_000_000` ms (25 h).
- A execução que espera continua ocupando a vaga do runner (limite 3).
- Fora deste marco: editar a matriz depois de aberta; "Ver diff" no cartão; reverter ação depois dos 30 s; retomar
  a execução depois que o runner caiu; queda de rank automática (o `authz` já ignora exceção acima do rank atual);
  versão 375 do cartão; SSE para a web.

## Fatos do CLI (claude 2.1.332, testados)

- A tool recebe `{ tool_name, input, tool_use_id }`; responde um conteúdo de texto com o JSON
  `{"behavior":"allow","updatedInput":{...}}` ou `{"behavior":"deny","message":"..."}` (a mensagem chega ao modelo).
  Saída inválida = negado.
- `--permission-mode manual` consulta a tool; `dontAsk` nega sem consultar. `--disallowedTools` nega sem
  consultar; `--allowedTools` libera sem consultar. Bash só-leitura (`echo`, `ls`…) é liberado pelo próprio CLI
  sem consultar.
- HTTP JSON corta em 60 s sem `MCP_TOOL_TIMEOUT`; com o valor alto (ou SSE com keepalive) espera. Timeout vira erro
  da tool e o comando não roda. O stream-json não mostra nada enquanto espera.

## Review Focus

1. O runner cai (ou a pessoa cancela) com um pedido esperando: a execução termina `failed` com "O computador
   desligou enquanto esperava a Sua vez." (ou `cancelled`), o pedido continua na Sua vez e aprovar depois não
   manda nada que reabra a execução. Testes nas Tasks 4, 6 e 7.
2. Recusar e Desfazer: a decisão só chega ao runner depois dos 30 s; desfazer dentro da janela volta o pedido a
   pendente e o runner continua esperando; desfazer uma aprovação com "Sempre para" não grava exceção. Testes na
   Task 4.
3. `git push` com `RUN_COMMAND` liberado e `PUSH` em `!`: o push pede Sua vez e os outros comandos rodam direto;
   `git push` com `PUSH` em `—` é recusado sem pedido. Testes nas Tasks 1 e 6.
4. Duas decisões para o mesmo pedido (resolved repetido, ou de outro runner, ou de pedido de outra execução): a
   segunda é ignorada e a tool responde uma vez só. Testes nas Tasks 4 e 6.
5. Membro tenta marcar "Sempre para": 403 `forbidden`, nada é aprovado. Pedido de contratação com `always`: 422.
   Testes na Task 4.

---

## File Structure

- `packages/agents/src/permissions.ts` (novo): mapa ferramenta → ação, níveis, payload do pedido de permissão.
- `packages/agents/src/protocol.ts`, `instructions.ts`, `approvals.ts`: `approval.requested` com `permission`,
  comando `approval.resolved`, `permissions` no `chat.message`, instruções sem "só leitura".
- `packages/authz/src/agent-ability.ts`, `types.ts`: `decideAgentAction` → `allow | ask | deny`.
- `packages/database`: migração `*_permission_flow` (`ApprovalRequest.runnerNotifiedAt`), repositórios de
  restrições por rank e de exceções.
- `apps/api`: `services/agent-permissions.ts` (novo), use cases `get-project-permissions`,
  `revoke-permission-exception` (novos); `send-chat-message`, `record-runner-event`, `decide-approval`,
  `process-due-approvals`, `list-approvals` (mudam); rotas `project-permission.routes.ts` (novo), `approval.routes.ts`.
- `apps/runner`: `adapters/outbound/permissions/permission-mcp-server.adapter.ts` (novo),
  `application/pending-approvals.ts` (novo), `use-cases/resolve-approval.use-case.ts` (novo); `claude-code-stream`,
  `claude-code.tool`, `agent-model`, `handle-chat-message`, `container`, `claude-tool-summary`, README (mudam).
- `apps/web`: cartão de permissão em `approvals/_components/permission-approval.tsx` (novo) + `approval-card`,
  `undo-bar`, `use-decide-approval`; linha de espera no chat (`agent-chat`/`use-run-stream`); tela
  `settings/companies/[companyId]/permissions` (muda); serviço e hooks de permissões do projeto (novos).

---

### Task 1: Regras compartilhadas, mapa ferramenta → ação e protocolo

**Files:**

- Create: `packages/agents/src/permissions.ts` (+ spec)
- Modify: `packages/agents/src/protocol.ts`, `instructions.ts`, `approvals.ts`, `index.ts` (+ specs)

**Interfaces:**

- Produces (`permissions.ts`):
  - `FLOW_ACTIONS = ['READ', 'EDIT', 'RUN_COMMAND', 'PUSH', 'MERGE'] as const`; `type FlowAction`.
  - `type PermissionLevel` (reusa `PERMISSION_LEVELS` de `projects.ts`); `agentPermissionsSchema =
z.record(z.enum(FLOW_ACTIONS), z.enum(PERMISSION_LEVELS))` com as 5 chaves obrigatórias; `type AgentPermissions`.
  - `actionForTool(toolName: string, input: unknown): FlowAction | null` — `Read|Grep|Glob|LS` → READ;
    `Edit|Write|MultiEdit|NotebookEdit` → EDIT; `Bash`: comando (`input.command`, aparado) que começa com
    `git push` → PUSH; com `git merge` ou `gh pr merge` → MERGE; resto → RUN_COMMAND (inclusive compostos: se
    **qualquer** trecho separado por `&&`, `;`, `||` ou `|` for push/merge, vale o mais alto, ordem
    MERGE > PUSH > RUN_COMMAND). Outra ferramenta → `null` (= recusa).
  - `PERMISSION_DENIED_MESSAGE = 'Sem permissão neste projeto.'`; `APPROVAL_EXPIRED_MESSAGE = 'O pedido expirou.'`;
    `RUNNER_GONE_MESSAGE = 'O computador desligou enquanto esperava a Sua vez.'`.
  - `permissionRequestSchema = z.object({ requestKey: z.string().uuid(), action: z.enum(FLOW_ACTIONS), toolName:
z.string().max(64), command: z.string().max(2000).nullable(), path: z.string().max(1024).nullable() })`;
    `type PermissionRequest`.
  - `CLAUDE_MCP_TOOL_TIMEOUT_MS = 90_000_000`.
- Produces (`protocol.ts`):
  - `chat.message` ganha `permissions: AgentPermissions` (obrigatório).
  - `approval.requested` vira união por `kind`: o `hire` atual e `{ runId, agentId, kind: 'permission', request:
PermissionRequest }`.
  - Comando novo `approval.resolved` `{ type, approvalId, runId, requestKey, decision: 'allow' | 'deny', message:
string | null }`, no `cloudCommandSchema`; tipo `ApprovalResolvedCommand`.
- Produces (`instructions.ts`): tira "neste momento você só pode ler o projeto" e "explique que ainda não tem
  permissão"; põe: "Você pode ler, editar, rodar comandos e enviar código conforme o seu rank e o projeto. Quando
  uma ação precisar de aprovação, ela espera a Sua vez; se for recusada, siga sem ela e diga o que ficou de fora."

- [ ] **Step 1: Write the failing tests** — `actionForTool('Read', {})` → READ; `('Write', …)` → EDIT;
      `('Bash', { command: 'npm test' })` → RUN_COMMAND; `('Bash', { command: '  git push origin x' })` → PUSH;
      `('Bash', { command: 'npm test && git push' })` → PUSH; `('Bash', { command: 'gh pr merge 3' })` → MERGE;
      `('WebFetch', {})` → null; `('Bash', {})` → RUN_COMMAND. `agentPermissionsSchema` recusa objeto sem `MERGE`.
      `cloudCommandSchema` aceita `approval.resolved` e recusa `decision: 'maybe'`; `runnerEventSchema` aceita
      `approval.requested` `permission` e recusa `requestKey` que não é uuid; `chat.message` sem `permissions` é
      recusado. `buildAgentInstructions` não contém "só pode ler".
- [ ] **Step 2: Run to fail** — `npm test -w @capricorn/agents` → FAIL.
- [ ] **Step 3: Implement**; exportar no `index.ts`.
- [ ] **Step 4: Run** — `npm run test:cov -w @capricorn/agents`, `npm run check-types -w @capricorn/agents` → PASS,
      100%. (API e runner quebram tipos até as Tasks 4 e 7; anotar.)
- [ ] **Step 5: Commit** — `feat(agents): mapa ferramenta → ação e protocolo de permissão`

---

### Task 2: `decideAgentAction` com três níveis

**Files:**

- Modify: `packages/authz/src/types.ts`, `agent-ability.ts` (+ spec); `apps/web/src/lib/company/agent-permissions.ts`
  (+ spec) só para acompanhar a assinatura

**Interfaces:**

- Produces:
  - `AgentContext.projectPolicies: Record<projectId, { denied: AgentAction[]; ask: AgentAction[] }>` no lugar de
    `projectRestrictions`.
  - `decideAgentAction(ctx, action, projectId): 'allow' | 'ask' | 'deny'` — ordem: `denied` do projeto → `deny`;
    `hire` → `ask`; ação fora do rank padrão ou em `ask` do projeto → `ask`, a não ser que haja exceção ativa
    (`RANK_ORDER[rank] >= RANK_ORDER[grantedAtRank]`) para (projeto, ação) → `allow`; senão `allow`.

- [ ] **Step 1: Write the failing tests** — Especialista, projeto com `ask: ['push']` e exceção de push ativa →
      `allow`; mesma exceção com rank atual Operador → `ask`; Operador com `denied: ['edit']` e exceção de edit → `deny`;
      Recruta `run_command` sem nada → `ask`; Lenda `hire` com exceção → `ask`; projeto sem política → comportamento de
      hoje.
- [ ] **Step 2: Run to fail** — `npm test -w @capricorn/authz` → FAIL.
- [ ] **Step 3: Implement** e ajustar o chamador da web (matriz da empresa passa `projectPolicies: {}`).
- [ ] **Step 4: Run** — `npm run test:cov -w @capricorn/authz`, `npm run test:cov -w @capricorn/web` (arquivos tocados
      100%), check-types dos dois → PASS.
- [ ] **Step 5: Commit** — `feat(authz): permissão do agente com pode, pede e não pode`

---

### Task 3: Banco: restrições, exceções e aviso ao runner

**Files:**

- Modify: `packages/database/prisma/schema.prisma`; Create migração `*_permission_flow`
- Create: `packages/database/src/repositories/prisma-permission-exception.repository.ts` (+ `.int.spec.ts`)
- Modify: `prisma-project.repository.ts`, `prisma-approval.repository.ts` (+ int specs), `index.ts`

**Interfaces:**

- Schema: `ApprovalRequest.runnerNotifiedAt DateTime?`; `@@index([agentId, projectId, revokedAt])` em
  `AgentPermissionException` (troca o índice atual).
- Produces:
  - `ProjectRepository.findRankPolicies(projectId): Promise<{ rank: Rank; deniedActions: AgentAction[];
approvalActions: AgentAction[] }[]>`.
  - `PermissionExceptionRepository`: `create({ id, agentId, projectId, action, grantedById, grantedAtRank,
createdAt })`, `listActive(agentId, projectId)`, `listActiveForProject(projectId): Promise<
PermissionExceptionView[]>` (com `agentName`, `agentRank`, `grantedByName`), `listRevokedForProject(projectId,
since: Date)`, `revoke(id, projectId, by: string, reason: 'manual', at: Date): Promise<boolean>` (só se
    `revokedAt` nulo).
  - `ApprovalRepository.listDue(now)` passa a devolver também `toNotify`: pedidos `type PERMISSION` com
    `runnerNotifiedAt` nulo e (`status rejected` com `undoUntil <= now`) ou (`status expired`);
    `markRunnerNotified(id, at): Promise<boolean>` (só se ainda nulo).

- [ ] **Step 1: Write the failing int tests** — `revoke` de outro projeto → `false`; `listActive` não traz revogada;
      `listDue` traz o rejeitado de permissão depois de `undoUntil` e não o de contratação; `markRunnerNotified` duas
      vezes → `true`, `false`; `findRankPolicies` devolve as 5 linhas de um projeto aberto.
- [ ] **Step 2: Run to fail** — `npm run test -w @capricorn/database` → FAIL.
- [ ] **Step 3: Implement** (`prisma migrate dev --name permission_flow`; o int setup aplica no `capricorn_test`).
- [ ] **Step 4: Run** — `npm run test:cov -w @capricorn/database` → PASS, 100%.
- [ ] **Step 5: Commit** — `feat(database): exceções de permissão e aviso de decisão ao runner`

---

### Task 4: API: pedido de permissão, decisão e "Sempre para"

**Files:**

- Create: `apps/api/src/application/services/agent-permissions.ts` (+ spec)
- Modify: use cases `send-chat-message`, `record-runner-event`, `decide-approval`, `process-due-approvals`,
  `list-approvals` (+ specs); `approval.routes.ts` (+ spec); container

**Interfaces:**

- Consumes: Tasks 1-3.
- Produces:
  - `permissionsFor(deps, { agentId, rank, projectId }): Promise<AgentPermissions>` — monta o `AgentContext` com
    `findRankPolicies` (linha do rank do agente) e `listActive`, e chama `decideAgentAction` para as 5 ações.
  - `SendChatMessage` põe `permissions` no `chat.message`.
  - `RecordRunnerEvent` aceita `approval.requested` `permission`: confere execução/agente/runner como hoje, confere
    que a ação é `ask` agora (recalcula `permissionsFor`; se não for, ignora), cria `ApprovalRequest`
    `type PERMISSION`, `optional: false`, `payload = { ...request, runId }`, expira em 24 h, audita
    `approval.requested`. Duplicado (mesmo `requestKey`) → `duplicate`.
  - `POST …/approvals/:id/approve` aceita corpo opcional `{ always?: boolean }`. `always` só em `PERMISSION` (senão
    422 `always_not_allowed`, "Este pedido não aceita Sempre para.") e só Dono/Admin
    (`ability.can('create', 'PermissionException')`, senão 403 `forbidden`). Grava `payload.always = true`.
  - `ProcessDueApprovals`:
    - `PERMISSION` aprovado e fora da janela → `executed`; se `always`, cria a exceção (`grantedAtRank` = rank atual
      do agente, `grantedById` = quem decidiu) e audita `permission.exception_granted`; se a execução do pedido
      ainda está `running`, enfileira `approval.resolved` `allow` (CloudCommand + `hub.send`) e
      `markRunnerNotified`; se não está, só registra.
    - `toNotify`: recusado → `approval.resolved` `deny` com `rejectReason` (ou "Pedido recusado."); expirado →
      `deny` com `APPROVAL_EXPIRED_MESSAGE`; mesma regra de execução `running`.
  - `ListApprovals`: o item ganha `permission?: { action, toolName, command, path, always: boolean }` e
    `canAlways: boolean` (quem vê pode marcar).

- [ ] **Step 1: Write the failing tests** — `permissionsFor` com OPERATOR `approvalActions ['RUN_COMMAND']` e
      `deniedActions ['PUSH']` → `{ READ: allow, EDIT: allow, RUN_COMMAND: ask, PUSH: deny, MERGE: ask }`;
      `chat.message` enviado leva `permissions`; pedido `permission` cria o `ApprovalRequest` e o repetido é `duplicate`;
      pedido para ação que já é `allow` é ignorado; aprovar com `always` como Membro → 403 e nada muda (Review Focus 5);
      `always` em contratação → 422; aprovado + 30 s → um `approval.resolved allow` e a exceção gravada; desfeito dentro
      da janela → nada enviado e nenhuma exceção (Review Focus 2); recusado + 30 s → `deny` com o motivo; expirado →
      `deny` "O pedido expirou."; execução já `failed` → aprovar só registra, nenhum comando (Review Focus 1); rodada do
      varredor repetida não manda de novo (Review Focus 4).
- [ ] **Step 2: Run to fail** — `npm test -w @capricorn/api -- approval agent-permissions send-chat record-runner` → FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** — `npm run test:cov -w @capricorn/api`, check-types e lint da api → PASS, 100%.
- [ ] **Step 5: Commit** — `feat(api): pedido de permissão na Sua vez, decisão ao runner e Sempre para`

---

### Task 5: API: permissões do projeto e Revogar

**Files:**

- Create: `apps/api/src/application/use-cases/get-project-permissions.use-case.ts`,
  `revoke-permission-exception.use-case.ts` (+ specs)
- Create: `apps/api/src/adapters/inbound/http/routes/project-permission.routes.ts` (+ spec); registrar

**Interfaces:**

- Produces:
  - `GET /companies/:companyId/projects/:projectId/permissions` → `{ matrix: Record<Rank, Record<'READ'|'EDIT'|
'RUN_COMMAND'|'PUSH'|'MERGE'|'PLAN'|'HIRE', 'allow'|'ask'|'deny'>>, exceptions: ExceptionItem[], fallen:
ExceptionItem[] }`, com `ExceptionItem = { id, agentId, agentName, agentRank, action, grantedByName, createdAt,
revokedAt: string | null, reason: 'manual' | 'rank_dropped' | null }`. A matriz aplica o padrão do rank e a
    política do projeto (sem exceções). `exceptions` = ativas; `fallen` = revogadas nos últimos 7 dias **ou** ativas
    cujo `grantedAtRank` está acima do rank atual do agente (essas saem com `reason: 'rank_dropped'`). Quem pode ver:
    Dono/Admin e membros do projeto (senão 404).
  - `POST …/permissions/exceptions/:exceptionId/revoke` → 204; só `ability.can('revoke', 'PermissionException')`
    (senão 403); já revogada → 409 `exception_already_revoked` ("Esta exceção já foi revogada."); audita
    `permission.exception_revoked`.

- [ ] **Step 1: Write the failing tests** — matriz do projeto aberto com o padrão do 3.5 traz OPERATOR
      `RUN_COMMAND: ask`, `PUSH: deny`; Membro de fora → 404; Membro do projeto vê; Membro revoga → 403; Admin revoga →
      204 e some de `exceptions`; segunda vez → 409; exceção com `grantedAtRank` ELITE e agente OPERATOR aparece em
      `fallen`.
- [ ] **Step 2: Run to fail**.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** — `npm run test:cov -w @capricorn/api` → PASS, 100%.
- [ ] **Step 5: Commit** — `feat(api): permissões do projeto e revogar exceção`

---

### Task 6: Runner: MCP de permissão e pedidos pendentes

**Files:**

- Create: `apps/runner/src/application/pending-approvals.ts`, `application/use-cases/resolve-approval.use-case.ts`,
  `adapters/outbound/permissions/permission-mcp-server.adapter.ts`, port
  `application/ports/outbound/permission-server.port.ts` (+ specs)
- Modify: `apps/runner/package.json` (dependência `@modelcontextprotocol/sdk`, se ainda não houver)

**Interfaces:**

- Consumes: Task 1.
- Produces:
  - `PendingApprovals`: `wait(requestKey, runId, signal): Promise<{ decision: 'allow'|'deny'; message: string|null }>`,
    `resolve(cmd: ApprovalResolvedCommand['payload']): boolean` (`false` se não há espera com esse `requestKey` **e**
    `runId`), `failRun(runId, message)` (recusa todas as esperas da execução).
  - `ResolveApproval.execute(cmd)`: chama `resolve`; desconhecido → só confirma.
  - `PermissionServerPort.open(run: { runId, agentId, permissions, onAsk(req: PermissionRequest): void,
onWaiting(summary: string): void, signal }): Promise<{ mcpConfig: string; toolName: string; close(): Promise<void> }>`
    — `toolName = 'mcp__capricorn_perm__decide'`; `mcpConfig` é o JSON `{"mcpServers":{"capricorn_perm":{"type":"http",
"url":"http://127.0.0.1:<porta>/mcp/<token>"}}}`; um servidor HTTP por runner (porta livre do SO), um token
    aleatório por execução; token desconhecido → 404.
  - A tool `decide({ tool_name, input, tool_use_id })`: `actionForTool`; `null` ou nível `deny` → `{"behavior":"deny",
"message": PERMISSION_DENIED_MESSAGE}`; `allow` → `{"behavior":"allow","updatedInput": input}`; `ask` → gera
    `requestKey`, chama `onAsk` e `onWaiting("Esperando a Sua vez · <resumo>")`, espera `PendingApprovals.wait` e
    responde conforme a decisão (mensagem do `deny` vai ao modelo). Execução cancelada → `deny` e fim da espera.

- [ ] **Step 1: Write the failing tests** — servidor de verdade em porta livre, chamado por um cliente MCP de
      teste: `Bash git push` com `PUSH: ask` chama `onAsk` com `action: 'PUSH'` e só responde depois do `resolve`;
      `Bash npm test` com `RUN_COMMAND: allow` responde `allow` na hora (Review Focus 3); `PUSH: deny` → `deny` sem
      `onAsk`; `resolve` com `runId` de outra execução → `false` e a espera continua; segundo `resolve` → `false`
      (Review Focus 4); `signal` abortado → `deny`; token errado → 404; `failRun` recusa com a mensagem dada.
- [ ] **Step 2: Run to fail** — `npm test -w @capricorn/runner -- permission pending resolve` → FAIL.
- [ ] **Step 3: Implement** com o `@modelcontextprotocol/sdk` (Streamable HTTP, sem sessão; resposta por SSE para
      aguentar a espera).
- [ ] **Step 4: Run** — `npm run test:cov -w @capricorn/runner` → PASS, 100% (tipos de `container` ainda quebrados
      até a Task 7; anotar).
- [ ] **Step 5: Commit** — `feat(runner): MCP local que decide permissões e espera a Sua vez`

---

### Task 7: Runner: o `claude -p` passa a perguntar

**Files:**

- Modify: `adapters/outbound/claude-code/claude-code-stream.adapter.ts`, `ports/outbound/claude-code.port.ts`,
  `adapters/outbound/mastra/claude-code.tool.ts`, `agent-model.ts`, `mastra-agent-brain.adapter.ts`,
  `application/use-cases/handle-chat-message.use-case.ts`, `domain/claude-tool-summary.ts`, `config/container.ts`
  (+ specs), `apps/runner/README.md`

**Interfaces:**

- Consumes: Tasks 1 e 6.
- Produces:
  - `ClaudeRunRequest` ganha `permission: { mcpConfig: string; toolName: string } | null`.
  - argv do `claude -p`: `--permission-mode manual --permission-prompt-tool <toolName> --mcp-config <mcpConfig>
--strict-mcp-config --tools Read,Grep,Glob,Edit,Write,Bash --allowedTools Read,Grep,Glob` (sem `Read…` em
    `allowedTools` se `READ` não for `allow`), as 4 regras do `.env` em `--disallowedTools`; `env` do filho com
    `MCP_TOOL_TIMEOUT=90000000`. Sem `permission` (teste/sem permissões) → argv de hoje.
  - O Claude do pensamento (`agent-model.ts`) recebe `MCP_TOOL_TIMEOUT=90000000` no `env`, para a chamada da tool
    `claude_code` poder esperar.
  - `HandleChatMessage`: abre o servidor de permissão por execução com `chat.message.permissions`; `onAsk` →
    `approval.requested` `permission`; `onWaiting` → `run.tool` com o resumo; fecha no fim; cancelar → recusa as
    esperas e mata o processo como hoje.
  - `container.ts`: `approval.resolved` → `ResolveApproval`; ao desligar, `PendingApprovals.failRun` em toda execução
    esperando e a execução termina `failed` com `RUNNER_GONE_MESSAGE` (Review Focus 1).
  - `summarizeClaudeToolUse`: `Edit/Write` → "Editando {arquivo}", `Bash` → "Rodando {comando até 80}".
  - README: seção "Permissões" (níveis, MCP local, `MCP_TOOL_TIMEOUT`, nunca `--dangerously-skip-permissions`).

- [ ] **Step 1: Write the failing tests** — argv exato com `permission` (ordem e flags, `manual`, sem `dontAsk`, sem
      `--dangerously-skip-permissions`) e o `env` com `MCP_TOOL_TIMEOUT`; `READ: ask` tira `Read,Grep,Glob` do
      `--allowedTools`; execução com pedido manda `approval.requested` e um `run.tool` "Esperando a Sua vez · Rodando
      git push"; `approval.resolved` chega e a espera acaba; desligar com espera → `run.finished failed` com
      "O computador desligou enquanto esperava a Sua vez."; cancelar com espera → `cancelled`.
- [ ] **Step 2: Run to fail**.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** — `npm run test:cov -w @capricorn/runner`, `npm run check-types` na raiz → PASS, 100%.
- [ ] **Step 5: Commit** — `feat(runner): claude -p pergunta permissão pelo MCP local`

---

### Task 8: Paper: a espera no chat

**Files:** Paper, arquivo Capricorn, página "Agentes - Conversa com agente" (não mexe no repo).

**Interfaces:**

- Produces: um artboard "Conversa · Esperando a Sua vez · 1440" no padrão das telas da página (mesmos tokens e
  componentes), com: a linha no stream de ferramentas no estado esperando ("Esperando a Sua vez · git push origin
  docs/dark-mode", link "Abrir pedido"), o estado depois ("Liberado · git push" / "Recusado · git push" com o
  motivo) e o chip da barra lateral "1 na sua vez". Textos registrados no artboard de regras da página.

- [ ] **Step 1:** Ler o guia do Paper, a página e as linhas de ferramenta já desenhadas (`get_jsx`).
- [ ] **Step 2:** Desenhar com `write_html`, revisar com `get_screenshot`, `finish_working_on_nodes`.
- [ ] **Step 3:** Registrar no ledger os textos e tamanhos exatos para a Task 10.

---

### Task 9: Web: cartão de permissão e "Sempre para"

**Files:**

- Create: `apps/web/src/app/[locale]/(protected)/approvals/_components/permission-approval.tsx` (+ spec)
- Modify: `approval-card.tsx`, `undo-bar.tsx`, `approval-format.ts`, `hooks/use-decide-approval.ts`,
  `services/approvals.service.ts`, `lib/api/types.ts`, mensagens pt-BR/en/es (+ specs)

**Interfaces:**

- Consumes: Task 4 (`permission`, `canAlways`, `always`).
- Produces (textos do Paper "Sua vez · Fila do projeto"): eyebrow "PEDIDO DE PERMISSÃO"; título "{comando curto} ·
  {agente}"; mono "claude -p → permission prompt tool · {toolName}({comando}) · {AÇÃO}"; cabeça "{agente} quer
  liberar {ação}"; corpo "{rank} precisa de aprovação para {o que faz}. A tarefa espera."; caixa com o comando ou
  o caminho; botões "Aprovar {ação}" e "Recusar" (sem "Ver diff"); caixa "Sempre para {agente} neste projeto" com
  a ajuda "Só Dono ou Admin marcam. Vale só no {projeto}, fica em Permissões do projeto e cai sozinha se {agente}
  perder rank." — só quando `canAlways`. Desfazer de permissão: "O {ação} começa em {s} s". Ações em pt-BR: Ler,
  Editar, Rodar comando, Push, Merge.

- [ ] **Step 1: Write the failing tests** — pedido de push mostra "Rook quer liberar git push" e "A tarefa espera.";
      Membro não vê a caixa; Dono marca e o POST leva `{ always: true }`; contratação continua igual; Desfazer de
      permissão mostra "O push começa em".
- [ ] **Step 2: Run to fail** — `npm test -w @capricorn/web -- approval permission` → FAIL.
- [ ] **Step 3: Implement** compondo `Card`, `Checkbox`, `Button`, `Badge` já customizados.
- [ ] **Step 4: Run** — `npm run test:cov -w @capricorn/web` (tocados 100%), lint, check-types → PASS.
- [ ] **Step 5: Commit** — `feat(web): pedido de permissão na Sua vez com Sempre para`

---

### Task 10: Web: a espera no chat

**Files:** `apps/web/src/hooks/use-run-stream.ts`, o componente que desenha as linhas de ferramenta do chat
(`agent-chat` e filhos) (+ specs), mensagens.

**Interfaces:**

- Consumes: Task 7 (`run.tool` com o resumo "Esperando a Sua vez · …"), Task 8 (desenho e textos).
- Produces: a linha de ferramenta cujo resumo começa com "Esperando a Sua vez" ganha o estado do Paper (ícone,
  cor) e o link "Abrir pedido" para `/approvals?projectId={projectId}`; quando a execução segue, as linhas
  seguintes aparecem como hoje.

- [ ] **Step 1: Write the failing tests** — stream com a linha de espera mostra o link para a Sua vez do projeto;
      linha comum não mostra.
- [ ] **Step 2-4:** falhar, implementar, `npm run test:cov -w @capricorn/web` (tocados 100%), lint, check-types.
- [ ] **Step 5: Commit** — `feat(web): espera da Sua vez no chat`

---

### Task 11: Web: "Permissões dos agentes" por projeto

**Files:** `settings/companies/[companyId]/permissions/page.tsx`, `_components/agent-permissions-view.tsx` (+ spec);
Create `services/project-permissions.service.ts`, `hooks/use-project-permissions.ts`,
`hooks/use-revoke-exception.ts` (+ specs); mensagens.

**Interfaces:**

- Consumes: Task 5.
- Produces (Paper "Permissões dos agentes · Matriz · 1440" e a versão de Membro): subtítulo "O padrão vem do rank.
  Neste projeto você só pode tirar permissões. O que o agente não pode vira pedido na Sua vez."; seletor de projeto
  (começa no projeto atual); cabeçalho "RANK | Lê | Edita | Comandos | Push | Merge | Planos | Contratar"; células
  ✓ / "Pede" / "—"; seção "EXCEÇÕES NESTE PROJETO · {n}" com "{agente} · {rank} pode {ação}", "Marcado por {pessoa}
  em {dd/mm} · cai se {agente} perder rank" e "Revogar" (só Dono/Admin); as caídas com "Caiu em {dd/mm}: {agente}
  voltou a {rank}" e o selo "Caiu". Some o aviso "Por enquanto é só leitura…".

- [ ] **Step 1: Write the failing tests** — troca de projeto refaz a consulta; OPERATOR × Comandos mostra "Pede";
      Revogar chama o POST e a exceção some; Membro não vê Revogar; exceção caída mostra o selo.
- [ ] **Step 2-4:** falhar, implementar, testes/lint/tipos.
- [ ] **Step 5: Commit** — `feat(web): permissões do projeto e exceções com Revogar`

---

### Task 12: Verificação ao vivo

API, web e runner ligados; login do Claude Code no terminal; projeto aberto no 3.5 (OPERATOR com `RUN_COMMAND` em
"—" no projeto de teste) e um projeto com o padrão do Paper.

1. Agente Operador no projeto padrão: "rode `npm run lint`" → linha "Esperando a Sua vez · Rodando npm run lint"
   com link; o pedido aparece na Sua vez como "{agente} quer liberar …".
2. Recusar com motivo → depois de 30 s a execução segue e o agente diz que ficou sem rodar.
3. Pedir de novo, aprovar com "Sempre para" (Dono) → depois de 30 s o comando roda; a exceção aparece em
   Permissões dos agentes › projeto; uma terceira vez roda sem pedir.
4. Revogar a exceção → a próxima vez volta a pedir.
5. Projeto de teste ("—" em Rodar para Operador): o agente recebe "Sem permissão neste projeto." e nenhum pedido
   nasce.
6. `git push` com Especialista e `PUSH` em "!" → pede; outros comandos rodam direto.
7. Aprovar e Desfazer dentro de 30 s → o pedido volta a pendente e a execução continua esperando.
8. Desligar o runner com um pedido esperando → a execução termina "falhou" com "O computador desligou enquanto
   esperava a Sua vez."; aprovar depois só registra.
9. `.env` continua negado (Read e Grep).

- [ ] Rodar os 9 passos e registrar no ledger o que passou e o que não deu para rodar (e por quê).
- [ ] **Commit** de qualquer correção achada, com revisão da correção.
