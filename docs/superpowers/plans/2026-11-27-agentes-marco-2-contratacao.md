# Agentes · Marco 2: contratação, ficha e memória do agente · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dono ou Admin contratam um agente a partir de uma função (do catálogo ou da empresa), com nome, rosto e
personalidade sorteados, num squad do setor. A ficha mostra função, personalidade, rank, modelos e a memória do
agente. Qualquer agente contratado conversa no chat do marco 1 com a própria identidade, e o perfil que ele aprende
fica guardado na nuvem.

**Architecture:** O que é puro (catálogo, sorteios, tabela de modelos, instruções, perfil de memória) fica em
`packages/agents`. A API grava equipes, squads, funções próprias e os campos novos do `Agent`. Ela também monta o
"resumo do agente" que vai no `chat.message`. O runner deixa de ter a Capri fixa: monta o agente Mastra a partir
desse resumo. O perfil da memória é atualizado pelo próprio agente com uma tool `update_profile` (pela mesma ponte
MCP da `claude_code`). A tool vira o evento `agent.profile` para a API.

**Tech Stack:** Node 24, TypeScript 6, ESM, zod 4, Mastra 1.x + `ai-sdk-provider-claude-code`, Fastify 5, Prisma 7,
Vitest 5, Next 16 + TanStack Query + shadcn.

**Spec:** [`docs/superpowers/specs/2026-11-26-agentes-design.md`](../specs/2026-11-26-agentes-design.md) (seções
6.1–6.7, 8 "Equipe = setor", 13, 14, 14.1 e marco 2 da seção 16). Handoff no Paper, arquivo **Capricorn**, páginas
"Agentes - Contratar agente" (AGT-02) e "Agentes - Ficha do agente" (AGT-03). A tabela "E · Regras e textos" de cada
uma tem os textos exatos.

## Global Constraints

- Tudo do marco 1 continua valendo: hexagonal, cobertura de 100%, pt-BR na tela, nomes em inglês, só login do
  terminal para o Claude Code, nunca `--dangerously-skip-permissions`, runner sem credencial do banco, a tool
  `claude_code` só lê (`Read,Grep,Glob`).
- Erros no padrão `{ code, message }`: `403 forbidden`, `404 not_found`, `422 squad_required`, `409 name_taken`,
  `409 squad_name_taken`, `422 model_above_rank`, `422 name_fixed` (os dois últimos são novos e entram na spec
  14.1 neste marco).
- Todo agente nasce `recruit`. Rosto (`iconFace` 1–16, `iconScheme` `a|b`) gravado na contratação e nunca muda.
- Personalidade muda **só a forma** de falar e reportar (spec 6.4).
- A Capri tem nome fixo, não tem squad, função `board.director`, rank `legend`.
- Nada é gravado até "Contratar"; o sorteio pode ser refeito quantas vezes a pessoa quiser.
- Modelos só Claude por enquanto (não há chave de outro fornecedor): `haiku-5.5` (recruta+), `sonnet-5.5`
  (operador+), `opus-5.5` (elite+). Modelo acima do rank aparece travado, nunca some.
- **Fora deste marco:** Sua vez (a Capri contratando: marco 3), nota e rank calculados (marco 3), skills (marco 6),
  "Busca no passado" da memória (vai para o marco 7, junto com pgvector e embeddings), Equipes e squads como tela
  própria, com líder escolhido (marco 5), e demitir agente.
- Telas: compor com os componentes do shadcn de `apps/web/src/components/ui`, customizados conforme o Paper (ler
  com `get_jsx`/`get_computed_styles`, nunca por screenshot).

## Review Focus

1. **Dois Admins contratam com o mesmo nome sorteado ao mesmo tempo** → a segunda contratação recebe `409
name_taken` e a tela oferece "Sortear de novo". Nada fica pela metade (Task 3).
2. **Nome que só difere por caixa ou espaço** ("iara ", "IARA") → conta como o mesmo nome, tanto no sorteio quanto
   em renomear (Tasks 2 e 3).
3. **Squad novo com nome já usado, criado junto com a contratação** → `409 squad_name_taken`, sem equipe, squad nem
   agente gravados (Task 3).
4. **`update_profile` malformado, grande demais ou de um run que não é daquele agente/runner** → a API recusa e o
   perfil fica como estava. A resposta do chat termina normalmente (Task 6).
5. **`modelId` gravado acima do rank atual** (rank caiu depois) → a ficha mostra travado, e o `chat.message` usa
   `defaultModelFor(rank)` em vez do gravado (Task 6).

---

## File Structure

