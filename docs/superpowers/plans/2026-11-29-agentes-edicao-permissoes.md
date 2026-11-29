# Agentes · Edição de permissões (Parte A do marco 5) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dono e Admin editam a matriz rank × ação de um projeto já aberto e dão exceções a um agente direto pela
tela "Permissões dos agentes"; a mudança vale na próxima execução; no chat, a recusa "Sem permissão neste projeto."
leva à tela.

**Architecture:** `ProjectRankRestriction` ganha `allowedActions` (o ✓ que libera acima do rank). O
`decideAgentAction` passa a decidir na ordem `hire` → exceção ativa → `—` → ✓ → `!` → padrão do rank. A API ganha
`PUT …/permissions/matrix` (uma célula por vez) e `POST …/permissions/exceptions` (exceção manual), ambos com
auditoria. O runner não guarda política: a API calcula os níveis a cada `chat.message`, então nada a invalidar. A
web troca a célula só-leitura por um botão que gira ✓ → ! → — e ganha "Dar exceção".

**Tech Stack:** Prisma 7, Fastify 5 + zod, CASL (`@capricorn/authz`), Next 16 + TanStack Query + shadcn
customizado conforme o Paper, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-26-agentes-design.md` §15 ("Decisões do marco 3.5", "Decisões do marco
4" e a seção nova "Decisões da edição de permissões"). Paper, arquivo **Capricorn** (id
`01M84GM5HAY8GBX0BYS09N2ZFR`), página "Autenticação - Permissões dos agentes" (artboards "Permissões dos agentes ·
Matriz · 1440" e de Membro). Causa do problema: nota `marco-5-parte-a-causa.md` na pasta de notas.

## Global Constraints

- Node ≥ 24, ESM, TS 6, hexagonal com ESLint barrando imports; **100%** de cobertura em agents, authz, database,
  api e runner (`*.spec.ts` ao lado, `*.int.spec.ts` contra `capricorn_test`); no `apps/web`, todo arquivo criado
  ou tocado fica a 100%.
- Textos em pt-BR, código em inglês. Telas compõem componentes do shadcn customizados conforme o Paper; textos
  visíveis exatos vêm do Paper (Task 4).
- Nunca `--dangerously-skip-permissions`. Runner sem credencial do banco. Nada de chave da Anthropic.
- Erros `{ code, message }`. Códigos novos: `409 exception_exists`. Já existentes: `403 forbidden`, `404 not_found`,
  `409 exception_already_revoked`.
- **Decisões do usuário (29/11/2026, opção (a) nas três):** (1) ✓ da matriz libera de verdade, mesmo acima do rank,
  na coluna nova `allowedActions`; `hire` sempre `ask`. (2) Exceção ativa do agente ganha do `—` e vale enquanto
  `rank atual ≥ grantedAtRank`. (3) Editáveis: `READ`, `EDIT`, `RUN_COMMAND`, `PUSH`; `MERGE`, `PLAN`, `HIRE` ficam
  só leitura (padrão do rank).
- Cada célula editável gravada fica em exatamente uma das três listas (`allowedActions`, `approvalActions`,
  `deniedActions`) da linha do rank.

## Review Focus

- Célula editada para o mesmo nível do padrão do rank (ex.: Elite × Push → ✓): grava em `allowedActions` e a matriz
  devolve `allow`; nada quebra em projetos antigos sem `allowedActions`.
- Projeto aberto antes desta mudança (linhas só com `deniedActions`/`approvalActions`): matriz e `permissionsFor`
  idênticos aos de hoje (teste de regressão na Task 1 e na Task 3).
- Exceção pela tela para ação que o agente já pode: 409 `exception_exists` só se já houver exceção ativa igual;
  senão grava (não é erro, a exceção protege contra a matriz mudar depois).
- Dois cliques rápidos na mesma célula: cada `PUT` manda o nível final explícito (não "o próximo"), então o
  último vence e a tela recarrega do servidor no `onSettled`.
- Membro chamando `PUT`/`POST` direto: 403 `forbidden` antes de qualquer gravação.

---

### Task 1: `authz` com ✓ do projeto e exceção acima do `—`

**Files:**

- Modify: `packages/authz/src/types.ts` (`ProjectPolicy`), `packages/authz/src/agent-ability.ts`
- Test: `packages/authz/src/agent-ability.spec.ts`
- Modify: `docs/superpowers/specs/2026-11-26-agentes-design.md` (seção nova, abaixo de "Decisões do marco 4")

**Interfaces:**

- Produces: `ProjectPolicy = { allowed: readonly AgentAction[]; denied: readonly AgentAction[]; ask: readonly AgentAction[] }`
  (`allowed` obrigatório; quem monta passa `[]` quando não há). `decideAgentAction(ctx, action, projectId)` com a
  ordem: `hire` → `ask`; exceção ativa → `allow`; `denied` → `deny`; `allowed` → `allow`; `ask` → `ask`; padrão do
  rank → `allow`; senão `ask`. `defineAbilityForAgent` dá o mesmo "faz sozinho" (`can` ⇔ `allow`).

- [ ] **Step 1: Testes que falham** em `agent-ability.spec.ts`:
  - `recruit with project allowed EDIT → allow` (`{ allowed: ['edit'], denied: [], ask: [] }`).
  - `active exception beats project deny` (recruit, `denied: ['edit']`, exceção `edit` com `grantedAtRank: 'recruit'` → `allow`).
  - `exception granted above current rank does not beat deny` (rank `recruit`, exceção `grantedAtRank: 'operator'`, `denied: ['edit']` → `deny`).
  - `hire stays ask even when allowed and excepted` (`allowed: ['hire']` + exceção `hire` → `ask`).
  - `legacy policy without allowed entries behaves as before` (tabela dos 5 ranks × 7 ações com `DEFAULT` do marco 3.5 convertido, mesmo resultado de hoje).
  - Teste de consistência: para todo rank × ação × combinação de listas usada acima, `ability.can(action, subject('Project', { id }))` é `true` ⇔ `decideAgentAction(...) === 'allow'`.
- [ ] **Step 2:** `npm run test -w @capricorn/authz` → FAIL.
- [ ] **Step 3:** Implementar. No CASL, ordem das regras: `can` padrão do rank; `can` `allowed`; `cannot` `ask`;
      `cannot` `denied`; `can` exceções ativas; `cannot('hire')`. Atualizar o comentário de `ProjectPolicy.denied`
      ("não pode de vez, a não ser exceção ativa"). Corrigir os chamadores que montam `ProjectPolicy` sem `allowed`
      (`apps/api/src/application/services/agent-permissions.ts`, `get-project-permissions.use-case.ts`, web se houver)
      passando `allowed: []` por enquanto (a Task 3 lê do banco).
- [ ] **Step 4:** Spec: nova seção **"Decisões da edição de permissões (29/11/2026)"** em §15 com: o problema
      (Recruta nasce só lendo; matriz só leitura); **esta parte reverte a decisão do marco 4 de manter a matriz só para
      leitura, a pedido do usuário em 29/11/2026**; as três decisões (a) das Global Constraints; a nova ordem do
      `decideAgentAction` (o marco 4 dizia "`—` ganha de tudo": agora a exceção ativa ganha do `—`); exceção manual pela
      tela; vale na próxima execução (a API calcula a cada `chat.message`; o runner não guarda cache; mensagem já na
      fila do runner leva os níveis de quando foi enviada); link da recusa no chat. Atualizar também a linha "editar as
      permissões depois de abrir" em "Fora desta versão" do marco 3.5 e "Editar a matriz depois de aberta continua
      fora" do marco 4, marcando "(revertido em 29/11, ver abaixo)".
- [ ] **Step 5:** `npm run test:cov -w @capricorn/authz` → PASS 100%; `npm run check-types` → PASS.
- [ ] **Step 6:** Commit `feat(authz): ✓ do projeto libera acima do rank e exceção ganha do —`.

### Task 2: banco — `allowedActions` e gravar uma célula

**Files:**

- Modify: `packages/database/prisma/schema.prisma` (`ProjectRankRestriction.allowedActions AgentAction[] @default([])`)
- Create: migração `packages/database/prisma/migrations/<timestamp>_edit_permissions/migration.sql` (gerada pelo `prisma migrate dev --name edit_permissions`; aplicar em dev e em `capricorn_test`)
- Modify: `packages/database/src/repositories/prisma-project.repository.ts`
- Test: `packages/database/src/repositories/prisma-project.repository.int.spec.ts`
- Modify: `apps/api/src/application/use-cases/create-project.use-case.ts` (`restrictionsOf` grava `allowedActions` com o nível `allow`) e o spec dele; `apps/api/src/testing/in-memory-agent-repositories.ts`

**Interfaces:**

- Produces: `RankPolicy = { rank: Rank; allowedActions: AgentAction[]; deniedActions: AgentAction[]; approvalActions: AgentAction[] }`
  (enum do Prisma, maiúsculas). `RankRestrictionInput` ganha `allowedActions`.
  `ProjectRepository.setRankCell(input: { projectId: string; rank: Rank; action: PermissionAction; level: PermissionLevel }): Promise<{ previous: PermissionLevel | null }>`
  — numa transação: faz upsert da linha `(projectId, rank)`, tira `action` das três listas e põe na lista do
  `level`; `previous` = a lista onde estava (`null` se em nenhuma). `PermissionAction`/`PermissionLevel` vêm de
  `@capricorn/agents`.

- [ ] **Step 1: Testes int que falham:** `setRankCell moves the action between lists` (EDIT de deny para allow:
      sai de `deniedActions`, entra em `allowedActions`, `previous: 'deny'`); `setRankCell creates the row when the rank
