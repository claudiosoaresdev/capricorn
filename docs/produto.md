# Capricorn · Regras de produto

> v1 · 23/11/2026 · decidido por Claudio Soares em sessão de perguntas (grill me).
> Atualizado em 29/11/2026: edição de permissões (matriz do projeto e exceções).
> O visual mora em [`DESIGN.md`](../DESIGN.md); as fichas de cada funcionalidade em
> [`docs/funcionalidades/`](funcionalidades/). Mudou uma regra aqui? Mude a tela e o código no mesmo PR.

Capricorn é um app para orquestrar agentes de IA como uma empresa: **Empresa → Equipes → Squads → Agentes**.
A empresa é "quem"; o **projeto** (uma pasta local com git) é "onde".

## Onde roda

- **Computador (Mac e PC)**: onde moram as pastas e onde os agentes trabalham. As chaves dos fornecedores de
  modelo ficam guardadas aqui, nunca na nuvem.
- **Celular**: só comanda — aprova, conversa, troca de projeto. Não abre pasta nova.
- **Web**: fora da v1.
- **Computador desligado ou dormindo**: os agentes param. O celular mostra "Computador desligado · {n} agentes
  parados". Dá para aprovar mesmo assim; a ação roda quando o computador voltar.

## Primeira vez

1. Criar a empresa (nome).
2. A **Capri** já vem contratada como Diretoria (rank Lenda).
3. Abrir a primeira pasta: Pasta → Detecção → Permissões.
4. A Capri lê o projeto e propõe as primeiras fichas e um primeiro squad, para você aprovar.

## Pessoas e papéis

| Papel  | Pode                                                                                                      |
| ------ | --------------------------------------------------------------------------------------------------------- |
| Dono   | Tudo, inclusive cobrança.                                                                                 |
| Admin  | Aprova qualquer pedido, mexe em permissões e exceções, contrata, muda limites, trava rank, escolhe Lenda. |
| Membro | Aprova pedidos dos projetos de que faz parte; só vê esses projetos.                                       |

Cada projeto tem uma lista de **membros**. Dono e Admin veem todos os projetos.

## Agentes

- **Contratação**: Dono ou Admin contratam. A Capri (Lenda) também pode contratar e montar squads, mas cada
  contratação dela chega como **Sua vez** para alguém aprovar.
- Todo agente nasce **Recruta**, com o rosto sorteado na contratação e fixo para sempre
  (`agentIconFor` em `@capricorn/design-tokens`).
- **Modelos**: vários fornecedores (opus, sonnet, haiku, gpt, glm, kimi, deepseek…). Cada empresa conecta os
  que quiser. Cada modelo tem um **rank mínimo** numa tabela da empresa, editável. O agente troca de modelo
  dentro do que o rank permite; o que está acima aparece travado, nunca some.

## Rank

| Rank             | Nota   | Padrão de permissão      |
| ---------------- | ------ | ------------------------ |
| ▮ Recruta        | 0–49   | Lê                       |
| ▮▮ Operador      | 50–69  | Edita                    |
| ▮▮▮ Especialista | 70–84  | Roda comandos            |
| ▮▮▮▮ Elite       | 85–94  | Faz push                 |
| ▮▮▮▮▮ Lenda      | 95–100 | Faz merge e monta planos |

- **Nota** (últimas 30 tarefas): 40% PR aprovado sem retrabalho · 25% testes verdes · 20% tempo comparado com a
  estimativa · 15% custo por tarefa. Agente novo só ganha nota depois de **10 tarefas**.
- **Sobe sozinho até Elite.** **Lenda** só por escolha de Dono ou Admin, e no máximo **um por empresa** (a
  Diretoria).
- **Cai** só se a nota ficar abaixo do mínimo por **5 tarefas seguidas**. A queda aparece como uma linha
  discreta na conversa (sem a tela de rank up). Exceções de permissão acima do novo rank caem junto.
- **Travar rank**: só Dono ou Admin.

## Permissões

- O padrão é por rank (tabela acima).
- **Matriz do projeto**: Dono e Admin editam, por rank, **Lê / Edita / Comandos / Push**. Cada célula é **✓ pode**
  (vale mesmo acima do padrão do rank), **! pede Sua vez** ou **— não pode**. **Merge**, **Planos** e **Contratar**
  seguem o rank; Contratar sempre pede Sua vez.
- **Exceção** ("Sempre para {agente} neste projeto"): vale para um agente, numa ação, só naquele projeto. Dono ou
  Admin dão no cartão de aprovação ou na tela de Permissões do projeto. Ganha do **—** enquanto o agente tiver o
  rank que tinha quando a exceção foi dada ou mais; pode ser revogada; cai sozinha se o agente perder rank.
- As mudanças valem na **próxima execução** do agente; pedidos de permissão feitos durante uma execução já usam a
  regra nova.

## Aprovações ("Sua vez")

- O pedido vai para **todas as pessoas que podem aprovar** naquele projeto. O primeiro que decide resolve; os
  outros veem "Ana aprovou às 18h40. Nada para fazer aqui."
- **Expira em 24 h**, com aviso em 20 h. Se a ação era opcional, o agente segue sem ela. Se o plano depende dela,
  o passo vira **Pausado · "Sem aprovação"** até alguém retomar.
- **Desfazer** vale por 30 s **ou até a ação começar a rodar**, o que vier primeiro. Depois, voltar atrás é um
  pedido novo ao agente (por exemplo, reverter o push).
- No celular, **Sua vez lista pedidos de todos os projetos**; o resto do app mostra só o projeto atual.

## Dinheiro e limites

- A empresa tem um **limite mensal**; cada squad pode ter o seu.
- Em **80%**: aviso "Atenção". Em **100%**: os agentes pausam com "Sem crédito".
- Só Dono ou Admin mudam limite.

## Funcionalidades (fichas)

- Toda funcionalidade tem uma ficha em `docs/funcionalidades/{nome}.md`, no repo do projeto.
- Todo plano termina com o passo automático **Documentar**, que escreve ou atualiza a ficha. Plano sem esse
  passo **não fecha como Concluído**.
- **Critério de aceite verificado** = teste automatizado **ou** revisão de um agente **Especialista ou acima que
  não escreveu o código**. Ninguém verifica o próprio trabalho.
- **Desatualizada** é calculada: ficha No ar com commits nos arquivos ligados depois da última verificação
  (`resolveFeatureStatus`).
- A Capri sempre cita a ficha de onde tirou a resposta.

## Terminais

"Neste projeto › Terminais" lista as sessões de linha de comando dos agentes no projeto (CLI, branch, status).
Você abre uma sessão para **assistir** ao vivo (só leitura: os agentes rodam o `claude -p`, sem terminal
interativo). Para intervir, use **Intervir**: a orientação vai para o chat do agente e entra no próximo turno dele.

## Histórico da empresa

Registro só de leitura, para Dono e Admin: toda aprovação e recusa, exceções de permissão, mudanças de rank e
de limite — com quem fez e quando.

## Notificações

| Avisa no celular e no computador           | Só dentro do app            |
| ------------------------------------------ | --------------------------- |
| Sua vez · Falhou · rank up · 80% do limite | Plano concluído · PR aberto |

Cada pessoa pode silenciar por projeto.

## Tema

Claro por padrão. Cada pessoa pode trocar para Night City (escuro) ou seguir o sistema operacional no seletor de tema.

## Idioma e nomes

Documentos e textos de tela em português do Brasil. Nomes no código em inglês (`featureStatuses`, `ApprovalCard`).