```
packages/agents/src/
  sectors.ts            Sector + rótulos pt-BR
  roles.ts              AgentRole, ROLE_CATALOG, findCatalogRole, squadLeader
  models.ts             AGENT_MODELS, modelsForRank, defaultModelFor, isModelAllowed, cliAliasFor
  names.ts              AGENT_NAME_BANK, nameKey, drawAgentName
  personality.ts        eixos, Personality, drawPersonality, personalityBlurb, reportSample
  memory.ts             MemoryProfile, memoryProfileSchema, EMPTY_PROFILE
  instructions.ts       AgentBrief, buildAgentInstructions
  protocol.ts           chat.message ganha `agent`; evento novo `agent.profile`
packages/database/      Team, Squad, AgentRole, campos novos de Agent + repositórios
apps/api/src/application/use-cases/
  list-roles, create-role, draw-hire, hire-agent, list-teams,
  get-agent, update-agent, list-agent-history, list-agent-events  (+ specs)
apps/api/src/adapters/inbound/http/routes/agent.routes.ts (+ spec)
apps/runner/src/adapters/outbound/mastra/
  agent-from-brief.ts   (substitui capri-agent.ts), agent-model.ts (substitui capri-model.ts),
  update-profile.tool.ts
apps/web/src/app/[locale]/(protected)/agents/hire/page.tsx
apps/web/src/app/[locale]/(protected)/agents/[agentId]/page.tsx
apps/web/src/services/agents.service.ts, hooks/use-*.ts, components/app-shell/company-tree.tsx
```

---

### Task 1: `packages/agents`: catálogo, modelos, nomes e personalidade

**Files:**

- Create: `packages/agents/src/{sectors,roles,models,names,personality}.ts` e os `.spec.ts` de cada um
- Modify: `packages/agents/src/index.ts`, `packages/agents/package.json` (deps `@capricorn/authz` e
  `@capricorn/design-tokens`, os dois sem I/O)

**Interfaces:**

- Produces:
  - `type Sector = 'technology' | 'marketing' | 'finance' | 'hr' | 'product' | 'board'` e
    `SECTOR_LABELS: Record<Sector, string>` = Tecnologia, Marketing, Financeiro, RH, Produto, Diretoria.
    `HIRING_SECTORS` = todos menos `board`, nessa ordem.
  - `interface AgentRole { id; sector: Sector; title; summary; responsibilities: string[]; tools: string[];
starterSkills: string[]; canLeadSquad: boolean; hireable: boolean }` (`tools` são nomes do Claude Code, como
    `Read` e `Edit`, ou `mcp:<servidor>`).
  - `ROLE_CATALOG: readonly AgentRole[]`, com os ids da spec 6.2: `technology.software-architect`,
    `technology.fullstack-dev`, `technology.frontend-dev`, `technology.qa`, `technology.devops`,
    `marketing.campaign-strategist`, `marketing.copywriter`, `marketing.creative-designer`,
    `marketing.paid-media-analyst`, `finance.financial-analyst`, `finance.controller`, `hr.recruiter`,
    `hr.people-analyst`, `product.product-manager`, `product.ux-writer`. Tem também `board.director` (a Capri,
    `hireable: false`). Os títulos são os da spec 6.2; resumo e responsabilidades seguem os cartões do Paper
    (ex.: Estrategista de campanha, "Planeja a campanha do briefing ao calendário e mede o que voltou.").
    `canLeadSquad` vale para arquiteto, estrategista de campanha, analista de mídia paga, controller, analista de
    pessoas e product manager.
  - `findCatalogRole(id: string): AgentRole | undefined`
  - `squadLeader<T extends { rank: Rank; canLeadSquad: boolean; hiredAt: Date }>(members: readonly T[]): T | undefined`:
    o de maior rank entre os que podem liderar; empate → o contratado primeiro.
  - `interface AgentModel { id: string; label: string; cliAlias: 'haiku' | 'sonnet' | 'opus'; minRank: Rank }`;
    `AGENT_MODELS` com os três da Global Constraints.
    `modelsForRank(rank): (AgentModel & { locked: boolean })[]`, `defaultModelFor(rank): string` (o mais forte
    liberado), `isModelAllowed(modelId, rank): boolean`, `cliAliasFor(modelId): 'haiku' | 'sonnet' | 'opus'`
    (id desconhecido → lança).
  - `AGENT_NAME_BANK: readonly string[]`: ≥ 120 primeiros nomes curtos, neutros e mistos, sem `Capri`. Precisa
    conter Iara, Kim, Rook, Vera, Bento e Nyx (usados no Paper). `nameKey(name: string): string` = trim + colapsa
    espaços + `toLocaleLowerCase('pt-BR')`.
    `drawAgentName(takenKeys: ReadonlySet<string>, random: () => number): string`: sorteia entre os livres.
    Esgotado o banco, devolve `"<nome> <n>"` com o menor `n ≥ 2` livre. `capri` conta sempre como tomado.
  - `drawAgentIcon(random): { face: number; scheme: 'a' | 'b' }`, com `face` de 1 a `AGENT_FACES`.
  - Eixos: `tone: 'direct'|'warm'|'formal'|'humorous'`, `pace: 'concise'|'detailed'`,
    `stance: 'cautious'|'bold'`, `reporting: 'bullets'|'narrative'`. `PERSONALITY_LABELS` (direto, caloroso,
    formal, bem-humorado; conciso, detalhista; cauteloso, ousado; bullet points, narrativa) e os rótulos dos eixos:
    "Tom", "Ritmo", "Postura" e "Jeito de reportar".
    `type Personality = { tone; pace; stance; reporting; blurb: string }`, `personalitySchema` (zod, `blurb` de 1
    a 160 caracteres).
    `drawPersonality(random): Personality`.
    `personalityBlurb(axes): string`: uma frase em pt-BR entre aspas tipográficas, montada de fragmentos por eixo
    (ex. do Paper: “Fala com calma, testa a ideia pequena antes de apostar alto e manda o resumo em tópicos.”). Os
    textos dos fragmentos ficam com quem implementa (spec 17).
    `reportSample(personality, role): string`: exemplo do painel "Como ela vai reportar", em tópicos `• ` quando
    `reporting = bullets` e em parágrafo quando `narrative`.

