# @capricorn/runner

Runner local dos agentes, em arquitetura hexagonal (ports & adapters). Roda no
computador do usuário: executa o Claude Code (`claude -p`, em stream, com as
permissões do projeto), o Mastra e a conexão por WebSocket com a nuvem.

## Rodando em desenvolvimento

```bash
npm install                            # na raiz do repo
npm test -w @capricorn/runner          # specs
npm run test:cov -w @capricorn/runner  # specs + cobertura (100%)
npm run cli -w @capricorn/runner -- --help    # CLI pelo tsx (comandos interativos)
npm run dev -w @capricorn/runner              # node --watch (+ tsx) do `start`: religa a cada mudança
npm run build -w @capricorn/runner && npm run start -w @capricorn/runner -- start
```

`start` roda `node dist/...`. O `@capricorn/agents` exporta `.ts`: funciona porque o
Node 24 remove os tipos de arquivos `.ts` fora de `node_modules` (o workspace é um
symlink para `packages/agents`). Instalado como pacote (dentro de `node_modules`),
isso não vale e o agents precisaria ser compilado.

O `dev` usa `node --watch` e não `tsx watch`: pelo `npm run dev` da raiz (turbo), o Ctrl+C
chega duas vezes ao watcher (grupo de processos e repasse do npm), e o `tsx watch` mata o
runner à força no segundo sinal. Com isso as execuções que esperam a Sua vez não terminavam
como `failed` e a fila de eventos não era esvaziada.

## CLI `capricorn-runner`

```bash
capricorn-runner login                 # e-mail, senha (sem eco) e, se a conta pedir, o código do app
capricorn-runner login --code         # alternativa: código enviado por e-mail (em vez da senha)
capricorn-runner projects add . --company <companyId> --name "Site"
capricorn-runner start                 # liga à nuvem; Ctrl+C para sair
```

- `login` entra como "Runner · <hostname>" com e-mail e senha (`POST /auth/login`, a senha é
  digitada sem eco e nunca é guardada nem mostrada). `login --code` usa o código do e-mail
  (`/auth/login/code/request` e `/auth/login/code/verify`). Em ambos, se a conta tem duas
  etapas, vem a segunda (`/auth/2fa/verify`). O refresh token fica só no keychain; o access
  token, só em memória.
- `projects add` cria o projeto na API (`POST /companies/:companyId/projects`) e grava
  a pasta (caminho absoluto) em `~/.capricorn/runner.json`.
- `start` conecta em `ws(s)://<api>/runners/connect`, manda o `runner.hello`, responde
  os `chat.message` e executa os `task.assign` (passos de plano) em stream (no máximo 3 ao
  mesmo tempo e uma execução por agente), montando o agente pelo resumo que vem em cada um, e
  atende `run.cancel`.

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
  processo (`createAiSdkMcpServer`) e roda o `claude -p` em stream, com as permissões
  do projeto (ver "Permissões"), com `--model` no alias do `workModelId` do resumo.
  As ferramentas que ele usa aparecem no chat com resumo em pt-BR ("Lendo src/a.ts",
  "Editando src/a.ts", "Rodando npm test", com o caminho relativo à pasta do projeto).
- **Memória:** a tool `update_profile`, no mesmo servidor MCP, recebe o perfil inteiro
  (`company`, `people`, `work`; até 20 itens de até 200 caracteres) e o runner manda
  para a nuvem um `agent.profile { runId, agentId, profile }` pelo outbox (com `ack` e
  reenvio, como os `run.*`), antes do `run.finished`. Entrada inválida volta para o
  agente como texto de erro e não quebra a resposta do chat; quem grava (e confere se
  o run é daquele agente) é a API.
- No fim da resposta, o custo é a soma do `total_cost_usd` do cérebro e o das
  chamadas da tool (estimativa: o login é por assinatura), e os tokens também somam
  as duas camadas.

O `claude` da tool roda com `--setting-sources ""`: nenhuma configuração do disco (hooks, env ou
permissões do projeto ou do usuário) é carregada; o login do terminal continua valendo. O do cérebro
não tem ferramenta embutida nenhuma e usa as instruções do agente como system prompt. Nenhum dos dois
roda com `--dangerously-skip-permissions` nem `bypassPermissions`.

## Permissões

Cada `chat.message` traz `permissions`: o nível de cada ação (`READ`, `EDIT`, `RUN_COMMAND`, `PUSH`,
`MERGE`) para aquele agente naquele projeto, já resolvido pela nuvem (rank, matriz do projeto e
exceções "Sempre para"). Os níveis:

- `allow` (✓): roda direto.
- `ask` (!): pede a Sua vez e espera a pessoa decidir.
- `deny` (—): recusa na hora, sem pedido.

Só exatamente `allow` libera e só exatamente `ask` pergunta; qualquer outro valor recusa. A ferramenta
vira ação por `actionForTool` (`@capricorn/agents`): `Read`/`Grep`/`Glob` → `READ`, `Edit`/`Write`/
`MultiEdit`/`NotebookEdit` → `EDIT`, `Bash` → `RUN_COMMAND`, `PUSH` (`git … push`) ou `MERGE` (`git … merge`,
`gh pr merge`); ferramenta fora do mapa é recusada. A separação de `PUSH`/`MERGE` no Bash é só uma leitura
estática do texto do comando: um comando disfarçado (`g""it push`, uma variável) ou um script que faz o push
conta como `RUN_COMMAND`, e liberar `RUN_COMMAND` é liberar código arbitrário (inclusive push e merge).
Se a política mudou depois do snapshot (por exemplo, um "Sempre para" no meio da execução), a nuvem responde
ao `approval.requested` na hora pela política de agora, com um `approval.resolved` sem `approvalId`.