has none` (`previous: null`); `findRankPolicies returns allowedActions`; `create stores allowedActions`.
- [ ] **Step 2:** `npm run test -w @capricorn/database` (roda os `*.int.spec.ts` contra `capricorn_test`) → FAIL.
- [ ] **Step 3:** Schema + migração + repositório. Duplo interno na API (`in-memory-agent-repositories.ts`) com o
      mesmo comportamento. `restrictionsOf` passa a gravar as três listas.
- [ ] **Step 4:** Cobertura 100% em database e api (`npm run test:cov -w @capricorn/database -w @capricorn/api`).
- [ ] **Step 5:** Commit `feat(database): allowedActions e gravar uma célula da matriz`.

### Task 3: API — editar célula, dar exceção, ler o ✓

**Files:**

- Modify: `apps/api/src/application/services/agent-permissions.ts`, `apps/api/src/application/use-cases/get-project-permissions.use-case.ts` (passar `allowed` lido do banco)
- Create: `apps/api/src/application/use-cases/set-permission-cell.use-case.ts` (+ `.spec.ts`)
- Create: `apps/api/src/application/use-cases/grant-permission-exception.use-case.ts` (+ `.spec.ts`)
- Modify: `apps/api/src/adapters/inbound/http/routes/project-permission.routes.ts` (+ spec), `apps/api/src/config/container.ts`
- Modify: `packages/database` `PermissionExceptionRepository` só se precisar de algo além de `create` e `listActive`

**Interfaces:**

- Consumes: `setRankCell` (Task 2), `ProjectPolicy.allowed` (Task 1), `PermissionExceptionRepository.create/listActive`, `AgentRepository` (achar agente por id na empresa), `assertProjectVisible`.
- Produces (HTTP):
  - `PUT /companies/:companyId/projects/:projectId/permissions/matrix` body `{ rank: 'RECRUIT'|…|'LEGEND', action: 'READ'|'EDIT'|'RUN_COMMAND'|'PUSH', level: 'allow'|'ask'|'deny' }` → `200` com o mesmo corpo do `GET …/permissions` (matriz já recalculada). Erros: 400 validação (ação fora das 4), 403 `forbidden` (`ability.cannot('update','ProjectRankRestriction')`, mensagem `'Só Dono ou Admin mudam permissões.'`), 404 `not_found`. Auditoria `permission.matrix_changed`, `subjectType: 'Project'`, `subjectId: projectId`, `metadata: { rank, action, from: previous, to: level }`. Se `previous === level`, não audita.
  - `POST /companies/:companyId/projects/:projectId/permissions/exceptions` body `{ agentId: uuid, action: 'READ'|'EDIT'|'RUN_COMMAND'|'PUSH' }` → `201 { id }`. Grava `grantedById = person.userId`, `grantedAtRank = rank atual do agente`. Erros: 403 `forbidden` (`ability.cannot('create','PermissionException')`, `'Só Dono ou Admin dão exceções.'`), 404 `not_found` (projeto fora do alcance; agente inexistente ou de outra empresa: `'Agente não encontrado.'`), 409 `exception_exists` (`'Este agente já tem essa exceção neste projeto.'`) quando há ativa igual. Auditoria `permission.exception_granted`, `subjectType: 'PermissionException'`, `metadata: { projectId, agentId, action, source: 'manual' }`.
  - `GET …/permissions` igual ao de hoje, com o ✓ acima do rank aparecendo como `allow`.

- [ ] **Step 1: Testes que falham** (use cases com dublês, rotas com `app.inject`): célula Recruta × EDIT → `allow` e
      `GET` devolve `RECRUIT.EDIT = 'allow'`; `permissionsFor` de um Recruta com ✓ em EDIT → `EDIT: 'allow'`;
      `permissionsFor` com exceção ativa e `—` → `allow`; Membro → 403 sem gravar; `previous === level` não audita;
      exceção para agente de outra empresa → 404; exceção repetida → 409; projeto antigo sem `allowedActions` → mesma
      matriz de hoje.
- [ ] **Step 2:** `npm run test -w @capricorn/api` → FAIL.
- [ ] **Step 3:** Implementar use cases e rotas (schemas zod com descrição pt-BR como nas rotas vizinhas).
- [ ] **Step 4:** `npm run test:cov -w @capricorn/api` 100%; `npm run lint -w @capricorn/api`.
- [ ] **Step 5:** Commit `feat(api): editar a matriz e dar exceção pela tela de permissões`.

### Task 4: Paper — estado de edição da tela e link no chat

Sem arquivos do repo. Arquivo **Capricorn**, página "Autenticação - Permissões dos agentes".

**Produces (para as Tasks 5 e 6, registrar os textos exatos num relatório `task-4-report.md` na pasta de notas):**
artboard "Permissões dos agentes · Editar · 1440" (Dono/Admin): célula editável (ação ✓ → ! → — ao clicar, foco e
hover), colunas Merge/Planos/Contratar visivelmente só leitura, descrição nova da página (sem "você só pode tirar
permissões"), botão "Dar exceção" na seção de exceções e o diálogo (agente, ação, confirmar), toast/erro de gravação;
e, na página "Agentes - Conversa com agente", a linha "Recusado · … — Sem permissão neste projeto." com o link para
a tela (só Dono/Admin). Seguir os tokens e componentes já usados nesses artboards.

- [ ] **Step 1:** Ler os artboards atuais (`get_tree_summary`, `get_screenshot`). Se o estado de edição já existir,
      só registrar os textos.
- [ ] **Step 2:** Desenhar o que falta, `get_screenshot` para revisar, `finish_working_on_nodes`.
- [ ] **Step 3:** Relatório com os textos exatos (pt-BR) e o que cada estado mostra.

### Task 5: web — matriz editável e "Dar exceção"

**Files:**

- Modify: `apps/web/src/app/[locale]/(protected)/settings/companies/[companyId]/permissions/_components/agent-permissions-view.tsx` (+ spec), `page.tsx` se precisar ler `?projectId`
- Create: `apps/web/src/hooks/use-set-permission-cell.ts`, `apps/web/src/hooks/use-grant-exception.ts` (+ specs)
- Create: `apps/web/src/app/[locale]/(protected)/settings/companies/[companyId]/permissions/_components/grant-exception-dialog.tsx` (+ spec)
- Modify: `apps/web/src/services/project-permissions.service.ts` (+ spec), `apps/web/src/lib/api/types.ts`, `apps/web/messages/{pt-BR,en,es}.json`

**Interfaces:**

- Consumes: rotas da Task 3; textos da Task 4; `nextPermissionLevel` de `@capricorn/agents`; `useTeams` (agentes da empresa) para o seletor do diálogo.
- Produces: a tela abre no projeto de `?projectId=<id>` quando vier na URL (senão no projeto atual), usado pela Task 6.

- [ ] **Step 1: Testes que falham:** Dono clica em Recruta × Editar com `deny` → `PUT` com `level: 'allow'`
      (`nextPermissionLevel`), a célula mostra o valor devolvido; Membro vê as células sem botão; Merge/Planos/Contratar
      não são botões; erro do `PUT` → toast com `errorMessageKey`; "Dar exceção" → diálogo → `POST` → lista recarrega;
      409 `exception_exists` → mensagem; `?projectId` escolhe o projeto.
- [ ] **Step 2:** `npm run test -w @capricorn/web` → FAIL.
- [ ] **Step 3:** Implementar com componentes shadcn já no projeto (`Button`, `Dialog`, `NativeSelect`), textos do
      Paper. A célula editável é um `button` com `aria-label` "{rank} · {ação}: {nível}" e o próximo nível no título.
- [ ] **Step 4:** Cobertura 100% nos arquivos tocados; `npm run lint -w @capricorn/web`; `npm run check-types`.
- [ ] **Step 5:** Commit `feat(web): editar a matriz e dar exceção na tela de permissões`.

### Task 6: web — link da recusa no chat

**Files:**

- Modify: `apps/web/src/app/[locale]/(protected)/projects/[projectId]/agents/[agentId]/_components/agent-reply-block.tsx` (+ spec do chat que cobre o bloco), `apps/web/messages/*.json`

**Interfaces:**

- Consumes: `PERMISSION_DENIED_MESSAGE` de `@capricorn/agents`; `useCompanyPermissions(company)?.revokeException` como "é Dono/Admin"; rota `/settings/companies/{companyId}/permissions?projectId={projectId}` (Task 5).

- [ ] **Step 1: Testes que falham:** linha `denied` com `reason === PERMISSION_DENIED_MESSAGE` mostra o link (texto do
      Paper) para Dono/Admin com o `href` acima; Membro não vê; recusa com outro motivo não mostra.
- [ ] **Step 2–4:** implementar, cobertura 100% nos tocados, lint.
- [ ] **Step 5:** Commit `feat(web): link para as permissões na recusa do chat`.

### Task 7: verificação ao vivo (controlador)

- [ ] Banco de dev migrado; API, web e runner ligados (`npm run dev`).
- [ ] Contratar um agente novo (Recruta) num projeto de teste com a matriz padrão; pedir "crie o arquivo
      `hello.txt` com 'oi'". Ver "Recusado · … — Sem permissão neste projeto." e o link (Dono).
- [ ] Clicar no link → tela no projeto certo; Recruta × Editar → ✓.
- [ ] Pedir de novo → arquivo criado; conferir no disco e a auditoria `permission.matrix_changed`.
- [ ] Voltar Editar para "—", dar exceção Editar ao agente pela tela, pedir de novo → criado; Revogar → recusa.
- [ ] Relatar na nota da pasta compartilhada.