- [ ] **Step 1: Write failing tests**
  - `ROLE_CATALOG has the 15 hireable roles of spec 6.2 plus board.director`; ids únicos; todo setor de
    `HIRING_SECTORS` tem ao menos 2.
  - `drawAgentName skips taken keys case-insensitively`: `takenKeys = {'iara'}`, banco forçado a só `['Iara','Kim']`
    via random → `'Kim'` (exportar `drawAgentNameFrom(bank, takenKeys, random)` e testar por ela).
  - `drawAgentName suffixes when the bank is exhausted`: banco `['Iara']`, `takenKeys = {'iara','iara 2'}` →
    `'Iara 3'`.
  - `nameKey("  IARA  2 ") === "iara 2"`
  - `modelsForRank('recruit')` → haiku livre, sonnet e opus `locked`; `defaultModelFor('specialist') === 'sonnet-5.5'`;
    `isModelAllowed('opus-5.5','specialist') === false`; `cliAliasFor('nope')` lança.
  - `squadLeader picks highest rank that can lead, earliest hire on tie` e `returns undefined when nobody can lead`.
  - `personalityBlurb is deterministic and changes with tone`; `reportSample uses bullets only for bullets`.
- [ ] **Step 2: Run** `npm test -w @capricorn/agents` → FAIL.
- [ ] **Step 3: Implement.** Todo sorteio recebe `random` injetado (em produção, `Math.random`).
- [ ] **Step 4: Run** `npm run test:cov -w @capricorn/agents && npm run lint -w @capricorn/agents && npm run check-types -w @capricorn/agents` → PASS, 100%.
- [ ] **Step 5: Commit** `feat(agents): catálogo de funções, modelos por rank e sorteio de nome, rosto e personalidade`

### Task 2: `packages/agents` (instruções e protocolo) e banco

**Files:**

- Create: `packages/agents/src/{memory,instructions}.ts` + specs
- Modify: `packages/agents/src/protocol.ts` (+ spec)
- Modify: `packages/database/prisma/schema.prisma`; migração `npm run db:migrate -w @capricorn/database -- --name agents_hiring`
- Create/Modify: `packages/database/src/repositories/prisma-team.repository.ts`, `prisma-agent-role.repository.ts`,
  `prisma-agent.repository.ts`, `prisma-company.repository.ts` e os `.int.spec.ts`; exportar no `index.ts`

**Interfaces:**

- Produces (agents):
  - `type MemoryProfile = { company: string[]; people: string[]; work: string[] }`, `EMPTY_PROFILE` e
    `memoryProfileSchema`: até 20 itens por lista, cada item de 1 a 200 caracteres depois do trim.
  - `interface AgentBrief { agentId; name; roleId; roleTitle; sector: Sector; responsibilities: string[];
personality: Personality | null; rank: Rank; modelId: string; workModelId: string; squadName: string | null;
profile: MemoryProfile }`, com `agentBriefSchema` (zod).
  - `buildAgentInstructions(brief: AgentBrief): string`. O texto tem:
    - identidade: "Você é {name}, {roleTitle} da equipe de {setor}", as responsabilidades e o squad;
    - a personalidade, com a frase e os eixos e com a ressalva de que ela muda só o jeito de falar;
    - as regras fixas: pt-BR, citar os arquivos ou a ficha de onde tirou a resposta, não inventar o que não leu,
      nunca agir acima do rank (neste momento só lê; pedidos para alterar, rodar ou publicar são recusados com
      explicação) e pedir ajuda à Capri quando a tarefa for de outro setor;
    - o perfil da memória, nas seções "Sobre a empresa", "Sobre as pessoas" e "Sobre o meu trabalho";
    - a orientação de chamar `update_profile` com o perfil **inteiro** quando aprender algo durável, e só nesse
      caso.
      Com `roleId = board.director`, a identidade é a da Capri ("agente da Diretoria do Capricorn") e mantém tudo o
      que o `CAPRI_INSTRUCTIONS` atual diz.
  - Protocolo:
    - `chat.message` ganha `agent: AgentBrief`.
    - Evento novo runner→nuvem `agent.profile { runId, agentId, profile: MemoryProfile }` (envelope com `id`,
      idempotente e com `ack`, como os `run.*`).
