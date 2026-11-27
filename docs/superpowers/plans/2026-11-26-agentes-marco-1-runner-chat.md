# Agentes · Marco 1: runner local + chat em stream com a Capri · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A pessoa conversa com a Capri pelo `apps/web` e vê a resposta chegar aos poucos. A Capri é um agente
Mastra rodando no runner local, e o trabalho de verdade dela passa pela tool `claude_code`
(`claude -p --output-format stream-json`) na pasta do projeto.

**Architecture:** Um novo `apps/runner` (Node, hexagonal) abre um WebSocket de saída para o `apps/api`. A API
grava as mensagens e as execuções, manda o comando `chat.message` ao runner do projeto e repassa os eventos `run.*`
aos clientes por SSE. Tipos do protocolo e o parser do stream-json ficam em `packages/agents`, compartilhados. A
execução de código sai da API.

**Tech Stack:** Node 24, TypeScript 6, ESM, Mastra (`@mastra/core` 1.x), `ai-sdk-provider-claude-code` (sem chave de API, desde 27/11/2026), Claude Code CLI
2.1.x, Fastify 5 + `@fastify/websocket`, `ws`, `@napi-rs/keyring`, Prisma 7, Vitest 5, Next 16 + TanStack Query.

**Spec:** [`docs/superpowers/specs/2026-11-26-agentes-design.md`](../specs/2026-11-26-agentes-design.md) (seções
5, 6.7, 7, 9.1, 15 e marco 1 da seção 16).

## Global Constraints

- Node ≥ 24, ESM (`"type": "module"`), TypeScript 6, npm workspaces. Antes de mexer em `turbo.json`, ler o
  `docs/` do turbo instalado (`AGENTS.md`).
- Hexagonal: `adapters → application → domain`, barrado por `no-restricted-imports` (copiar
  `apps/api/eslint.config.mjs` para o runner).
- Cobertura de 100% (lines, functions, statements, branches), com `*.spec.ts` ao lado do código e
  `*.int.spec.ts` para Prisma (banco `capricorn_test`).
- Textos de tela e de erro em pt-BR; nomes no código em inglês.
- Nunca `--dangerously-skip-permissions`.
- Claude Code: autenticação **só pelo login feito no terminal**. O runner não guarda nem injeta credencial da
  Anthropic para o `claude`. Se `claude auth status --json` não indicar login, o runner recusa a execução com
  `"Faça login no Claude Code pelo terminal"`.
- Sem chave de API de modelo (decidido pelo Claudio em 27/11/2026): o pensamento do Mastra usa o Claude Code em modo não
  interativo com o login do terminal (`ai-sdk-provider-claude-code`). Nenhuma chave da Anthropic é guardada; o keychain
  fica só com o refresh token. Chaves de outros fornecedores para futuros `modelId` ficam fora do escopo por enquanto.
- O runner nunca recebe credencial do banco.
- Neste marco a tool `claude_code` só lê: `--permission-mode dontAsk --allowedTools Read,Grep,Glob --tools Read,Grep,Glob
--setting-sources ""` (as duas últimas desde 27/11/2026: só as ferramentas liberadas são oferecidas e nenhuma
  configuração do disco, como hooks ou env do projeto, é carregada; o login do terminal continua valendo). O mapa
  rank → ferramentas fica para o marco 4.
- Telas: componentes do shadcn de `apps/web/src/components/ui`, conforme o Paper.

## Review Focus

1. **Linha do stream-json quebrada entre dois chunks do stdout** → o parser junta até o `\n` e não perde nem
   duplica eventos (Task 1).
2. **Runner cai no meio de uma execução** → ao reconectar, reenvia os eventos sem `ack`, a API ignora os
   repetidos pelo `id` e o chat termina com uma mensagem só (Tasks 6 e 7).
3. **Mensagem enviada com o computador desligado** → a API grava a mensagem como `queued`, mostra "Computador
   desligado · 1 agente parado" e entrega quando o runner volta (Tasks 7 e 8).
4. **`claude` não logado ou ausente do PATH** → a execução termina `failed` com a mensagem pt-BR de login, sem
   travar o runner (Task 3).
5. **Membro abrindo o chat de um projeto do qual não faz parte** → 404, igual a projeto inexistente (Task 8).

---

## File Structure

