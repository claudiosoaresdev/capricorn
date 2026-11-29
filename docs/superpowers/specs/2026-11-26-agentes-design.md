# Agentes, squads, feed, skills e RAG · Design

> 26/11/2026 · status: **aprovado em 26/11/2026** · fase: documentação (implementação vem depois).
> Decidido com Claudio Soares em sessão de brainstorming. Regras de produto de origem: [`docs/produto.md`](../../produto.md).
> Depende de: [autenticação e autorização](2026-11-25-autenticacao-autorizacao-design.md) (empresa, papéis, rank,
> `@capricorn/authz`, Histórico). Pesquisa de base: [`docs/agente-pessoal-mastra-claude-code.md`](../../agente-pessoal-mastra-claude-code.md).
> Marcações **[decisão do Claude]** são escolhas que não foram discutidas: revise ao ler.

## 1. Intenção

O Capricorn é uma empresa de agentes de IA: **Empresa → Equipes → Squads → Agentes**. Hoje existem só a
autenticação, as regras de permissão por rank e um esqueleto em `apps/api` (um `ClaudeCodeExecutor` que roda
`claude -p` com saída JSON de uma vez e um `EchoAgentBrain` provisório no lugar do Mastra).

Este documento define como os agentes **nascem, pensam, trabalham, conversam, aprendem e consultam o projeto**:

- Cada agente é um agente **Mastra** com **memória**, **personalidade**, **função** (o que sabe fazer no seu
  setor) e **rank**, com **nome sorteado na hora** e **avatar** do conjunto já desenhado no Paper.
- O trabalho de verdade é feito por uma **tool que roda o Claude Code CLI em modo não interativo e em stream**
  (`claude -p --output-format stream-json`), para a resposta chegar aos poucos.
- Os agentes ficam em **equipes por setor** (marketing, financeiro, RH, tecnologia…) e **squads**, e são
  orquestrados pela **Capri** (Diretoria, rank Lenda).
- Cada agente tem **chat direto** com a pessoa; há um **feed por projeto** onde os agentes conversam entre si e
  reportam ao líder do squad e à Capri.
- Os agentes **criam as próprias skills**, ajustam com o feedback e **compartilham** com outros agentes.
- Cada projeto tem **RAG com pgvector**.

**Por quê:** os squads precisam entregar trabalho **completo do seu setor**, não só responder. Um squad de
tecnologia que recebe "crie um projeto X" entrega o projeto num repositório; um squad de marketing conduz campanhas
e produz criativos — tanto entregando tudo pronto para publicar quanto operando as plataformas de anúncio.

## 2. Objetivos, não objetivos e antiobjetivos

**Objetivos**

- Runner local (no computador) com Mastra + tool `claude_code` em stream, conectado à nuvem.
- Contratação com **catálogo de funções por setor**: a função já descreve o que o agente faz, as ferramentas e as
  skills iniciais.
- Nome sorteado, rosto sorteado (`@capricorn/design-tokens`), personalidade sorteada, tudo fixo depois.
- Memória por agente (perfil, histórico, busca semântica no próprio passado).
- Equipes (setor) e squads, com líder; Capri quebra pedidos em tarefas e distribui.
- Chat direto por agente com resposta em stream, no computador e no celular.
- Feed por projeto, agrupado por tarefa; a pessoa lê e entra na conversa mencionando um agente.
- Skills criadas pelos agentes, versionadas, ajustadas por feedback e compartilháveis.
- RAG por projeto com pgvector, isolado por projeto.
- Marketing: entrega pronta (A) e operação de plataformas de anúncio (B) com aprovação de gasto.
- Permissões dos agentes ligadas ao fluxo real (rank → ferramentas do Claude Code → Sua vez).

**Não objetivos (fora deste design)**

- Runner na nuvem (agentes 24/7 sem o computador). O protocolo é pensado para permitir isso depois (seção 5.2),
  mas nada é construído.
- Cálculo da nota e da subida de rank (continua sendo outro design; aqui o rank só é lido).
- Conectores além dos de anúncio da v1 (seção 11). Telefone, pagamentos e compras.
- Treinar ou afinar modelos.
- App do celular rodando agentes (o celular só comanda, como no produto.md).

**Antiobjetivos (falha mesmo se funcionar)**

- Agente fazendo algo acima do que o rank e o projeto permitem, por qualquer caminho (tool, skill, MCP).
- Gasto de dinheiro (verba de mídia) ou publicação sem **Sua vez** aprovada.
- Chave de fornecedor de modelo saindo do computador.
- Conversa entre agentes que a pessoa não consegue ver no feed.
- Skill compartilhada mudando o comportamento de outros agentes sem aprovação.
- Agente de um projeto lendo conhecimento (RAG) de outro projeto.
- Resposta que só aparece no fim: chat e feed precisam mostrar o trabalho enquanto acontece.

## 3. Restrições

- Tudo o que já vale no repo: Node ≥ 24, ESM, TypeScript 6, npm workspaces, Turborepo (ler `docs/` do turbo
  instalado antes de mexer em `turbo.json`, conforme `AGENTS.md`), arquitetura hexagonal com ESLint barrando
  imports, cobertura de 100% com `*.spec.ts` ao lado, Prisma + Postgres, `@capricorn/authz` (CASL) como fonte única
  das regras.
- **Mastra** para agentes, memória, tools e workflows (escolha do Claudio). Usar a versão atual e ler a doc dela.
- **Claude Code CLI** em modo não interativo e stream: `claude -p … --output-format stream-json` (com
  `--verbose`, se a versão instalada exigir para stream). Escolha do Claudio.
- **pgvector** no Postgres (escolha do Claudio). O `docker-compose.yml` troca `postgres:17` por
  `pgvector/pgvector:pg17` e a migração cria `CREATE EXTENSION vector`.
- Avatar: só os 32 ícones de `@capricorn/design-tokens/agent-icons` (16 rostos × 2 esquemas), que vieram do Paper.
- Produto.md: o projeto é uma pasta local com git; os agentes trabalham no computador; computador desligado =
  agentes parados; chaves de modelo nunca na nuvem; celular só comanda; textos em pt-BR, código em inglês.
- Telas no `apps/web` compondo componentes do shadcn customizados conforme o Paper (regra do projeto).

## 4. Abordagens consideradas