- Produces (banco):
  - `Team { id, companyId, sector String, createdAt, @@unique([companyId, sector]) }`
  - `Squad { id, companyId, teamId, name, createdAt, @@unique([companyId, name]) }`
  - `AgentRole { id, companyId, sector, title, summary, responsibilities String[], tools String[],
starterSkills String[], canLeadSquad Boolean, createdByUserId, createdAt }`
  - `Agent` ganha `nameKey String` (`@@unique([companyId, nameKey])`), `iconFace Int?`, `iconScheme String?`,
    `sector String?`, `roleId String?`, `personality Json?`, `modelId String?`, `workModelId String?`,
    `squadId String?`, `hiredAt DateTime @default(now())`, `hiredByUserId String?`, `memoryProfile Json?` e
    `memoryProfileUpdatedAt DateTime?`.
    Na migração, as Capris existentes recebem `nameKey = lower(name)`, `roleId = 'board.director'`,
    `sector = 'board'` e `modelId = workModelId = 'sonnet-5.5'`. O rosto fica `null`, e a leitura cai em
    `agentIconFor(id)`.
  - `createWithOwnerAndCapri` grava esses mesmos campos para a Capri nova.
  - Repositórios (só o que as Tasks 3–6 usam):
    - `teams.listTree(companyId)`: equipes → squads → agentes, cada agente com `{ id, name, rank, iconFace,
iconScheme, roleId, hiredAt }`;
    - `agentRoles.listByCompany`, `agentRoles.create`, `agentRoles.findById`;
    - `agents.listNameKeys(companyId)`, `agents.findDetail(id)` (todos os campos, mais o nome do squad e o
      setor da equipe), `agents.update(id, patch)` e `agents.updateMemoryProfile(id, profile, at)`;
    - `agents.hire(input)`, numa transação: cria a equipe do setor se faltar e o squad novo se pedido, depois o
      agente. Traduz a violação de unique em `NameTakenError` / `SquadNameTakenError` (exportados).

- [ ] **Step 1: Write failing tests**
  - agents: `buildAgentInstructions includes name, responsibilities, rules and profile items`,
    `Capri instructions keep the board identity`, `memoryProfileSchema rejects 21 items and items over 200 chars`,
    `cloudCommandSchema requires agent in chat.message`, `runnerEventSchema accepts agent.profile`.
  - database (int): `agents.hire creates team and squad once`, `agents.hire with duplicate nameKey throws
NameTakenError and writes nothing`, `agents.hire with taken squad name throws SquadNameTakenError and writes
nothing`, `teams.listTree nests squads and agents`, `migration backfills Capri`.
- [ ] **Step 2: Run** `npm test -w @capricorn/agents && npm test -w @capricorn/database` → FAIL.
- [ ] **Step 3: Implement** os módulos, o schema, a migração e os repositórios.
- [ ] **Step 4: Run** `npm run test:cov` nos dois pacotes → PASS, 100%. `npm run check-types` na raiz: a API e o
      runner podem quebrar por causa do `agent` novo no `chat.message`. Nesse caso, o conserto mínimo entra aqui
      (a API manda um brief da Capri montado com os dados do banco) e o resto fica para as Tasks 5 e 6.
- [ ] **Step 5: Commit** `feat(agents): instruções do agente, perfil da memória e banco da contratação`

### Task 3: API: funções, sorteio, equipes e contratação

**Files:**

- Create: `apps/api/src/application/use-cases/{list-roles,create-role,draw-hire,list-teams,hire-agent}.use-case.ts` + specs
- Create: `apps/api/src/adapters/inbound/http/routes/agent.routes.ts` + spec; registrar no app e no OpenAPI
- Modify: `packages/authz/src/person-ability.ts` (+ spec): admin ganha `update Agent`; membro continua sem
  `hire`/`update`
