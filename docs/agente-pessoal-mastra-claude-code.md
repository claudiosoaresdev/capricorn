# Agente pessoal com Mastra + Claude Code: viabilidade e limitações

> Pesquisa feita em 25/11/2026. Fontes majoritariamente imprensa tech e blogs de terceiros; preços e disponibilidade variam entre elas. Reconfirmar nos sites oficiais antes de decidir algo com base neste documento.

## 1. Contexto

Em 2026 surgiu uma categoria de **agentes pessoais sempre ligados**: rodam na nuvem, agem sozinhos, falam com o usuário por chat e, em alguns casos, iniciam o contato.

| Produto                    | Origem              | Resumo                                                                                                                                                                                   |
| -------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Gemini Tasks (antes Spark) | Google              | Tarefas em segundo plano no app Gemini: e-mail, agenda, reservas, ligações (Duplex), compras com Google Pay.                                                                             |
| dots                       | OpenAI              | Agentes sempre ativos no ChatGPT (lançados em 29/09/2026), cada um com computador e navegador na nuvem, 4.000+ apps via plugins.                                                         |
| Claude Duet                | Anthropic           | Agente proativo (preview desde 21/10/2026), manda mensagem primeiro, roda tarefas em VM própria, pede aprovação. Fila de espera, EUA.                                                    |
| Grok Bot                   | xAI                 | Beta de agosto/2026, "colega" em computador de nuvem persistente. Preço incerto.                                                                                                         |
| Meta Muse                  | Meta                | Agente pessoal (08/09/2026), app e WhatsApp, VM segura com agente "Sentinel" que monitora as ações.                                                                                      |
| OpenClaw                   | Open source         | Assistente pessoal ativo por mensageiros, multi-modelo, inclusive local.                                                                                                                 |
| OpenBot                    | Nightly Labs        | Workspace desktop local-first de agentes persistentes (Codex, Claude Code e outros), com filas, mensagens entre agentes e navegador. Ver [referencia-openbot.md](referencia-openbot.md). |
| Hermes Agent               | Nous Research (MIT) | Agente open source com "learning loop": cria skills e mantém modelo do usuário entre sessões.                                                                                            |

Diferença central em relação ao Claude Code no terminal:

| Eixo        | Claude Code no terminal            | Agentes sempre ligados                                |
| ----------- | ---------------------------------- | ----------------------------------------------------- |
| Onde roda   | Máquina local, repositório local   | VM/computador na nuvem ou daemon                      |
| Quando roda | Enquanto a sessão está aberta      | Contínuo, com agenda e iniciativa própria             |
| Interface   | Terminal                           | Chat, WhatsApp, Slack, voz                            |
| Escopo      | Código                             | E-mail, agenda, compras, reservas, CRM etc.           |
| Aprovação   | Usuário aprova comandos e vê diffs | Executa sozinho, pede aprovação só em ações sensíveis |

## 2. Arquitetura proposta

```
Canal (Telegram / Slack / WhatsApp / webhook)
        │
   Mastra (cérebro)
   ├─ Agent: conversa, decide, delega
   ├─ Memory: perfil e histórico (Postgres/LibSQL)
   ├─ Workflows: passos com suspend/resume (aprovação humana)
   ├─ Cron/gatilhos: proatividade
   └─ Tool "run_claude_code"
            │
   claude -p "tarefa" --output-format stream-json
          --allowedTools ... --permission-mode ... --resume <id>
            │
   Sandbox (Docker/VM): repositório, browser, arquivos
```

- **Mastra**: parte de agente pessoal (memória, ferramentas, workflows, gatilhos).
- **Claude Code em modo não interativo (`-p`)**: braço executor (código, arquivos, shell, MCP). Pode ser chamado via `spawn` ou via Agent SDK.
- Se o objetivo for só disparar o Claude Code por chat e cron, o Agent SDK com um bot e um agendador pode bastar. O Mastra compensa com workflows de aprovação, memória própria e múltiplos agentes.

## 3. O que dá para replicar bem (~70%)

| Recurso                | Como fazer                                                |
| ---------------------- | --------------------------------------------------------- |
| Rodar sempre           | Processo em servidor (VPS, Fly, Render) com cron          |
| Falar por chat         | Bot de Telegram/Slack/WhatsApp chamando o agente Mastra   |
| Proatividade           | Cron que roda agente de triagem e avisa se achar algo     |
| Pedir aprovação        | Workflow Mastra com suspend/resume e botão no chat        |
| Memória persistente    | Mastra Memory                                             |
| Computador próprio     | Container com Claude Code, Playwright MCP e volume        |
| Conectores             | MCP servers (Gmail, Calendar, Linear etc.)                |
| Continuar tarefa longa | `claude -p --resume <session_id>`, id guardado na memória |

## 4. Limitações: o que NÃO dá para replicar (~30%)

