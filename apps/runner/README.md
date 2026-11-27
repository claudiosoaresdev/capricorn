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
  os `chat.message` em stream (no máximo 3 ao mesmo tempo), montando o agente pelo resumo
  que vem em cada um, e atende `run.cancel`.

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

## Agentes: pensamento, trabalho e memória

O runner não tem agente fixo: monta **qualquer agente** (a Capri inclusive) pelo resumo
(`agent`, um `AgentBrief`) que chega em cada `chat.message`. O resumo traz nome, função,
setor, responsabilidades, personalidade, rank, squad, os dois modelos e o perfil da memória.

- **Pensamento:** o `Agent` do Mastra usa como modelo o próprio Claude Code em modo
  não interativo (`ai-sdk-provider-claude-code`), com o login do terminal, no alias do
  CLI do `modelId` do resumo (`haiku-5.5` → `haiku`, `sonnet-5.5` → `sonnet`,
  `opus-5.5` → `opus`). O system prompt é `buildAgentInstructions(brief)`, de
  `@capricorn/agents` (identidade, personalidade, regras fixas e perfil da memória).
  Esse `claude` do cérebro é o do `PATH` (o mesmo do `claude auth status`), roda
  **sem nenhuma ferramenta embutida** (`tools: []`), com só
  `mcp__capricorn__claude_code` e `mcp__capricorn__update_profile` liberadas,
  `permissionMode: 'dontAsk'`, sem pedidos de permissão, sem carregar configurações
  do disco nem outros MCPs, sem gravar a sessão em `~/.claude/projects` e com o mesmo
  ambiente limpo (allowlist acima; o provider herdaria `ANTHROPIC_*`, `CLAUDE_*`,
  `AWS_*` e `GOOGLE_*`, e o runner as remove).
- **Trabalho:** a tool `claude_code` chega ao cérebro por um servidor MCP em
  processo (`createAiSdkMcpServer`) e roda o `claude -p` em stream, só leitura, com
  `--model` no alias do `workModelId` do resumo. As ferramentas que ele usa aparecem
  no chat com resumo em pt-BR.
- **Memória:** a tool `update_profile`, no mesmo servidor MCP, recebe o perfil inteiro
  (`company`, `people`, `work`; até 20 itens de até 200 caracteres) e o runner manda
  para a nuvem um `agent.profile { runId, agentId, profile }` pelo outbox (com `ack` e
  reenvio, como os `run.*`), antes do `run.finished`. Entrada inválida volta para o
  agente como texto de erro e não quebra a resposta do chat; quem grava (e confere se
  o run é daquele agente) é a API.
- No fim da resposta, o custo é a soma do `total_cost_usd` do cérebro e o das
  chamadas da tool (estimativa: o login é por assinatura), e os tokens também somam
  as duas camadas.

Nesta fase o `claude` da tool roda com `--permission-mode dontAsk --allowedTools Read,Grep,Glob
--tools Read,Grep,Glob --setting-sources ""`: só as ferramentas de leitura são oferecidas e nenhuma
configuração do disco (hooks, env ou permissões do projeto ou do usuário) é carregada; o login do
terminal continua valendo. O do cérebro não tem ferramenta embutida nenhuma e usa as instruções do
agente como system prompt. Nenhum dos dois roda com
`--dangerously-skip-permissions`.

## Abrir projeto pela web

A web abre um projeto por pedidos que a API manda ao runner: `folder.pick` (abre o seletor de pastas do
sistema: `osascript` no macOS, PowerShell no Windows, `zenity` no Linux), `folder.inspect` (lê a pasta: git,
stack, comandos, regras e segredos) e `project.link` (grava projeto → pasta em `~/.capricorn/runner.json`,
trocando a entrada do mesmo projeto ou da mesma pasta). Cada um responde com um `runner.reply` (`ok: true` com
`data`, ou `ok: false` com `code` e `message`) pelo outbox. Códigos: `picker_unavailable`, `picker_failed`,
`folder_not_found`, `inspect_failed`, `link_failed`. Esses pedidos não são reenviados no `runner.hello`.

O caminho é guardado na forma canônica: `~` vira a pasta da pessoa e o caminho passa por `path.resolve` (sem
separador no fim, menos na raiz `/`). A inspeção devolve esse caminho e a ligação o grava, então a web, a API e o
`runner.json` comparam sempre o mesmo texto. Pasta sem permissão (`EACCES`, ou `EPERM` da Privacidade do macOS)
volta como `readable: false`. O git da inspeção roda como `git -c core.fsmonitor=false -c core.hooksPath=/dev/null
-C <pasta> …` (argumentos, sem shell), para que a config do repositório não execute código.

O `claude -p` roda com `--disallowedTools "Read(./.env)" "Read(./.env.*)" "Read(**/.env)" "Read(**/.env.*)"`:
nega o `.env` na raiz do projeto e em qualquer subpasta (por exemplo `apps/api/.env`). A flag é variádica, por
isso vem antes de outra flag e nunca por último. Segundo a documentação do Claude Code, as regras `Read` valem
para as ferramentas embutidas de leitura (Read, Grep, Glob) em regime de melhor esforço, não como garantia: ainda
falta confirmar ao vivo, com o `claude` instalado (2.1.x), que o Grep e o Glob também respeitam a negação.

## Sandbox

`sandbox/Dockerfile` descreve o container descartável onde o Claude Code pode
executar tarefas, sem credenciais do host.