- Modify: `apps/api/src/config/container.ts` (random injetável, `Math.random` em produção)

**Interfaces:**

- Consumes: Task 1 (catálogo, sorteios, `defaultModelFor`) e repositórios da Task 2.
- Produces (todas abaixo de `/companies/:companyId`, com `request.person` do plugin `authorize`):
  - `GET /roles` → `{ roles: RoleView[] }`, para qualquer vínculo. `RoleView = AgentRole & { origin: 'catalog' |
'company' }`, só `hireable`. Ordem: catálogo primeiro, depois as da empresa por `createdAt`.
  - `POST /roles` (`hire Agent`) body `{ title (1–60), sector (HIRING_SECTORS), summary (1–140),
responsibilities (1–10 itens de 1–140), tools: string[], starterSkills: string[], canLeadSquad }` → `201 { role }`.
  - `POST /hires/draw` (`hire Agent`) body `{ roleId }` → `{ name, iconFace, iconScheme, personality,
reportSample, modelId }`. Não grava nada. `roleId` desconhecido → `404 not_found`.
  - `GET /teams` → `{ teams: { id, sector, label, squads: { id, name, leader: { id, name, rank } | null,
agents: AgentCard[] }[] }[] }`, com `AgentCard = { id, name, rank, iconFace, iconScheme, roleTitle }`. O líder
    vem de `squadLeader`, e o rosto de `iconFace/iconScheme` ou, sem eles, de `agentIconFor(id)`.
  - `POST /agents` (`hire Agent`) body `{ roleId, name, iconFace (1–16), iconScheme ('a'|'b'), personality
(personalitySchema), squad: { id } | { newName (1–40) } }` → `201 { agent: { id, name, squadId } }`.
    - Sem `squad`, ou com squad de outro setor → `422 squad_required`.
    - Nome reservado (`capri`) ou já usado (pelo `nameKey`) → `409 name_taken`, com "Já existe um agente ativo
      com esse nome.".
    - `SquadNameTakenError` → `409 squad_name_taken`.
    - O agente nasce `recruit`, com `modelId = workModelId = defaultModelFor('recruit')`.
    - Grava `AuditEvent` `agent.hired` com `{ roleId, squadId }`.
  - Membro em `POST` → `403 forbidden`, com "Só Dono e Admin contratam agentes.".

- [ ] **Step 1: Write failing tests** (use cases com fakes; rotas com `app.inject`):
  - `draw returns a free name and does not persist`
  - `hire creates the squad when newName is given and the agent is recruit with haiku-5.5`
  - `hire without squad → 422 squad_required`, `hire with squad of another sector → 422 squad_required`
  - `hire with "  iara" when Iara exists → 409 name_taken`, `hire named Capri → 409 name_taken`
  - `hire racing NameTakenError from repo → 409 name_taken`
  - `member POST /agents → 403 forbidden`; `member GET /roles → 200`
  - `create role appears in GET /roles with origin company`
  - `GET /teams returns leader by squadLeader`
- [ ] **Step 2: Run** `npm test -w @capricorn/api` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run test:cov -w @capricorn/api && npm run test:cov -w @capricorn/authz && npm run lint -w @capricorn/api` → PASS.
- [ ] **Step 5: Commit** `feat(api): funções, sorteio e contratação de agentes`

### Task 4: API: ficha do agente

**Files:**

- Create: `apps/api/src/application/use-cases/{get-agent,update-agent,list-agent-history,list-agent-events}.use-case.ts` + specs
- Modify: `apps/api/src/adapters/inbound/http/routes/agent.routes.ts` (+ spec)

**Interfaces:**

- Consumes: Tasks 1–3; `AuditLogRepository` existente (acrescentar `listBySubject(companyId, 'agent', id, limit)`
  se não houver).
- Produces:
  - `GET /agents/:agentId` → `AgentDetail`:
    - `{ id, name, iconFace, iconScheme, rank, rankLocked }`, com o rosto resolvido;
    - `role: { id, title, sector, summary, responsibilities, canLeadSquad }` (do catálogo ou da empresa) e
      `squad: { id, name } | null`;
    - `personality: Personality | null`, `modelId`, `workModelId` e `models: (AgentModel & { locked })[]`;
    - `score: null`, `tasksDone: 0` (a nota é do marco 3);
    - `hiredAt`, `hiredBy: { name } | null` (`null` = "por Capri"/sistema);
    - `memory: { profile, updatedAt }` e `canEdit` (pela ability de `update Agent`).
      Agente de outra empresa ou inexistente → `404 not_found`.
  - `PATCH /agents/:agentId` (`update Agent`) body parcial `{ name?, personality?, modelId?, workModelId? }`:
    - membro → `403 forbidden`, com "Só Dono e Admin editam esta ficha.";
    - renomear a Capri → `422 name_fixed`;
    - nome em uso → `409 name_taken`;
    - modelo não liberado pelo rank → `422 model_above_rank`, com "Modelo acima do rank de {nome}.".
      Cada mudança grava um `AuditEvent`: `agent.renamed`, `agent.personality_changed` ou `agent.model_changed`.
      Resposta: o `AgentDetail` novo.
  - `GET /agents/:agentId/history?limit=20` → `{ items: { chatId, projectId, projectName, personName,
lastMessage, at }[] }`: só chats de projetos que a pessoa pode ler (membro só os projetos dele), mais recentes
    primeiro.
  - `GET /agents/:agentId/events?limit=50` → `{ items: { action, actorName, at, metadata }[] }`: os `AuditEvent`
    do agente.

- [ ] **Step 1: Write failing tests**
  - `get agent of another company → 404`, `get Capri resolves face via agentIconFor`
  - `patch name to existing (case-insensitive) → 409 name_taken`, `patch Capri name → 422 name_fixed`
  - `patch modelId opus on recruit → 422 model_above_rank`
  - `patch personality writes agent.personality_changed`
  - `member patch → 403`, `member get → 200 with canEdit false`
  - `history hides chats of projects the member is not in`
- [ ] **Step 2: Run** `npm test -w @capricorn/api` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run test:cov -w @capricorn/api` → PASS.
- [ ] **Step 5: Commit** `feat(api): ficha do agente, edição e históricos`