```
packages/agents/                         novo · sem I/O
  src/claude-stream.ts                   parser NDJSON + schemas zod dos eventos do claude
  src/protocol.ts                        comandos/eventos runner↔nuvem (zod) + Envelope
  src/index.ts
packages/database/prisma/schema.prisma   + Runner, ProjectRunner, Chat, ChatMessage, Run, RunEvent; Project.name já existe
packages/database/src/repositories/      + prisma-runner / prisma-chat / prisma-run repositories
apps/runner/                             novo · hexagonal
  src/domain/…                           Run (estados), RunnerConfig
  src/application/ports/outbound/        claude-code.port, key-vault.port, cloud-link.port, agent-brain.port, config-store.port
  src/application/use-cases/             handle-chat-message, cancel-run
  src/adapters/outbound/claude-code/     claude-code-stream.adapter (spawn), claude-auth.adapter
  src/adapters/outbound/mastra/          capri-agent.ts, claude-code.tool.ts, mastra-agent-brain.adapter
  src/adapters/outbound/keyring/         keyring-key-vault.adapter
  src/adapters/outbound/cloud/           ws-cloud-link.adapter (reconnect, ack, outbox), api-session.adapter
  src/adapters/inbound/cli/              main.ts: login | keys set | projects add | start
  sandbox/Dockerfile                     movido de apps/api
apps/api/src/
  adapters/inbound/ws/runner-gateway.ts  /runners/connect
  adapters/inbound/http/routes/chat.routes.ts, project.routes.ts
  application/use-cases/                 send-chat-message, record-runner-event, register-runner, create-project
  application/services/run-hub.ts        fan-out ao vivo por runId
apps/web/src/
  services/chat.service.ts · lib/sse.ts · hooks/use-chat.ts · hooks/use-run-stream.ts
  app/[locale]/(protected)/projects/[projectId]/agents/[agentId]/page.tsx + _components/
```

---

### Task 1: `packages/agents`: parser do stream-json e protocolo

**Files:**

- Create: `packages/agents/{package.json,tsconfig.json,eslint.config.mjs,vitest.config.mjs}` (copiar o padrão de `packages/authz`: sem deps de Node, exports `.` → `./src/index.ts`)
- Create: `packages/agents/src/claude-stream.ts`, `claude-stream.spec.ts`, `protocol.ts`, `protocol.spec.ts`, `index.ts`

**Interfaces:**

- Produces:
  - `type ClaudeEvent = { kind: 'init'; sessionId: string; model: string } | { kind: 'text-delta'; text: string } | { kind: 'tool-use'; id: string; name: string; input: unknown } | { kind: 'tool-result'; toolUseId: string; isError: boolean } | { kind: 'result'; ok: boolean; text: string; sessionId: string; costUsd: number; inputTokens: number; outputTokens: number }`
  - `createClaudeStreamParser(): { push(chunk: string): ClaudeEvent[]; end(): ClaudeEvent[] }`: guarda o resto sem `\n`. Linhas que não são JSON ou de tipo desconhecido são ignoradas, sem lançar.
  - Mapeamento: `system/init` → `init`; `stream_event` com `content_block_delta`/`text_delta` → `text-delta`; `assistant` com bloco `tool_use` → `tool-use` (o texto do `assistant` é ignorado, porque já chegou por delta); `user` com `tool_result` → `tool-result`; `result` → `result` (`ok = subtype === 'success' && !is_error`, `costUsd = total_cost_usd ?? 0`, tokens de `usage`).
  - `protocol.ts`: `Envelope<T> = { id: string; type: T['type']; payload: T }`.
    - Comandos (nuvem→runner): `chat.message { runId, projectId, agentId, chatId, text, history: { role: 'person'|'agent'; text: string }[] }` e `run.cancel { runId }`.
    - Eventos (runner→nuvem): `runner.hello { runnerId, projects: { projectId, path }[], claudeLoggedIn: boolean }`, `run.started { runId, seq }`, `run.delta { runId, seq, text }`, `run.tool { runId, seq, name, summary }`, `run.finished { runId, seq, status: 'completed'|'failed'|'cancelled', text, error?: string, sessionId?: string, costUsd, inputTokens, outputTokens }`, `ack { id }`. Todo `run.*` tem `seq` (`run.started` = 0, crescente por execução).
    - Schemas zod `cloudCommandSchema` e `runnerEventSchema` (discriminated union em `type`); tipos inferidos exportados `CloudCommand`, `ChatMessageCommand`, `RunCancelCommand`, `RunnerEvent`, `RunEvent` (só os `run.*`).