| #   | Abordagem                                                    | A favor                                                                                                                    | Contra                                                                        |
| --- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| 1   | **Runner local (Mastra + `claude -p`) + nuvem como central** | Fiel ao produto.md: pasta local, chaves locais, para quando o computador dorme. Celular vê histórico e aprova mesmo assim. | Duas peças conversando: protocolo runner↔nuvem com fila, stream e reconexão.  |
| 2   | Mastra na nuvem, só `claude -p` no computador                | Conversa com a Capri com o computador desligado.                                                                           | Chaves de modelo na nuvem (contradiz o produto). Cada passo atravessa a rede. |
| 3   | Tudo na nuvem com sandbox (clona o repo)                     | Agentes 24/7, bom para acompanhar campanhas de madrugada.                                                                  | Abandona pasta e chaves locais; custo de infraestrutura.                      |

**Escolhida: 1**, pelo Claudio. A 3 fica como evolução: um "runner na nuvem" falando o mesmo protocolo.

## 5. Arquitetura

```
 Celular (RN)        Computador (Electron + apps/web)            Nuvem
 ───────────         ─────────────────────────────────           ─────────────────────────────
 chat, feed,         UI (apps/web)                               apps/api (Fastify)
 Sua vez  ──────┐        │                                       ├─ agentes, squads, catálogo
                │    Runner (apps/runner)                        ├─ chats, feed, tarefas
                │    ├─ Mastra: agentes, Capri, workflows        ├─ memória (via adapters)
                │    ├─ tool claude_code (spawn, stream-json) ◄──┤─ skills e versões
                │    ├─ indexador RAG + embeddings locais        ├─ RAG: chunks + pgvector
                │    ├─ login do Claude Code (terminal)          ├─ Sua vez, Histórico, limites
                │    └─ pastas dos projetos                      └─ fan-out ao vivo (SSE/WebSocket)
                │              │  WebSocket de saída (runner → nuvem)       ▲
                └──────────────┴────────────────────────────────────────────┘
```

### 5.1 Peças novas

- **`apps/runner`** **[decisão do Claude]**: processo Node do computador, iniciado pelo Electron (e rodável
  sozinho em dev com `npm run dev -w @capricorn/runner`). Hexagonal como o `apps/api`. Contém o Mastra, a tool
  `claude_code`, o indexador do RAG e o cofre de chaves. Mover para cá o `ClaudeCodeExecutor` e o Dockerfile de
  sandbox hoje em `apps/api` (a API na nuvem não executa código).
- **`packages/agents`** **[decisão do Claude]**: código compartilhado sem I/O — catálogo de funções e setores,
  sorteio de nome/rosto/personalidade, montagem das instruções do agente, tipos dos eventos do protocolo e do feed,
  parser do `stream-json`. Importado pelo runner, pela API e pelos clientes.
- **`apps/api`** ganha os módulos de agentes, squads, chats, feed, tarefas, skills, conhecimento (RAG) e o gateway
  dos runners.

### 5.2 Protocolo runner ↔ nuvem

- O runner abre um **WebSocket de saída** para a API (funciona atrás de NAT), autenticado com a sessão
  `DESKTOP` da pessoa (spec de autenticação). Um runner serve os projetos cujas pastas estão naquele computador;
  a API sabe qual runner atende qual projeto (`ProjectRunner`).
- **Roteamento [decisão do Claude]:** na v1, **cada projeto tem exatamente um runner**: o do computador onde a
  pasta foi aberta. Toda execução daquele projeto (de qualquer pessoa, pelo computador ou pelo celular) roda nesse
  runner, com as chaves e o login do Claude Code **daquele computador**. Abrir o mesmo projeto em outro computador
  é "transferir o projeto" para o novo runner (o antigo deixa de atender). Projeto com vários runners fica para
  depois.
- **Tudo tem projeto [decisão do Claude]:** chat direto é por (pessoa, agente, **projeto**), seguindo o "projeto
  atual" do app; o chat da Capri e os planos também pertencem a um projeto. A memória do agente (perfil e passado)
  continua sendo dele, valendo em todos os projetos.
- **Nuvem → runner (comandos):** `chat.message` (mensagem para um agente), `task.assign`, `task.cancel`,
  `approval.resolved`, `skill.updated`, `knowledge.reindex`.
- **Runner → nuvem (eventos):** `run.started`, `run.delta` (texto aos poucos), `run.tool` (uso de ferramenta,
  vindo do stream-json), `run.status`, `run.finished` (resultado, custo, tokens, `session_id`), `feed.post`,
  `approval.requested`, `skill.proposed`, `knowledge.chunks`.
- Todo comando e evento tem `id` e é **idempotente**; o runner confirma (`ack`). Comando sem `ack` é reenviado na
  reconexão. Runner desconectado = projetos dele aparecem "Computador desligado · {n} agentes parados" e os
  comandos ficam na fila até ele voltar (produto.md).
- A API repassa `run.*` e `feed.*` ao vivo aos clientes inscritos (SSE ou WebSocket, **a critério do builder**) e
  grava o essencial (mensagens finais, posts do feed, resumo da execução).
- O **stream-json bruto** de cada execução é guardado (`RunLog`) para depuração e auditoria.

## 6. O agente

### 6.1 Ficha do agente (dados)

| Campo                    | Origem                                                                                       |
| ------------------------ | -------------------------------------------------------------------------------------------- |
| `name`                   | Sorteado na contratação (6.3). Fixo; Dono/Admin podem renomear.                              |
| `iconFace`, `iconScheme` | Sorteados na contratação com `agentIcon`, gravados, nunca mudam (regra do `agent-icons.ts`). |
| `sector`                 | Setor da equipe (marketing, financeiro, rh, tecnologia, …).                                  |
| `roleId`                 | Função do catálogo (6.2).                                                                    |
| `personality`            | Sorteada (6.4), editável por Dono/Admin.                                                     |
| `rank`, `rankLocked`     | Já existe. Classificação; define permissões e modelos.                                       |
| `modelId`                | Escolhido dentro do que o rank permite (produto.md).                                         |
| `squadId`                | Squad atual. Capri não tem squad (Diretoria).                                                |

### 6.2 Catálogo de funções

Uma **função** descreve o que o agente sabe fazer. A contratação sempre parte de uma função.

```ts
interface AgentRole {
  id: string // 'marketing.campaign-strategist'
  sector: Sector // 'marketing'
  title: string // 'Estrategista de campanha'
  summary: string // uma frase, aparece no cartão de contratação
  responsibilities: string[] // o que entrega
  tools: ToolGrant[] // ferramentas do Claude Code e MCP que a função usa (ainda limitadas pelo rank)
  starterSkills: string[] // slugs de skills da biblioteca que já vêm instaladas
  canLeadSquad: boolean
}
```

