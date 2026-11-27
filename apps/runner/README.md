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
a configuração vem de `~/.capricorn/runner.json` e o refresh token, do keychain. O `claude`
roda só com uma allowlist do ambiente (`PATH`, `HOME`, `USER`, `LOGNAME`, `SHELL`,
`LANG`, `LC_*`, `TMPDIR`, `TERM`, `XDG_*` e, no Windows, `APPDATA`, `LOCALAPPDATA`,
`USERPROFILE`, `SystemRoot`); qualquer outra variável (como `ANTHROPIC_*`,
`CLAUDE_CODE_*` ou `DATABASE_URL`) fica de fora.

O runner **não guarda nem injeta credencial da Anthropic** (não há chave da API da
Anthropic em lugar nenhum). O login do Claude Code é feito só pelo terminal
(`claude`), e o runner confere com `claude auth status --json`. Sem login, a
execução é recusada com "Faça login no Claude Code pelo terminal". Esse login vale
para as duas camadas abaixo.

## Capri: pensamento e trabalho

- **Pensamento:** o `Agent` do Mastra usa como modelo o próprio Claude Code em modo
  não interativo (`ai-sdk-provider-claude-code`, modelo `sonnet`), com o login do
  terminal. Esse `claude` do cérebro é o do `PATH` (o mesmo do `claude auth status`),
  roda **sem nenhuma ferramenta embutida** (`tools: []`), com só
  `mcp__capricorn__claude_code` liberada, `permissionMode: 'dontAsk'`, sem pedidos
  de permissão, sem carregar configurações do disco nem outros MCPs, sem gravar a
  sessão em `~/.claude/projects` e com o mesmo ambiente limpo (allowlist acima; o
  provider herdaria `ANTHROPIC_*`, `CLAUDE_*`, `AWS_*` e `GOOGLE_*`, e o runner as
  remove).
- **Trabalho:** a tool `claude_code` chega ao cérebro por um servidor MCP em
  processo (`createAiSdkMcpServer`) e roda o `claude -p` em stream, só leitura. As
  ferramentas que ele usa aparecem no chat com resumo em pt-BR.
- No fim da resposta, o custo é a soma do `total_cost_usd` do cérebro e o das
  chamadas da tool (estimativa: o login é por assinatura), e os tokens também somam
  as duas camadas.

Nesta fase o `claude` da tool roda com `--permission-mode dontAsk --allowedTools Read,Grep,Glob
--tools Read,Grep,Glob --setting-sources ""`: só as ferramentas de leitura são oferecidas e nenhuma
configuração do disco (hooks, env ou permissões do projeto ou do usuário) é carregada; o login do
terminal continua valendo. O do cérebro não tem ferramenta embutida nenhuma e usa as instruções da
Capri como system prompt. Nenhum dos dois roda com
`--dangerously-skip-permissions`.

## Sandbox

`sandbox/Dockerfile` descreve o container descartável onde o Claude Code pode
executar tarefas, sem credenciais do host.