- [ ] **Step 1: Write failing tests** em `claude-stream.spec.ts`:
  - `parses a line split across two chunks`: `push('{"type":"stream_event","event":{"type":"content_block_delta","delta":{"type":"text_delta","text":"Ol')` → `[]`; `push('á"}}}\n')` → `[{ kind: 'text-delta', text: 'Olá' }]`.
  - `maps result success`: linha `{"type":"result","subtype":"success","is_error":false,"result":"ok","session_id":"s1","total_cost_usd":0.012,"usage":{"input_tokens":10,"output_tokens":5}}` → `{ kind:'result', ok:true, text:'ok', sessionId:'s1', costUsd:0.012, inputTokens:10, outputTokens:5 }`.
  - `maps init, tool_use and tool_result`, `ignores garbage and unknown types`, `end() flushes a final line without newline`.
  - Em `protocol.spec.ts`: `cloudCommandSchema` aceita `chat.message` válido e recusa `run.delta`; `runnerEventSchema` recusa `run.finished` com `status:'done'`.
- [ ] **Step 2: Run** `npm test -w @capricorn/agents` → FAIL (módulos inexistentes).
- [ ] **Step 3: Implement** `claude-stream.ts` e `protocol.ts` com zod 4 (já usado no repo).
- [ ] **Step 4: Run** `npm run test:cov -w @capricorn/agents && npm run lint -w @capricorn/agents && npm run check-types -w @capricorn/agents` → PASS, 100%.
- [ ] **Step 5: Commit** `feat(agents): parser do stream-json do claude e protocolo do runner`

### Task 2: Banco: runners, chats e execuções

**Files:**

- Modify: `packages/database/prisma/schema.prisma`; nova migração via `npm run db:migrate -w @capricorn/database -- --name agents_runner_chat`
- Create: `packages/database/src/repositories/prisma-runner.repository.ts`, `prisma-chat.repository.ts`, `prisma-run.repository.ts`, os `.int.spec.ts` deles; exportar em `src/index.ts`

**Interfaces:**

- Produces (modelos):
  - `Runner { id, companyId, userId, sessionId, name, lastSeenAt, connectedAt? }`
  - `ProjectRunner { projectId @id, runnerId, path }`: um runner por projeto (spec 5.2).
  - `Project` ganha `createdAt @default(now())`.
  - `Chat { id, companyId, projectId, agentId, userId, createdAt, @@unique([projectId, agentId, userId]) }`
  - `ChatMessage { id, chatId, role: 'person'|'agent', text, status: 'queued'|'delivered'|'done'|'failed', runId?, createdAt }`
  - `Run { id, companyId, projectId, agentId, chatId, status: 'queued'|'running'|'completed'|'failed'|'cancelled', error?, sessionId?, costUsd Decimal, inputTokens Int, outputTokens Int, createdAt, finishedAt? }`
  - `RunEvent { id (envelope id) @id, runId, seq Int, type, payload Json, createdAt, @@index([runId, seq]) }`: guarda o stream para replay e auditoria (o `RunLog` da spec).
  - `CloudCommand { id @id, runnerId, type, payload Json, createdAt, ackedAt? }`: a fila de comandos sem `ack`.
- Produces (repositórios, funções puras sobre `PrismaClient`):
  - `createPrismaAgentRepositories(prisma)` → `{ runners, projectRunners, chats, chatMessages, runs, runEvents, cloudCommands }`. Cada um com só os métodos que as Tasks 7–8 usam: `runners.upsert`, `runners.markSeen`, `projectRunners.upsertMany(runnerId, items)`, `projectRunners.findByProject`, `chats.findOrCreate({companyId, projectId, agentId, userId})`, `chatMessages.create/listByChat(chatId, limit)/updateStatus`, `runs.create/update/findById`, `runEvents.insertIgnoringDuplicate(event)` (retorna `boolean` inserido), `runEvents.listAfter(runId, seq)`, `cloudCommands.enqueue/listPending(runnerId)/ack(id)`.

