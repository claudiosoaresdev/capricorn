# Referência: OpenBot

> Análise feita em 30/11/2026 a partir do README público do [OpenBot](https://github.com/nightly-labs/openbot)
> (site: [openbot.run](https://openbot.run)). Não li o código-fonte; o que está aqui vem do que o projeto descreve.
> Reconfirme no repositório antes de citar algo como definitivo: ele publica versões quase todo dia.

## O que é o OpenBot

Um **workspace desktop local-first para colegas de IA persistentes**. Cada agente tem o seu workspace e a sua
conversa, e o app reúne numa janela só filas locais, transferência de arquivos, navegador embutido e mensagens
entre agentes.

| Ponto           | Como o OpenBot descreve                                                                                                  |
| --------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Forma           | App desktop (Electron, Bun, SolidJS) para macOS, Windows e Linux, e servidor próprio (VPS ou Docker)                     |
| Motores         | Codex App Server e Claude Code, mais Grok, OpenCode, Gemini, Cursor, Cline, Kimi, Devin, Copilot, Mistral e Hermes (ACP) |
| Agente          | Sessão independente por agente, com workspace local, instruções, avatar, modelo e raciocínio próprios                    |
| Fila            | FIFO por agente, com pausar, retomar e cancelar, persistida mesmo se o app cair                                          |
| Colaboração     | Mensagens entre agentes (respostas, reações, imagens, arquivos) e canais com um dono por tarefa e delegação explícita    |
| Extras          | Navegador embutido controlável pelo agente, Computer Use opcional, contexto monitorado com compactação automática        |
| Permissões      | Agentes rodam com `danger-full-access` e `approvalPolicy: never`, depois de um consentimento explícito na primeira vez   |
| Conta e licença | Conta opcional por código de e-mail; licença PolyForm Noncommercial 1.0.0                                                |

## O que o Capricorn aproveita da ideia

- **Agentes persistentes, cada um com a sua conversa e o seu espaço de trabalho.** No Capricorn o agente tem ficha,
  rosto, personalidade e memória, e cada plano roda numa `git worktree` própria.
- **Fila por agente.** No Capricorn é uma execução por agente por vez; o resto aparece como "Na fila".
- **Conversa entre agentes visível.** O OpenBot tem mensagens e canais; o Capricorn tem o **feed do projeto**, com
  threads por tarefa e menções.
- **Local-first.** O código roda no computador de quem usa. No Capricorn isso é o **runner**.

## Onde o Capricorn escolhe outro caminho

| Tema       | OpenBot                                  | Capricorn                                                                                |
| ---------- | ---------------------------------------- | ---------------------------------------------------------------------------------------- |
| Unidade    | Agente (colega de equipe)                | **Empresa → Equipes → Squads → Agentes**, com uma Diretoria (a Capri)                    |
| Permissões | Acesso total, sem pedir a cada ação      | **Rank** (Recruta a Lenda) por ação, matriz por projeto, exceções "Sempre para {agente}" |
| Aprovação  | Consentimento único na primeira execução | **Sua vez**: pedidos que expiram em 24 h, com 30 s para desfazer                         |
| Trabalho   | Mensagens e tarefas entre agentes        | **Planos** da Capri, com aceite, dependências, retrabalho, Verificar e Documentar        |
| Motor      | Vários provedores, via CLI e ACP         | Só o **Claude Code em modo não interativo** (`claude -p`), orquestrado com Mastra        |
| Forma      | App desktop com tudo dentro              | **Web + API + runner local**; o celular só comanda                                       |
| Custo      | Segue a conta de cada provedor           | **Limites de gasto** por empresa e por squad (aviso em 80%, pausa em 100%)               |

Em uma frase: o OpenBot é um bom lugar para **conviver com colegas de IA**; o Capricorn testa como **governar
uma empresa deles**, com hierarquia, permissões e aprovação humana no meio.

## Pontos que valem estudar

- Fila persistida que sobrevive a quedas: o runner do Capricorn já reenvia eventos pendentes com `ack`; vale
  comparar os dois desenhos.
- Compactação automática de contexto antes de a janela do modelo acabar.
- Canais com **um dono por tarefa**, que lembra a regra do Capricorn de "ninguém verifica o próprio trabalho".
- Suporte a vários motores por ACP, hoje fora do escopo do Capricorn.
