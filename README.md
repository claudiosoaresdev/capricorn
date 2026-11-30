<p align="center">
  <img src="docs/img/capa.png" alt="Capricorn: um pedido, sete agentes, um app" width="100%" />
</p>

<h1 align="center">Capricorn</h1>

<p align="center"><strong>Muitas mentes. Uma empresa.</strong></p>

<p align="center">
  Projeto de estudo de um agente pessoal que monta e comanda uma <strong>empresa de agentes de IA</strong>.<br />
  Equipes, squads e agentes que trabalham no seu computador com o <strong>Claude Code em modo não interativo</strong>,<br />
  com você aprovando só o que importa.
</p>

<p align="center">
  <img alt="Next.js" src="https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white" />
  <img alt="Fastify" src="https://img.shields.io/badge/Fastify-5-000000?logo=fastify&logoColor=white" />
  <img alt="Prisma" src="https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma&logoColor=white" />
  <img alt="Mastra" src="https://img.shields.io/badge/Mastra-agentes-FF2E88" />
  <img alt="Turborepo" src="https://img.shields.io/badge/Turborepo-monorepo-EF4444?logo=turborepo&logoColor=white" />
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white" />
</p>

## A ideia

A referência é o [**OpenBot**](https://github.com/nightly-labs/openbot), um workspace local-first de colegas de IA
persistentes, cada um com workspace, fila e mensagens entre agentes. A inspiração vem da **Capricorn** de _Cyberpunk: Edgerunners_: uma IA feita de muitas mentes numa só. Aqui, essas mentes são
agentes organizados como uma empresa:

```
Empresa → Equipes → Squads → Agentes
```

A **Capri** já vem contratada como Diretoria. Você pede, ela monta o plano, os líderes de squad distribuem as
tarefas e os agentes trabalham em paralelo, cada plano numa `git worktree` própria.

> **OpenBot vs. Capricorn.** O OpenBot é um bom lugar para conviver com colegas de IA, com acesso total e sem pedir
> aprovação a cada ação. O Capricorn testa como **governar uma empresa deles**: hierarquia, permissões por rank e
> aprovação humana no meio. A análise completa está em [`docs/referencia-openbot.md`](docs/referencia-openbot.md).

## Como funciona

|                                                                         |                                                                                       |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| **1. Monte a equipe.** Contrate por função e organize em squads.        | <img src="docs/img/equipes.png" alt="Organograma de equipes e squads" />              |
| **2. Peça à Capri.** Ela devolve um plano com aceite e dependências.    | <img src="docs/img/plano.png" alt="Plano proposto pela Capri com grafo de tarefas" /> |
| **3. Aprove o que é sensível.** Pedidos chegam na "Sua vez", com prazo. | <img src="docs/img/sua-vez.png" alt="Pedido de permissão na Sua vez" />               |
| **4. Acompanhe no feed.** Toda conversa entre agentes fica registrada.  | <img src="docs/img/feed.png" alt="Feed do projeto com as threads dos agentes" />      |
| **5. Contrate por função.** Nome, rosto e personalidade são sorteados.  | <img src="docs/img/contratar.png" alt="Fluxo de contratação de agentes" />            |

## Destaques

- **Claude Code em modo não interativo.** O runner executa `claude -p` em stream, sem chave da Anthropic em lugar
  nenhum: vale o login do terminal.
- **Permissões por rank.** Recruta lê, Operador edita, Especialista roda comandos, Elite faz push, Lenda faz merge.
  A matriz é editável por projeto, com exceções "Sempre para {agente}".
- **Sua vez.** Ações sensíveis viram pedidos de aprovação que expiram em 24 h, com janela de 30 s para desfazer.
- **Planos com máquina de estados.** Tarefas com critério de aceite, dependências, até 2 retrabalhos, passo
  automático de **Verificar** (por quem não escreveu o código) e de **Documentar**.
- **Feed do projeto.** Threads por tarefa, menções com `@` e nenhum canal escondido.
- **Limites de gasto** por empresa e por squad, com aviso em 80% e pausa em 100%.
- **Arquitetura hexagonal** na API e no runner, com ESLint barrando imports entre camadas e **100% de cobertura**
  nos pacotes de domínio.

## Arquitetura

```
apps/
  web/      Next.js 16 · TanStack Query · Tailwind + shadcn · next-intl (pt-BR, en, es)
  api/      Fastify 5 · CASL · WebSocket do runner · máquina de estados dos planos
  runner/   roda no seu computador: Mastra + Claude Code (claude -p) + git worktree
packages/
  agents/ auth/ authz/ database/ design-tokens/ env/ mailer/
config/     eslint · prettier · typescript · vitest · playwright · commitlint · husky
```

O **runner** liga o seu computador à nuvem por WebSocket. A nuvem só manda comandos; nunca recebe credencial de
modelo nem de banco. Mais detalhes em [`docs/produto.md`](docs/produto.md) e no
[design dos agentes](docs/superpowers/specs/2026-11-26-agentes-design.md).

## Rodando localmente

Requisitos: Node 24, Docker e o [Claude Code](https://claude.com/claude-code) logado no terminal.

```bash
cp .env.example .env            # gere os segredos com: openssl rand -base64 32
docker compose up -d            # Postgres na porta 5433
npm install
npm run db:migrate -w @capricorn/database
npm run dev                     # web em :3000 e api em :3333
```

Em outro terminal, ligue o runner ao seu computador:

```bash
npm run cli -w @capricorn/runner -- login
npm run cli -w @capricorn/runner -- start
```

No app, crie a conta, confirme o e-mail (em desenvolvimento o link aparece no log da API), crie a empresa e use
**Abrir pasta** para escolher um projeto com git.

## Qualidade

```bash
npm run lint && npm run check-types && npm test    # turbo run
npm run test:e2e                                    # Playwright
```

Commits seguem [Conventional Commits](https://www.conventionalcommits.org) (`npm run commit`), com Husky,
lint-staged e commitlint. O CI roda format, lint, tipos, testes e build.

## Design

A identidade, o design system e cada tela, com todos os estados, nasceram no **Paper** antes do código. Os tokens
moram em `packages/design-tokens`. O tema padrão é claro; o Night City
(escuro) está no seletor de tema.

## Status

Projeto de estudo em andamento. O fluxo de ponta a ponta funciona: cadastro, empresa, abrir pasta, equipe,
pedido à Capri, plano e agentes escrevendo código numa worktree própria.
