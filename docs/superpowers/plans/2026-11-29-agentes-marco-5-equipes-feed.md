# Agentes · Marco 5 (Equipes, squads, Capri e feed) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dono e Admin montam equipes e squads pela tela "Equipes e squads" (organograma, Nova equipe, Novo squad,
Trocar líder, Mover agente); a Capri transforma um pedido no chat dela num plano (tarefas com squad, aceite e
dependências, mais Verificar e Documentar), que alguém do projeto inicia; os líderes distribuem subtarefas, os
agentes trabalham numa worktree do plano, tudo o que eles conversam fica no feed do projeto, e o plano fecha
Concluído com a ficha escrita e o resumo da Capri.

**Architecture:** A orquestração é uma **máquina de estados na API** (não um workflow Mastra): `Plan` e `Task`
(subtarefas são `Task` com `parentId`) no banco; um varredor de 5 s (`AdvancePlans`) olha cada tarefa e a execução
atual dela e decide a próxima transição pela tabela da Task 13, mandando o comando novo `task.assign` ao runner. O
runner só executa: abre (ou reusa) a worktree do plano, monta o agente pelo resumo e dá a ele as tools do papel
(`assign_subtasks`, `complete_task`, `feed_post`; `propose_plan` só para a Capri no chat); o que as tools produzem
volta como eventos (`plan.proposed`, `task.subtasks`, `task.complete`, `feed.post`). O feed é
`FeedThread`/`FeedPost` por projeto; menção de pessoa vira `FeedMention`, entregue numa execução de resposta quando
o agente está livre. A web consulta planos e feed a cada 5 s.

**Tech Stack:** Prisma 7, Fastify 5 + zod, CASL (`@capricorn/authz`), WebSocket do runner, Mastra +
`ai-sdk-provider-claude-code` (ponte MCP em processo), Claude Code CLI, `git worktree`, Next 16 + TanStack Query +
shadcn customizado conforme o Paper, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-26-agentes-design.md` — §5.2, §6.5, §8, §9.2, §13, §14, §14.1, §15
(incluindo "Decisões da edição de permissões (29/11/2026)" e a seção nova **"Decisões do marco 5"**, escrita na
Task 1), §16 item 5, §17. `docs/produto.md` (Capri, ranks, Sua vez, Documentar, verificação). Paper, arquivo
**Capricorn** (id `01M84GM5HAY8GBX0BYS09N2ZFR`): páginas "Agentes - Equipes e squads", "Agentes - Pedido à Capri e
plano", "Agentes - Feed do projeto" e "Agentes - Sua vez (aprovações)" (artboard "Expirado · Pausado Sem
aprovação"). Levantamento com textos exatos do Paper: `marco-5-survey.md` na pasta de notas da sessão
(`/Users/claudiosoares/Library/Application Support/Claude/side-session-notes/local_5db4f267-b325-4b15-a67f-d502fc3ad336/`).

## Global Constraints

- Node ≥ 24, ESM, TS 6, hexagonal com ESLint barrando imports; **100%** de cobertura em agents, authz, database,
  api e runner (`*.spec.ts` ao lado, `*.int.spec.ts` contra `capricorn_test`); no `apps/web`, todo arquivo criado
  ou tocado fica a 100%. Ler os `docs/` do turbo instalado (`node -p "require.resolve('turbo/package.json')"`) antes
  de mexer em `turbo.json`. Verificação geral: `npx turbo run lint check-types test:cov`.
- Textos em pt-BR, código em inglês. Textos visíveis exatos vêm do Paper (citados nas tasks ou no relatório da
  Task 17). Telas compõem componentes do shadcn já em `apps/web/src/components/ui` customizados conforme o Paper.
  Estado que não está no Paper é desenhado lá **antes** da task web que o codifica (Task 17).
- O Claude Code autentica só pelo login do terminal; nunca injetar credencial da Anthropic. O runner nunca recebe
  credencial do banco (só comandos). Nunca `--dangerously-skip-permissions`. As regras de negação do `.env`
  (`Read(./.env)`, `Read(./.env.*)`, `Read(**/.env)`, `Read(**/.env.*)`) continuam em toda execução, também na
  worktree.
- Erros `{ code, message }`. Já existentes: `403 forbidden`, `404 not_found`, `402 spending_limit_reached`,
  `409 project_without_runner`, `409 team_exists`, `409 squad_name_taken`, `422 role_cannot_lead`,
  `422 limit_above_company`, `410 approval_expired`. Novos (registrados no §14.1 pela Task 1):
  `422 squad_other_team`, `422 not_squad_member`, `409 plan_not_awaiting_start`, `409 plan_finished`,
  `409 task_not_paused`, `409 task_not_failed`.
- **Decisões do usuário (29/11/2026), todas valem:** 1a orquestração = máquina de estados na API, varredor de 5 s
  manda `task.assign` quando as dependências ficam prontas, runner só executa (emenda o §8 "workflow Mastra");
  2a iniciar/cancelar plano = quem pode aprovar no projeto (Membro incluso); 3a líder distribui numa execução com
  `assign_subtasks`, squad de um → o líder faz sozinho; 4a cada subtarefa termina com um post `report`, com todas
  prontas o líder roda `complete_task(done|rework)`, no máximo 2 reprovas e depois Falhou; 5a a Capri sempre
  termina com "Verificar os critérios", revisor Especialista+ de qualquer squad que não entregou nada no plano,
  sem candidato → "Sem revisor", teste automatizado verde vale como evidência quando o aceite é um teste;
  6a Documentar = a Capri escreve/atualiza `docs/funcionalidades/{slug}.md` pela `claude_code` e o plano fecha
  Concluído (status da ficha fica para depois); 7b pedido de permissão que expira numa tarefa de plano termina a
  execução e a tarefa fica "Pausado · Sem aprovação", o pedido fica na Sua vez, "Retomar e pedir de novo"
  despacha de novo (`--resume`) e o agente pede de novo (+24 h); o que não depende continua; 8a a Capri decide
  quando planejar, `propose_plan` cria um rascunho, "Ajustar" = mensagem nova à Capri, que chama `propose_plan`
  de novo e substitui o rascunho; 9c duas partes neste plano (5a e 5b); 10b pedido de ajuda entre squads é só um
  post `help_request` que vira orientação para o líder do outro squad; 11a uma worktree + branch por plano, PR fica
  para depois; 12a só "Cancelar plano"; 13b orientação pelo chat direto (§9.1) fica para depois.
- **Regras do builder aprovadas:** 1 execução por agente por vez (o resto "Na fila"); 1 nova tentativa automática
  antes de Falhou ("2 tentativas"); empate de líder pelo `hiredAt` mais antigo; feed e painel do plano por consulta
  a cada 5 s; lista do @ = agentes com tarefa no projeto + Capri; nome de squad único na empresa (como no banco
  hoje); sem notificação de menção; filtros do feed e "Pedir resumo à Capri" sob demanda ficam para depois (o
  resumo do fim do plano fica).
- Números fixos: `MAX_TASK_ATTEMPTS = 2`, `MAX_REWORKS = 2`, `MAX_SUBTASKS = 8`, `MAX_PLAN_TASKS = 12` (de
  trabalho, antes de Verificar e Documentar), `FEED_PAGE_SIZE = 50`, varredor `5_000` ms, worktrees em
  `~/.capricorn/worktrees/<projectId>/<slug>`, branch `capricorn/plan-<slug>`, ficha
  `docs/funcionalidades/<slug>.md`, revisor com rank ≥ `specialist`.

## Review Focus

1. Runner cai e reconecta no meio do plano (o `task.assign` é reenviado): nenhuma segunda execução nasce para o
   mesmo passo e o evento de uma execução já terminada é ignorado. Testes na Task 14 (`does not dispatch while the
current run is queued or running`) e na Task 11 (`resent task.assign for a finished run is acked and ignored`).
2. Duas pessoas clicam "Iniciar plano" ao mesmo tempo, ou alguém inicia um rascunho que a Capri acabou de
   substituir: uma recebe 200, a outra 409 `plan_not_awaiting_start`, e só um conjunto de threads nasce. Teste na
   Task 15.
3. O líder distribui para quem não é do squad (movido no meio) ou a Capri propõe squad que não existe: a tool
   recusa com texto para o modelo corrigir; se ainda assim chegar, a API ignora e a execução sem resultado conta
   como tentativa falha. Testes nas Tasks 10, 12 e 13.
4. O squad perde o líder no meio do plano (líder movido, função sem liderança): a próxima tarefa do squad fica
   "Sem líder" e volta sozinha quando alguém pode liderar; as tarefas em andamento terminam com quem estava. Testes
   nas Tasks 3 e 13.
5. "Cancelar plano" com uma execução esperando a Sua vez: a execução é cancelada, as tarefas ficam canceladas,
   nada mais é despachado e aprovar o pedido depois só registra. Testes nas Tasks 14 e 15.

---

## File Structure

- `packages/authz/src/person-ability.ts`, `types.ts`: sujeitos `Team` e `Squad`.
- `packages/agents/src/squads.ts` (novo): líder efetivo (auto|manual), textos de erro de equipes.
- `packages/agents/src/plans.ts` (novo): status, papéis de execução, tools por papel, `planProposalSchema`,
  `slugForPlan`, `buildTaskPrompt`. `packages/agents/src/feed.ts` (novo): tipos de post, `extractMentions`.
- `packages/agents/src/protocol.ts`, `instructions.ts`: `task.assign`, eventos novos, `brief.planning`,
  `brief.squadLeaderName`.
- `packages/database`: migrações `teams_squads` (5a) e `plans_feed` (5b); `prisma-team.repository.ts` (cresce),
  `prisma-plan.repository.ts` e `prisma-feed.repository.ts` (novos), `prisma-run.repository.ts` (`taskId`,
  `chatId` nulo).
- `apps/runner`: `application/run-registry.ts` (vaga por agente), `ports/outbound/workspace.port.ts` +
  `adapters/outbound/workspace/git-workspace.adapter.ts` (novos), tools novas em `adapters/outbound/mastra/`,
  `application/run-execution.ts` (novo, extraído do chat), `use-cases/handle-task-assign.use-case.ts` (novo).
- `apps/api`: use cases de equipes (`create-team`, `create-squad`, `set-squad-leader`, mudança em
  `update-agent`/`list-teams`), de planos (`list-plans`, `start-plan`, `cancel-plan`, `resume-task`,
  `retry-task`, `advance-plans`), de feed (`list-feed-threads`, `list-feed-posts`, `post-to-feed`,
  `list-mentionables`, `dispatch-mentions`), `services/plan-machine.ts` e `services/task-dispatch.ts` (novos),
  rotas `team.routes.ts`, `plan.routes.ts`, `feed.routes.ts`, job `jobs/plan-sweeper.ts`.
- `apps/web`: página `teams/` (organograma + painéis), painel e cartão do plano no chat da Capri, página
  `projects/[projectId]/feed/`, cartão "Expirou · Pausado · Sem aprovação" na Sua vez, links na barra lateral.

---

## Parte 5a · Equipes e squads

### Task 1: regras de equipes no `authz` e no `agents`, e as decisões na spec

**Files:**

- Modify: `packages/authz/src/types.ts` (`PersonSubject` += `'Team' | 'Squad'`), `packages/authz/src/person-ability.ts`
- Test: `packages/authz/src/person-ability.spec.ts`
- Create: `packages/agents/src/squads.ts` (+ `squads.spec.ts`); Modify: `packages/agents/src/index.ts`
- Modify: `docs/superpowers/specs/2026-11-26-agentes-design.md` (§8, §13, §14.1, §15 seção nova, §17)

**Interfaces:**

- Produces (`authz`): Admin `can(['create', 'update'], ['Team', 'Squad'])`; Dono já tem `manage all`; Membro nada
  além do que tem (lê equipes como hoje, pela rota).
- Produces (`squads.ts`):
  - `LEADER_MODES = ['auto', 'manual'] as const`; `type LeaderMode`.
  - `effectiveSquadLeader<T extends { id: string; rank: Rank; canLeadSquad: boolean; hiredAt: Date }>(members:
readonly T[], pin: { mode: LeaderMode; leaderId: string | null }): T | undefined` — `manual` com `leaderId`
    entre os membros e `canLeadSquad` → esse; senão `squadLeader(members)`.
  - `MANAGE_TEAMS_FORBIDDEN_MESSAGE = 'Só Dono e Admin mudam equipes e squads.'`;
    `SQUAD_OTHER_TEAM_MESSAGE = 'Só squads da mesma equipe. Para mudar de setor, contrate na outra equipe.'`;
    `teamExistsMessage(sector: Sector) => \`Já existe uma equipe de ${SECTOR_LABELS[sector]}.\``;
