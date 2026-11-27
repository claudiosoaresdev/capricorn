# @capricorn/runner

Runner local dos agentes, em arquitetura hexagonal (ports & adapters). Roda no
computador do usuário: executa o Claude Code (`claude -p`, em stream e somente
leitura) e, nas próximas tarefas, o Mastra e a conexão por WebSocket com a nuvem.

## Rodando em desenvolvimento

```bash
npm install                          # na raiz do repo
npm test -w @capricorn/runner        # specs
npm run test:cov -w @capricorn/runner # specs + cobertura (100%)
npm run dev -w @capricorn/runner     # ponto de entrada (CLI) chega na Task 6
```

O ponto de entrada (`src/adapters/inbound/cli/main.ts`) e o `bin`
`capricorn-runner` entram junto com a CLI.

## Claude Code: autenticação

O runner **não guarda nem injeta credencial da Anthropic**. O login do Claude
Code é feito só pelo terminal (`claude`), e o runner confere com
`claude auth status --json`. Sem login, a execução é recusada com
"Faça login no Claude Code pelo terminal".

Nesta fase o `claude` roda com `--permission-mode dontAsk --allowedTools Read,Grep,Glob`
e nunca com `--dangerously-skip-permissions`.

## Sandbox

`sandbox/Dockerfile` descreve o container descartável onde o Claude Code pode
executar tarefas, sem credenciais do host.