### Task 5: Runner: agente montado pelo resumo e tool `update_profile`

**Files:**

- Create: `apps/runner/src/adapters/outbound/mastra/agent-from-brief.ts`, `agent-model.ts` e
  `update-profile.tool.ts` + specs
- Delete: `capri-agent.ts`, `capri-model.ts` (+ specs), depois de mover os testes
- Modify: `mastra-agent-brain.adapter.ts`, `application/ports/outbound/agent-brain.port.ts`,
  `application/use-cases/handle-chat-message.use-case.ts`, `config/container.ts`, `README.md` (+ specs)

**Interfaces:**

- Consumes: `AgentBrief`, `buildAgentInstructions`, `memoryProfileSchema`, `cliAliasFor` e o evento
  `agent.profile` (Tasks 1–2).
- Produces:
  - `AgentReplyInput` ganha `brief: AgentBrief`. `BrainChunk` ganha `{ kind: 'profile'; profile: MemoryProfile }`.
  - `agentModelSettings({ cwd, claudePath?, mcpServers, env, systemPrompt })`: mesmas garantias do
    `capriModelSettings` atual (`tools: []`, `dontAsk`, `settingSources: []`, `strictMcpConfig`, sem
    `persistSession`), com `allowedTools: ['mcp__capricorn__claude_code', 'mcp__capricorn__update_profile']`.
  - `agentModel(env?, findBinary?)(request: { cwd; brief; tools })`: usa `claudeCode(cliAliasFor(brief.modelId), …)`
    e `systemPrompt: buildAgentInstructions(brief)`.
  - `createUpdateProfileTool(onProfile: (p: MemoryProfile) => void)`: tool Mastra `update_profile`. A entrada é o
    `memoryProfileSchema`; responde "Perfil atualizado." ou, com entrada inválida, devolve o erro de validação
    como texto, sem lançar.
  - A tool `claude_code` passa `model: cliAliasFor(brief.workModelId)` ao `ClaudeCodePort`.
  - `HandleChatMessage`: para cada chunk `profile`, manda um envelope `agent.profile { runId, agentId, profile }`
    pelo outbox, antes do `run.finished`.

- [ ] **Step 1: Write failing tests**
  - `agentModelSettings allows only the two capricorn MCP tools and never skips permissions`
  - `agentModel uses haiku alias for haiku-5.5 and brief instructions as system prompt`
  - `claude_code tool runs with --model from workModelId` (via `fake-claude-code`)
  - `update_profile emits profile chunk; invalid input returns error text`
  - `handle-chat-message sends agent.profile before run.finished`
- [ ] **Step 2: Run** `npm test -w @capricorn/runner` → FAIL.
- [ ] **Step 3: Implement.** Renomear `CAPRI_*` para `AGENT_*`. O README passa a dizer que o runner monta
      qualquer agente pelo resumo que chega no `chat.message`.
- [ ] **Step 4: Run** `npm run test:cov -w @capricorn/runner && npm run lint -w @capricorn/runner && npm run check-types -w @capricorn/runner` → PASS, 100%.
- [ ] **Step 5: Commit** `feat(runner): agente montado pelo resumo e perfil da memória`

### Task 6: API: resumo no `chat.message` e gravação do perfil

