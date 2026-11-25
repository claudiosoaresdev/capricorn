# @capricorn/agent-api

API do agente pessoal em arquitetura hexagonal (ports & adapters). Fastify na
borda; Claude Code (modo não interativo) como executor de tarefas; o cérebro
conversacional é um stub (`EchoAgentBrain`) até o Mastra entrar.

## Rodando

```bash
cp apps/agent-api/.env.example apps/agent-api/.env
npm run dev -w @capricorn/agent-api
```

- `GET /health`
- `POST /messages` `{ "text": "..." }`
- `POST /tasks` `{ "prompt": "...", "allowedTools": ["Read"] }`
- `POST /tasks/:id/approval` `{ "approved": true }`
- `GET /docs` (Swagger UI)

Tarefas só com ferramentas de leitura (`Read`, `Grep`, `Glob`) executam na hora.
Qualquer outra (`Edit`, `Bash`...) fica `pending_approval` até o `POST
/tasks/:id/approval`.

## Estrutura

```
src/
├── domain/        núcleo puro (entidades, value objects, política de risco)
├── application/   casos de uso + portas (inbound/outbound)
├── adapters/
│   ├── inbound/   http (Fastify)
│   └── outbound/  claude-code, mastra, chat, persistence, system
├── config/        env.ts e container.ts (composition root)
├── testing/       fakes usados pelos specs
└── main.ts
```

Regra de dependência: `adapters → application → domain`. O ESLint barra
imports na direção errada (`no-restricted-imports` em `eslint.config.mjs`).

## Qualidade

```bash
npx turbo run lint check-types test build --filter=@capricorn/agent-api
npm run test:cov -w @capricorn/agent-api   # exige 100% de cobertura
```

Specs ficam ao lado do código (`*.spec.ts`). Portas (só tipos), `main.ts` e
`testing/` ficam fora da cobertura.

## Próximos passos

- `MastraAgentBrain` em `adapters/outbound/mastra/` e troca no container.
- Repositório persistente (Prisma) no lugar do `InMemoryTaskRepository`.
- Notificador real (Telegram/Slack) no lugar do `LogNotifier`.
- Adapter inbound de cron (`adapters/inbound/cron/`) para a proatividade.
- Rodar o Claude Code dentro do container de `sandbox/`.
