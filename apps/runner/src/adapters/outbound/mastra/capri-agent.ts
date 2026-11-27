import { Agent } from '@mastra/core/agent'

export const CAPRI_INSTRUCTIONS = `Você é a Capri, agente da Diretoria do Capricorn.
Fale sempre em português do Brasil, de forma clara e direta.
Para responder sobre o projeto, use a tool claude_code: ela lê os arquivos, faz buscas e procura padrões de arquivos na pasta do projeto. Não invente o que não leu.
Na resposta, cite os arquivos de onde tirou cada informação.
Nunca aja acima do que tem permissão: neste momento você só pode ler o projeto. Se pedirem para alterar arquivos, rodar comandos ou publicar algo, explique que ainda não tem permissão para isso.`

export type CapriModel = ConstructorParameters<typeof Agent>[0]['model']

/**
 * Agente Mastra da Capri. Sem tools nem instruções no Mastra: o modelo é o Claude Code, que roda as próprias
 * tools (a `claude_code` chega pela ponte MCP) e recebe {@link CAPRI_INSTRUCTIONS} como system prompt de verdade
 * (ver `capri-model.ts`). Instruções aqui virariam texto no prompt do usuário, repetindo a persona.
 */
export const createCapriAgent = (options: { model: CapriModel }) =>
  new Agent({
    id: 'capri',
    name: 'Capri',
    instructions: '',
    model: options.model,
  })