**MCP local.** O runner sobe um servidor MCP (Streamable HTTP, sem sessão, resposta por SSE com keepalive)
só em `127.0.0.1`, numa porta livre, com proteção de DNS rebinding (só aceita o `Host` `127.0.0.1:<porta>`).
Cada execução abre uma sessão com um token aleatório no caminho (`/mcp/<token>`) e o `claude -p` da tool roda
com:

```
--permission-mode manual --permission-prompt-tool mcp__capricorn_perm__decide
--mcp-config '{"mcpServers":{"capricorn_perm":{"type":"http","url":"http://127.0.0.1:<porta>/mcp/<token>"}}}'
--strict-mcp-config --tools Read,Grep,Glob,Edit,Write,Bash --allowedTools Read,Grep,Glob
--disallowedTools "Read(./.env)" "Read(./.env.*)" "Read(**/.env)" "Read(**/.env.*)"
```

O `--allowedTools Read,Grep,Glob` só entra quando `READ` é `allow`. Com `READ` em `deny`, o `--disallowedTools`
ganha também `Read(**)`: toda leitura de arquivo é negada sem perguntar, inclusive pelo Bash (`cat`, `grep`,
`sed -n` num arquivo), porque o CLI aplica as regras `Read` às leituras do Bash. É pelo mesmo motivo que o
`.env` continua negado também pelo Bash. **Risco aceito:** com `READ` em `ask`, o Bash só-leitura (`cat a.txt`,
`ls`…) é liberado pelo próprio CLI sem consultar a tool, então o agente ainda pode ler arquivos pelo Bash sem
pedir a Sua vez (o `.env` segue negado). Com `RUN_COMMAND` em `deny` ("—"), o `--disallowedTools` ganha `Bash`:
todo Bash é bloqueado, até o só-leitura que o CLI liberaria sozinho (push e merge também rodam pelo Bash). Com `ask`
("!"), o Bash só-leitura ainda pode rodar sem perguntar — risco aceito, como o `READ` em `ask`. O resto passa pela tool, que responde
`allow`/`deny` na hora ou, em `ask`, manda `approval.requested` (`kind: 'permission'`) para a nuvem e espera o
`approval.resolved` da mesma execução e do mesmo pedido (uma decisão de outra execução, ou repetida, é
ignorada). Uma recusa imediata (nível `deny` ou ferramenta desconhecida) também sai como "Recusado · {resumo} — Sem
permissão neste projeto." para o chat não mostrar a ferramenta como se tivesse rodado (a liberação imediata não gera linha). No chat, a espera sai como `run.tool` "Esperando a Sua vez · {resumo}" e a decisão como
"Liberado · {resumo}" ou "Recusado · {resumo}" (com " — {motivo}" quando há motivo, inclusive
"O pedido expirou."). Nunca `dontAsk` com a tool (ele recusaria sem perguntar) nem
`--dangerously-skip-permissions`.

**`MCP_TOOL_TIMEOUT`.** O Claude Code corta uma chamada de MCP por HTTP em 60 s. O `claude -p` da tool e o
Claude do pensamento (que espera a `claude_code` terminar) recebem `MCP_TOOL_TIMEOUT=90000000` (25 h, mais que
as 24 h do pedido), fora da allowlist do ambiente.

**Cancelar e desligar.** Cancelar a execução recusa as esperas e para o `claude`: termina `cancelled`.
Desligar o runner com uma execução esperando a Sua vez termina essa execução `failed` com "O computador
desligou enquanto esperava a Sua vez."; o pedido continua na Sua vez, mas aprovar depois não reabre a
execução. A execução que espera continua ocupando uma das 3 vagas do runner.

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

## Planos

A nuvem orquestra o plano e manda cada passo como `task.assign` (`role`: `distribute`, `work`, `review`,
`verify`, `document` ou `reply`, com o `prompt` já montado). O runner só executa, com o mesmo ciclo do chat
(`run.started` → `run.finished`, uma execução por agente, permissões e Sua vez):

- **Worktree:** em `~/.capricorn/worktrees/<projeto>/<slug>`, branch `capricorn/plan-<slug>`, uma por plano,
  criada (ou reusada) na primeira execução. A pasta do usuário e a branch atual dele não mudam. O `git` roda sem
  shell, sem hooks nem fsmonitor do repositório, com limite de 2 min por chamada. Projeto sem git termina
  `failed` com "O projeto não usa git: planos precisam de git.". O `reply` fora de plano (sem `workspace`) roda
  na pasta do projeto. As permissões do comando e a negação do `.env` valem na worktree como no chat.
- **Tools:** só as da função (`TASK_ROLE_TOOLS`): `distribute` tem `assign_subtasks` e `feed_post`, `work` e
  `reply` têm `feed_post`, `review` e `verify` têm `complete_task` e `feed_post`, `document` tem `complete_task`.
  Saem pelo outbox, antes do `run.finished`, como `feed.post`, `task.subtasks` e `task.complete` (com o `taskId`
  do comando); o perfil da memória sai como `agent.profile`.
- **Reenvio:** um `task.assign` de um `runId` que está rodando, ou que este processo já terminou (os últimos
  1000), recebe o `ack` e não roda de novo.
- `resumeSessionId` retoma a sessão do Claude Code (`--resume`) na primeira chamada da `claude_code`.

## Sandbox

`sandbox/Dockerfile` descreve o container descartável onde o Claude Code pode
executar tarefas, sem credenciais do host.