- [ ] **Step 1: Write failing int tests**:
  - `projectRunners.upsertMany moves a project to the new runner`
  - `runEvents.insertIgnoringDuplicate returns false on repeated id`
  - `cloudCommands.listPending excludes acked`
  - `chats.findOrCreate is idempotent`
- [ ] **Step 2: Run** `npm test -w @capricorn/database` → FAIL.
- [ ] **Step 3: Implement** o schema, a migração e os repositórios.
- [ ] **Step 4: Run** `npm run test:cov -w @capricorn/database` → PASS, 100%.
- [ ] **Step 5: Commit** `feat(database): runners, chats e execuções dos agentes`

### Task 3: Runner: scaffold e adapter do Claude Code em stream

**Files:**

- Create: `apps/runner/{package.json,tsconfig.json,tsconfig.build.json,eslint.config.mjs,vitest.config.mjs,README.md}` no padrão do `apps/api` (scripts `dev`, `build`, `start`, `lint`, `check-types`, `test`, `test:cov`; `bin` → `dist/adapters/inbound/cli/main.js`)
- Move: `apps/api/sandbox/Dockerfile` → `apps/runner/sandbox/Dockerfile`
- Create: `src/application/ports/outbound/claude-code.port.ts`, `src/adapters/outbound/claude-code/claude-code-stream.adapter.ts` (+ spec), `claude-auth.adapter.ts` (+ spec), `src/testing/fake-claude.mjs` (script Node que imprime fixtures NDJSON e respeita SIGTERM)

**Interfaces:**

- Consumes: `createClaudeStreamParser`, `ClaudeEvent` (Task 1).
- Produces:
  - `interface ClaudeRunRequest { prompt: string; cwd: string; model?: string; resumeSessionId?: string; allowedTools: readonly string[]; signal: AbortSignal }`
  - `interface ClaudeCodePort { run(req: ClaudeRunRequest): AsyncIterable<ClaudeEvent> }`
  - `interface ClaudeAuthPort { isLoggedIn(): Promise<boolean> }`
  - `class ClaudeCodeStream implements ClaudeCodePort` (`{ binary?: string }`). Args exatos: `['-p', prompt, '--output-format', 'stream-json', '--verbose', '--include-partial-messages', '--permission-mode', 'dontAsk', '--allowedTools', allowedTools.join(','), '--tools', allowedTools.join(','), '--setting-sources', '', ...(model ? ['--model', model] : []), ...(resume ? ['--resume', resume] : [])]`, `stdio: ['ignore','pipe','pipe']`. No `abort`: SIGTERM, e SIGKILL após 5 s. Saída ≠ 0 sem evento `result`: lança `ClaudeRunError` com o stderr aparado.
  - `class ClaudeAuth implements ClaudeAuthPort`: roda `claude auth status --json`; `true` só se o JSON tiver `loggedIn === true`. Binário ausente (ENOENT), JSON inválido ou campo ausente → `false`. (Conferir o nome do campo na versão instalada e ajustar o teste à saída real.)
  - `const CLAUDE_LOGIN_REQUIRED = 'Faça login no Claude Code pelo terminal'`

- [ ] **Step 1: Write failing tests** (usando `binary: process.execPath` + `fake-claude.mjs` via argumento):
  - `yields text deltas before result`
  - `passes read-only flags and never --dangerously-skip-permissions` (inspeciona os args que o fake ecoa)
  - `abort kills the process and ends the iterator`
  - `throws ClaudeRunError with stderr on non-zero exit without result`
  - `isLoggedIn false when binary missing`
- [ ] **Step 2: Run** `npm test -w @capricorn/runner` → FAIL.
- [ ] **Step 3: Implement** os adapters. O iterator vem de `child.stdout` com `for await`, alimentando o parser.
- [ ] **Step 4: Run** `npm run test:cov -w @capricorn/runner` → PASS, 100%.
- [ ] **Step 5: Commit** `feat(runner): app do runner e claude -p em stream`

### Task 4: Runner: cofre de chaves e configuração local

**Files:**

- Create: `src/application/ports/outbound/key-vault.port.ts`, `config-store.port.ts`, `src/adapters/outbound/keyring/keyring-key-vault.adapter.ts` (+ spec), `src/adapters/outbound/config/json-config-store.adapter.ts` (+ spec), `src/domain/runner-config.ts` (+ spec)

**Interfaces:**

