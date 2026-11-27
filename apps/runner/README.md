# @capricorn/runner

Runner local dos agentes, em arquitetura hexagonal (ports & adapters). Roda no
computador do usuário: executa o Claude Code (`claude -p`, em stream e somente
leitura), o Mastra e a conexão por WebSocket com a nuvem.

## Rodando em desenvolvimento

```bash
npm install                            # na raiz do repo
npm test -w @capricorn/runner          # specs
npm run test:cov -w @capricorn/runner  # specs + cobertura (100%)
npm run cli -w @capricorn/runner -- --help    # CLI pelo tsx (comandos interativos)
npm run dev -w @capricorn/runner              # tsx watch do `start`: religa a cada mudança
npm run build -w @capricorn/runner && npm run start -w @capricorn/runner -- start
```

`start` roda `node dist/...`. O `@capricorn/agents` exporta `.ts`: funciona porque o
Node 24 remove os tipos de arquivos `.ts` fora de `node_modules` (o workspace é um
symlink para `packages/agents`). Instalado como pacote (dentro de `node_modules`),
isso não vale e o agents precisaria ser compilado.

## CLI `capricorn-runner`

```bash
capricorn-runner login                 # e-mail, código do e-mail e, se a conta pedir, o do app
capricorn-runner keys set anthropic    # sem eco no terminal; ou: echo "$KEY" | ... keys set anthropic
capricorn-runner projects add . --company <companyId> --name "Site"
capricorn-runner start                 # liga à nuvem; Ctrl+C para sair
```

- `login` entra como "Runner · <hostname>" (`/auth/login/code/request`,
  `/auth/login/code/verify` e `/auth/2fa/verify`). O refresh token fica só no keychain;
  o access token, só em memória.
- `projects add` cria o projeto na API (`POST /companies/:companyId/projects`) e grava
  a pasta (caminho absoluto) em `~/.capricorn/runner.json`.
- `start` conecta em `ws(s)://<api>/runners/connect`, manda o `runner.hello`, responde
  os `chat.message` em stream (no máximo 3 ao mesmo tempo) e atende `run.cancel`.

## Claude Code: autenticação

O runner **não lê o `.env` do repositório** nem recebe credencial do banco ou da API:
a configuração vem de `~/.capricorn/runner.json` e as chaves, do keychain. O `claude`
roda só com uma allowlist do ambiente (`PATH`, `HOME`, `USER`, `LOGNAME`, `SHELL`,
`LANG`, `LC_*`, `TMPDIR`, `TERM`, `XDG_*` e, no Windows, `APPDATA`, `LOCALAPPDATA`,
`USERPROFILE`, `SystemRoot`); qualquer outra variável (como `ANTHROPIC_*`,
`CLAUDE_CODE_*` ou `DATABASE_URL`) fica de fora.

O runner **não guarda nem injeta credencial da Anthropic**. O login do Claude
Code é feito só pelo terminal (`claude`), e o runner confere com
`claude auth status --json`. Sem login, a execução é recusada com
"Faça login no Claude Code pelo terminal".

Nesta fase o `claude` roda com `--permission-mode dontAsk --allowedTools Read,Grep,Glob`
e nunca com `--dangerously-skip-permissions`.

## Sandbox

`sandbox/Dockerfile` descreve o container descartável onde o Claude Code pode
executar tarefas, sem credenciais do host.