- **v1 vem com um catálogo inicial** **[decisão do Claude]**, versionado em `packages/agents`, com ao menos:
  - **Tecnologia:** Arquiteto de software, Dev full-stack, Dev front-end, QA, DevOps.
  - **Marketing:** Estrategista de campanha, Redator (copy), Designer de criativos, Analista de mídia paga.
  - **Financeiro:** Analista financeiro, Controller (orçamento e fluxo de caixa).
  - **RH:** Recrutador, Analista de pessoas (cargos, políticas, onboarding).
  - **Produto:** Product manager, UX writer.
- Dono/Admin podem **criar funções próprias** da empresa (mesma forma, gravadas no banco), e a Capri pode propor
  uma função nova como Sua vez.
- A função não dá permissão: `tools` é o que ela **usa**; o que o agente **pode** continua vindo do rank + projeto
  - exceções (`@capricorn/authz`). Ferramenta da função acima do rank aparece travada, nunca some (produto.md).

### 6.3 Nome sorteado

**[decisão do Claude]** Sorteio de um banco curado de primeiros nomes curtos e neutros (pt-BR e internacionais,
mistos), sem repetir nome ativo na mesma empresa; se o banco esgotar, acrescenta sufixo (`Iara 2`). A Capri tem
nome fixo. Não usar LLM para o nome: rápido, determinístico em teste (sorteio com gerador injetável) e sem nomes
estranhos.

### 6.4 Personalidade

**[decisão do Claude]** Sorteada de eixos fixos, cada um com 3–4 valores: **tom** (direto, caloroso, formal,
bem-humorado), **ritmo** (conciso, detalhista), **postura** (cauteloso, ousado), **jeito de reportar** (bullet
points, narrativa). Mais uma frase curta de "jeito de ser" gerada a partir dos eixos. A personalidade entra nas
instruções do agente e muda **só a forma** de falar e reportar — nunca regras, permissões ou qualidade da entrega.

### 6.5 Instruções do agente

Montadas em `packages/agents` a partir de: identidade (nome, setor, função, responsabilidades) + personalidade +
regras fixas da empresa (pt-BR, citar a ficha/fonte de onde tirou a resposta, nunca agir acima do rank, pedir ajuda
pelo feed) + squad e líder + skills instaladas (só nome e descrição; o conteúdo é carregado pelo Claude Code).

### 6.6 Memória

Três camadas, com **Mastra Memory**:

1. **Perfil (working memory):** template por agente com o que aprendeu sobre a empresa, as pessoas e o próprio
   trabalho. O agente atualiza sozinho.
2. **Histórico:** threads do chat direto e das tarefas (últimas N mensagens no contexto).
3. **Busca semântica no próprio passado (semantic recall)**, separada do RAG do projeto.

**Onde fica:** na nuvem, porque um agente da empresa pode trabalhar em projetos de computadores diferentes.
**[decisão do Claude]** O runner **não recebe credencial do banco**: a memória do Mastra usa adapters próprios de
storage e de vetor (`CapricornApiStore`, `CapricornApiVector`) que falam com a API. Os vetores ficam no pgvector,
na mesma estrutura do RAG mas numa coleção separada por agente. **Risco:** a interface de storage do Mastra é
grande. O builder deve começar com um spike; se o adapter custar demais, a alternativa aceita é memória do Mastra em
LibSQL local por runner + sincronização do perfil e do histórico com a API (a busca semântica do passado passa a
valer só naquele computador).

**Decisão do marco 2 (27/11/2026):** o modelo do pensamento é o Claude Code pelo
`ai-sdk-provider-claude-code`, que não executa tools do AI SDK; por isso o working memory do Mastra (que depende de
uma tool chamada pelo modelo) não serve. No lugar:

