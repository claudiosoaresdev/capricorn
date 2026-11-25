# Sandbox descartável onde o Claude Code executa as tarefas do agente.
# Sem credenciais do host: monte só o workspace e passe a chave por variável.
FROM node:24-slim

RUN npm install -g @anthropic-ai/claude-code \
  && useradd --create-home --shell /bin/bash agent

USER agent
WORKDIR /workspace

ENTRYPOINT ["claude"]