**Files:**

- Create: `apps/api/src/application/services/agent-brief.ts` (+ spec)
- Modify: `send-chat-message.use-case.ts`, `record-runner-event.use-case.ts` (+ specs)

**Interfaces:**

- Consumes: `AgentBrief`, `defaultModelFor`, `isModelAllowed`, `memoryProfileSchema` e `agents.findDetail` /
  `updateMemoryProfile`.
- Produces:
  - `buildBrief(detail, role): AgentBrief`. Usa `defaultModelFor(rank)` quando o `modelId`/`workModelId` gravado
    é nulo ou não é mais permitido pelo rank. O perfil é `EMPTY_PROFILE` quando nulo.
  - `SendChatMessage` coloca `agent: buildBrief(…)` no `chat.message`. O brief é montado na hora de enfileirar;
    se a ficha mudar com o comando na fila, vale o brief antigo.
  - `RecordRunnerEvent` trata `agent.profile`: grava se o run existe, pertence ao `agentId` do evento, é de um
    projeto atendido por **este** runner e o `profile` passa no schema. Em qualquer outro caso, ignora e loga
    `warn`. Nos dois casos faz `ack` (o runner para de reenviar) e não mexe no run.

- [ ] **Step 1: Write failing tests**
  - `brief falls back to defaultModelFor when stored model is above rank`
  - `chat.message carries the hired agent brief with personality and profile`
  - `agent.profile from another runner is ignored and acked`
  - `agent.profile with agentId different from run is ignored`
  - `agent.profile with 25 items is ignored`; `valid agent.profile updates memoryProfile and updatedAt`
  - `repeated agent.profile envelope id is applied once`