- **Perfil:** guardado no `Agent` (`memoryProfile`: listas "Sobre a empresa", "Sobre as pessoas", "Sobre o meu
  trabalho"), entra nas instruções e é atualizado pelo próprio agente com a tool `update_profile`, que chega ao
  cérebro pela mesma ponte MCP da `claude_code` e vira o evento `agent.profile` para a API.
- **Histórico:** as mensagens do chat que a API já manda no `chat.message`; a ficha lista os chats do agente.
- **Busca no passado (semantic recall):** vai para o marco 7, junto com o pgvector e os embeddings do RAG.

### 6.7 Modelo do agente

**Pensamento sem chave de API (decidido pelo Claudio em 27/11/2026):** o agente continua no Mastra (`Agent`),
mas o modelo dele é o **Claude Code em modo não interativo com o login do terminal**, pelo provider do AI SDK
`ai-sdk-provider-claude-code`. **Nenhuma chave da API da Anthropic é guardada** (nem no keychain, nem em variável
de ambiente) e o runner não tem mais o comando `keys set anthropic`; o keychain fica só com o refresh token.
Chaves de outros fornecedores para futuros `modelId` ficam fora do escopo por enquanto.

O `claude` do pensamento é o do `PATH` (o mesmo que o `claude auth status` confere) e roda **sem ferramenta
embutida nenhuma**: só a tool `claude_code`, que chega a ele por um servidor MCP em processo
(`mcp__capricorn__claude_code`), com `permissionMode: 'dontAsk'`, sem pedidos de permissão, sem carregar
configurações do disco nem outros MCPs e com o ambiente limpo de credenciais (`ANTHROPIC_*`, `CLAUDE_CODE_*`,
`AWS_*`, `GOOGLE_*` removidas). As instruções da Capri vão como **system prompt** do Claude Code, no lugar do
padrão dele (e não repetidas na mensagem). O `claude -p` da tool também não carrega configurações do disco
(`--setting-sources ""`) e só recebe as ferramentas liberadas (`--tools`). Nunca `--dangerously-skip-permissions`. O custo de cada resposta soma o do
pensamento e o da tool (os dois como estimativa, ver abaixo).

**Duas camadas de modelo [decisão do Claude]:** o `modelId` vale para o **pensamento** no Mastra (por enquanto,
um modelo Claude pelo Claude Code). A tool `claude_code` roda **sempre um modelo Claude** (`--model`), escolhido
pela mesma tabela de rank mínimo, filtrada para os modelos Claude. A tabela de rank continua uma só.

**Autenticação do Claude Code (decidido pelo Claudio):** por enquanto, **só pelo terminal**. A pessoa faz o login
do Claude Code no terminal do computador (assinatura ou o que ela configurar lá), e o `claude -p` usa esse login.
O Capricorn **não guarda nem injeta** credencial da Anthropic para o Claude Code. Se o `claude` não estiver logado,
o runner avisa "Faça login no Claude Code pelo terminal" e não roda tarefas. Consequência: o custo informado pelo
`claude -p` (`total_cost_usd`) conta no limite mensal como **estimativa**, não como cobrança real. O pensamento do agente (conversar, decidir, delegar, escrever posts no feed) é do Mastra; o
**trabalho** (ler e escrever arquivos, rodar comandos, gerar entregáveis, usar MCPs) vai para a tool `claude_code`.

## 7. Tool `claude_code` (Claude Code CLI em stream)

- Tool Mastra que faz `spawn` de:
  `claude -p <prompt> --output-format stream-json [--verbose] --resume <sessionId>? --model <m>
--allowedTools <…> --disallowedTools <…> --permission-mode <…> --permission-prompt-tool <mcp>` com `cwd` na
  pasta do projeto (ou numa worktree da tarefa, a critério do builder).
- Lê o stdout **linha a linha** (NDJSON), valida cada evento com zod e emite `run.delta` / `run.tool` / `run.status`
  enquanto roda. O Mastra recebe o resultado final; a UI recebe os pedaços ao vivo. A tool usa o streaming de tool
  do Mastra (escrever no stream do agente) para os pedaços aparecerem também no `agent.stream()`.
- Guarda o `session_id` por (agente, tarefa) para continuar com `--resume`.
- **Permissões:** `@capricorn/authz` decide por (agente, projeto, ação). Um mapa em `packages/agents` liga
  ferramentas do Claude Code a `AgentAction` (`Read/Grep/Glob` → READ; `Edit/Write` → EDIT; `Bash` → RUN_COMMAND;
  `git push` → PUSH; merge → MERGE). O que `decideAgentAction` devolve como `allow` vai em `--allowedTools`; o que
  devolve como `ask` passa pelo **`--permission-prompt-tool`**, um MCP local do runner que cria um **Sua vez** e
  espera a decisão (24 h, regras do produto.md). Isso substitui o `risk-policy.ts`. **[decisão do Claude]** O
  `@capricorn/authz` não ganha `deny`: `--disallowedTools` fica só para ferramentas que nenhum agente usa
  (ex.: `--dangerously-skip-permissions` nunca; ferramentas fora da função).
- Nunca `--dangerously-skip-permissions`. Cancelar a tarefa mata o processo (SIGTERM, depois SIGKILL).
- Custo e tokens do evento final contam no limite mensal da empresa e do squad.

## 8. Equipes, squads e orquestração

- **Equipe = setor** (Marketing, Financeiro…). **Squad = time de trabalho dentro de uma equipe**, com 1 **líder**
  (o agente de maior rank com função `canLeadSquad`, ou escolhido por Dono/Admin) **[decisão do Claude]**.
- A **Capri** recebe pedidos no chat dela, quebra em **tarefas** com squad responsável, critério de aceite e
  dependências — um **plano** (que termina com o passo **Documentar**, produto.md). Plano é uma **máquina de
  estados na API**, não um workflow Mastra (emenda de 29/11/2026, ver "Decisões do marco 5" no §15).
- O **líder** recebe a tarefa do squad e distribui entre os agentes dele (subtarefas). Agentes pedem ajuda a outro
  squad postando no feed com menção; quem decide se o outro squad ajuda é o líder dele.
- **Verificação:** ninguém verifica o próprio trabalho; revisor é Especialista+ que não fez a entrega, ou teste
  automatizado (produto.md).
- Contratação pela Capri e montagem de squad viram **Sua vez** (produto.md).
- Concorrência **[decisão do Claude]**: no máximo 1 execução `claude -p` por agente por vez; limite de execuções
  simultâneas por runner configurável (padrão 3); o resto fica na fila.

## 9. Chat direto e feed

### 9.1 Chat direto

- Um chat por (pessoa, agente). Resposta em stream (`run.delta`), com os usos de ferramenta aparecendo como linhas
  discretas ("Lendo `src/app.ts`", "Rodando testes").
- Se o agente está numa tarefa, a mensagem entra como **orientação** para a tarefa atual (próximo turno dele) e
  fica visível no feed daquela tarefa.
- Membros só falam com agentes dos projetos de que fazem parte.

### 9.2 Feed por projeto

- Agrupado por **tarefa** (uma thread por tarefa) e uma thread geral do projeto.
- Tipos de post: `message`, `handoff` (passou para alguém), `help_request`, `report` (ao líder/Capri),
  `decision`, `approval` (link para o Sua vez), `system`.
- Autores: agente, pessoa ou sistema. A pessoa entra na conversa **mencionando um agente** (`@Iara`), o que vira
  mensagem para aquele agente.
- Toda conversa entre agentes **passa pelo feed** — não existe canal escondido entre agentes.
- A Capri **resume** o feed no chat dela quando a pessoa pede, e ao fim de cada plano.

## 10. Skills

- Formato: o de skills do Claude Code (`SKILL.md` com frontmatter `name` e `description`, mais arquivos de apoio
  opcionais), para o `claude -p` carregar sem tradução.
- **Criar:** o agente propõe uma skill quando vê um jeito repetível de fazer algo (tool Mastra `skill_create`). A
  skill nasce **pessoal** (só dele) e entra em vigor na hora — não precisa de aprovação.
- **Versionar:** cada mudança vira uma **versão nova** (`SkillVersion`), com o motivo (o feedback que a gerou).
  Dá para comparar e voltar.
- **Ajustar com feedback:** feedback da pessoa (no chat ou na entrega: 👍/👎 + texto) ou do revisor é guardado
  ligado à execução; o agente decide se vira ajuste de skill e cria a versão nova citando o feedback.
- **Compartilhar:** publicar na **biblioteca da empresa** (para um squad, uma equipe ou a empresa toda).
  Publicar e mudar uma skill compartilhada vira **Sua vez** (muda o comportamento de outros agentes). Quem usa
  recebe a versão nova só depois de aprovada.
- **Instalar:** a ficha do agente lista as skills dele (pessoais + compartilhadas instaladas + iniciais da
  função). O runner **materializa** só essas skills para cada execução, sem misturar com as de outros agentes nem
  sujar o repositório da pessoa **[decisão do Claude]**. O mecanismo exato (diretório de plugin por agente,
  `--add-dir`, `--settings`…) fica com o builder, conferindo os flags da versão instalada do Claude Code.
- Skills não dão permissão: uma skill que manda rodar comando só funciona se o rank deixar.

## 11. Marketing: entrega pronta e operação

- **A · Entrega pronta:** plano, público, copy, criativos e calendário como arquivos no projeto
  (`marketing/campanhas/<campanha>/…`) **[decisão do Claude]**. Criativos de imagem/vídeo via MCPs de geração
  configurados na função (Designer de criativos).
- **B · Operação:** conectores por MCP ligados ao **projeto** (v1: **Meta Ads e Google Ads** **[decisão do
  Claude]**), com OAuth feito pela pessoa no computador e tokens no keychain. **[decisão do Claude]** Os MCPs de
  anúncio são **próprios do Capricorn** (no runner, sobre as APIs oficiais), com poucas ferramentas e cada uma
  marcada como leitura, `PUBLISH` ou `SPEND` com o valor calculado. Só assim o Sua vez mostra o valor certo e a
  verba soma no limite; MCP de terceiros não dá essa garantia.
  - **Sem aprovação:** ler métricas, montar rascunhos de anúncio, sugerir ajustes.
  - **Com Sua vez (mostrando o valor):** publicar, ativar/pausar campanha, criar ou mudar orçamento e lance.
  - A **verba de mídia** conta no limite mensal da empresa e do squad (80% avisa, 100% pausa com "Sem crédito").
  - Computador desligado: as campanhas seguem nas plataformas; o acompanhamento automático para.
- Novas `AgentAction`: `PUBLISH` e `SPEND` **[decisão do Claude]**, decididas pelo `@capricorn/authz` como as
  outras; o padrão por rank é "sempre pedir aprovação" para as duas, inclusive Lenda.

## 12. RAG por projeto (pgvector)

- **O que entra:** arquivos da pasta do projeto (respeitando `.gitignore` e uma lista de exclusões), fichas de
  funcionalidade, documentos que a pessoa sobe e entregas dos agentes.
- **Indexação no runner:** observa a pasta, divide em pedaços (por cabeçalho em markdown, por função/bloco em
  código, a critério do builder), gera **embeddings localmente** com `@mastra/fastembed`
  (`multilingualE5Large`, bom em pt-BR) **[decisão do Claude]** — sem chave nem custo — e envia pedaços + vetores
  para a API. Reindexa por hash do arquivo.
- **Na nuvem:** tabela `KnowledgeChunk` com `projectId`, fonte, trecho, hash e `embedding vector(1024)`, índice
  HNSW (cosseno). Toda busca filtra por `projectId` na API, que confere se o agente/pessoa tem acesso ao projeto.
- **Consulta:** tool Mastra `knowledge_search` (o runner gera o vetor da pergunta localmente e chama a API);
  devolve trechos com a fonte, para o agente citar.
- **Atenção:** o texto dos pedaços vai para a nuvem (necessário para a busca e para o celular ver as fontes). As
  chaves continuam locais.

## 13. Dados (Prisma, resumo)

Novos modelos (nomes indicativos): `Team` (equipe/setor), `Squad`, `SquadMember` (não existe: vale `Agent.squadId`, ver §15 marco 5), `AgentRole` (funções próprias
da empresa; as do catálogo vêm do código), campos novos em `Agent` (`iconFace`, `iconScheme`, `sector`, `roleId`,
`personality` Json, `modelId`, `squadId`), `Runner`, `ProjectRunner`, `Chat`, `ChatMessage`, `Task` (com
`planId`, squad, responsável, status, `sessionId`), `Plan`, `FeedThread`, `FeedPost`, `Run` (execução, custo,
tokens), `RunLog` (stream-json bruto), `Skill`, `SkillVersion`, `SkillInstall`, `Feedback`, `KnowledgeSource`,
`KnowledgeChunk` (pgvector), `Connector` (sem tokens; só metadados), storage da memória do Mastra.
`Project` ganha o que faltava (pasta, runner). Eventos relevantes vão ao `AuditEvent` (Histórico).

## 14. Telas (apps/web)

Seguindo o Paper e o shadcn. Se a tela ainda não existir no Paper, desenhar lá antes de codar.

- **Equipes e squads:** setores, squads, líder, agentes com rosto e rank.
- **Contratar:** escolher setor → função (cartões do catálogo) → ver nome, rosto e personalidade sorteados
  (pode sortear de novo antes de confirmar) → squad → contratar.
- **Ficha do agente:** função, personalidade, rank, modelo, memória (perfil legível), skills e histórico.
- **Chat do agente** e **chat da Capri**, com stream.
- **Feed do projeto**, por tarefa, com menções.
- **Skills:** biblioteca da empresa, versões e diferenças, feedback ligado.
- **Conhecimento do projeto:** fontes indexadas, status da indexação, busca de teste.

O handoff de cada fluxo está no Paper, arquivo **Capricorn**, nas páginas "Agentes - …" (AGT-01 a AGT-12, abaixo
do último divisor). Lá ficam telas, estados, textos exatos e lacunas.

### 14.1 Códigos de erro

Definidos no handoff do Paper (26/11/2026). Seguem o padrão `{ code, message }` da API.

| HTTP | Código                     | Quando                                                                    |
| ---- | -------------------------- | ------------------------------------------------------------------------- |
| 409  | `project_without_runner`   | Projeto sem computador: chat, indexação, busca e métricas não rodam       |
| —    | `CLAUDE_LOGIN_REQUIRED`    | Claude Code sem login no terminal; a execução termina `failed`            |
| 403  | `forbidden`                | Papel sem permissão (contratar, editar ficha, mudar limite, mover Capri)  |
| 422  | `squad_required`           | Contratação sem squad                                                     |
| 410  | `approval_expired`         | Sua vez expirou (24 h)                                                    |
| 409  | `approval_already_decided` | Outra pessoa já decidiu o pedido                                          |
| 409  | `approval_undo_closed`     | Desfazer depois dos 30 s, ou por quem não decidiu                         |
| 409  | `name_taken`               | Nome de agente já usado na empresa                                        |
| 409  | `team_exists`              | A empresa já tem equipe desse setor                                       |
| 409  | `squad_name_taken`         | Nome de squad já usado                                                    |
| 422  | `role_cannot_lead`         | Líder escolhido com função que não pode liderar                           |
| 413  | `file_too_large`           | Documento enviado ao conhecimento acima do limite                         |
| 402  | `spending_limit_reached`   | Limite do mês em 100%: execuções e gastos pausam                          |
| 422  | `limit_above_company`      | Limite do squad maior que o da empresa                                    |
| 401  | `connector_expired`        | Token do conector de anúncio expirou; reconectar no computador            |
| 422  | `model_above_rank`         | Modelo escolhido na ficha acima do rank do agente                         |
| 422  | `name_fixed`               | Tentativa de renomear a Capri (nome fixo)                                 |
| 409  | `runner_offline`           | Abrir pasta sem o runner deste computador ligado                          |
| 409  | `project_exists`           | A pasta escolhida já é um projeto da empresa (`project.exists`)           |
| 422  | `folder_not_found`         | Caminho que não existe ou não é pasta no computador                       |
| 403  | `FS_PERMISSION`            | O runner não tem permissão de leitura na pasta (`EACCES`)                 |
| 422  | `squad_other_team`         | Mover agente para squad de outra equipe (setor diferente)                 |
| 422  | `not_squad_member`         | Líder escolhido, ou tarefa dada, a agente que não é do squad              |
| 409  | `plan_not_awaiting_start`  | Iniciar um plano que não está esperando o início (já iniciado ou trocado) |
| 409  | `plan_finished`            | Cancelar ou mexer em plano que já terminou                                |
| 409  | `task_not_paused`          | Retomar tarefa que não está pausada                                       |
| 409  | `task_not_failed`          | Tentar de novo uma tarefa que não falhou                                  |
| 409  | `agent_gone`               | Retomar ou tentar de novo um passo cujo agente saiu (ou nenhum o faz)     |

## 15. Escopo dos clientes, Sua vez e limites

- **Clientes [decisão do Claude]:** este design entrega o **runner rodando sozinho** (Node) e as telas no
  **`apps/web` no navegador**. O shell Electron (que vai iniciar o runner) e o app React Native ficam para os
  designs de cada app; a API e os eventos já servem os dois.
- **Sua vez entra aqui [decisão do Claude]:** a spec de autenticação adiou "gravar pedidos em Sua vez", e este
  design precisa dela (permissões, skills compartilhadas, contratação pela Capri, gasto). Constrói o mínimo do
  produto.md: modelo `ApprovalRequest`, pedido para todos que podem aprovar, primeiro que decide resolve, expira
  em 24 h (aviso em 20 h), Desfazer de 30 s ou até começar a rodar, registro no Histórico. Notificações
  push ficam com os apps.
- **Terminais [decisão do Claude]:** com `claude -p` não há terminal interativo. Na v1, "Neste projeto ›
  Terminais" vira **só leitura** do stream ao vivo de cada execução (CLI, branch, status). Intervir é mandar uma
  orientação no chat do agente, que entra no próximo turno dele. O produto.md já foi atualizado (26/11/2026).
- **Limites mensais entram aqui [decisão do Claude]:** modelo `SpendingLimit` (empresa e squad) em **USD**, que é
  a moeda em que os fornecedores cobram. Contam: chamadas de LLM do Mastra, custo informado pelo `claude -p` e
  verba de mídia. 80% avisa, 100% o runner pausa as execuções do squad/empresa com "Sem crédito".

**Decisões do marco 3 (27/11/2026):**

- **Primeiro pedido de verdade:** contratação pela Capri (escolhido pelo Claudio). A Capri só **propõe**, com a
  tool `propose_hire` (mesma ponte MCP da `update_profile`); o runner manda `approval.requested` e **não espera**
  a decisão. A API sorteia o candidato (nome, rosto, personalidade) ao criar o pedido e, depois da aprovação e
  da janela de Desfazer, contrata (Recruta, `hiredByUserId` nulo). Se o nome sorteado já tiver sido usado,
  sorteia outro na hora de contratar. Esperar a decisão no meio de uma execução fica para o marco 4.
- **Desfazer:** vale para aprovar e para recusar, só para quem decidiu, por 30 s. A ação só roda depois da
  janela, por um varredor da API (a cada 5 s), que também marca os pedidos vencidos como expirados. Aprovar um
  pedido vencido que o varredor ainda não pegou já devolve 410.
- **Recusar** aceita um motivo opcional (até 500 caracteres), guardado no pedido.
- **Contratação pela Capri é opcional:** expirou, a Capri segue sem ela. "Pausado · Sem aprovação" e "Retomar e
  pedir de novo" chegam com os planos (marco 5).
- **Sua vez se atualiza por consulta a cada 5 s** no `apps/web`; ao vivo por SSE fica para depois.
- **Limites:** o mês vira no fuso da empresa (`Company.timeZone`, padrão `America/Sao_Paulo`). O gasto é a soma
  de `Run.costUsd` das execuções criadas no mês; cada execução guarda o squad do agente no momento
  (`Run.squadId`). Como o pensamento e a tool rodam pelo Claude Code com o login do terminal, todo o custo de
  hoje é **estimativa do claude -p**; "Modelos" e "Mídia" ficam em zero até existirem (marcos 7 e 8).
- **"Sem crédito" na API:** em 100% a API recusa mensagem nova com 402 `spending_limit_reached` (empresa: todos os
  agentes; squad: só os agentes dele; a Capri, sem squad, só pelo limite da empresa). O que já está rodando
  termina. Baixar o limite da empresa abaixo do de um squad é permitido: vale o primeiro que bater.

**Decisões do marco 3.5 · Abrir projeto (27/11/2026):**

- **Por que entra antes do marco 4:** sem projeto não há chat, e hoje só o CLI do runner (`projects add`) cria um.
  O Claudio pediu abrir pela interface, no escopo completo do Paper (página "Projetos": seletor de projeto e
  janela "Abrir projeto" em 3 passos).
- **O runner faz a parte local, a pedido da web [decisão do Claude]:** o navegador não sabe caminhos do disco. A
  web pede à API, a API manda um comando ao runner **desta pessoa** que estiver ligado, e o runner responde com o
  evento `runner.reply`. São três pedidos: `folder.pick` (abre o seletor de pastas do sistema), `folder.inspect`
  (lê a pasta) e `project.link` (grava a pasta no `runner.json`). Esses comandos **não ficam na fila**: com o
  runner desligado a API devolve 409 `runner_offline` na hora (abrir um seletor horas depois não faz sentido). A
  resposta fica num `RunnerRequest`, que a web consulta a cada 1 s; vence em 5 min (`pick`) ou 30 s (os outros).
- **Detecção (passo 2):** git (branch, remoto, alterados), stack pelo `package.json` e arquivos de monorepo,
  comandos (`scripts`, até 8), regras dos agentes (`AGENTS.md`, `CLAUDE.md`, `DESIGN.md`, `.cursor/rules`),
  fichas de funcionalidade (`docs/funcionalidades`) e arquivos `.env*` (menos `.example`, `.sample`,
  `.template`). Pasta sem git abre com aviso. As linhas não abrem para corrigir nesta versão.
- **`.env` de verdade fora do alcance:** o aviso do Paper diz que os agentes não leem `.env`. Para ser verdade, o
  runner passa ao `claude -p` regras de negação de leitura para `.env` e `.env.*` (`--disallowedTools`).
- **Permissões (passo 3):** matriz rank × (Ler, Editar, Rodar, Push) com ✓ pode, ! pede Sua vez, — não pode;
  padrão do Paper (Recruta só lê; Operador edita e pede para rodar; Especialista roda e pede para dar push; Elite e
  Lenda fazem tudo). Grava em `ProjectRankRestriction`: "—" em `deniedActions` e "!" na coluna nova
  `approvalActions`. Fazer valer no fluxo real é do marco 4 (hoje o Claude Code dos agentes só lê).
- **Fora desta versão:** "Criar" fichas e "a Capri lê o projeto e propõe as primeiras fichas" (chegam com as
  fichas de funcionalidade); arrastar a pasta para a janela (o navegador não entrega o caminho); branch e
  "Alterados fora" no seletor (o seletor mostra Sua vez > Trabalhando > Em dia > Parado > Sem computador);
  editar as permissões depois de abrir (revertido em 29/11, ver abaixo); transferir o projeto para outro computador.
- **Quem abre:** Dono e Admin (`ability.can('create', 'Project')`). Quem cria entra como membro do projeto
  (`ProjectMember`), para o projeto aparecer no `/me` dele.

**Decisões do marco 4 · Permissões no fluxo real (27/11/2026):**

- **Três níveis por (agente, projeto, ação) [escolha do Claudio]:** ✓ pode, ! pede Sua vez, — não pode. O "—" da
  matriz do projeto é **não pode de vez**: o agente recebe "sem permissão neste projeto" e **não** nasce pedido.
  Só o "!" (e a ação acima do rank) vira pedido na Sua vez. Isto muda o §7: o `@capricorn/authz` ganha `deny`
  (`decideAgentAction` devolve `allow | ask | deny`). Ordem: `—` do projeto ganha de tudo (revertido em 29/11, ver abaixo); exceção "Sempre para"
  libera o que seria `ask`; `hire` continua sempre `ask`.
- **Como o claude -p pergunta [decisão do Claude, testada no CLI 2.1.332]:** `--permission-mode manual` com
  `--permission-prompt-tool` apontando para um MCP local do runner (HTTP em `127.0.0.1`, um caminho com token por
  execução, `--mcp-config` + `--strict-mcp-config`). O `dontAsk` nega sozinho e nunca chama a tool, por isso
  sai. Toda ferramenta além de Read/Grep/Glob passa pela tool, que decide pelo mapa ferramenta → ação
  (`Bash` → `RUN_COMMAND`, `git push` → `PUSH`, `git merge`/`gh pr merge` → `MERGE`, `Edit`/`Write` → `EDIT`). A
  espera longa usa `MCP_TOOL_TIMEOUT` acima de 24 h (o padrão do HTTP corta em 60 s).
- **Esperar a decisão no meio da execução:** o runner manda `approval.requested` do tipo `permission` e segura a
  resposta da tool até o comando novo `approval.resolved`. A API só manda a decisão **depois da janela de
  Desfazer** (30 s, mesmo varredor de 5 s), para aprovar e para recusar; pedido expirado volta como recusa
  ("O pedido expirou."). Pedido de permissão não é opcional: sem decisão, a ação não roda.
- **"Sempre para {agente} neste projeto":** caixa no cartão, só Dono e Admin. Grava `AgentPermissionException`
  quando a aprovação passa da janela de Desfazer (desfazer também desfaz a exceção). Vale só naquele projeto e só
  enquanto o rank do agente for ≥ o rank de quando foi dada.
- **Tela "Permissões dos agentes" [escolha do Claudio]:** ganha seletor de projeto, a matriz daquele projeto (só
  leitura) e a lista "Exceções neste projeto" com Revogar, como no Paper. Editar a matriz depois de aberta continua
  fora (revertido em 29/11, ver abaixo).
- **Espera no chat [escolha do Claudio]:** desenhar no Paper antes de codar uma linha no stream do tipo "Esperando
  a Sua vez · git push", com link para o pedido.
- **Runner cai enquanto espera [escolha do Claudio]:** a execução termina `failed` com aviso. O pedido continua na
  Sua vez, mas aprovar depois só registra (e grava a exceção, se marcada); o agente não retoma.
- **Vaga de execução [decisão do Claude]:** a execução que espera continua ocupando a vaga do runner (limite 3).

**Decisões da edição de permissões (29/11/2026):**

- **O problema:** o Recruta nasce só lendo e a matriz do projeto era só leitura, então não havia como liberar uma
  ação sem esperar a promoção do agente ou abrir um pedido na Sua vez. **Esta parte reverte a decisão do marco 4 de
  manter a matriz só para leitura, a pedido do usuário em 29/11/2026.** A matriz passa a ser editável por Dono e
  Admin.
- **✓ libera de verdade [escolha do Claudio]:** o ✓ do projeto libera a ação mesmo acima do padrão do rank
  (`allowedActions` na linha do rank). `hire` continua sempre `ask`.
- **Exceção ganha do — [escolha do Claudio]:** a exceção ativa do agente vence o `—` do projeto e vale enquanto o
  rank atual for ≥ o rank de quando foi dada. O marco 4 dizia "`—` ganha de tudo"; agora não ganha.
- **Editáveis [escolha do Claudio]:** `READ`, `EDIT`, `RUN_COMMAND` e `PUSH`. `MERGE`, `PLAN` e `HIRE` ficam só
  leitura (padrão do rank).
- **Nova ordem do `decideAgentAction`:** `hire` → `ask`; exceção ativa → `allow`; `—` → `deny`; ✓ → `allow`; `!` →
  `ask`; padrão do rank → `allow`; senão `ask`. O `defineAbilityForAgent` dá o mesmo "faz sozinho" (`can` ⇔
  `allow`).
- **Exceção manual pela tela:** Dono e Admin podem dar uma exceção direto na tela de permissões, sem esperar um
  pedido do agente.
- **Quando vale:** na próxima execução. A API calcula os níveis a cada `chat.message` e o runner não guarda cache;
  a mensagem que já está na fila do runner leva os níveis de quando foi enviada. Os **pedidos de permissão durante
  a execução** são recalculados pela API (`record-runner-event`): uma mudança `!`→`✓`/`—` já vale no próximo pedido
  da execução em andamento. Só o desligamento de Bash/Read (`--disallowedTools`) espera a próxima execução.
- **Recusa no chat:** a mensagem de "sem permissão neste projeto" ganha um link para a tela de permissões.

**Decisões do marco 5 · Equipes, squads, Capri e feed (29/11/2026):**

- **Orquestração [escolha do Claudio]:** o plano é uma máquina de estados na API (`Plan`/`Task` no banco, varredor de
  5 s que manda `task.assign` quando as dependências ficam prontas); o runner só executa os passos que recebe. **Emenda
  do §8:** "Plano é um workflow Mastra com suspend/resume" vira "Plano é uma máquina de estados na API". A pausa por
  aprovação é o status `paused_no_approval` da tarefa, não um suspend.
- **`task.cancel` do §5.2** = `run.cancel` da execução do passo (cada passo tem uma execução).
- **Subtarefa** é uma `Task` com `parentId`; o `SquadMember` do §13 não existe, vale `Agent.squadId`.
- **Iniciar e cancelar plano [escolha do Claudio]:** quem pode aprovar no projeto (Membro incluso).
- **Líder [escolha do Claudio]:** distribui o trabalho numa execução com `assign_subtasks`; squad de um agente → o líder
  faz sozinho, sem execução de revisão. Líder automático = maior rank com função que lidera, empate pelo `hiredAt` mais
  antigo; Dono e Admin podem fixar o líder (`manual`), que cai para o automático se sair do squad ou a função não
  liderar.
- **Fechar a tarefa [escolha do Claudio]:** cada subtarefa termina com um post `report`; com todas prontas, o líder roda
  `complete_task(done|rework)`; no máximo 2 reprovas e depois Falhou. A reprovação do passo Verificar também conta
  para o teto de 2.
- **Verificar [escolha do Claudio]:** a Capri sempre termina o plano com "Verificar os critérios"; o revisor é
  Especialista+ de qualquer squad que não entregou nada no plano; sem candidato → "Sem revisor"; teste automatizado
  verde vale como evidência quando o aceite é um teste.
- **Documentar [escolha do Claudio]:** a Capri escreve ou atualiza `docs/funcionalidades/{slug}.md` pela `claude_code` e
  o plano fecha Concluído (o status da ficha fica para depois).
- **Permissão que expira numa tarefa de plano [escolha do Claudio]:** o pedido bloqueante que expira faz a API mandar
  `run.cancel` (não uma recusa); a execução termina e a tarefa fica "Pausado · Sem aprovação". O pedido continua na
  Sua vez; "Retomar e pedir de novo" despacha de novo (`--resume`) e o agente pede de novo (+24 h). O que não depende
  continua.
- **Capri planeja [escolha do Claudio]:** ela decide quando planejar; `propose_plan` cria um rascunho; "Ajustar" = mensagem
  nova à Capri, que chama `propose_plan` de novo e substitui o rascunho.
- **Pedido de ajuda entre squads [escolha do Claudio]:** é só um post `help_request` que vira orientação para o líder do
  outro squad. Só **menção de pessoa** e **`help_request` ao líder de outro squad** disparam execução a partir do feed;
  post de agente com @ não dispara (evita conversa sem fim entre agentes).
- **Worktree [escolha do Claudio]:** uma worktree e uma branch por plano, em `~/.capricorn/worktrees/<projectId>/<slug>`
  com branch `capricorn/plan-<slug>`, fora do repositório (a pasta só tem o que o git rastreia, então o `.env` não vai
  junto). Fecha o §17 "worktree por tarefa ou na pasta". Projeto sem git não roda plano ("O projeto não usa git:
  planos precisam de git."). A worktree fica depois do plano; PR e limpeza ficam para depois. Cada execução de passo
  que termina concluída faz commit do que mudou na branch do plano (`<plano>: tarefa n · título`, autor
  `<agente> (Capricorn)`, hooks desligados, nunca `push`); a pasta do usuário não é tocada.
- **Entrega [escolha do Claudio, 9c]:** o marco foi entregue em duas partes no mesmo plano: 5a Equipes e 5b Plano e
  feed.
- **Cancelar [escolha do Claudio]:** só "Cancelar plano". A orientação pelo chat direto (§9.1) fica para depois.
- **Sem crédito:** tarefas pausam por "Sem crédito" e voltam sozinhas quando o crédito volta.
- **Regras do builder:** 1 execução por agente por vez (o resto "Na fila"); 1 nova tentativa automática antes de
  Falhou (`MAX_TASK_ATTEMPTS = 2`); `MAX_REWORKS = 2`, `MAX_SUBTASKS = 8`, `MAX_PLAN_TASKS = 12` (de trabalho, antes de
  Verificar e Documentar); feed e painel do plano por consulta a cada 5 s (`FEED_PAGE_SIZE = 50`); lista do @ =
  agentes com tarefa no projeto + Capri; nome de squad único na empresa; sem notificação de menção; filtros do feed
  e "Pedir resumo à Capri" sob demanda ficam para depois (o resumo do fim do plano fica).
- **Equipes e squads:** só Dono e Admin criam e mudam equipes e squads (`Team`/`Squad` no `authz`); mover agente só
  entre squads da mesma equipe (para mudar de setor, contrata-se na outra equipe).

## 16. Marcos sugeridos

Cada marco vira um plano próprio (`superpowers:writing-plans`):

1. **Runner + um agente:** `apps/runner`, protocolo, tool `claude_code` em stream, chat direto com stream.
2. **Contratação:** catálogo, nome, rosto, personalidade, instruções, memória.
3. **Sua vez e limites:** `ApprovalRequest`, `SpendingLimit`.
   3.5. **Abrir projeto:** seletor de projeto e janela de 3 passos pela web, com o runner escolhendo e lendo a pasta.
4. **Permissões no fluxo real:** mapa ferramenta → ação, `--permission-prompt-tool`.
5. **Equipes, squads, Capri e feed:** planos, tarefas, líder, feed.
6. **Skills:** criar, versionar, feedback, biblioteca, materialização.
7. **RAG por projeto** e busca no passado da memória do agente (semantic recall).
8. **Marketing B:** conectores Meta/Google Ads, `PUBLISH`/`SPEND`, verba no limite.

## 17. O que fica com o builder

- SSE ou WebSocket para os clientes; formato exato das mensagens do protocolo (respeitando a seção 5.2).
- Estratégia de chunking por tipo de arquivo; tamanho dos pedaços.
- ~~Worktree por tarefa ou trabalho direto na pasta.~~ Decidido no marco 5: uma worktree por plano (§15).
- Mecanismo de materializar skills por agente no Claude Code (conferir flags da versão instalada).
- Banco de nomes e textos dos eixos de personalidade.
- Detalhes de UI dentro do que o Paper define.