`roleCannotLeadMessage(name: string) => \`A função de ${name} não lidera.\``;
`NOT_SQUAD_MEMBER_MESSAGE = 'Este agente não está neste squad.'`.

- [ ] **Step 1: Testes que falham.** `person-ability.spec.ts`: `admin can create and update Team and Squad`;
      `member cannot create Team nor update Squad`; `owner can update Squad`. `squads.spec.ts`:
      `manual leader wins when member and can lead`; `manual leader that left the squad falls back to auto`;
      `manual leader whose role cannot lead falls back to auto`; `auto picks highest rank, tie earliest hiredAt`;
      `no member can lead → undefined`; os textos acima exatos.
- [ ] **Step 2:** `npm run test -w @capricorn/authz -w @capricorn/agents` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4: Spec.** Em §15, nova seção **"Decisões do marco 5 · Equipes, squads, Capri e feed (29/11/2026)"**
      com todas as decisões do usuário e as regras do builder das Global Constraints, uma linha cada, e mais:
      **emenda do §8** — "Plano é um workflow Mastra com suspend/resume" vira "Plano é uma máquina de estados na API
      (`Plan`/`Task` no banco, varredor de 5 s); o runner só executa os passos que recebe por `task.assign`. A pausa
      por aprovação é o status `paused_no_approval` da tarefa, não um suspend". No §8, trocar a frase e apontar para
      a seção nova. Registrar também: `task.cancel` do §5.2 = `run.cancel` da execução do passo (cada passo tem uma
      execução); subtarefa é `Task` com `parentId` (o `SquadMember` do §13 não existe: vale `Agent.squadId`); só
      menção de pessoa e pedido de ajuda ao líder disparam execução (post de agente com @ não dispara, para não haver
      conversa sem fim entre agentes); worktree em `~/.capricorn/worktrees/<projectId>/<slug>` com branch
      `capricorn/plan-<slug>` (fora do repo; a pasta só tem o que o git rastreia, então o `.env` não vai junto) — §17
      "worktree por tarefa ou na pasta" decidido; projeto sem git não roda plano ("O projeto não usa git: planos
      precisam de git."); a worktree fica depois do plano (PR e limpeza ficam para depois). No §14.1, as seis linhas
      novas de erro das Global Constraints com o "quando".
- [ ] **Step 5:** `npm run test:cov -w @capricorn/authz -w @capricorn/agents` → 100%; `npm run check-types`.
- [ ] **Step 6:** Commit `feat(agents): líder manual do squad e decisões do marco 5`.

### Task 2: banco — líder do squad, criar equipe e squad, mover agente

**Files:**

- Modify: `packages/database/prisma/schema.prisma`; Create: migração `<timestamp>_teams_squads` (`prisma migrate dev --name teams_squads`, aplicar em dev e em `capricorn_test`)
- Modify: `packages/database/src/repositories/prisma-team.repository.ts`, `prisma-agent.repository.ts` (erro novo exportado), `src/index.ts`
- Test: `packages/database/src/repositories/prisma-team.repository.int.spec.ts`
- Modify: `apps/api/src/testing/in-memory-agent-repositories.ts` (dublê com o mesmo comportamento)

**Interfaces:**

- Schema: `enum SquadLeaderMode { AUTO MANUAL }`; `Squad` += `leaderMode SquadLeaderMode @default(AUTO)`,
  `leaderId String?` (relação `"SquadPinnedLeader"` com `Agent`, `onDelete: SetNull`), `leaderSetByUserId String?`
  (relação `"SquadLeaderSetBy"` com `User`, `SetNull`), `createdByUserId String?` (relação `"SquadCreatedBy"`,
  `SetNull`; nulo = a Capri/sistema). `@@unique([companyId, name])` fica.
- Produces (`TeamRepository`, além de `listTree`):
  - `createTeam(input: { companyId: string; sector: Sector }): Promise<{ id: string }>` — lança `TeamExistsError`
    (novo, exportado) na violação de `@@unique([companyId, sector])`.
  - `createSquad(input: { companyId: string; teamId: string; name: string; memberIds: readonly string[];
createdByUserId: string; monthlyLimitUsd: number | null }): Promise<{ id: string }>` — numa transação: cria o
    squad (`SquadNameTakenError` no nome repetido), muda `squadId` dos membros e, se um deles era o líder `MANUAL`
    do squad de origem, volta aquele squad a `AUTO` com `leaderId`/`leaderSetByUserId` nulos; com limite, cria o
    `SpendingLimit` do squad.
  - `findSquad(id: string): Promise<{ id; companyId; teamId; name; leaderMode: LeaderMode; leaderId: string | null } | null>`.
  - `setLeader(input: { squadId: string; mode: LeaderMode; leaderId: string | null; setByUserId: string }): Promise<void>`.
  - `moveAgent(input: { agentId: string; squadId: string }): Promise<{ fromSquadId: string | null }>` — transação;
    mesmo reset do líder manual do squad de origem.
  - `listTree` ganha por squad `leaderMode`, `leaderId`, `leaderSetBy: { userId: string; name: string } | null`,
    `createdBy: { userId: string; name: string } | null`; por agente `activeRuns: number` (execuções `QUEUED` ou
    `RUNNING`) e `hasRuns: boolean`.

- [ ] **Step 1: Testes int que falham:** `createTeam twice for the same sector throws TeamExistsError`;
      `createSquad moves members and resets the pinned leader of the source squad`;
      `createSquad with limit creates the squad SpendingLimit`; `createSquad with a taken name throws
    SquadNameTakenError and moves nobody`; `moveAgent returns fromSquadId and resets a pinned leader that left`;
      `setLeader manual then auto clears leaderId`; `listTree returns leader fields and activeRuns/hasRuns`.
- [ ] **Step 2:** `npm run test -w @capricorn/database` → FAIL.
- [ ] **Step 3:** Schema, migração, repositório, dublê in-memory.
- [ ] **Step 4:** `npm run test:cov -w @capricorn/database -w @capricorn/api` → 100%.
- [ ] **Step 5:** Commit `feat(database): líder do squad, criar equipe e squad, mover agente`.

### Task 3: API — equipes, squads, líder e mover agente

**Files:**

- Create: `apps/api/src/application/use-cases/create-team.use-case.ts`, `create-squad.use-case.ts`, `set-squad-leader.use-case.ts` (+ specs)
- Modify: `apps/api/src/application/use-cases/list-teams.use-case.ts`, `update-agent.use-case.ts`, `set-spending-limit.use-case.ts` (extrair a checagem) (+ specs)
- Create: `apps/api/src/adapters/inbound/http/routes/team.routes.ts` (+ spec); Modify: `agent.routes.ts` (tira o `GET …/teams` daqui, `PATCH …/agents/:agentId` aceita `squadId`), `build-app.ts`, `config/container.ts`
- Modify: callers de `squadLeader` na API (`send-chat-message`/`agent-brief`) para usar `effectiveSquadLeader`

**Interfaces:**

- Consumes: Task 1 (`effectiveSquadLeader`, textos, sujeitos `Team`/`Squad`), Task 2 (repositório).
- Produces (`set-spending-limit.use-case.ts`): `assertSquadLimitFits(deps: { spending: Pick<SpendingRepository,
'listLimits'> }, companyId: string, limitUsd: number): Promise<void>` → 422 `limit_above_company` (mesma mensagem
  de hoje); `SetSpendingLimit` passa a usá-la.
- Produces (HTTP):
  - `GET /companies/:companyId/teams` → `200 { capri: AgentCard, teams: TeamView[] }` (muda de array para objeto;
    a Capri sai da empresa pelo `roleId 'board.director'`). `AgentCard` += `status: 'working' | 'idle' | 'new'`
    (`activeRuns > 0` → working; `!hasRuns` → new; senão idle). `TeamView.squads[]` += `leaderMode`,
    `leaderSetByName: string | null`, `createdByName: string | null` (nulo = "Capri"), `createdAt`, e `leader`
    passa a ser o efetivo.
  - `POST /companies/:companyId/teams` body `{ sector: HiringSector }` → `201 TeamView`. 403 `forbidden`
    (`MANAGE_TEAMS_FORBIDDEN_MESSAGE`), 409 `team_exists` (`teamExistsMessage`). Auditoria `team.created`.
  - `POST /companies/:companyId/squads` body `{ teamId: uuid, name: string(1..60, aparado), memberIds: uuid[] (≤20),
monthlyLimitUsd: number > 0 | null }` → `201 { id }`. 403; 404 `not_found` (equipe de outra empresa); 409
    `squad_name_taken` (mensagem `Já existe um squad chamado ${name}.`); 422 `squad_other_team` (membro de squad de
    outra equipe, sem squad, ou a Capri); 422 `limit_above_company`. Auditoria `squad.created`
    `{ teamId, name, memberIds, monthlyLimitUsd }`.
  - `PUT /companies/:companyId/squads/:squadId/leader` body `{ mode: 'auto' } | { mode: 'manual', agentId: uuid }`
    → `200 TeamView` (a equipe do squad). 403; 404; 422 `not_squad_member`; 422 `role_cannot_lead`
    (`roleCannotLeadMessage(nome)`). Auditoria `squad.leader_changed` `{ from, to, mode }`.
  - `PATCH /companies/:companyId/agents/:agentId` aceita `squadId: uuid` → mover. 403 `forbidden`
    (`MANAGE_TEAMS_FORBIDDEN_MESSAGE`; mover a Capri também é 403); 404; 422 `squad_other_team`. Mesmo squad = nada.
    Auditoria `agent.moved` `{ fromSquadId, toSquadId }`.

- [ ] **Step 1: Testes que falham** (use cases com dublês; rotas com `app.inject`): `member gets 403 on every
    mutation without writing`; `second team for the sector → 409 team_exists`; `squad with a member of another
    team → 422 squad_other_team`; `squad limit above company → 422 and nothing created`; `manual leader with a role
    that cannot lead → 422 role_cannot_lead`; `manual leader outside the squad → 422 not_squad_member`;
      `moving the pinned leader out turns the squad back to auto and the next leader is computed`; `moving Capri →
    403`; `GET teams returns capri, effective leader and agent status`; `moving to the current squad audits
    nothing`.
- [ ] **Step 2:** `npm run test -w @capricorn/api` → FAIL.
- [ ] **Step 3:** Implementar (schemas zod com descrições pt-BR como nas rotas vizinhas).
- [ ] **Step 4:** `npm run test:cov -w @capricorn/api` → 100%; `npm run lint -w @capricorn/api`.
- [ ] **Step 5:** Commit `feat(api): criar equipe e squad, trocar líder e mover agente`.

### Task 4: web — página "Equipes e squads" (organograma e painel do squad)

**Files:**

- Create: `apps/web/src/app/[locale]/(protected)/teams/page.tsx`, `teams/_components/teams-view.tsx`, `org-chart.tsx`, `squad-panel.tsx` (+ specs)
- Modify: `apps/web/src/hooks/use-teams.ts`, `apps/web/src/lib/api/types.ts` (`TeamsResponse`, `AgentCard.status`, campos novos de squad), consumidores de `useTeams` (`company-tree.tsx`, `agents/hire/_components/squad-step.tsx`, `permissions/_components/grant-exception-dialog.tsx`) (+ specs)
- Modify: `apps/web/src/components/app-shell/app-sidebar.tsx` (item "Equipes e squads"), `company-tree.tsx` (squad leva a `/teams?squad=<id>`), `apps/web/messages/{pt-BR,en,es}.json`

**Interfaces:**

- Consumes: `GET …/teams` (Task 3); `useSpending` (limite e gasto do squad para "LIMITE DO MÊS"); `useCompanyPermissions` (Dono/Admin).
- Produces: `TeamsView` com o squad selecionado em `?squad=<id>` (padrão: o primeiro). Botões que abrem os
  diálogos da Task 5 chamam `onNewTeam()`, `onNewSquad(teamId)`, `onChangeLeader(squadId)`, `onMoveAgent(agentId)`
  — nesta task são props sem diálogo (a Task 5 liga).

- [ ] **Step 1: Testes que falham:** organograma (Paper "Organograma · Padrão"): cartão da Capri "Diretoria · fora
      das equipes" no topo, um cartão por equipe com squads (rosto do líder, barras do rank, contagem), cartão
      tracejado "Nova equipe" só para Dono/Admin; cabeçalho "Equipes e squads" e "{n} agentes · {e} equipes · {s}
      squads"; painel do squad com "SQUAD · {EQUIPE}", "{n} agentes · {w} trabalhando · criado por {quem} em
      {dd/mm}", líder com "Líder automático · maior rank que pode liderar" (ou "escolhido por {pessoa}") e "Trocar",
      MEMBROS com "{função} · trabalhando|ocioso|nova", "LIMITE DO MÊS" "US$ {gasto} de {limite}" e "Em 80% avisa. Em
      100% as execuções do squad pausam.", botões "Contratar para o squad" (link `/agents/hire?squad=<id>`) e "Mover
      agente". Vazio: "1 agente · nenhuma equipe", "Por enquanto, só a Capri.", texto do Paper, "Criar primeira
      equipe" e "Pedir à Capri" (link ao chat da Capri no projeto atual). Membro: sem botões de mudar e o aviso "Só
      Dono e Admin mudam equipes e squads.". Sem líder: chip "⚠ sem líder", caixa "Ninguém neste squad pode
      liderar." com o texto do Paper, "Mover alguém para cá" e rodapé "Contratar quem lidera" · "Mover agente".
- [ ] **Step 2:** `npm run test -w @capricorn/web` → FAIL.
- [ ] **Step 3:** Implementar com `Card`, `Badge`, `Button`, `Item`, `Empty`, `AgentFace`, `RankBars`, tokens do
      Paper. Ajustar os consumidores de `useTeams` para `data.teams`.
- [ ] **Step 4:** Cobertura 100% nos arquivos tocados; `npm run lint -w @capricorn/web`; `npm run check-types`.
- [ ] **Step 5:** Commit `feat(web): página equipes e squads com organograma e painel`.

### Task 5: web — Nova equipe, Novo squad, Trocar líder e Mover agente

**Files:**

- Create: `teams/_components/new-team-dialog.tsx`, `new-squad-sheet.tsx`, `change-leader-panel.tsx`, `move-agent-panel.tsx` (+ specs)
- Create: `apps/web/src/services/teams.service.ts`, `apps/web/src/hooks/use-team-mutations.ts` (`useCreateTeam`, `useCreateSquad`, `useSetSquadLeader`, `useMoveAgent`) (+ specs)
- Modify: `teams/_components/teams-view.tsx` (liga os diálogos), `apps/web/messages/*.json`

**Interfaces:**

- Consumes: rotas da Task 3; `HIRING_SECTORS`, `SECTOR_LABELS`, `effectiveSquadLeader` de `@capricorn/agents` (prévia
  "Líder automático: {nome}, maior rank que pode liderar."); `errorMessageKey` da web.
- Produces: cada mutação invalida a query `teams` no `onSuccess`.

- [ ] **Step 1: Testes que falham:** Nova equipe (Paper "Criar equipe · Escolher setor"): setor que já tem equipe
      desabilitado com "Já existe uma equipe de {setor}."; 409 vira o mesmo texto. Novo squad (Paper "Criar squad"):
      "NOVO SQUAD", equipe fixa, "Nome do squad", "Quem entra" só com agentes da equipe ("{nome} · vem de {squad}"),
      "Pode criar vazio e contratar depois.", prévia do líder automático atualiza ao marcar, "Limite do mês ·
      opcional" com "Sem limite próprio, o squad usa o limite da empresa.", "Criar squad" · "Cancelar"; 409 e 422
      mostram a mensagem da API no campo. Trocar líder (Paper "Trocar líder"): "LÍDER · SQUAD {NOME}", "Quem lidera?",
      rádio "Automático — Maior rank que pode liderar. Hoje: {nome}.", "OU ESCOLHER" com quem não lidera desabilitado
      ("{função} · função não lidera"), aviso "{nome} é Recruta. Ela vai liderar, mas só lê o projeto até subir de
      rank." quando o escolhido é Recruta, "Definir líder" manda `{ mode: 'manual', agentId }` ou `{ mode: 'auto' }`.
      Mover agente (Paper "Mover agente"): "MOVER AGENTE", "{função} · hoje em {squad}", "MOVER PARA · SQUADS DE
      {EQUIPE}" só da mesma equipe com o atual desabilitado ("squad atual"), "Só squads da mesma equipe. Para mudar
      de setor, contrate na outra equipe.", aviso "{nome} tem {n} tarefa em andamento. As tarefas em andamento
      terminam aqui; as novas vêm do {squad}." quando `status === 'working'`, "Mover {nome}" · "Cancelar".
- [ ] **Step 2–4:** como na Task 4.
- [ ] **Step 5:** Commit `feat(web): nova equipe, novo squad, trocar líder e mover agente`.

### Task 6: verificação ao vivo da Parte 5a (controlador)

- [ ] Banco de dev migrado; `npm run dev` (API, web) e runner (`npm run dev -w @capricorn/runner`; parar com Ctrl+C).
- [ ] Como Dono na empresa "Teste 3.5": criar a equipe Marketing; criar "Squad Mídia paga" com um membro de outro
      squad da equipe e limite US$ 80; conferir o limite em `/limits`.
- [ ] Trocar o líder para manual, depois de volta para automático; mover o líder manual para outro squad e ver o
      squad de origem voltar a automático; deixar um squad sem quem lidere e ver "⚠ sem líder".
- [ ] Como Membro: a página abre só leitura e as rotas devolvem 403.
- [ ] Conferir a auditoria (`team.created`, `squad.created`, `squad.leader_changed`, `agent.moved`). Relatar na nota
      da pasta compartilhada e corrigir o que aparecer antes da Parte 5b.

---

## Parte 5b · Plano e feed

### Task 7: `packages/agents` — planos, feed, protocolo e instruções

**Files:**

- Create: `packages/agents/src/plans.ts`, `packages/agents/src/feed.ts` (+ specs)
- Modify: `packages/agents/src/protocol.ts`, `instructions.ts`, `index.ts` (+ specs)

**Interfaces:**

- Produces (`plans.ts`):
  - `PLAN_STATUSES = ['awaiting_start', 'running', 'paused', 'no_credit', 'failed', 'completed', 'cancelled',
'replaced'] as const`; `TASK_KINDS = ['work', 'verify', 'document', 'subtask'] as const`;
    `TASK_STATUSES = ['pending', 'waiting_leader', 'waiting_reviewer', 'distributing', 'working', 'reviewing',
'paused_no_approval', 'paused_no_credit', 'failed', 'done', 'cancelled'] as const`;
    `TASK_RUN_ROLES = ['distribute', 'work', 'review', 'verify', 'document', 'reply'] as const` (tipos `PlanStatus`,
    `TaskKind`, `TaskStatus`, `TaskRunRole`).
  - `AGENT_TOOLS = ['feed_post', 'assign_subtasks', 'complete_task', 'propose_plan'] as const`;
    `TASK_ROLE_TOOLS: Record<TaskRunRole, readonly AgentTool[]>` = distribute `['assign_subtasks','feed_post']`,
    work `['feed_post']`, review `['complete_task','feed_post']`, verify `['complete_task','feed_post']`, document
    `['complete_task']`, reply `['feed_post']`.
  - `MAX_TASK_ATTEMPTS = 2`, `MAX_REWORKS = 2`, `MAX_SUBTASKS = 8`, `MAX_PLAN_TASKS = 12`,
    `VERIFY_TASK_TITLE = 'Verificar os critérios'`, `DOCUMENT_TASK_TITLE = 'Documentar'`,
    `PLAN_BRANCH_PREFIX = 'capricorn/plan-'`, `FICHA_DIR = 'docs/funcionalidades'`,
    `NO_GIT_MESSAGE = 'O projeto não usa git: planos precisam de git.'`.
  - `planProposalSchema = z.object({ title: z.string().min(1).max(120), summary: z.string().max(2000),
estimateUsd: z.number().nonnegative(), estimateMinutes: z.number().int().positive(), tasks: z.array(z.object({
n: z.number().int().positive(), title: z.string().min(1).max(200), acceptance: z.string().min(1).max(1000),
squadId: z.string().min(1), dependsOn: z.array(z.number().int().positive()) })).min(1).max(MAX_PLAN_TASKS) })`
    com `superRefine`: `n` = 1..k na ordem; cada `dependsOn` < `n` (sem ciclo por construção) e sem repetição.
    `type PlanProposal`.
  - `subtaskAssignmentSchema = z.object({ title: max 200, detail: max 4000, assigneeId: min 1 })`;
    `taskOutcomeSchema = z.enum(['done', 'rework'])`.
  - `slugForPlan(title: string, taken: readonly string[]): string` — minúsculas, sem acento, `[a-z0-9-]`, até 60;
    repetido → `-2`, `-3`…; vazio → `plano`.
  - `buildTaskPrompt(input: TaskPromptInput): string` com `TaskPromptInput = { role: TaskRunRole; plan: { title:
string; summary: string }; task: { n: number; title: string; acceptance: string }; subtask: { title: string;
detail: string } | null; squad: { name: string; members: { agentId: string; name: string; roleTitle: string;
rank: Rank }[] } | null; reports: { by: string; title: string; text: string }[]; note: string | null;
thread: { by: string; text: string }[]; fichaPath: string | null; resumed: boolean }`. Cada papel tem um
    parágrafo fixo: distribute ("Você é o líder… divida em até 8 subtarefas e chame assign_subtasks uma vez; squad
    com só você: atribua tudo a você"), work ("Faça a subtarefa na pasta atual (a worktree do plano). Termine com um
    relato curto ao líder: o que fez, arquivos e testes."), review ("Leia os relatos e confira o aceite. Chame
    complete_task com done, ou rework com o que falta."), verify ("Você não fez nenhuma parte deste plano. Confira
    cada critério de aceite. Se o critério for um teste automatizado, rode o teste: verde basta como evidência.
    Chame complete_task."), document ("Escreva ou atualize {fichaPath} com: título, o que faz, como usar, critérios
    de aceite e onde está no código. Depois chame complete_task(done). Sua resposta final é o resumo do plano em até
    3 linhas, citando a ficha."), reply ("Responda na thread em até 5 linhas."). `note` entra como "Orientação:
    {note}"; `resumed` acrescenta "O pedido anterior expirou sem decisão. Peça de novo o que precisar.".
- Produces (`feed.ts`): `FEED_POST_TYPES = ['message', 'handoff', 'help_request', 'report', 'decision',
'approval', 'system'] as const`; `AGENT_POST_KINDS = ['message', 'help_request', 'decision'] as const`;
  `FEED_PAGE_SIZE = 50`; `extractMentions(text: string, candidates: readonly { agentId: string; name: string }[]):
string[]` — tokens `@Nome` comparados por `nameKey`, sem repetição, na ordem do texto.
- Produces (`protocol.ts`):
  - Comando `task.assign` `{ type, runId, projectId, agentId, planId: string | null, taskId: string | null,
threadId: string | null, role: TaskRunRole, prompt: string, agent: AgentBrief, permissions: AgentPermissions,
workspace: { slug: string; branch: string } | null, resumeSessionId: string | null, squadMembers:
{ agentId: string; name: string }[] }` (no `cloudCommandSchema`; tipo `TaskAssignCommand`).
  - Eventos: `feed.post` `{ type, runId, agentId, kind: AgentPostKind, text: max 4000, targetSquadId: string |
null }` (refine: `help_request` exige `targetSquadId`); `task.subtasks` `{ type, runId, taskId, subtasks:
SubtaskAssignment[] (1..MAX_SUBTASKS) }`; `task.complete` `{ type, runId, taskId, outcome, note: max 4000 }`;
    `plan.proposed` `{ type, runId, agentId, plan: planProposalSchema }`. Tipos `FeedPostEvent`,
    `TaskSubtasksEvent`, `TaskCompleteEvent`, `PlanProposedEvent`.
- Produces (`instructions.ts`): `AgentBrief` += `squadLeaderName: string | null` (obrigatório; a Capri manda
  `null`) e `planning?: { squads: { id: string; name: string; sector: Sector; leaderName: string | null }[] }`
  (só a Capri). Identidade ganha "O líder do seu squad é {nome}." / "Você lidera o squad {squad}." / "Seu squad
  ainda não tem líder.". A regra "peça ajuda à Capri" vira: "Numa tarefa de plano, toda conversa com outros agentes
  é pelo feed (feed_post). Se precisar de outro squad, poste um help_request para ele: quem decide é o líder de lá.
  No chat, se o pedido for de outro setor, diga à pessoa para pedir à Capri.". Com `planning`: bloco que explica
  `propose_plan` (tarefas com squad, aceite e dependências; o sistema acrescenta "Verificar os critérios" e
  "Documentar" no fim; responder "Quebrei em {n} tarefas…" e pedir confirmação; para ajustar, chamar de novo, que
  substitui o rascunho) e lista os squads com id e líder.

- [ ] **Step 1: Testes que falham:** `planProposalSchema rejects dependsOn >= n`, `rejects n out of order`,
      `rejects 13 tasks`; `slugForPlan('Central de ajuda', ['central-de-ajuda']) === 'central-de-ajuda-2'`,
      `slugForPlan('Ação!', []) === 'acao'`, `slugForPlan('!!!', []) === 'plano'`; `buildTaskPrompt` por papel
      contém o parágrafo do papel, o aceite, a orientação e o aviso de `resumed`; `TASK_ROLE_TOOLS.document` sem
      `feed_post`; `extractMentions('@vex e @Nyx, @Vex', …)` → `[vexId, nyxId]`, nome fora da lista ignorado;
      `cloudCommandSchema` aceita `task.assign` e recusa `role: 'boss'`; `runnerEventSchema` recusa `help_request`
      sem `targetSquadId`, `task.subtasks` com 9 itens e `plan.proposed` com `dependsOn` inválido;
      `buildAgentInstructions` com `planning` cita `propose_plan` e os squads, sem `planning` não cita; agente comum
      não contém "peça ajuda à Capri".
- [ ] **Step 2:** `npm run test -w @capricorn/agents` → FAIL.
- [ ] **Step 3:** Implementar. Corrigir quem monta `AgentBrief` (`apps/api/src/application/services/agent-brief.ts`,
      `apps/runner/src/testing/agent-brief.ts`, `apps/api/src/testing/agent-brief.ts`) com `squadLeaderName`.
- [ ] **Step 4:** `npm run test:cov -w @capricorn/agents` → 100%; `npm run check-types`.
- [ ] **Step 5:** Commit `feat(agents): planos, feed e task.assign no protocolo`.

### Task 8: banco — planos, tarefas, feed e execução de tarefa

**Files:**

- Modify: `packages/database/prisma/schema.prisma`; Create: migração `<timestamp>_plans_feed`
- Create: `packages/database/src/repositories/prisma-plan.repository.ts`, `prisma-feed.repository.ts` (+ `.int.spec.ts`)
- Modify: `prisma-run.repository.ts` (+ int spec), `create-prisma-agent-repositories.ts`, `src/index.ts`, `apps/api/src/application/ports/outbound/agent-repositories.port.ts`, `apps/api/src/testing/in-memory-agent-repositories.ts`

**Interfaces:**

- Schema (enums em maiúsculas, mapeados para os nomes de `plans.ts`/`feed.ts` por `enum-mapping.ts`):
  - `Plan { id, companyId, projectId, chatId (Chat da Capri), proposedByRunId @unique, slug, title, summary,
status PlanStatus @default(AWAITING_START), estimateUsd Decimal(12,6), estimateMinutes Int, createdByUserId
(dono do chat), startedByUserId?, startedAt?, finishedAt?, cancelledByUserId?, createdAt; @@unique([projectId,
slug]); @@index([projectId, createdAt]) }`.
  - `Task { id, planId, parentId? (subtarefa), n Int, kind TaskKind, title, acceptance, detail @default(""),
squadId?, dependsOn Int[], status TaskStatus @default(PENDING), leaderId?, assigneeId?, verifierId?,
attempts Int @default(0), reworks Int @default(0), outcome TaskOutcome?, outcomeNote?, reworkNote?,
pendingRole String? (TaskRunRole a despachar quando sair da pausa), solo Boolean @default(false) (squad de um:
o líder faz sozinho, sem revisão), round Int @default(0) (na subtarefa: o `reworks` da mãe quando nasceu),
pausedApprovalId?, failureReason?,
currentRunId? @unique, sessionId?, startedAt?, finishedAt?, createdAt; @@unique([planId, parentId, n]);
@@index([planId]) }` (relações a `Agent` com `SetNull`).
  - `FeedThread { id, companyId, projectId, taskId? @unique, generalOf String? @unique (= projectId na Geral),
createdAt }`.
  - `FeedPost { id, threadId, type FeedPostType, authorKind FeedAuthorKind (AGENT|PERSON|SYSTEM), authorAgentId?,
authorUserId?, text, targetSquadId?, approvalId?, runId?, eventId String? @unique (id do envelope, contra
reenvio), createdAt; @@index([threadId, createdAt]) }`.
  - `FeedMention { id, postId, threadId, projectId, agentId, deliveredRunId?, createdAt; @@index([agentId,
deliveredRunId]) }`.
  - `Run`: `chatId String?` (nulo nas execuções de tarefa), `taskId String?`, `threadId String?`, `taskRole
String?`, `resultText String?` (texto final da execução, gravado no `run.finished`; vira o post `report`/resposta); `ApprovalRequest` sem mudança (a ligação é `Run.taskId`).
- Produces (`PlanRepository`): `createDraft(input: NewPlan & { tasks: NewTask[] }): Promise<PlanRecord>` (marca
  `REPLACED` o `AWAITING_START` anterior do mesmo `chatId` na mesma transação); `findById(id)`;
  `listByProject(projectId): Promise<PlanWithTasks[]>`; `listActive(): Promise<PlanWithTasks[]>` (status em
  running/paused/no_credit/failed); `transitionPlan(id, from: PlanStatus[], patch): Promise<boolean>`;
  `updateTask(id, patch, guard?: { status?: TaskStatus[] }): Promise<boolean>`; `createSubtasks(parentId,
subtasks: NewTask[]): Promise<TaskRecord[]>`; `listSlugs(projectId): Promise<string[]>`;
  `findTaskByRun(runId): Promise<TaskRecord | null>`; `listAssigneeIds(planId): Promise<string[]>` (quem entregou:
  `assigneeId` das subtarefas). `PlanWithTasks = PlanRecord & { tasks: (TaskRecord & { currentRun: RunRecord |
null })[] }`.
- Produces (`FeedRepository`): `findOrCreateGeneral(companyId, projectId): Promise<ThreadRecord>`;
  `createTaskThread(companyId, projectId, taskId)`; `listThreads(projectId): Promise<ThreadSummary[]>` (com
  `postCount` e último post); `findThread(id)`; `listPosts(threadId, { after?: Date; limit }): Promise<PostRecord[]>`;
  `createPost(post: NewPost): Promise<PostRecord | null>` (`null` = `eventId` repetido); `createMentions(rows)`;
  `listPendingMentions(): Promise<MentionRecord[]>`; `markMentionsDelivered(ids, runId)`.
- Produces (`RunRepository`): `NewRun` aceita `chatId: string | null`, `taskId?`, `threadId?`, `taskRole?`;
  `RunRecord` ganha os mesmos e `resultText`; `RunUpdate` aceita `resultText`; `listActiveByAgent(agentId): Promise<RunRecord[]>`.

- [ ] **Step 1: Testes int que falham:** `createDraft replaces the awaiting_start plan of the same chat`;
      `slug is unique per project`; `updateTask with a status guard loses to a concurrent change`;
      `createSubtasks numbers children 1..k under the parent`; `createPost with a repeated eventId returns null`;
      `general thread is created once per project`; `run without chat stores taskId and role`;
      `listPendingMentions skips delivered`.
- [ ] **Step 2:** `npm run test -w @capricorn/database` → FAIL.
- [ ] **Step 3:** Schema, migração, repositórios e dublês in-memory. Onde a API lê `run.chatId` como `string`
      (record-runner-event, stream-run-events, cancel-run), tratar `null` como "não é do chat" — só para compilar e
      manter o comportamento do chat; o tratamento de tarefa é da Task 12.
- [ ] **Step 4:** `npm run test:cov -w @capricorn/database -w @capricorn/api` → 100%.
- [ ] **Step 5:** Commit `feat(database): planos, tarefas, feed e execução de tarefa`.

### Task 9: runner — uma execução por agente e worktree do plano

**Files:**

- Modify: `apps/runner/src/application/run-registry.ts` (+ spec), `handle-chat-message.use-case.ts` (passa o `agentId`)
- Create: `apps/runner/src/application/ports/outbound/workspace.port.ts`, `apps/runner/src/adapters/outbound/workspace/git-workspace.adapter.ts` (+ spec, com `ExecFile` falso)
- Modify: `apps/runner/src/config/container.ts`

**Interfaces:**

- Produces: `RunRegistry.acquire(signal: AbortSignal, agentId: string): Promise<boolean>` — vaga só quando há vaga
  global (`MAX_CONCURRENT_RUNS = 3`) **e** o agente não tem outra execução; fila FIFO global, pulando quem está com
  o agente ocupado; `release(agentId: string): void`. Comentário do topo sem "neste marco não há limite por agente".
- Produces: `interface WorkspacePort { ensure(input: { projectPath: string; projectId: string; slug: string;
branch: string }): Promise<string> }`; `class WorkspaceError extends Error`. `GitWorkspace(execFile, baseDir =
join(homedir(), '.capricorn', 'worktrees'))`: caminho `join(baseDir, projectId, slug)`; `git -C <projectPath>
rev-parse --is-inside-work-tree` falhou → `WorkspaceError(NO_GIT_MESSAGE)`; caminho já é worktree (`git -C <path>
rev-parse --git-dir` ok) → reusa; senão `git -C <projectPath> worktree add <path> -b <branch>`, ou `… worktree add
<path> <branch>` se `git show-ref --verify --quiet refs/heads/<branch>` ok. Chamadas para o mesmo caminho em fila
  (um `Map<string, Promise>`), para três execuções do plano não criarem a worktree juntas.

- [ ] **Step 1: Testes que falham:** `second run of the same agent waits while another agent runs`;
      `release(agentId) lets the queued run of that agent in, FIFO among the others`; `aborted while queued leaves
    without taking the slot`; `ensure creates the worktree with a new branch`; `ensure reuses an existing
    worktree`; `ensure checks out an existing branch`; `ensure without git throws NO_GIT_MESSAGE`;
      `concurrent ensure for the same slug runs git once`.
- [ ] **Step 2:** `npm run test -w @capricorn/runner` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `npm run test:cov -w @capricorn/runner` → 100%.
- [ ] **Step 5:** Commit `feat(runner): uma execução por agente e worktree do plano`.

### Task 10: runner — tools do plano e do feed no cérebro

**Files:**

- Create: `apps/runner/src/adapters/outbound/mastra/propose-plan.tool.ts`, `feed-post.tool.ts`, `assign-subtasks.tool.ts`, `complete-task.tool.ts` (+ specs)
- Modify: `apps/runner/src/application/ports/outbound/agent-brain.port.ts`, `adapters/outbound/mastra/mastra-agent-brain.adapter.ts`, `agent-model.ts`, `claude-code.tool.ts` (+ specs)

**Interfaces:**

- Consumes: Task 7 (`planProposalSchema`, `subtaskAssignmentSchema`, `TASK_ROLE_TOOLS`, `AgentTool`).
- Produces (`agent-brain.port.ts`): `BrainChunk` += `{ kind: 'plan'; proposal: PlanProposal }`, `{ kind: 'feed';
post: { kind: AgentPostKind; text: string; targetSquadId: string | null } }`, `{ kind: 'subtasks'; subtasks:
SubtaskAssignment[] }`, `{ kind: 'completion'; outcome: 'done' | 'rework'; note: string }`.
  `AgentReplyInput` += `tools: readonly AgentTool[]` (o chat manda `brief.planning ? ['propose_plan'] : []`),
  `squadMembers: readonly { agentId: string; name: string }[]`, `squads: readonly { id: string }[]` (de
  `brief.planning`, para validar), `resumeSessionId: string | null`.
- Produces (tools, mesmo padrão da `propose-hire.tool.ts`: entrada plana, valida, entrega ao callback, devolve texto):
  - `createProposePlanTool(squadIds: readonly string[], onPlan)`: squad fora da lista ou schema inválido →
    `'Plano não enviado: …'`; ok → `PLAN_SENT = 'Plano enviado. Ele aparece no chat como rascunho; nada roda até
uma pessoa clicar em Iniciar plano.'`.
  - `createFeedPostTool(onPost)`: `help_request` sem `targetSquadId` → `'Post não enviado: …'`; ok → `'Postado no
feed.'`.
  - `createAssignSubtasksTool(memberIds: readonly string[], onSubtasks)`: responsável fora do squad → recusa
    citando quem pode; segunda chamada na mesma execução → `'Você já distribuiu esta tarefa.'`; ok → `'Subtarefas
enviadas ao squad.'`.
  - `createCompleteTaskTool(onComplete)`: uma vez por execução (segunda → `'Você já concluiu esta etapa.'`); ok →
    `'Registrado.'`.
- Produces (`agent-model.ts`): `agentModelSettings` troca `canProposeHire: boolean` por `extraTools: readonly
string[]` (nomes `mcp__capricorn__<tool>`); constantes `AGENT_TOOL_NAME(tool: AgentTool)`. O MCP em processo
  recebe só as tools pedidas.
- Produces (`claude-code.tool.ts`): o primeiro `claude_code` da execução usa `resumeSessionId`; o evento `init` do
  stream emite `{ kind: 'session', sessionId }`, e o cérebro guarda o último `sessionId` (assim uma execução
  cancelada no meio ainda devolve a sessão no `done`).

- [ ] **Step 1: Testes que falham** (com `mock-model.ts`): cada tool recusa e aceita como acima; o cérebro com
      `tools: ['assign_subtasks','feed_post']` expõe só essas duas (mais `claude_code` e `update_profile`) e
      `agentModelSettings` as libera em `allowedTools`; chunks `plan`/`feed`/`subtasks`/`completion` saem antes do
      `done`; `done.sessionId` vem do `init` quando o `claude_code` é abortado; `resumeSessionId` vai no primeiro
      `ClaudeRunRequest` e não nos seguintes; a Capri no chat sem `planning` não recebe `propose_plan`.
- [ ] **Step 2:** `npm run test -w @capricorn/runner` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `npm run test:cov -w @capricorn/runner` → 100%.
- [ ] **Step 5:** Commit `feat(runner): tools propose_plan, feed_post, assign_subtasks e complete_task`.

### Task 11: runner — executar `task.assign`

**Files:**

- Create: `apps/runner/src/application/run-execution.ts` (o ciclo `run.started` → `run.finished` tirado do `HandleChatMessage`), `apps/runner/src/application/use-cases/handle-task-assign.use-case.ts` (+ specs)
- Modify: `handle-chat-message.use-case.ts` (usa `run-execution`), `apps/runner/src/config/container.ts` (`case 'task.assign'`), `apps/runner/README.md`

**Interfaces:**

- Consumes: Tasks 9 e 10.
- Produces: `executeRun(deps: RunExecutionDeps, input: { runId: string; agentId: string; projectId: string;
permissions: AgentPermissions; cwd: (projectPath: string) => Promise<string>; brainInput: Omit<AgentReplyInput,
'cwd' | 'permission' | 'signal'>; onChunk: (chunk: Exclude<BrainChunk, { kind: 'text' | 'tool' | 'done' }>) =>
void }): Promise<void>` — mesmas garantias do `HandleChatMessage` de hoje (um `run.started`, um `run.finished`,
  `seq` contínuo, login, projeto fora do computador, `RunnerGone`, sessão do MCP de permissão fechada antes do fim,
  vaga por agente). `WorkspaceError` vira `run.finished` `failed` com a mensagem dele.
- Produces: `HandleTaskAssign.execute(command: TaskAssignCommand): Promise<void>` — `cwd` = `workspace.ensure(…)`
  quando `workspace` vem, senão a pasta do projeto; `brainInput` = `{ agentId, brief: agent, text: prompt,
history: [], tools: TASK_ROLE_TOOLS[role], squadMembers, squads: [], resumeSessionId }`; chunks: `feed` →
  `feed.post`, `subtasks` → `task.subtasks` (com o `taskId` do comando), `completion` → `task.complete`, `profile`
  → `agent.profile` (como no chat). `HandleChatMessage` passa a mandar `plan` → `plan.proposed`.

- [ ] **Step 1: Testes que falham:** `task.assign runs in the plan worktree` (cwd do `WorkspacePort` falso);
      `reply run without workspace uses the project folder`; `subtasks and completion events go out before
    run.finished with the command taskId`; `workspace error finishes failed with NO_GIT_MESSAGE`; `chat run of the
    same agent waits for the task run`; `chat plan chunk sends plan.proposed`; `resent task.assign for a finished
    run is acked and ignored` (o container não roda de novo um `runId` que este processo já terminou: guardar os
      `runId` terminados num `Set` do `RunRegistry`); a suíte atual do `HandleChatMessage` passa sem mudar.
- [ ] **Step 2:** `npm run test -w @capricorn/runner` → FAIL.
- [ ] **Step 3:** Implementar; README ganha "Planos: worktree em `~/.capricorn/worktrees/<projeto>/<slug>`, branch
      `capricorn/plan-<slug>`".
- [ ] **Step 4:** `npm run test:cov -w @capricorn/runner` → 100%; `npm run lint -w @capricorn/runner`.
- [ ] **Step 5:** Commit `feat(runner): executar task.assign na worktree do plano`.

### Task 12: API — eventos novos do runner e a Capri que planeja

**Files:**

- Modify: `apps/api/src/application/use-cases/record-runner-event.use-case.ts` (+ spec), `send-chat-message.use-case.ts` (+ spec), `apps/api/src/application/services/agent-brief.ts` (+ spec), `stream-run-events.use-case.ts`, `cancel-run.use-case.ts` (execução sem chat)
- Create: `apps/api/src/application/services/feed-posts.ts` (+ spec) — textos e gravação dos posts do sistema

**Interfaces:**

- Consumes: Tasks 7 e 8.
- Produces (`feed-posts.ts`): `systemPostText` com as chaves e textos: `taskCreated(acceptance) → 'Capri criou a
tarefa no plano · aceite: ${acceptance}'`; `handoffToLeader(leader, squad) → 'Capri passou a tarefa para ${leader},
líder do ${squad}'`; `handoffSubtask(leader, title, assignee) → '${leader} passou "${title}" para ${assignee}'`;
  `planStarted(title, n) → 'Plano ${title} começou · ${n} threads abertas'`; `waitingLeader → 'Ninguém neste squad
pode liderar. A tarefa espera até ter líder.'`; `waitingReviewer → 'Sem revisor: ninguém Especialista ou acima
ficou de fora das entregas. A tarefa espera.'`; `pausedNoApproval(agent) → 'Ninguém liberou o comando do ${agent}
em 24 h'`; `failed(title, attempts) → '${title} falhou depois de ${attempts} tentativas'`; `verifiedBy(agent) →
'verificou ${agent}'`; `planCancelled(person) → 'Plano cancelado por ${person}'`. `threadOfTask(repos, task)`:
  thread da tarefa de cima (`parentId ?? id`).
- Produces (record-runner-event, todos idempotentes pelo `id` do envelope e ignorados — com `ack` — se a execução
  não é deste runner, já terminou ou não bate):
  - `plan.proposed`: só de execução do chat cuja agente é a Capri; squads conferidos na empresa (algum de fora →
    `ignored` + auditoria `plan.rejected` com o motivo); cria o rascunho pelo `createDraft` com as tarefas `work`
    1..k (`squadId`, `acceptance`, `dependsOn`), `verify` k+1 (`dependsOn` = tarefas de trabalho das quais nenhuma
    outra depende) e `document` k+2 (`dependsOn [k+1]`, aceite "Ficha {FICHA_DIR}/{slug}.md escrita"), slug por
    `slugForPlan`. Auditoria `plan.proposed`.
  - `feed.post`: execução com `taskId` ou `threadId`; post `message|help_request|decision` do agente na thread;
    `help_request` cria `FeedMention` para o líder efetivo do `targetSquadId` (squad de outra empresa ou sem líder →
    só o post).
  - `task.subtasks`: só se a tarefa da execução está `distributing` e a execução é a `currentRunId`; responsáveis
    precisam ser do squad agora (algum de fora → `ignored`); cria as subtarefas (`kind: 'subtask'`, `status:
'pending'`) e um post `handoff` por subtarefa; segunda chamada para a mesma rodada → `ignored`.
  - `task.complete`: só para execução `review`/`verify`/`document` atual da tarefa; grava `outcome` e `outcomeNote`.
  - `approval.requested` `permission` de execução com `taskId`: além do que já faz, post `approval` com
    `approvalId` na thread da tarefa.
  - `run.finished` de execução sem chat: atualiza a `Run` (com `resultText = text`) e não toca em mensagem de chat
    (o resto é das Tasks 14 e 16).
- Produces (`send-chat-message`): para a Capri, `brief.planning.squads` (todos os squads da empresa com líder
  efetivo) e `brief.squadLeaderName` para todos (`null` na Capri).

- [ ] **Step 1: Testes que falham:** `plan.proposed from Capri creates draft with verify and document`;
      `plan.proposed from another agent is ignored`; `plan.proposed with a squad of another company is ignored and
    audited`; `second plan.proposed of the same chat replaces the draft`; `task.subtasks outside distributing is
    ignored`; `task.subtasks with an assignee moved out of the squad is ignored`; `help_request creates a mention for
    the target leader`; `permission request of a task run posts approval in the task thread`; `run.finished without
    chat updates the run only`; `Capri brief carries planning with every squad`; `repeated feed.post envelope
    creates one post`.
- [ ] **Step 2:** `npm run test -w @capricorn/api` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `npm run test:cov -w @capricorn/api` → 100%.
- [ ] **Step 5:** Commit `feat(api): rascunho do plano, posts do feed e subtarefas vindos do runner`.

### Task 13: API — máquina de estados do plano (pura)

**Files:**

- Create: `apps/api/src/application/services/plan-machine.ts` (+ `plan-machine.spec.ts`)

**Interfaces:**

- Consumes: Task 7 (status, papéis, limites).
- Produces:
  - `type MachineRun = { id: string; status: RunStatusName; role: TaskRunRole; error: string | null; text: string;
sessionId: string | null }`.
  - `type MachineTask = { id; parentId: string | null; n; title: string; kind: TaskKind; status: TaskStatus;
dependsOn: number[]; solo: boolean; round: number;
squadId: string | null; assigneeId; leaderId; verifierId; attempts; reworks; outcome: 'done' | 'rework' | null;
outcomeNote: string | null; pendingRole: TaskRunRole | null; pausedApprovalId: string | null; currentRun:
MachineRun | null }`.
  - `type MachineContext = { capriId: string; leaderOf: ReadonlyMap<string, string | null>; squadSize:
ReadonlyMap<string, number>; agentSquad: ReadonlyMap<string, string | null>; creditBlocked: (squadId: string |
null) => boolean; verifierCandidate: string | null }`.
  - `type MachineAction = { kind: 'update'; taskId: string; patch: Partial<MachineTask> & { failureReason?: string;
reworkNote?: string | null } } | { kind: 'dispatch'; taskId: string; role: TaskRunRole; agentId: string; resume:
boolean; note: string | null } | { kind: 'spawnSolo'; parentId: string; assigneeId: string } | { kind: 'post';
taskId: string; type: 'system' | 'report' | 'decision'; text: string; authorAgentId: string | null } | { kind:
'complete' }` (`complete` = Documentar pronto: plano Concluído, mensagem no chat e resumo na Geral).
  - `stepPlan(tasks: readonly MachineTask[], ctx: MachineContext): { actions: MachineAction[]; planStatus:
PlanStatus }` — determinística, sem I/O. `dispatch` nunca sai para tarefa com `currentRun` `queued`/`running`.
    Toda `dispatch` passa antes pelo crédito: `creditBlocked(agentSquad.get(agentId))` → em vez de despachar,
    `update { status: 'paused_no_credit', pendingRole: role }`.

**Tabela de transições** (aplicada a cada tarefa, filhas antes das mães; "falha" = regra de falha abaixo):

| Tarefa                           | Status                                      | Condição                                                                    | Resultado                                                                                                                                         |
| -------------------------------- | ------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| work                             | pending, waiting_leader                     | dependências `done`; `leaderOf(squad)` nulo                                 | `waiting_leader` (+ post `waitingLeader` só na primeira vez)                                                                                      |
| work                             | pending, waiting_leader                     | dependências `done`; líder; `squadSize = 1`                                 | `leaderId`, `solo: true`; `spawnSolo` (uma subtarefa com título e aceite da mãe, para o líder); `working`                                         |
| work                             | pending, waiting_leader                     | dependências `done`; líder; squad maior                                     | `leaderId`, `distributing`, post `handoffToLeader`, `dispatch distribute`                                                                         |
| work                             | distributing                                | execução `completed` e ≥1 subtarefa desta rodada (`round = reworks` da mãe) | `working`, `attempts 0`, `reworkNote null`                                                                                                        |
| work                             | distributing                                | execução `completed` sem subtarefa, ou `failed`                             | falha                                                                                                                                             |
| work                             | working                                     | alguma filha `failed`                                                       | `failed` (`failureReason` = da filha) + post `failed`                                                                                             |
| work                             | working, paused_*                           | alguma filha `paused_no_approval` / `paused_no_credit` (e nenhuma `failed`) | o mesmo status (só exibição; as filhas seguem)                                                                                                    |
| work                             | working, paused_*                           | todas as filhas `done`; tarefa solo                                         | `done`                                                                                                                                            |
| work                             | working, paused_*                           | todas as filhas `done`; não solo                                            | `reviewing`, `dispatch review` ao `leaderId`                                                                                                      |
| work                             | reviewing                                   | execução `completed`, `outcome done`                                        | `done` + post `report` (texto da execução, autor o líder)                                                                                         |
| work                             | reviewing                                   | execução `completed`, `outcome rework`, `reworks < MAX_REWORKS`             | `reworks+1`, `distributing`, `reworkNote = outcomeNote`, `outcome null`, `dispatch distribute` com `note`                                         |
| work                             | reviewing                                   | `outcome rework`, `reworks = MAX_REWORKS`                                   | `failed` (`'{reworks+1} reprovas'`)                                                                                                               |
| work                             | reviewing                                   | execução `completed` sem `outcome`, ou `failed`                             | falha                                                                                                                                             |
| subtask                          | pending                                     | —                                                                           | `working`, `dispatch work` ao `assigneeId`                                                                                                        |
| subtask                          | working                                     | execução `completed`                                                        | `done` + post `report` (texto da execução, autor o responsável)                                                                                   |
| verify                           | pending, waiting_reviewer                   | dependências `done`; `verifierId ?? verifierCandidate` nulo                 | `waiting_reviewer` (+ post `waitingReviewer` na primeira vez)                                                                                     |
| verify                           | pending, waiting_reviewer                   | dependências `done`; revisor                                                | `verifierId`/`assigneeId`, `working`, `dispatch verify`                                                                                           |
| verify                           | working                                     | `outcome done`                                                              | `done` + post `verifiedBy`                                                                                                                        |
| verify                           | working                                     | `outcome rework`                                                            | cada dependência `work`: regra do rework acima (`distributing` com a nota, ou `failed`); a verify volta a `pending` com `outcome null`            |
| document                         | pending                                     | dependências `done`                                                         | `assigneeId = capriId`, `working`, `dispatch document`                                                                                            |
| document                         | working                                     | `outcome done`                                                              | `done` + `complete`                                                                                                                               |
| leaf (subtask, verify, document) | working                                     | execução `completed` sem `outcome` (verify/document)                        | falha                                                                                                                                             |
| qualquer                         | working, distributing, reviewing            | execução terminou (qualquer status) e `pausedApprovalId` presente           | `paused_no_approval`, `pendingRole = role da execução`, post `pausedNoApproval`                                                                   |
| qualquer                         | working, distributing, reviewing            | execução `failed` ou `cancelled` sem `pausedApprovalId`                     | falha                                                                                                                                             |
| qualquer                         | paused_no_credit                            | `!creditBlocked(...)`                                                       | volta ao status do `pendingRole` (`distribute`→`distributing`, `review`→`reviewing`, resto→`working`) e `dispatch pendingRole` com `resume: true` |
| qualquer                         | done, failed, cancelled, paused_no_approval | —                                                                           | nada (saem só por `retry`/`resume`/`cancel`, Task 15)                                                                                             |

Regra de falha: `attempts + 1 < MAX_TASK_ATTEMPTS` → `attempts+1` e `dispatch` do mesmo papel com `resume: true`;
senão `failed` com `failureReason = run.error ?? 'Terminou sem concluir a etapa.'` e post `failed(title,
MAX_TASK_ATTEMPTS)`.

Status do plano (sobre as tarefas de cima): `document done` → `completed`; alguma `failed` → `failed`; alguma
`paused_no_approval` → `paused`; alguma `paused_no_credit` → `no_credit`; senão `running`.

- [ ] **Step 1: Testes que falham:** um teste por linha da tabela, com o nome da linha (`work pending without
    leader → waiting_leader`, …), mais: `independent branch keeps dispatching while another task is paused`;
      `does not dispatch twice while current run is queued`; `credit blocked turns dispatch into paused_no_credit
    and resumes when unblocked`; `failed run retried once then failed with 2 tentativas`; `third rework fails the
    task`; `verify rework sends dependencies back to distributing with the note`; `plan status priority failed >
    paused > no_credit > running`; `assign to a member moved out is never produced` (a máquina só usa `leaderOf`
      de agora).
- [ ] **Step 2:** `npm run test -w @capricorn/api -- plan-machine` → FAIL.
- [ ] **Step 3:** Implementar `stepPlan`.
- [ ] **Step 4:** `npm run test:cov -w @capricorn/api` → 100% no arquivo.
- [ ] **Step 5:** Commit `feat(api): máquina de estados do plano`.

### Task 14: API — `AdvancePlans`, despacho e pausa por pedido expirado

**Files:**

- Create: `apps/api/src/application/services/task-dispatch.ts`, `apps/api/src/application/use-cases/advance-plans.use-case.ts`, `apps/api/src/adapters/inbound/jobs/plan-sweeper.ts` (+ specs)
- Modify: `process-due-approvals.use-case.ts` (+ spec), `apps/api/src/main.ts`, `config/container.ts`

**Interfaces:**

- Consumes: Tasks 8, 12 e 13; `buildBrief`, `permissionsFor`, `assertCanSpend`, `runnerOfProject`, `RunHub.send`.
- Produces (`task-dispatch.ts`): `dispatchTask(deps: TaskDispatchDeps, input: { projectId: string; plan:
PlanRecord | null; task: TaskRecord | null; threadId: string | null; role: TaskRunRole; agentId: string; resume:
boolean; note: string | null }): Promise<{ runId: string }>` (`plan`/`task` nulos só no `reply` da Geral) — numa
  transação: `Run` (`chatId null`, `taskId`, `threadId`, `taskRole`, `squadId` do agente agora),
  `Task.currentRunId` (menos no `reply`, que nunca ocupa a tarefa), e
  `CloudCommand` `task.assign` com `prompt = buildTaskPrompt(...)` (relatos = posts `report` das subtarefas para
  `review`; thread da tarefa para `reply`), `workspace = { slug, branch: PLAN_BRANCH_PREFIX + slug }`,
  `workspace null` sem plano, `resumeSessionId = resume ? task.sessionId : null`, `squadMembers` do squad (para
  `distribute`), `permissions` e
  `agent` calculados na hora; depois `hub.send` se o runner está ligado (senão fica na fila e a tarefa mostra "Na
  fila").
- Produces: `AdvancePlans.execute(): Promise<void>` e `advance(planId: string): Promise<void>` — para cada plano
  ativo monta `MachineTask[]` e `MachineContext` (líder efetivo, tamanho do squad, squad de cada agente, crédito por
  `assertCanSpend` já resolvido em mapa, `verifierCandidate` = agente da empresa com rank ≥ specialist, fora da
  Capri e de `listAssigneeIds(plan)`, maior rank e depois `hiredAt` mais antigo), roda `stepPlan` e aplica as
  ações: `update` com guarda de status, `dispatch` por `dispatchTask`, `spawnSolo` por `createSubtasks`, `post`
  pelo `feed-posts`, `complete` = `ChatMessage` do agente no `plan.chatId` com o texto da execução do Documentar +
  post `report` da Capri na Geral + `Plan.finishedAt`; e grava `planStatus` por `transitionPlan`. Ao processar uma
  execução terminada, guarda `sessionId` na tarefa e limpa `currentRunId`. Erro num plano vai ao log e não para os
  outros. Auditoria `plan.completed`, `task.failed`.
- Produces (`plan-sweeper.ts`): `startPlanSweeper(work: { execute(): Promise<void> }, intervalMs = 5_000, log)`,
  mesmo contrato do `startApprovalSweeper` (uma rodada por vez, `unref`, `stop` espera a rodada). O `main.ts` liga
  com `work = { execute: () => advancePlans.execute().then(() => dispatchMentions.execute()) }` (o
  `DispatchMentions` é da Task 16; até lá, só `advancePlans`).
- Produces (`process-due-approvals`): pedido de permissão que expira e cuja execução tem `taskId` e está
  `running`: em vez do `approval.resolved` `deny`, na mesma transação marca `EXPIRED`, grava
  `Task.pausedApprovalId = approval.id` e enfileira `run.cancel` da execução (e manda na hora se o runner está
  ligado). Pedido de execução de chat segue como hoje.

- [ ] **Step 1: Testes que falham:** `start → work task with leader dispatches task.assign distribute in the plan
    workspace`; `does not dispatch while the current run is queued or running`; `runner offline keeps the command
    queued`; `spending limit at 100% pauses the task as paused_no_credit`; `expired permission of a task run
    cancels the run and pauses the task`; `expired permission of a chat run still sends deny`; `document done
    writes the Capri chat message and the Geral report and completes the plan`; `verifier candidate skips Capri,
    delivered agents and ranks below specialist`; `cancelled plan is not advanced`; `error in one plan does not stop
    the next`; `plan sweeper runs one round at a time`.
- [ ] **Step 2:** `npm run test -w @capricorn/api` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `npm run test:cov -w @capricorn/api` → 100%.
- [ ] **Step 5:** Commit `feat(api): varredor dos planos, despacho das tarefas e pausa sem aprovação`.

### Task 15: API — rotas dos planos e o pedido expirado na Sua vez

**Files:**

- Create: `list-plans.use-case.ts`, `start-plan.use-case.ts`, `cancel-plan.use-case.ts`, `resume-task.use-case.ts`, `retry-task.use-case.ts` (+ specs) em `apps/api/src/application/use-cases/`; `apps/api/src/adapters/inbound/http/routes/plan.routes.ts` (+ spec)
- Modify: `list-approvals.use-case.ts` (+ spec), `approval.routes.ts` (schema), `list-teams.use-case.ts` (`waitingTasks`), `build-app.ts`, `config/container.ts`

**Interfaces:**

- Consumes: Tasks 8, 13 e 14 (`AdvancePlans.advance`).
- Permissão comum: `canRunPlans(ability, projectId) = ability.can('approve', subject('Approval', { projectId }))`
  (Dono, Admin e Membro do projeto); senão 403 `forbidden` `'Só quem participa do projeto mexe no plano.'`.
  Projeto fora do alcance → 404.
- Produces (HTTP, prefixo `/companies/:companyId/projects/:projectId/plans`):
  - `GET /` → `200 PlanView[]` (mais novo primeiro). `PlanView = { id, chatId, proposedByRunId, title, summary, slug,
branch, status: PlanStatus, estimateUsd, estimateMinutes, costUsd (soma das execuções), createdAt, startedAt,
finishedAt, fichaPath (= `${FICHA_DIR}/${slug}.md`), tasks: TaskView[] }`; `TaskView = { id, n, kind, title, acceptance, status, squad: { id,
name } | null, dependsOn, leader: AgentMini | null, assignee: AgentMini | null, verifier: AgentMini | null,
attempts, reworks, failureReason, queued: boolean (execução atual `queued` = "Na fila"), pausedApproval: { id,
summary, expiredAt } | null, threadId, subtasks: TaskView[] }`; `AgentMini = { id, name, rank, iconFace,
iconScheme }`.
  - `POST /:planId/start` → `200 PlanView`. Transição condicional `awaiting_start → running` (perdeu → 409
    `plan_not_awaiting_start` `'Este plano já começou ou foi substituído.'`); 409 `project_without_runner`; cria a
    Geral (se não existe) e uma thread por tarefa de cima, post `taskCreated` em cada uma e `planStarted` na Geral;
    `startedByUserId`; auditoria `plan.started`; chama `advance(planId)`.
  - `POST /:planId/cancel` → `200 PlanView`. Plano `completed|cancelled|replaced` → 409 `plan_finished` `'Este plano
já terminou.'`; tarefas não terminadas → `cancelled`; `run.cancel` de cada execução ativa; status `cancelled`;
    post `planCancelled` na Geral; auditoria `plan.cancelled`.
  - `POST /:planId/tasks/:taskId/resume` → `200 PlanView`. Tarefa (ou filha) sem `paused_no_approval` → 409
    `task_not_paused` `'Esta tarefa não está pausada.'`; para cada unidade pausada: limpa `pausedApprovalId`, volta
    ao status do `pendingRole` e `dispatchTask(..., resume: true)`. Auditoria `task.resumed`.
  - `POST /:planId/tasks/:taskId/retry` → `200 PlanView`. Sem `failed` → 409 `task_not_failed` `'Esta tarefa não
falhou.'`; folha → `attempts 0`, `working`, `dispatch` do papel dela com `resume: true`; mãe com filhas `failed`
    → tenta de novo cada filha e a mãe volta a `working`; mãe que falhou sozinha → `attempts 0`, `reworks 0`,
    `distributing`, `dispatch distribute`. Plano `failed` volta a `running`. Auditoria `task.retried`.
- Produces (`list-approvals`): pedido `permission` `expired` que é `pausedApprovalId` de tarefa `paused_no_approval`
  entra na fila com `state: 'expired_blocking'` e `task: { planId, taskId, n, title }`; os outros expirados seguem
  como hoje.
- Produces (`list-teams`): `squads[].waitingTasks: number` (tarefas `waiting_leader` do squad).

- [ ] **Step 1: Testes que falham:** `two concurrent starts → one 200 and one 409 with one set of threads`;
      `start on a replaced draft → 409 plan_not_awaiting_start`; `member of the project can start, member outside →
    404`; `cancel with a run waiting Sua vez cancels the run and no dispatch happens after`; `cancel twice → 409
    plan_finished`; `resume dispatches with resumeSessionId and the expired approval leaves the queue`; `resume on a
    running task → 409 task_not_paused`; `retry a failed subtask brings the plan back to running`; `retry a running
    task → 409 task_not_failed`; `GET plans marks queued runs`; `expired blocking approval appears in the queue with
    the task`; `teams show waitingTasks`.
- [ ] **Step 2:** `npm run test -w @capricorn/api` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `npm run test:cov -w @capricorn/api` → 100%; lint.
- [ ] **Step 5:** Commit `feat(api): iniciar, cancelar, retomar e tentar de novo o plano`.

### Task 16: API — feed (threads, posts, menções e respostas)

**Files:**

- Create: `list-feed-threads.use-case.ts`, `list-feed-posts.use-case.ts`, `post-to-feed.use-case.ts`, `list-mentionables.use-case.ts`, `dispatch-mentions.use-case.ts` (+ specs); `apps/api/src/adapters/inbound/http/routes/feed.routes.ts` (+ spec)
- Modify: `advance-plans.use-case.ts` (o `complete` e os `report` já usam o feed; nada novo), `apps/api/src/main.ts` (liga o `DispatchMentions` no varredor), `build-app.ts`, `config/container.ts`

**Interfaces:**

- Consumes: Tasks 7, 8, 14 (`dispatchTask` com `role: 'reply'`, `plan` opcional: thread da Geral → `workspace
null`).
- Acesso: quem vê o projeto (`assertProjectVisible`).
- Produces (HTTP, prefixo `/companies/:companyId/projects/:projectId/feed`):
  - `GET /threads` → `200 { threads: ThreadView[] }`; `ThreadView = { id, kind: 'general' | 'task', task: { n,
title, status, planTitle } | null, postCount, lastPost: { by: string; text: string; at } | null }`; a Geral
    sempre vem primeiro (criada na leitura se faltar).
  - `GET /threads/:threadId/posts?after=<iso>` → `200 { posts: PostView[] }` (até `FEED_PAGE_SIZE`, mais antigos
    primeiro); `PostView = { id, type, author: { kind: 'agent', agent: AgentMini } | { kind: 'person', name } | {
kind: 'system' }, text, targetSquad: { id, name } | null, approvalId, createdAt }`.
  - `POST /threads/:threadId/posts` body `{ text: string(1..4000) }` → `201 { post: PostView, mentioned: { agentId,
name }[] }`; menções por `extractMentions` contra os mencionáveis; cada uma vira `FeedMention`.
  - `GET /mentionables` → `200 { agents: { agentId, name, squadName: string | null, status: 'working' | 'waiting' |
'idle' }[] }` = agentes com alguma tarefa (responsável, líder ou revisor) em planos do projeto + a Capri.
- Produces: `DispatchMentions.execute(): Promise<void>` — agrupa as menções pendentes por (agente, thread); agente
  com execução `queued`/`running` espera a próxima rodada; senão `dispatchTask` com `role: 'reply'` (prompt com os
  últimos 20 posts da thread) e marca as menções entregues. Na mesma rodada, cada execução `reply` `completed` que
  ainda não tem post com o seu `runId` vira post `message` do agente com o `resultText` — `decision` quando a
  menção veio de um `help_request` para ele (o `AdvancePlans` não olha execuções `reply`).

- [ ] **Step 1: Testes que falham:** `person mentions @Vex → post, mention and later a reply run`; `mention of a name
    outside the list stays plain text`; `busy agent gets the reply run only after the current run ends`; `two
    mentions in the same thread → one reply run`; `help request target leader answers with a decision post`;
      `agent post with @ does not create a mention`; `member outside the project → 404`; `Geral comes first and is
    created once`; `posts after a timestamp are paged`.
- [ ] **Step 2:** `npm run test -w @capricorn/api` → FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** `npm run test:cov -w @capricorn/api` → 100%.
- [ ] **Step 5:** Commit `feat(api): feed do projeto com menções que viram mensagem`.

### Task 17: Paper — estados que faltam do plano e do feed

Sem arquivos do repo. Arquivo **Capricorn**, páginas "Agentes - Pedido à Capri e plano" e "Agentes - Feed do
projeto". Carregar antes `get_guide({ topic: "paper-mcp-instructions" })` e `get_font_family_info`.

**Produces (para as Tasks 18–20; registrar os textos exatos num relatório `task-17-report.md` na pasta de notas):**
no painel "Plano" e no cartão do chat: cartão de tarefa **"Na fila"** (execução esperando vaga; lacuna 2 do Paper),
**"Sem líder"** (tarefa esperando líder, com link para a tela de equipes), **"Sem revisor"** na tarefa Verificar,
**"Substituído"** no cartão de rascunho antigo depois do Ajustar, **"Cancelar plano"** (onde fica, diálogo de
confirmação) e o estado **"Cancelado"** do painel e do cartão; no feed, a lista do @ vazia (nenhum agente com
tarefa no projeto ainda) se não existir. Seguir os tokens e componentes dos artboards vizinhos; 1440 só.

- [ ] **Step 1:** Ler os artboards atuais (`get_tree_summary`, `get_screenshot`); se um estado já existir, só
      registrar os textos.
- [ ] **Step 2:** Desenhar o que falta, `get_screenshot` para revisar, `finish_working_on_nodes`.
- [ ] **Step 3:** Relatório com os textos exatos (pt-BR) e o que cada estado mostra.

### Task 18: web — cartão do plano e painel "Plano" no chat da Capri

**Files:**

- Create: `apps/web/src/services/plans.service.ts`, `apps/web/src/hooks/use-plans.ts` (`usePlans(companyId, projectId)`, `refetchInterval: 5_000`), `apps/web/src/hooks/use-plan-actions.ts` (`useStartPlan`, `useCancelPlan`, `useResumeTask`, `useRetryTask`) (+ specs)
- Create: `projects/[projectId]/agents/[agentId]/_components/plan-card.tsx`, `plan-panel.tsx`, `plan-task-card.tsx`, `plan-status-box.tsx` (+ specs)
- Modify: `agent-chat.tsx` (cartão sob a mensagem cuja `runId` é `plan.proposedByRunId`; painel à direita só no chat da Capri, aba "Plano" por `?tab=plan&plan=<id>`), `chat-composer.tsx` (placeholders do Paper por estado), `app-sidebar.tsx` ("Planos" com "{n} trabalhando", link ao chat da Capri com `?tab=plan`), `apps/web/src/lib/api/types.ts`, `apps/web/messages/*.json`

**Interfaces:**

- Consumes: rotas da Task 15; textos do Paper (página do plano) e do relatório da Task 17; `useTeams().data.capri`
  (id da Capri para os links).

- [ ] **Step 1: Testes que falham:** cartão `awaiting_start` (Paper "Montado · Aguardando início"): "Plano ·
      {título}", linhas "{n}" "{título}" "Aceite: {aceite}" "{squad}" "após {deps}", Verificar com "Revisor
      Especialista+ que não fez nenhuma entrega", Documentar com "Ficha {slug}.md escrita · passo automático",
      "▶ Iniciar plano" chama `start`, "Ajustar" foca o composer com o placeholder "Peça um ajuste no plano para
      Capri", "estimativa US$ {v} · ~{t} min"; `replaced` mostra o estado da Task 17 sem botões; painel `running`
      (Paper "Rodando · Líderes distribuindo"): "● Trabalhando · {p} de {n} prontos · {a} agentes · {tempo}", cartões
      por tarefa com rosto do líder, squad, status e barra "Trabalhando · {k} de {m}", subtarefas "Concluído" /
      "Trabalhando" / "Na fila"; `paused` (Paper "Passo · Pausado Sem aprovação"): "⏸ Pausado · Sem aprovação",
      "Ninguém liberou o comando do {agente} em 24 h", comando do pedido, "Retomar e pedir de novo" chama `resume`;
      `failed` (Paper "Passo · Falhou"): "✕ Falhou", "{n} tentativas", "Tentar de novo" chama `retry`, "Ver a
      execução" abre o chat do agente; `no_credit` (Paper "Squad · Sem crédito"): textos do Paper, "Aumentar limite"
      leva a `/limits`; `completed` (Paper "Concluído · Resumo da Capri"): "✓ Plano Concluído · {hora} · Documentar
      escreveu a ficha" e "Fonte: {ficha} · {duração} · US$ {custo} estimado"; `cancelled` e "Cancelar plano" com
      confirmação (textos da Task 17); seletor "PLANOS DA DIRETORIA" "{i} de {n} ▾"; erros 409 viram toast pela
      `errorMessageKey`; a lista recarrega a cada 5 s.
- [ ] **Step 2:** `npm run test -w @capricorn/web` → FAIL.
- [ ] **Step 3:** Implementar com `Card`, `Badge`, `Button`, `Progress`, `Tabs`, `AlertDialog`, `DropdownMenu`,
      `AgentFace`, `RankBars`.
- [ ] **Step 4:** Cobertura 100% nos arquivos tocados; lint; check-types.
- [ ] **Step 5:** Commit `feat(web): cartão e painel do plano no chat da Capri`.

### Task 19: web — página do feed do projeto

**Files:**

- Create: `apps/web/src/app/[locale]/(protected)/projects/[projectId]/feed/page.tsx`, `feed/_components/feed-view.tsx`, `thread-list.tsx`, `thread-view.tsx`, `feed-post.tsx`, `feed-composer.tsx` (+ specs)
- Create: `apps/web/src/services/feed.service.ts`, `apps/web/src/hooks/use-feed.ts` (`useFeedThreads`, `useFeedPosts`, `usePostToFeed`, `useMentionables`; consultas a cada 5 s) (+ specs)
- Modify: `app-sidebar.tsx` (item "Feed" no projeto atual), `apps/web/src/lib/api/types.ts`, `apps/web/messages/*.json`

**Interfaces:**

- Consumes: rotas da Task 16; textos do Paper (página do feed) e da Task 17.
- Produces: `/projects/{projectId}/feed?thread=<id>` (padrão: a Geral); os links "Ver no feed →" da Task 18 usam
  `threadId`.

- [ ] **Step 1: Testes que falham:** cabeçalho "Feed" e "{projeto} · {n} threads · tudo que os agentes conversam";
      "THREADS · {n}" com "# Geral do projeto" primeiro e "{n} {título}" por tarefa com o status; nota "Toda conversa
      entre agentes passa por aqui. Não existe canal escondido: se não está no feed, não aconteceu."; thread de
      tarefa (Paper "Thread de tarefa · Padrão"): "TAREFA {n} · PLANO {TÍTULO}", chip do status, `system` e
      `handoff` como linhas, `help_request` com fundo e "Pedido de ajuda → {squad}" e "Quem decide é o líder do
      {squad}.", `decision` com o chip "Decisão", `report` com "Relato ao líder", `approval` com "Abrir em Sua vez →"
      (link `/approvals`); composer "Escreva na thread · use @ para falar com um agente" com o chip "Em Tarefa {n} ·
      {título}" (na Geral, "Escreva na Geral · use @…"); "@" abre "AGENTES DESTE PROJETO" com os mencionáveis e "A
      menção vira mensagem para o agente e fica nesta thread."; depois do envio, "✓ Virou mensagem para {agente} ·
      entra no próximo turno dele"; vazio (Paper "Vazio"): "Nada no feed ainda", texto do Paper e "Pedir algo à Capri"
      (chat da Capri); Geral sem posts: "Nenhum post ainda".
- [ ] **Step 2–4:** como na Task 18.
- [ ] **Step 5:** Commit `feat(web): feed do projeto com threads e menções`.

### Task 20: web — "Expirou · Pausado · Sem aprovação" na Sua vez

**Files:**

- Modify: `apps/web/src/app/[locale]/(protected)/approvals/_components/approval-card.tsx`, `approval-detail.tsx`, `permission-approval.tsx` (+ specs), `apps/web/src/lib/api/types.ts`, `apps/web/messages/*.json`

**Interfaces:**

- Consumes: `state: 'expired_blocking'` e `task` da Task 15; `useResumeTask` da Task 18.

- [ ] **Step 1: Testes que falham** (Paper "Expirado · Pausado Sem aprovação"): cartão "⏸ Expirou · Pausado · Sem
      aprovação", "expirou {quando}", "O {pedido} do {agente} ficou sem resposta", "A tarefa depende dele, então o
      passo ficou Pausado · Sem aprovação. Nada roda até alguém retomar.", "Retomar e pedir de novo" chama
      `resumeTask(planId, taskId)` e o item sai da fila no recarregar, "Ver a tarefa" leva ao feed da tarefa;
      detalhe "PEDIDO DE PERMISSÃO · EXPIRADO", "Expirou {quando} · ninguém decidiu", a caixa "Se a ação fosse
      opcional — …" e "Retomar cria um pedido novo com mais 24 h."; sem botões de aprovar/recusar.
- [ ] **Step 2–4:** como na Task 18.
- [ ] **Step 5:** Commit `feat(web): retomar na Sua vez o passo pausado sem aprovação`.

### Task 21: verificação ao vivo da Parte 5b (controlador)

- [ ] Banco migrado; API, web e runner ligados; `claude auth status` com login (se vencer: `claude auth login` no
      terminal, pela pessoa).
- [ ] Projeto de teste com git (repo pequeno local) aberto pela web, com um squad de 2+ agentes e um líder, e um
      Especialista+ fora dele.
- [ ] No chat da Capri: pedir uma mudança pequena ("adicione um README com como rodar"). Ver o cartão "Aguardando
      início" com Verificar e Documentar; pedir um ajuste e ver o rascunho antigo "Substituído".
- [ ] "Iniciar plano": o líder distribui (posts `handoff` no feed), as subtarefas rodam em
      `~/.capricorn/worktrees/<projeto>/<slug>` na branch `capricorn/plan-<slug>` (conferir com `git worktree list`
      e que não há `.env` lá), relatos chegam, o líder conclui, o revisor verifica, o Documentar escreve
      `docs/funcionalidades/<slug>.md` na worktree; plano Concluído com o resumo da Capri no chat e na Geral.
- [ ] Mencionar um agente no feed e ver a resposta na thread.
- [ ] Pausa: com o Push em "!" no projeto, um passo pede permissão; deixar expirar (ajustar `expiresAt` no banco de
      dev para já) → tarefa "Pausado · Sem aprovação", o pedido na Sua vez com "Retomar e pedir de novo"; retomar →
      pedido novo com 24 h e a execução com `--resume`.
- [ ] Falha: forçar uma subtarefa a falhar (ex.: projeto sem permissão de Editar para o responsável e recusa) →
      2 tentativas → Falhou → "Tentar de novo" volta a rodar.
- [ ] "Cancelar plano" com uma execução rodando: tudo cancelado, nada despachado depois.
- [ ] Relatar na nota da pasta compartilhada; corrigir o que aparecer antes da entrega.
