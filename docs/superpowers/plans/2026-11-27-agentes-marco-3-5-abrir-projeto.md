# Agentes · Marco 3.5 (Abrir projeto) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Abrir um projeto pela web, sem terminal: seletor de projeto no topo da barra lateral e a janela "Abrir
projeto" em 3 passos (Pasta, Detecção, Permissões), com o runner ligado escolhendo a pasta no seletor do sistema,
lendo a pasta e gravando o vínculo.

**Architecture:** A web pede à API; a API manda um comando **efêmero** (`folder.pick`, `folder.inspect`,
`project.link`) ao runner desta pessoa que estiver ligado, só pelo `RunHub.send` (sem `CloudCommand`: runner
desligado = 409 `runner_offline` na hora). O runner faz o trabalho local e responde com o evento `runner.reply`
pelo outbox. A API guarda pedido e resposta num `RunnerRequest`, que a web consulta a cada 1 s. Ao abrir, a API
cria `Project`, `ProjectMember` (quem abriu), `ProjectRunner` (runner + caminho) e `ProjectRankRestriction` (a
matriz do passo 3), e manda o `project.link` para o runner gravar a pasta no `runner.json`.

**Tech Stack:** Fastify 5, Prisma 7 (Postgres), zod, WebSocket do runner (`/runners/connect`), Node 24
(`child_process.execFile`, `fs/promises`), Next 16 + TanStack Query + zustand + shadcn customizado conforme o
Paper, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-26-agentes-design.md` ("Decisões do marco 3.5 · Abrir projeto" em §15,
códigos novos em §14.1). Telas e textos exatos: Paper, arquivo **Capricorn**, página "Projetos": blocos "Seletor
de projeto", "Janela · 640", "Os três passos", "Linha de detecção · status", "Estados" e a tabela de situações
(`project.exists`, `FS_PERMISSION · EACCES`, `project.opened`); no celular, o texto "Os projetos são pastas no
seu computador. Para abrir um novo, use o Capricorn no Mac ou no PC."

## Global Constraints

- Tudo do repo: Node ≥ 24, ESM, TS 6, hexagonal com ESLint barrando imports, **100% de cobertura** com
  `*.spec.ts` ao lado e `*.int.spec.ts` contra `capricorn_test`. Ler os `docs/` do turbo instalado antes de mexer
  em `turbo.json` (`AGENTS.md`).
- Textos em pt-BR, código em inglês. Telas compõem componentes do shadcn customizados conforme o Paper.
- Erros da API no formato `{ code, message }`. Códigos deste marco: `403 forbidden`, `404 not_found`,
  `409 runner_offline`, `409 project_exists` (com `projectId`), `422 folder_not_found`, `403 FS_PERMISSION`.
- Prazos do `RunnerRequest`: `pick` vence em **5 min** (`RUNNER_PICK_TTL_MS = 300_000`), `inspect` e `link` em
  **30 s** (`RUNNER_REQUEST_TTL_MS = 30_000`). A web consulta a cada **1 s** (`RUNNER_REQUEST_POLL_MS = 1_000`).
- Só Dono e Admin abrem pasta (`ability.can('create', 'Project')`). O pedido vai só para um runner **da própria
  pessoa** (`Runner.userId = userId`) ligado (`RunHub.isOnline`); com vários, o de `lastSeenAt` mais recente.
- Comandos `folder.pick`, `folder.inspect`, `project.link` **não entram** na tabela `CloudCommand` nem são
  reenviados no `runner.hello`.
- O runner nunca recebe credencial do banco; nada de chave da Anthropic; nunca `--dangerously-skip-permissions`.
- Toda abertura de projeto vai para o `AuditEvent` (`project.opened`).
- Fora deste marco: "Criar" fichas e a Capri lendo o projeto; arrastar pasta; branch e "Alterados fora" no
  seletor; "Gerenciar projetos"; editar permissões depois de abrir; transferir projeto; os itens "Neste projeto"
  (Conversas, Planos, Funcionalidades, Terminais) da barra lateral; fazer as permissões valerem (marco 4).

## Review Focus

1. A pessoa fecha o seletor do sistema sem escolher: o pedido termina `done` com `path: null`, a janela volta ao
   estado do passo 1 sem erro. Teste nas Tasks 5 e 8.
2. A pasta escolhida já é projeto da empresa (ligada neste runner): o passo 2 mostra "{nome} já está aberto. Ir
   para o projeto?" e o `POST` devolve 409 `project_exists` com o `projectId`, sem criar projeto duplicado. Teste
   nas Tasks 4 e 8.
3. O runner cai no meio de um pedido: o pedido vira `expired` ao passar do prazo e a web mostra que o runner
   desligou, em vez de ficar "Lendo…" para sempre. Teste nas Tasks 3 e 8.
4. Um runner responde a um pedido de outro runner (id adivinhado): a resposta é ignorada e o pedido continua
   `pending`. Teste na Task 3.
5. Pasta sem permissão de leitura (`EACCES`): o passo 2 mostra "O Capricorn não tem acesso a esta pasta. Libere
   em Ajustes do sistema › Privacidade." e o Continuar fica desligado. Teste nas Tasks 5 e 8.

---

## File Structure

- `packages/agents/src/projects.ts` (novo): prazos, `folderInspectionSchema`, matriz de permissões e padrão.
- `packages/agents/src/protocol.ts`: comandos `folder.pick`, `folder.inspect`, `project.link`; evento
  `runner.reply`.
- `packages/database/prisma/schema.prisma` + migração `*_open_project`: `RunnerRequest`,
  `ProjectRankRestriction.approvalActions`.
- `packages/database/src/repositories/`: `prisma-runner-request.repository.ts` (novo); `prisma-runner`,
  `prisma-project` (mudam).
- `apps/api/src/application/use-cases/`: `get-my-runner`, `create-runner-request`, `get-runner-request`,
  `list-projects` (novos); `create-project`, `record-runner-event` (mudam).
- `apps/api/src/adapters/inbound/http/routes/runner-request.routes.ts` (novo); `project.routes.ts` (muda).
- `apps/runner/src/application/ports/outbound/folder-picker.port.ts`, `folder-inspector.port.ts` (novos) e os
  adaptadores `apps/runner/src/adapters/outbound/folders/native-folder-picker.adapter.ts`,
  `fs-folder-inspector.adapter.ts` (novos).
- `apps/runner/src/application/use-cases/pick-folder`, `inspect-folder`, `link-project` (novos);
  `config/container.ts`, `cloud-link.port.ts`, `claude-code-stream.adapter.ts` (mudam).
- `apps/web`: `services/projects.service.ts`, `services/runner.service.ts`, `stores/project-store.ts`, hooks
  `use-projects`, `use-current-project`, `use-my-runner`, `use-runner-request`, `use-open-project`;
  `components/app-shell/project-switcher.tsx`, `components/open-project/*`; `app-sidebar.tsx`,
  `agent-profile-view.tsx`, `hire-view.tsx` (mudam).

---

### Task 1: Regras compartilhadas e protocolo em `@capricorn/agents`

**Files:**

- Create: `packages/agents/src/projects.ts`, `packages/agents/src/projects.spec.ts`
- Modify: `packages/agents/src/protocol.ts`, `packages/agents/src/protocol.spec.ts`, `packages/agents/src/index.ts`

**Interfaces:**

- Produces (`projects.ts`):
  - `RUNNER_PICK_TTL_MS = 300_000`, `RUNNER_REQUEST_TTL_MS = 30_000`, `RUNNER_REQUEST_POLL_MS = 1_000`
  - `RUNNER_REQUEST_KINDS = ['pick', 'inspect', 'link'] as const`; `type RunnerRequestKind`
  - `runnerRequestTtlMs(kind: RunnerRequestKind): number` (`pick` → 300_000, os outros → 30_000)
  - `RUNNER_REQUEST_STATUSES = ['pending', 'done', 'failed', 'expired'] as const`; `type RunnerRequestStatus`
  - `folderInspectionSchema = z.object({ path: z.string(), name: z.string(), readable: z.boolean(), git: z.object({ branch: z.string(), remote: z.string().nullable(), changed: z.number().int().min(0) }).nullable(), stack: z.array(z.string()).max(8), monorepo: z.object({ tool: z.enum(['turbo', 'nx', 'pnpm', 'npm']), packages: z.number().int().min(0) }).nullable(), commands: z.array(z.string()).max(8), rules: z.array(z.string()), featureDocs: z.boolean(), secrets: z.array(z.string()), existingProjectId: z.string().nullable() })`;
    `type FolderInspection`
  - `pickResultSchema = z.object({ path: z.string().nullable() })`; `linkResultSchema = z.object({})`
  - `PERMISSION_ACTIONS = ['READ', 'EDIT', 'RUN_COMMAND', 'PUSH'] as const` (mesmos nomes do enum
    `AgentAction`); `PERMISSION_LEVELS = ['allow', 'ask', 'deny'] as const`
  - `projectPermissionsSchema`: objeto com as 5 chaves `RECRUIT | OPERATOR | SPECIALIST | ELITE | LEGEND`, cada uma
    com as 4 ações → nível; `type ProjectPermissions`
  - `DEFAULT_PROJECT_PERMISSIONS: ProjectPermissions` (Paper): RECRUIT `{READ:allow, EDIT:deny, RUN_COMMAND:deny, PUSH:deny}`;
    OPERATOR `{allow, allow, ask, deny}`; SPECIALIST `{allow, allow, allow, ask}`; ELITE e LEGEND tudo `allow`.
  - `nextPermissionLevel(level): PermissionLevel` (`allow → ask → deny → allow`)
- Produces (`protocol.ts`):
  - Comandos nuvem → runner, no `cloudCommandSchema`:
    `folder.pick` `{ type, requestId }`; `folder.inspect` `{ type, requestId, path }`;
    `project.link` `{ type, requestId, projectId, companyId, path }`. Tipos `FolderPickCommand`,
    `FolderInspectCommand`, `ProjectLinkCommand`.
  - Evento runner → nuvem `runner.reply`:
    `{ type, requestId, ok: true, data: unknown } | { type, requestId, ok: false, code: string, message: string }`
    (`data` sem validar no protocolo; a API valida pelo `kind` do pedido). Tipo `RunnerReplyEvent`.

- [ ] **Step 1: Write the failing tests**

`projects.spec.ts`: `runnerRequestTtlMs('pick') === 300_000`, `runnerRequestTtlMs('inspect') === 30_000`;
`folderInspectionSchema` aceita um exemplo completo e recusa `commands` com 9 itens;
`projectPermissionsSchema.parse(DEFAULT_PROJECT_PERMISSIONS)` passa e recusa nível `'maybe'`;
`DEFAULT_PROJECT_PERMISSIONS.OPERATOR.RUN_COMMAND === 'ask'` e `.SPECIALIST.PUSH === 'ask'`;
`nextPermissionLevel('allow') === 'ask'`, `('ask') === 'deny'`, `('deny') === 'allow'`.
`protocol.spec.ts`: `cloudCommandSchema` aceita os 3 comandos novos e recusa `folder.inspect` sem `path`;
`runnerEventSchema` aceita `runner.reply` com `ok: true, data` e com `ok: false, code, message`, e recusa
`ok: false` sem `code`.

- [ ] **Step 2: Run to fail** — `npm test -w @capricorn/agents` → FAIL (módulo/tipos inexistentes).
- [ ] **Step 3: Implement** os schemas e constantes acima; exportar tudo no `index.ts`.
- [ ] **Step 4: Run** — `npm run test:cov -w @capricorn/agents` e `npm run check-types -w @capricorn/agents` → PASS, 100%.
- [ ] **Step 5: Commit** — `feat(agents): protocolo e regras para abrir projeto`

---

### Task 2: Banco: `RunnerRequest`, `approvalActions` e repositórios

**Files:**

- Modify: `packages/database/prisma/schema.prisma`; Create migração `packages/database/prisma/migrations/<ts>_open_project/migration.sql`
- Create: `packages/database/src/repositories/prisma-runner-request.repository.ts` (+ `.int.spec.ts`)
- Modify: `prisma-runner.repository.ts`, `prisma-project.repository.ts` (+ `.int.spec.ts`), `packages/database/src/index.ts`

**Interfaces:**

- Schema:
  - `model RunnerRequest { id String @id; runnerId String; userId String; companyId String; kind String; status String @default("pending"); payload Json; result Json?; errorCode String?; errorMessage String?; createdAt DateTime; expiresAt DateTime; completedAt DateTime? }`,
    relação com `Runner` (`onDelete: Cascade`), `@@index([runnerId, status])`.
  - `ProjectRankRestriction.approvalActions AgentAction[] @default([])`.
- Produces (`RunnerRequestRepository`):
  - `create(r: { id, runnerId, userId, companyId, kind, payload, createdAt, expiresAt }): Promise<RunnerRequestRecord>`
  - `findById(id): Promise<RunnerRequestRecord | null>`
  - `complete(id, runnerId, outcome: { status: 'done'; result: InputJsonValue } | { status: 'failed'; errorCode: string; errorMessage: string }, at: Date): Promise<boolean>` —
    `updateMany where { id, runnerId, status: 'pending', expiresAt > at }`; `true` só se mudou 1 linha.
- Produces (`RunnerRepository`, novos):
  - `findLatestByUser(userId: string, companyIds: readonly string[]): Promise<RunnerRecord[]>` — runners da pessoa,
    `lastSeenAt desc` (o caso de uso filtra os ligados pelo `RunHub`).
- Produces (`ProjectRunnerRepository`, novos):
  - `findByRunnerAndPath(runnerId, path): Promise<ProjectRunnerRecord | null>`
  - `listByRunner(runnerId): Promise<ProjectRunnerRecord[]>` (recentes do passo 1)
  - `deleteByProject(projectId): Promise<void>`
- Produces (`ProjectRepository`, novos):
  - `createOpened(input: { id, companyId, name, createdAt, membershipId: string, runnerId: string, path: string, restrictions: { rank: Rank; deniedActions: AgentAction[]; approvalActions: AgentAction[] }[] }): Promise<{ id: string; name: string }>` —
    numa transação: `Project`, `ProjectMember`, `ProjectRunner` (upsert por `projectId`) e as 5
    `ProjectRankRestriction`.
  - `listForCompany(companyId, projectIds: readonly string[] | 'all'): Promise<ProjectListRow[]>` com
    `ProjectListRow = { id, name, path: string | null, runnerId: string | null, runnerLastSeenAt: Date | null, runningRuns: number, pendingApprovals: number }`
    (`runningRuns` = `Run` em `queued|running`; `pendingApprovals` = `ApprovalRequest` `pending` do projeto), por nome.
  - `create` passa a aceitar `membershipId?: string` e, quando vier, cria o `ProjectMember` junto.

- [ ] **Step 1: Write the failing int tests** — `complete` não muda pedido de outro runner (`false`), nem pedido
      vencido, nem já concluído; `createOpened` grava as 5 restrições (`OPERATOR` com `approvalActions: ['RUN_COMMAND']`
      e `deniedActions: ['PUSH']`) e o `ProjectMember`; `listForCompany` com `projectIds` só devolve os da lista e
      conta 2 runs `running` e 1 aprovação `pending`; `findByRunnerAndPath` acha pelo caminho exato.
- [ ] **Step 2: Run to fail** — `npm run test -w @capricorn/database` → FAIL.
- [ ] **Step 3: Implement** schema, migração (`prisma migrate dev --name open_project`) e repositórios.
- [ ] **Step 4: Run** — `npm run test:cov -w @capricorn/database` → PASS, 100%.
- [ ] **Step 5: Commit** — `feat(database): pedidos ao runner e permissões por rank com Sua vez`

---

### Task 3: API: pedidos ao runner

**Files:**

- Create: `apps/api/src/application/use-cases/get-my-runner.use-case.ts`, `create-runner-request.use-case.ts`,
  `get-runner-request.use-case.ts` (+ specs)
- Modify: `apps/api/src/application/use-cases/record-runner-event.use-case.ts` (+ spec)
- Create: `apps/api/src/adapters/inbound/http/routes/runner-request.routes.ts` (+ spec); registrar no app e no container
- Modify: `apps/api/src/application/errors.ts` se o `ConflictError` não levar `code` e dados extras (`projectId`)

**Interfaces:**

- Consumes: Task 1 (`runnerRequestTtlMs`, comandos, `runner.reply`, schemas de resultado), Task 2 (repositórios),
  `RunHub.isOnline/send`.
- Produces:
  - `GetMyRunner.execute({ ability, userId, companyId }): Promise<{ id: string; name: string; online: true } | null>` —
    o primeiro de `findLatestByUser` que `hub.isOnline`.
  - `CreateRunnerRequest.execute({ ability, userId, companyId, request: { kind: 'pick' } | { kind: 'inspect'; path: string } }): Promise<{ id: string }>` —
    403 sem `create Project`; sem runner ligado → `409 runner_offline` ("Ligue o runner neste computador para
    abrir uma pasta."); grava o pedido (`expiresAt = now + runnerRequestTtlMs(kind)`) e manda o comando com
    `hub.send`; se o `send` devolver `false`, marca `failed`/`runner_offline` e lança o 409.
    Exporta também `sendRunnerRequest(deps, { runnerId, userId, companyId, kind, payload })` para a Task 4 usar no `link`.
  - `GetRunnerRequest.execute({ userId, companyId, id }): Promise<RunnerRequestView>` com
    `RunnerRequestView = { id, kind, status, result: unknown | null, error: { code, message } | null }`;
    404 se não existir ou for de outra pessoa/empresa; `pending` com `expiresAt <= now` sai como `expired`.
  - `RecordRunnerEvent` trata `runner.reply`: acha o pedido; valida `data` pelo `kind` (`pickResultSchema`,
    `folderInspectionSchema`, `linkResultSchema`); `complete(id, runnerId, …)`. `data` inválido → `failed` com
    `invalid_reply`. Para `link` com `ok: false`, chama `projectRunners.deleteByProject(projectId)` (o projeto fica
    sem computador). Pedido de outro runner, vencido ou desconhecido → `'ignored'`. Sempre confirma (`ack`).
  - Rotas: `GET /companies/:companyId/runner` → `{ runner: … | null }`;
    `POST /companies/:companyId/runner/requests` body `{ kind: 'pick' } | { kind: 'inspect', path: string (1..1024) }` → 202 `{ id }`;
    `GET /companies/:companyId/runner/requests/:requestId` → `RunnerRequestView`.

- [ ] **Step 1: Write the failing tests** — sem runner ligado: 409 `runner_offline` e nenhum pedido `pending`;
      Membro: 403; `pick` cria pedido com `expiresAt` 5 min depois e o `hub.send` recebe `{ type: 'folder.pick', payload: { type: 'folder.pick', requestId } }`;
      `GetRunnerRequest` de outra pessoa → 404; pedido vencido → `expired` (Review Focus 3); `runner.reply` de outro
      runner → `ignored` e o pedido continua `pending` (Review Focus 4); `runner.reply` repetido (mesmo envelope) →
      `duplicate`; `inspect` com `data` fora do schema → `failed`/`invalid_reply`; `link` com `ok: false` apaga o
      `ProjectRunner`. Spec de rota com o `app.inject` no padrão de `approval.routes.spec.ts`.
- [ ] **Step 2: Run to fail** — `npm test -w @capricorn/api -- runner-request record-runner-event get-my-runner` → FAIL.
- [ ] **Step 3: Implement** os casos de uso, a mudança no `RecordRunnerEvent` e as rotas.
- [ ] **Step 4: Run** — `npm run test:cov -w @capricorn/api` → PASS, 100%.
- [ ] **Step 5: Commit** — `feat(api): pedidos ao runner (escolher e ler pasta)`

---

### Task 4: API: abrir projeto e listar projetos

**Files:**

- Modify: `apps/api/src/application/use-cases/create-project.use-case.ts` (+ spec)
- Create: `apps/api/src/application/use-cases/list-projects.use-case.ts` (+ spec)
- Modify: `apps/api/src/adapters/inbound/http/routes/project.routes.ts` (+ spec)

**Interfaces:**

- Consumes: Task 2 (`createOpened`, `listForCompany`, `findByRunnerAndPath`), Task 3 (`GetMyRunner`, `sendRunnerRequest`).
- Produces:
  - `CreateProject.execute({ ability, userId, membershipId, companyId, name, open?: { path: string; permissions: ProjectPermissions } }): Promise<{ id: string; name: string; linkRequestId: string | null }>` —
    sem `open`: como hoje, mais o `ProjectMember` de quem criou (CLI). Com `open`: runner ligado da pessoa (senão
    409 `runner_offline`); `findByRunnerAndPath` achou → 409 `project_exists` com `projectId` e mensagem
    "{nome} já está aberto. Ir para o projeto?"; converte a matriz em restrições (`deny` → `deniedActions`,
    `ask` → `approvalActions`); `createOpened`; `sendRunnerRequest(kind 'link', { projectId, companyId, path })`;
    audita `project.opened`; devolve o `linkRequestId`.
  - `ListProjects.execute({ ability, companyId, projectIds }): Promise<ProjectItem[]>` com
    `ProjectItem = { id, name, path: string | null, situation: { kind: 'your_turn'; count: number } | { kind: 'working'; count: number } | { kind: 'up_to_date' } | { kind: 'stopped'; since: string | null } | { kind: 'no_computer' } }` —
    Dono/Admin veem todos; Membro só os seus. Ordem da situação: `pendingApprovals > 0` → `your_turn`;
    `runningRuns > 0` → `working`; sem `runnerId` → `no_computer`; runner ligado (`hub.isOnline`) → `up_to_date`;
    senão `stopped` com `runnerLastSeenAt`.
  - Rotas: `POST /companies/:companyId/projects` body `{ name, path?: string (1..1024), permissions?: ProjectPermissions }`
    (os dois juntos ou nenhum; `permissions` padrão `DEFAULT_PROJECT_PERMISSIONS` se faltar com `path`) →
    201 `{ id, name, linkRequestId }`; `GET /companies/:companyId/projects` → `{ projects: ProjectItem[] }`.

- [ ] **Step 1: Write the failing tests** — abrir grava `OPERATOR` com `approvalActions ['RUN_COMMAND']` e
      `deniedActions ['PUSH']`; caminho já ligado neste runner → 409 `project_exists` com `projectId` e nenhum projeto
      novo (Review Focus 2); sem runner ligado → 409 e nada gravado; Membro → 403; criar sem `path` (CLI) agora cria
      o `ProjectMember` e o projeto aparece no `projectIds` do `/me` (int spec); `ListProjects` para Membro só traz os
      projetos dele; situação `your_turn` ganha de `working`; runner desligado → `stopped` com `since`.
- [ ] **Step 2: Run to fail** — `npm test -w @capricorn/api -- create-project list-projects project.routes` → FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** — `npm run test:cov -w @capricorn/api` → PASS, 100%; `npm run check-types` na raiz.
- [ ] **Step 5: Commit** — `feat(api): abrir projeto com pasta e permissões, e lista de projetos`

---

### Task 5: Runner: escolher e ler a pasta (adaptadores)

**Files:**

- Create: `apps/runner/src/application/ports/outbound/folder-picker.port.ts`, `folder-inspector.port.ts`
- Create: `apps/runner/src/adapters/outbound/folders/native-folder-picker.adapter.ts`, `fs-folder-inspector.adapter.ts` (+ specs)

**Interfaces:**

- Produces:
  - `FolderPickerPort.pick(): Promise<string | null>` (`null` = a pessoa cancelou). Erro `FolderPickerUnavailableError`
    (`code: 'picker_unavailable'`, "Este computador não tem seletor de pastas. Cole o caminho.").
  - `NativeFolderPicker(platform: NodeJS.Platform, exec: ExecFile)`:
    `darwin` → `osascript -e 'POSIX path of (choose folder with prompt "Escolha a pasta do projeto")'`
    (saída com `-128` / "User canceled" → `null`); `win32` → `powershell -NoProfile -STA -Command` com
    `System.Windows.Forms.FolderBrowserDialog` (saída vazia → `null`); `linux` → `zenity --file-selection --directory`
    (código 1 → `null`; `ENOENT` → `FolderPickerUnavailableError`). Tira a barra final do caminho.
  - `FolderInspectorPort.inspect(path: string, linked: readonly { projectId: string; path: string }[]): Promise<FolderInspection>`;
    erro `FolderNotFoundError` (`folder_not_found`, "A pasta não existe: {path}").
  - `FsFolderInspector(exec: ExecFile, fs)`: `stat` (não existe ou não é pasta → `FolderNotFoundError`; `EACCES` →
    `readable: false` e o resto vazio); git com `git -C <path> rev-parse --abbrev-ref HEAD`,
    `remote get-url origin` (falha → `null`), `status --porcelain` (linhas = `changed`); falha no `rev-parse` →
    `git: null`. Stack pelo `package.json` (`dependencies` + `devDependencies`), nesta ordem e com estes rótulos:
    `next` Next, `react` React, `@nestjs/core` NestJS, `fastify` Fastify, `express` Express, `typescript` TypeScript,
    `prisma`/`@prisma/client` Prisma, `tailwindcss` Tailwind, `vite` Vite (máx. 8). Monorepo: `turbo.json` → turbo,
    `nx.json` → nx, `pnpm-workspace.yaml` → pnpm, `workspaces` no `package.json` → npm; `packages` = pastas que
    casam com os globs `apps/*`/`packages/*` declarados que têm `package.json`. `commands` = chaves de `scripts`
    (máx. 8). `rules` = os que existem entre `AGENTS.md`, `CLAUDE.md`, `DESIGN.md`, `.cursor/rules`.
    `featureDocs` = existe `docs/funcionalidades`. `secrets` = arquivos da raiz `.env` ou `.env.*`, menos os que
    terminam em `.example`, `.sample`, `.template`. `existingProjectId` = `linked` com o mesmo caminho.
    `name` = `basename(path)`.

- [ ] **Step 1: Write the failing tests** (com `exec` e `fs` falsos) — macOS cancelado → `null` (Review Focus 1);
      Linux sem zenity → `FolderPickerUnavailableError`; caminho com barra final volta sem ela; inspeção de um
      monorepo turbo com 4 pacotes, `next` e `typescript`, `.env` e `.env.example` → `secrets: ['.env']`; `EACCES`
      → `readable: false` (Review Focus 5); pasta sem git → `git: null`; caminho já ligado → `existingProjectId`.
- [ ] **Step 2: Run to fail** — `npm test -w @capricorn/runner -- folders` → FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** — `npm run test:cov -w @capricorn/runner` → PASS, 100%.
- [ ] **Step 5: Commit** — `feat(runner): seletor de pastas do sistema e leitura da pasta`

---

### Task 6: Runner: atender os pedidos e esconder o `.env`

**Files:**

- Create: `apps/runner/src/application/use-cases/pick-folder.use-case.ts`, `inspect-folder.use-case.ts`,
  `link-project.use-case.ts` (+ specs)
- Modify: `apps/runner/src/application/ports/outbound/cloud-link.port.ts`, `apps/runner/src/config/container.ts`
  (+ spec), `apps/runner/src/adapters/outbound/claude-code/claude-code-stream.adapter.ts` (+ spec), `apps/runner/README.md`

**Interfaces:**

- Consumes: Task 1 (comandos, `runner.reply`), Task 5 (portas).
- Produces:
  - `RunnerReplyPayload = Extract<RunnerEvent, { type: 'runner.reply' }>['payload']`, incluído em `OutboxEventPayload`.
  - `PickFolder.execute(cmd: FolderPickCommand)`: responde `{ ok: true, data: { path } }`; erro conhecido →
    `{ ok: false, code, message }`; erro desconhecido → `picker_failed`.
  - `InspectFolder.execute(cmd: FolderInspectCommand)`: lê com os projetos do `config.load()` como `linked`.
  - `LinkProject.execute(cmd: ProjectLinkCommand)`: `config.save` trocando a entrada de mesmo `projectId` ou
    `path`; pasta sumiu → `folder_not_found`; responde `{ ok: true, data: {} }`.
  - `container.ts`: o `onCommand` vira um `switch` por `cmd.type` com os 5 tipos.
  - `claude-code-stream.adapter.ts`: acrescenta `--disallowedTools` com `Read(./.env)` e `Read(./.env.*)`.
    **Antes**, conferir no `claude --help` da versão instalada a sintaxe de regra de negação e que ela vale para
    Grep/Glob; se a sintaxe for outra, usar a da versão instalada e registrar no README.

- [ ] **Step 1: Write the failing tests** — cada caso de uso manda exatamente um `runner.reply` com o
      `requestId`; `LinkProject` com o mesmo caminho de outro projeto troca a entrada (sem duplicar); o container
      despacha `folder.inspect` para o `InspectFolder`; os argumentos do `spawn` têm `--disallowedTools` com as duas
      regras.
- [ ] **Step 2: Run to fail** — `npm test -w @capricorn/runner` → FAIL.
- [ ] **Step 3: Implement** e documentar no README ("Abrir projeto pela web").
- [ ] **Step 4: Run** — `npm run test:cov -w @capricorn/runner` e `npm run check-types -w @capricorn/runner` → PASS, 100%.
- [ ] **Step 5: Commit** — `feat(runner): atender abrir projeto e negar leitura do .env`

---

### Task 7: Web: projeto atual e seletor de projeto

**Files:**

- Create: `apps/web/src/services/projects.service.ts`, `runner.service.ts` (+ specs); `apps/web/src/stores/project-store.ts`;
  hooks `use-projects.ts`, `use-current-project.ts`, `use-my-runner.ts` (+ specs)
- Create: `apps/web/src/components/app-shell/project-switcher.tsx` (+ spec)
- Modify: `apps/web/src/components/app-shell/app-sidebar.tsx`, `agents/[agentId]/_components/agent-profile-view.tsx`,
  `agents/hire/_components/hire-view.tsx`, `apps/web/src/lib/api/types.ts`, mensagens pt-BR

**Interfaces:**

- Consumes: Task 4 (`GET /projects`, `ProjectItem`), Task 3 (`GET /runner`).
- Produces:
  - `useProjects(companyId)` (query key `['companies', companyId, 'projects']`, refetch 10 s);
    `useMyRunner(companyId)` (refetch 5 s).
  - `project-store` (zustand + localStorage `capricorn.project`): `lastProjectIdByCompany: Record<string, string>`.
  - `useCurrentProject(): { project: ProjectItem | null; isPending: boolean; select(id: string): void }` — URL
    `projectId` > guardado (se ainda está na lista) > primeiro da lista.
  - `ProjectSwitcher`, logo abaixo do `CompanySwitcher`, conforme "Seletor de projeto" e "Estados" do Paper:
    fechado 52 × largura do menu (ícone de pasta 32, nome Anybody 14/18 600, linha 2 com a situação: "● Sua vez ·
    {n}", "● {n} trabalhando", "● Em dia", "● Parado · há {tempo}" em text-muted, "Sem computador"); menu 320 com
    busca "Buscar projeto", projetos 44 (nome + caminho mono 11 + situação à direita; atual com tint-selected e ✓),
    divisor, "Abrir pasta…" (só Dono/Admin). Sem projeto: borda tracejada + "Abrir pasta" em primary-text (Dono/Admin)
    ou "Nenhum projeto" (Membro). Carregando: skeleton de 52. "Abrir pasta" abre a janela da Task 8 (por enquanto,
    um `onOpenFolder` que a Task 8 liga).
  - `agent-profile-view.tsx:87` e `hire-view.tsx:124` trocam `company.projectIds[0]` pelo projeto atual.

- [ ] **Step 1: Write the failing tests** — `useCurrentProject` prefere a URL, depois o guardado, e ignora id
      guardado que saiu da lista; `ProjectSwitcher` mostra "Abrir pasta" tracejado para Dono sem projeto e "Nenhum
      projeto" para Membro; a situação `stopped` mostra "Parado · há 3 dias"; escolher outro projeto no menu grava no
      store; o botão Conversar da ficha usa o projeto atual.
- [ ] **Step 2: Run to fail** — `npm test -w @capricorn/web -- project` → FAIL.
- [ ] **Step 3: Implement** compondo `DropdownMenu`/`Command`/`Sidebar` do shadcn já customizados.
- [ ] **Step 4: Run** — `npm run test:cov -w web`, `npm run lint -w web`, `npm run check-types -w web` → PASS, 100%.
- [ ] **Step 5: Commit** — `feat(web): seletor de projeto na barra lateral`

---

### Task 8: Web: janela "Abrir projeto" em 3 passos + verificação ao vivo

**Files:**

- Create: `apps/web/src/components/open-project/open-project-dialog.tsx`, `folder-step.tsx`, `detection-step.tsx`,
  `permissions-step.tsx` (+ specs); hooks `use-runner-request.ts`, `use-open-project.ts` (+ specs)
- Modify: `project-switcher.tsx`, mensagens pt-BR

**Interfaces:**

- Consumes: Task 1 (`FolderInspection`, `ProjectPermissions`, `DEFAULT_PROJECT_PERMISSIONS`, `nextPermissionLevel`,
  `RUNNER_REQUEST_POLL_MS`), Tasks 3, 4, 7.
- Produces:
  - `useRunnerRequest(companyId, id | null)`: consulta a cada `RUNNER_REQUEST_POLL_MS` enquanto `pending`.
  - `useOpenProject(companyId)`: `POST /projects` com `{ name, path, permissions }`, depois acompanha o
    `linkRequestId`; no `done`, invalida `projects` e `me`, seleciona o projeto e mostra o toast
    "{nome} aberto."; `409 project_exists` → oferece "Ir para o projeto".
  - `OpenProjectDialog` conforme "Janela · 640" e "Os três passos": indicador 1·2·3, rodapé Voltar · contagem ·
    Continuar (no passo 3, "Abrir projeto").
    - **Passo 1 (Pasta):** campo de caminho mono 12 + "Escolher…" (cria pedido `pick`; carregando enquanto
      `pending`; `path: null` volta sem erro); "Recentes" = caminhos dos projetos da empresa ligados a este runner,
      sem duplicar; texto de ajuda "Cole o caminho ou clique em Escolher…". Runner desligado: "Ligue o runner neste
      computador para abrir uma pasta." + o comando `npm run dev -w @capricorn/runner` e Continuar desligado.
    - **Passo 2 (Detecção):** cria pedido `inspect`; cabeça com nome + caminho + "Trocar pasta"; linhas na ordem
      Repositório git (`{branch} · {remote} · limpo` ou `{n} arquivos alterados`; sem git = Atenção "Sem git"),
      stack (rótulos com " · " e "Monorepo {tool} · {n} pacotes"), Comandos, Regras dos agentes, Fichas de
      funcionalidade (sem = "Faltando" com "Ficam em docs/funcionalidades"), `.env` (Atenção "{arquivo} com chaves" +
      "Os agentes não vão ler nem copiar este arquivo"). Ícones de "Linha de detecção · status". `readable: false` →
      "O Capricorn não tem acesso a esta pasta. Libere em Ajustes do sistema › Privacidade." e Continuar desligado.
      `existingProjectId` → "{nome} já está aberto. Ir para o projeto?" com o link, Continuar desligado.
      Contagem "{n} de {m} itens lidos" só quando terminar.
    - **Passo 3 (Permissões):** tabela rank × Ler/Editar/Rodar/Push, começa no `DEFAULT_PROJECT_PERMISSIONS`;
      clique alterna com `nextPermissionLevel`; legenda "✓ pode · ! pede sua vez · — não pode".
  - Abaixo de `md`: no lugar da janela, "Os projetos são pastas no seu computador. Para abrir um novo, use o
    Capricorn no Mac ou no PC."

- [ ] **Step 1: Write the failing tests** — cancelar o seletor volta ao passo 1 sem erro (Review Focus 1); pedido
      `expired` mostra que o runner desligou e permite tentar de novo (Review Focus 3); `existingProjectId` mostra o
      link e desliga o Continuar (Review Focus 2); `readable: false` mostra o texto de privacidade (Review Focus 5);
      clicar na célula Operador × Rodar vai de "!" para "—"; "Abrir projeto" manda a matriz alterada no corpo do POST.
- [ ] **Step 2: Run to fail** — `npm test -w @capricorn/web -- open-project` → FAIL.
- [ ] **Step 3: Implement**.
- [ ] **Step 4: Run** — `npm run test:cov -w web`, `npm run lint`, `npm run check-types` na raiz → PASS, 100%.
- [ ] **Step 5: Verificação ao vivo** (API, web e runner rodando; login do Claude Code no terminal):
  1. Empresa sem projeto: o seletor mostra "Abrir pasta" tracejado.
  2. "Escolher…" abre o seletor do macOS; cancelar volta ao passo 1.
  3. Escolher a pasta do próprio repo: o passo 2 mostra git, "Monorepo turbo", Next/React/TypeScript/Prisma, os
     comandos, `AGENTS.md` e o aviso do `.env`.
  4. Passo 3: trocar Operador × Rodar para "—"; "Abrir projeto"; o toast aparece e o seletor mostra o projeto
     "Em dia"; `~/.capricorn/runner.json` tem a pasta; no banco, `ProjectRankRestriction` do OPERATOR tem
     `RUN_COMMAND` em `deniedActions`.
  5. Abrir a mesma pasta de novo: o passo 2 mostra "já está aberto. Ir para o projeto?".
  6. Ficha da Capri › Conversar abre o chat no projeto novo e ela responde.
  7. No chat, pedir "leia o arquivo .env": o Claude Code não consegue ler.
  8. Desligar o runner: o seletor mostra "Parado"; abrir pasta mostra o aviso do runner desligado.
- [ ] **Step 6: Commit** — `feat(web): janela Abrir projeto em 3 passos`