- Produces:
  - `interface KeyVaultPort { get(name: KeyName): Promise<string | undefined>; set(name: KeyName, value: string): Promise<void> }`, com `type KeyName = 'refresh-token'` (a `'anthropic'` saiu em 27/11/2026, ver Global Constraints). O keyring usa o serviço `capricorn-runner`.
  - `interface RunnerConfig { apiUrl: string; runnerId: string; projects: { projectId: string; companyId: string; path: string }[] }` e `parseRunnerConfig(raw: unknown): RunnerConfig` (zod; `path` absoluto e existente é checado no adapter, não no domínio).
  - `JsonConfigStore` lê e grava `~/.capricorn/runner.json` (diretório injetável no teste), com `runnerId` gerado por `randomUUID()` na primeira leitura.

- [ ] **Step 1: Write failing tests**:
  - `parseRunnerConfig rejects relative path`
  - `JsonConfigStore creates runnerId once and keeps it`
  - `KeyringKeyVault returns undefined for missing key` (com a classe `Entry` do `@napi-rs/keyring` injetada como fake)
- [ ] **Step 2: Run** os testes → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run test:cov -w @capricorn/runner` → PASS.
- [ ] **Step 5: Commit** `feat(runner): chaves no keychain e config local`

### Task 5: Runner: Capri no Mastra com a tool `claude_code`

**Files:**

- Create: `src/application/ports/outbound/agent-brain.port.ts`, `src/adapters/outbound/mastra/claude-code.tool.ts` (+ spec), `capri-agent.ts` (+ spec), `mastra-agent-brain.adapter.ts` (+ spec)

**Interfaces:**

- Consumes: `ClaudeCodePort` (o `KeyVaultPort` deixou de ser usado aqui em 27/11/2026).
- Produces:
  - `type BrainChunk = { kind: 'text'; text: string } | { kind: 'tool'; name: string; summary: string } | { kind: 'done'; text: string; sessionId?: string; costUsd: number; inputTokens: number; outputTokens: number }`
  - `interface AgentBrainPort { reply(input: { agentId: string; cwd: string; text: string; history: { role: 'person'|'agent'; text: string }[]; signal: AbortSignal }): AsyncIterable<BrainChunk> }`
  - `createClaudeCodeTool(claude: ClaudeCodePort, cwd: string, signal: AbortSignal, emit: (event: ClaudeToolEvent) => void)` → tool no formato do AI SDK (`description`, `inputSchema: z.object({ prompt: z.string() })`, `execute`), levada ao CLI do cérebro pela ponte MCP `createAiSdkMcpServer('capricorn', …)` (o CLI a vê como `mcp__capricorn__claude_code`). Como ela roda fora do loop do Mastra, o progresso não usa `writer.custom`: cada `tool-use` emite `{ kind: 'tool', name, summary }`, cada `text-delta` emite `{ kind: 'delta' }` e o fim emite `{ kind: 'result', sessionId, costUsd, inputTokens, outputTokens }`. `allowedTools` vem fixo `['Read','Grep','Glob']`.
  - `CAPRI_INSTRUCTIONS` em `capri-agent.ts`: identidade Capri (Diretoria), pt-BR, usa `claude_code` para ler o projeto, cita os arquivos de onde tirou a resposta, nunca age acima do que tem permissão.
  - `MastraAgentBrain(claude, createModel)` monta o `Agent` com o modelo `claudeCode('sonnet', …)` do `ai-sdk-provider-claude-code` (login do terminal, sem chave; decidido pelo Claudio em 27/11/2026): `claude` do `PATH`, `tools: []`, só `mcp__capricorn__claude_code` liberada, `permissionMode: 'dontAsk'`, `permissionPrompts: 'none'`, `settingSources: []` e o ambiente limpo de credenciais. Junta o `fullStream` com os eventos da tool: `text-delta` → `text`; `tool` → `tool`; fim → `done`, somando custo (`providerMetadata['claude-code'].costUsd` do cérebro + custo da tool) e tokens das duas camadas.

- [ ] **Step 1: Write failing tests** (com o modelo fake do `ai/test` (`MockLanguageModelV2` ou o equivalente da versão instalada) e um `ClaudeCodePort` fake):
  - `streams text chunks in order`
  - `tool call emits a tool chunk with summary before done`
  - `abort stops claude via signal`
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** Ler a doc do Mastra instalado para os nomes exatos de chunk e do `writer`. A spec deste plano usa `text-delta` e `writer.custom` conforme o Mastra 1.x.
- [ ] **Step 4: Run** `npm run test:cov -w @capricorn/runner` → PASS.
- [ ] **Step 5: Commit** `feat(runner): Capri no Mastra com a tool claude_code`

### Task 6: Runner: ligação com a nuvem e caso de uso do chat

**Files:**

- Create: `src/application/ports/outbound/cloud-link.port.ts`, `src/application/use-cases/handle-chat-message.use-case.ts` (+ spec), `cancel-run.use-case.ts` (+ spec), `src/adapters/outbound/cloud/ws-cloud-link.adapter.ts` (+ spec, com um servidor `ws` local no teste), `api-session.adapter.ts` (+ spec), `src/adapters/inbound/cli/main.ts`, `src/config/container.ts`

**Interfaces:**

- Consumes: `AgentBrainPort`, `ClaudeAuthPort`, `ConfigStorePort`, `KeyVaultPort`, tipos de `protocol.ts`.
- Produces:
  - `interface CloudLinkPort { send(event: RunnerEvent): void; onCommand(handler: (cmd: Envelope<CloudCommand>) => Promise<void>): void; connect(): Promise<void>; close(): Promise<void> }`
  - `WsCloudLink` conecta em `${apiUrl}/runners/connect` (troca `http` por `ws`) com `Authorization: Bearer <access>`. Cada `send` cria o envelope com `id = randomUUID()` e o guarda no outbox até chegar `ack`. Ao conectar, manda `runner.hello` e depois reenvia o outbox em ordem. Reconecta com backoff de 1, 2, 4… até 30 s. Responde `ack` a cada comando **depois** que o handler resolve. Comando com `id` já visto não roda de novo.
  - `ApiSession` faz login por código de e-mail (`POST /auth/login/code/request` e `/auth/login/code/verify`, e `/auth/2fa/verify` se a API pedir), com `deviceKind: 'DESKTOP'` e `deviceName: 'Runner · ' + os.hostname()`. Guarda o refresh no keychain (`refresh-token`) e renova via `POST /auth/refresh` mandando o cookie `cap_refresh`. Expõe `accessToken(): Promise<string>`.
  - `HandleChatMessage.execute(cmd: ChatMessageCommand)`: confere `claudeAuth.isLoggedIn()` (se falso → `run.finished{status:'failed', error: CLAUDE_LOGIN_REQUIRED}`), acha o `path` do projeto na config (se ausente → `failed`, `"Projeto não está neste computador"`), emite `run.started` (`seq` 0), depois `run.delta`/`run.tool` e por fim `run.finished`, com `seq` crescente. Guarda um `AbortController` por `runId` para o `CancelRun`. No máximo **3** execuções ao mesmo tempo; as demais esperam na fila.
  - CLI `capricorn-runner`: `login` (pergunta e-mail, código e TOTP opcional pelo stdin), `projects add <path> --company <companyId> --name <nome>` (chama `POST /companies/:companyId/projects` da Task 7 e grava na config), `start`.

- [ ] **Step 1: Write failing tests**:
  - `emits started, deltas with increasing seq, finished`
  - `fails with login message when claude not logged in`
  - `fails when project path is not on this computer`
  - `cancel aborts the brain signal and finishes as cancelled`
  - `fourth concurrent message waits until one finishes`
  - `WsCloudLink resends unacked events after reconnect and runs a duplicate command once`
  - `ApiSession refreshes with cap_refresh cookie and stores the new refresh token`
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** os casos de uso, os adapters e o container.
- [ ] **Step 4: Run** `npm run test:cov -w @capricorn/runner && npm run lint -w @capricorn/runner` → PASS.
- [ ] **Step 5: Commit** `feat(runner): ligação com a nuvem e chat em stream`

### Task 7: API: gateway dos runners, projetos e saída da execução local

**Files:**

- Create: `apps/api/src/adapters/inbound/ws/runner-gateway.ts` (+ spec), `src/application/use-cases/register-runner.use-case.ts`, `record-runner-event.use-case.ts`, `create-project.use-case.ts` (+ specs), `src/application/services/run-hub.ts` (+ spec), `src/adapters/inbound/http/routes/project.routes.ts` (+ spec)
- Modify: `src/config/container.ts`, `src/adapters/inbound/http/build-app.ts`
- Delete: `src/adapters/outbound/claude-code/*`, `src/adapters/outbound/mastra/echo-agent-brain.adapter*`, `message.routes.ts`, `task.routes.ts`, `handle-message`, `delegate-code-task`, `approve-action`, `run-task.ts`, `domain/entities/task*`, `domain/services/risk-policy*`, `domain/value-objects/{permission-set,task-id}*`, as portas sem uso, o plugin `agent-access` (+ spec) e as variáveis `CLAUDE_BIN`/`CLAUDE_WORKDIR`/`AGENT_ALLOWED_EMAILS` em `@capricorn/env` e `.env.example`. A API na nuvem não executa código (spec 5.1); o `/tasks` volta no marco 5.

**Interfaces:**

- Consumes: repositórios da Task 2, `runnerEventSchema`/`cloudCommandSchema` (Task 1), `authenticateAccessToken` de `@capricorn/auth`.
- Produces:
  - `GET /runners/connect` (WebSocket, `@fastify/websocket`): autentica o Bearer e exige sessão `DESKTOP`, senão fecha com o código `4401`. No `runner.hello`, `RegisterRunner` grava o `Runner` e faz `projectRunners.upsertMany`, só para projetos de empresas em que a pessoa é Dono ou Admin (os outros são ignorados e registrados no Histórico). Depois envia os `cloudCommands.listPending`.
  - `RecordRunnerEvent.execute(runnerId, envelope)`: `runEvents.insertIgnoringDuplicate`; se for duplicado, só manda `ack`. Se for novo, `run.started` → `Run.running` e `ChatMessage(person).delivered`; `run.finished` → atualiza o `Run` (status, custo, tokens, `sessionId`), cria a `ChatMessage(agent, text, done|failed)` e marca a da pessoa `done|failed`. Sempre publica no `RunHub` e responde `ack`.
  - `class RunHub { publish(runId: string, event: RunnerEvent): void; subscribe(runId: string, listener: (e: RunnerEvent) => void): () => void; isOnline(runnerId: string): boolean; send(runnerId: string, cmd: Envelope<CloudCommand>): boolean }`, em memória (a v1 tem uma instância, como na spec de autenticação).
  - `POST /companies/:companyId/projects { name }` → `201 { id, name }`, exige `ability.can('create','Project')`.

- [ ] **Step 1: Write failing tests**:
  - `rejects non-DESKTOP session with 4401`
  - `hello moves project to this runner`
  - `hello ignores projects of companies where person is MEMBER`
  - `duplicate event id is acked but not applied twice`
  - `run.finished creates exactly one agent message`
  - `pending commands are sent after hello`
  - `POST /projects requires create Project (MEMBER gets 403)`
  - Ajustar `build-app.spec.ts` e `openapi.spec.ts` às rotas removidas.
- [ ] **Step 2: Run** `npm test -w @capricorn/api` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run test:cov -w @capricorn/api && npm run lint -w @capricorn/api && npm run check-types` (raiz) → PASS.
- [ ] **Step 5: Commit** `feat(api): gateway dos runners e projetos; execução sai da api`

### Task 8: API: chat com o agente e stream por SSE

**Files:**

- Create: `src/application/use-cases/send-chat-message.use-case.ts`, `list-chat-messages.use-case.ts` (+ specs), `src/adapters/inbound/http/routes/chat.routes.ts` (+ spec)

**Interfaces:**

- Consumes: `RunHub`, repositórios da Task 2, `ability` do plugin `authorize`.
- Produces (todas abaixo de `/companies/:companyId/projects/:projectId/agents/:agentId`, com a checagem `ability.can('read', subject('Project', { id: projectId }))`; sem acesso, projeto de outra empresa ou agente de outra empresa → **404**):
  - `POST …/messages { text: string (1..8000) }` → `202 { messageId, runId, runner: 'online'|'offline' }`. `SendChatMessage` faz `chats.findOrCreate`, grava a mensagem da pessoa `queued` e o `Run(queued)`, monta `chat.message` com `history` = as últimas **20** mensagens, `cloudCommands.enqueue` e `runHub.send` se o runner estiver online. Projeto sem runner → `409 { code: 'project_without_runner', message: 'Abra este projeto no Capricorn de um computador.' }`.
  - `GET …/messages?limit=50` → `200 { messages: { id, role, text, status, runId?, createdAt }[] , runner: { online: boolean, stoppedAgents: number } }`.
  - `GET …/runs/:runId/events?after=<seq>` → `text/event-stream`. Primeiro reenvia `runEvents.listAfter(runId, after)` e depois os ao vivo do `RunHub`. Fecha depois de `run.finished`. Cada evento sai como `event: <type>\nid: <seq>\ndata: <json>\n\n`. Heartbeat `: ping` a cada 15 s.
  - `POST …/runs/:runId/cancel` → `202`; enfileira `run.cancel`.

- [ ] **Step 1: Write failing tests**:
  - `offline runner: message queued, 202 with runner offline`
  - `project without runner returns 409 with pt-BR message`
  - `member outside project gets 404`
  - `history has at most 20 messages, oldest first`
  - `SSE replays stored events after seq then live, closes on finished`
  - `cancel enqueues run.cancel`
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run test:cov -w @capricorn/api` → PASS, 100%.
- [ ] **Step 5: Commit** `feat(api): chat com agente e stream da execução por SSE`

### Task 9: Web: tela de chat com a Capri

**Files:**

- Create: `apps/web/src/services/chat.service.ts` (+ spec), `src/lib/sse.ts` (+ spec), `src/hooks/use-chat.ts`, `use-run-stream.ts` (+ specs), `src/app/[locale]/(protected)/projects/[projectId]/agents/[agentId]/page.tsx`, `_components/agent-chat.tsx` (+ spec)
- Modify: `apps/web/messages/{pt-BR,en,es}.json` (chaves `chat.*`)

**Interfaces:**

- Consumes: as rotas da Task 8 e `api` de `src/lib/api/client.ts` (para o Bearer e a renovação).
- Produces:
  - `readSse(url: string, init: { headers: Record<string,string>; signal: AbortSignal }, onEvent: (e: { type: string; id?: string; data: string }) => void): Promise<void>`: usa `fetch` + `ReadableStream`, porque o `EventSource` não manda `Authorization`. Ignora as linhas `:`.
  - `useChat(companyId, projectId, agentId)`: query das mensagens + mutation de envio (TanStack, com o `queryClient` global).
  - `useRunStream(runId | undefined)` → `{ text: string; tools: { name: string; summary: string }[]; status: 'idle'|'running'|'completed'|'failed'|'cancelled'; error?: string }`. Reconecta com `after=<último seq>` se a conexão cair.
  - **Tela:** antes de codar, abrir o Paper (skill `claudiosoaresdev-paper-design-system`) e procurar a tela de chat do agente. Se não existir, **parar e desenhar lá primeiro**. Composição com `Message`, `MessageAvatar` (rosto do agente com `agentIconFor`/ícone gravado), `message-scroller`, `bubble` e `input-group`. As linhas de ferramenta são discretas (ex.: "Lendo `src/app.ts`"). Há um botão "Parar" durante a execução. O aviso "Computador desligado · {n} agentes parados" aparece quando `runner.online` é falso.
  - Copy pt-BR exata: placeholder `"Mensagem para {agent}"`, botão `"Enviar"`, `"Parar"`, aviso `"Computador desligado · {n} agentes parados"`, 409 → a `message` da API.

- [ ] **Step 1: Write failing tests**:
  - `readSse parses events split across chunks`
  - `useRunStream accumulates deltas and reconnects with after`
  - `agent-chat shows offline banner`
  - `agent-chat sends on Enter and shows Parar while running`
- [ ] **Step 2: Run** `npm test -w @capricorn/web` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run test:cov -w @capricorn/web && npm run lint -w @capricorn/web && npm run check-types -w @capricorn/web` → PASS.
- [ ] **Step 5: Verify ao vivo:**
  1. `docker compose up -d`, depois api, web e `capricorn-runner start`, com um projeto adicionado e o `claude` logado.
  2. Abrir o chat da Capri no preview e mandar "o que tem neste projeto?".
  3. Conferir o texto chegando aos poucos, as linhas de ferramenta e a resposta final citando arquivos.
  4. Parar o runner e mandar outra mensagem: aparece o aviso de offline. Subir o runner de novo: a mensagem é respondida.
- [ ] **Step 6: Commit** `feat(web): chat em stream com a Capri`