| Recurso                                                             | Motivo                                                                                                                                                        |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Ligar para lojas (Duplex, dots por voz)**                         | Exige telefonia e voz em tempo real. Dá para simular com Twilio + STT/TTS, mas é caro e frágil.                                                               |
| **Compras e pagamentos (Google Pay, Visa/Mastercard, Stripe Link)** | Fornecedores têm acordos com bandeiras e tokens de pagamento para agentes. Sozinho, só dá para fazer "me avise e eu pago". A IA também não deve ver o cartão. |
| **Sites que bloqueiam bots**                                        | Amazon já bloqueou o Muse. Captcha e anti-bot barram mais ainda quem não tem IP e fingerprint de big tech.                                                    |
| **Modelo afinado para computer-use**                                | Eles usam modelos treinados para agir no computador. Via `-p` o browser fica a cargo do Playwright MCP, menos polido.                                         |
| **Integração nativa do sistema**                                    | Duet no iOS, Muse no WhatsApp oficial, Gemini no Android/Gmail. Você terá um bot de mensageiro, sem app nativo com push e acesso profundo.                    |

## 5. Ressalvas: possível, mas com custo

| Recurso                                                                             | Ressalva                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Segurança** (monitor Sentinel, classificador de vazamento, agente sem ver senhas) | Dá para usar container, permissões mínimas e um segundo agente revisor, mas o isolamento não chega ao nível deles. O risco é seu.                                                         |
| **Proatividade que acerta a urgência**                                              | O cron é simples. Calibrar quando interromper sem virar spam exige ajuste contínuo. O próprio Duet admite errar nisso.                                                                    |
| **Conectores**                                                                      | Há MCPs prontos para o básico. Os demais exigem OAuth, renovação de token e manutenção. Não existe a escala de 4.000–6.000 conectores.                                                    |
| **Memória de longo prazo**                                                          | Mastra Memory resolve o básico. Evitar que vire lixo após meses exige curadoria e resumos.                                                                                                |
| **Confiabilidade 24/7**                                                             | Processos longos travam, estouram contexto e perdem sessão. Será necessário `pm2`/systemd, retry e logs.                                                                                  |
| **Cobrança**                                                                        | `claude -p` na assinatura costuma funcionar para uso pessoal, mas cron proativo consome o limite rápido. Para produto ou terceiros, usar API key. Conferir os termos atuais da Anthropic. |

## 6. Pontos técnicos críticos

1. **Sandbox obrigatório.** Container descartável e `--allowedTools` restrito. Nunca usar `--dangerously-skip-permissions` fora de sandbox.
2. **Prompt injection.** E-mails e páginas lidos pelo agente são vetor de ataque. Não dar ao mesmo agente acesso de leitura a conteúdo não confiável e de escrita em ações sensíveis sem aprovação.
3. **Aprovações no modo `-p`.** Não há prompt interativo. Definir permissões antes, ou usar hook/MCP de permissão do SDK para enviar o pedido ao chat e aguardar o "sim".
4. **Custo.** Triagem proativa com modelo barato (Haiku); modelo maior só quando for agir.
5. **Observabilidade.** Salvar o `stream-json` de cada execução para depurar o que o agente fez sozinho.

## 7. Ordem de construção sugerida

1. Bot de Telegram → agente Mastra → tool que roda `claude -p` em container → devolve o resultado.
2. Memória e `--resume` para conversas contínuas.
3. Workflow com aprovação antes de ações sensíveis.
4. Cron proativo (resumo da manhã, triagem de e-mail).
5. Conectores via MCP, um de cada vez, **leitura primeiro, escrita depois**.

## 8. Conclusão

Para projeto pessoal, o que falta é principalmente **telefone, pagamento e polimento nativo**: infraestrutura e acordos comerciais, não inteligência. O núcleo (conversar, lembrar, agendar, rodar código e tarefas, pedir aprovação) é replicável.

## 9. Fontes

- [TechCrunch: OpenAI dots](https://techcrunch.com/2026/09/29/openai-launches-dots-its-bubbly-agentic-avatar/)
- [Quartz: OpenAI dots](https://qz.com/openai-dots-always-on-ai-agents-chatgpt-092926)
- [CNBC: Claude Duet](https://www.cnbc.com/2026/10/21/anthropic-preview-of-claude-duet-personal-ai-agent-take-on-muse-dots.html)
- [TechCrunch: Claude Duet](https://techcrunch.com/2026/10/22/claude-duet-app-is-anthropics-bet-on-agents/)
- [Meta: anúncio do Muse](https://about.fb.com/news/2026/09/introducing-muse-personal-ai-agent/)
- [TechCrunch: Meta Muse](https://techcrunch.com/2026/09/08/meta-debuts-its-muse-ai-agent-will-consumers-trust-it/)
- [PhoneArena: Gemini Tasks](https://www.phonearena.com/news/google-is-giving-millions-of-gemini-users-a-free-ai-agent-that-actually-gets-things-done_id184913)
- [eesel: Gemini Tasks](https://www.eesel.ai/blog/gemini-tasks)
- [MindStudio: Grok Bot](https://www.mindstudio.ai/blog/what-is-grok-bot)
- [Parallel: OpenClaw vs Claude Code](https://parallel.ai/articles/openclaw-vs-claude-code-which-ai-agent-should-you-actually-use)
- [Hermes Agent (Nous Research)](https://hermes-agent.nousresearch.com/)
- [Prommer: agentes de código sempre ativos](https://prommer.net/en/tech/guides/always-on-ai-coding-agents/)