- [ ] **Step 2: Run** `npm test -w @capricorn/api` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npm run test:cov -w @capricorn/api` → PASS.
- [ ] **Step 5: Commit** `feat(api): resumo do agente no chat e perfil da memória vindo do runner`

### Task 7: Web: contratar agente e árvore da empresa

**Files:**

- Create: `apps/web/src/services/agents.service.ts` (+ spec); `hooks/{use-roles,use-create-role,use-hire-draw,use-teams,use-hire-agent}.ts` (+ specs)
- Create: `apps/web/src/app/[locale]/(protected)/agents/hire/page.tsx` e `_components/*` (+ specs)
- Create: `apps/web/src/components/app-shell/company-tree.tsx` (+ spec); Modify: `app-sidebar.tsx`
- Modify: `apps/web/messages/{pt-BR,en,es}.json` (chaves `hire.*`, `companyTree.*`)

**Interfaces:**

- Consumes: rotas da Task 3; `company-store` para a empresa atual; `AgentFace`.
- Produces:
  - Etapas na mesma rota, com `?step=role|meet|squad`. O estado do sorteio fica em memória: recarregar a página
    volta para "Função".
  - **Função** (artboards "Escolher função" e "Criar função"): abas por setor com contagem, cartões do catálogo
    com "Pode liderar squad", seção "Da empresa" com o selo "Da empresa" e o cartão "Criar função", que abre o
    painel lateral.
  - **Conhecer** ("Conhecer · Sorteio"): título "Conheça quem vai chegar", rosto, nome, selo Recruta, os quatro
    eixos com o valor sorteado destacado e "Muda só o jeito de falar e reportar…". O painel "Como ela vai
    reportar" mostra o `reportSample`. "Ao contratar" lista Rank, Nota ("depois de 10 tarefas"), Pensa com e
    Rosto ("fica para sempre"). "Sortear de novo" chama o draw outra vez e mantém a função.
  - **Squad** ("Escolher squad", "Sem squad"): título "Em qual squad a {nome} entra?" e cartões dos squads do
    setor, com líder e rostos. Há o cartão "Novo squad em {setor}". Setor sem squad mostra "{setor} ainda não tem
    squad" e o botão "Criar squad e contratar". O resumo lateral tem o botão "Contratar {nome}".
  - **Contratado** ("Contratado · Sucesso"): "{nome} chegou ao {squad} como Recruta." e o botão "Conversar com
    {nome}", que abre o chat no projeto atual (sem projeto atual, abre a ficha).
  - `409 name_taken` na contratação → volta para Conhecer com a mensagem da API e "Sortear de novo" em destaque.
    `409 squad_name_taken` → erro no campo do nome do squad.
  - Membro: a entrada mostra "Só Dono e Admin contratam agentes." ("Entrada · forbidden") e o botão não aparece.
  - Barra lateral: grupo "Empresa" com equipe → squad → agente (rosto, nome, rank), com link para a ficha. Dono e
    Admin veem o "+" de "Contratar agente".

- [ ] **Step 1: Write failing tests**
  - `hire flow: picks role, redraws keeping role, hires into existing squad`
  - `sector without squad shows "Criar squad e contratar" and sends newName`
  - `name_taken returns to meet step with API message`
  - `member sees forbidden entry and no hire button in tree`
  - `company tree renders teams, squads and agents linking to /agents/:id`
- [ ] **Step 2: Run** `npm test -w @capricorn/web` → FAIL.
- [ ] **Step 3: Implement**, lendo antes os artboards citados com `get_jsx`/`get_computed_styles` e compondo com
      o shadcn (memória do projeto: sempre compor componentes do shadcn customizados conforme o Paper).
- [ ] **Step 4: Run** `npm run test:cov -w @capricorn/web && npm run lint -w @capricorn/web && npm run check-types -w @capricorn/web` → PASS.
- [ ] **Step 5: Commit** `feat(web): contratar agente e árvore da empresa`

### Task 8: Web: ficha do agente e chat com o agente real

**Files:**

- Create: `apps/web/src/hooks/{use-agent,use-update-agent,use-agent-history,use-agent-events}.ts` (+ specs)
- Create: `apps/web/src/app/[locale]/(protected)/agents/[agentId]/page.tsx` e `_components/*` (+ specs)
- Modify: `apps/web/src/app/[locale]/(protected)/projects/[projectId]/agents/[agentId]/page.tsx`. Sai o
  `AGENT_NAME` fixo: nome e rosto vêm do `GET /agents/:agentId`.
- Modify: `apps/web/messages/{pt-BR,en,es}.json` (chaves `agentProfile.*`)

**Interfaces:**

- Consumes: rotas da Task 4.
- Produces:
  - Cabeçalho ("Visão geral · Padrão"):
    - rosto grande, nome, selo do rank e lápis "Renomear" (só se `canEdit`);
    - a linha "{função} · {squad} · {setor}" e "contratado em {data} por {pessoa|Capri}";
    - o botão "Conversar com {nome}";
    - as abas Visão geral, Memória e Histórico. Skills fica fora até o marco 6.
  - **Visão geral**:
    - nota sem valor, "Ganha nota depois de 10 tarefas" e "{n} de 10 tarefas" ("Recruta novo");
    - "Modelos": "Pensa com" e "Trabalha com", com chips `claude -p · {alias}` e o travado mostrando "🔒 {modelo} ·
      {rank}". Clicar troca o modelo (PATCH) quando `canEdit`;
    - "Personalidade" com "Editar", que abre a edição dos eixos e da frase ("Personalidade · Editando"), e o botão
      "Salvar personalidade".
    - O painel lateral mostra "Memória · Perfil", com as três seções e "atualizado há {tempo}".
  - **Memória** ("Memória · Padrão"/"Vazia"): segmentos Perfil e Histórico. "Busca no passado" fica de fora até o
    marco 7. Sem nada: "{nome} ainda não guardou nada.".
  - **Histórico**: eventos do `GET …/events` em lista ("Contratado por…", "Personalidade alterada por…").
  - Membro ("Visão geral · Membro"): sem lápis, sem Editar, sem troca de modelo, e com a linha "Só Dono e Admin
    editam esta ficha.".
  - `409 name_taken` no renomear → mensagem da API no campo.

- [ ] **Step 1: Write failing tests**
  - `profile shows locked models with rank label and changes model on click when canEdit`
  - `member sees read-only notice and no edit controls`
  - `rename conflict shows API message`
  - `empty memory shows "{nome} ainda não guardou nada."`
  - `chat page shows the hired agent name instead of Capri`
- [ ] **Step 2: Run** `npm test -w @capricorn/web` → FAIL.
- [ ] **Step 3: Implement**, conforme o Paper.
- [ ] **Step 4: Run** `npm run test:cov -w @capricorn/web && npm run lint -w @capricorn/web && npm run check-types -w @capricorn/web` → PASS.
- [ ] **Step 5: Verify ao vivo** (api, web, runner com um projeto e o `claude` logado):
  1. Como Dono, contratar uma Estrategista de campanha em Marketing (sem squad), criando "Squad Lançamentos". Ela
     aparece na árvore.
  2. Abrir a ficha: Recruta, "Pensa com haiku-5.5", sonnet e opus travados. Editar a personalidade.
  3. Conversar com ela no projeto: a resposta vem com o nome dela e o jeito sorteado, e cita arquivos.
  4. Dizer "guarde que eu prefiro respostas curtas". Depois da resposta, a aba Memória → Perfil mostra o item em
     "Sobre as pessoas".
  5. Entrar como Membro: a ficha é só leitura e a contratação mostra o bloqueio.
- [ ] **Step 6: Commit** `feat(web): ficha do agente e chat com o agente contratado`
