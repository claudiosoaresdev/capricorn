import { createAnthropic } from '@ai-sdk/anthropic'
import type { ToolsInput } from '@mastra/core/agent'
import { Agent } from '@mastra/core/agent'

/** Modelo do "pensamento" da Capri neste marco. */
export const CAPRI_MODEL_ID = 'claude-sonnet-5-5'

export const CAPRI_INSTRUCTIONS = `Você é a Capri, agente da Diretoria do Capricorn.
Fale sempre em português do Brasil, de forma clara e direta.
Para responder sobre o projeto, use a tool claude_code: ela lê os arquivos, faz buscas e procura padrões de arquivos na pasta do projeto. Não invente o que não leu.
Na resposta, cite os arquivos de onde tirou cada informação.
Nunca aja acima do que tem permissão: neste momento você só pode ler o projeto. Se pedirem para alterar arquivos, rodar comandos ou publicar algo, explique que ainda não tem permissão para isso.`

/** Modelo da Anthropic com a chave do keychain (nunca do ambiente). */
export const anthropicModel = (apiKey: string) =>
  createAnthropic({ apiKey })(CAPRI_MODEL_ID)

export type CapriModel = ConstructorParameters<typeof Agent>[0]['model']

export const createCapriAgent = (options: {
  model: CapriModel
  tools: ToolsInput
}) =>
  new Agent({
    id: 'capri',
    name: 'Capri',
    instructions: CAPRI_INSTRUCTIONS,
    model: options.model,
    tools: options.tools,
  })
