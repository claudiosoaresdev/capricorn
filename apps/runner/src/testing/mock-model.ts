import { MockLanguageModelV4 } from 'ai/test'

type StreamPart = Record<string, unknown> & { type: string }

const usage = (input: number, output: number) => ({
  inputTokens: {
    total: input,
    noCache: input,
    cacheRead: 0,
    cacheWrite: 0,
  },
  outputTokens: { total: output, text: output, reasoning: 0 },
})

export const textStep = (
  deltas: readonly string[],
  tokens = { input: 10, output: 5 },
  /** Custo que o provider do Claude Code informa no `finish` (`providerMetadata['claude-code'].costUsd`). */
  costUsd?: number,
): StreamPart[] => [
  { type: 'stream-start', warnings: [] },
  { type: 'text-start', id: 't' },
  ...deltas.map((delta) => ({ type: 'text-delta', id: 't', delta })),
  { type: 'text-end', id: 't' },
  {
    type: 'finish',
    usage: usage(tokens.input, tokens.output),
    finishReason: { unified: 'stop', raw: 'end_turn' },
    ...(costUsd === undefined
      ? {}
      : { providerMetadata: { 'claude-code': { costUsd } } }),
  },
]

/**
 * Modelo fake no papel do Claude Code (provider `ai-sdk-provider-claude-code`): no meio do stream chama a tool
 * pela ponte MCP, como o CLI faria, e só depois termina a resposta. Erros da tool viram resultado de erro para o
 * modelo (como no `createAiSdkMcpServer`), sem quebrar o stream.
 */
export const cliModel = (options: {
  before?: readonly string[]
  callTool?: () => Promise<unknown>
  after: readonly string[]
  tokens?: { input: number; output: number }
  costUsd?: number
}) => {
  const [start, textStart, ...rest] = textStep(
    [...(options.before ?? []), ...options.after],
    options.tokens,
    options.costUsd,
  )
  const beforeCount = options.before?.length ?? 0
  const parts: (StreamPart | 'call-tool')[] = [
    start!,
    textStart!,
    ...rest.slice(0, beforeCount),
    'call-tool',
    ...rest.slice(beforeCount),
  ]
  return new MockLanguageModelV4({
    doStream: () =>
      Promise.resolve({
        // um pedaço por leitura (`highWaterMark: 0`): a tool só roda depois de o texto anterior ser consumido
        stream: new ReadableStream(
          {
            async pull(controller) {
              for (;;) {
                const part = parts.shift()
                if (part === undefined) return controller.close()
                if (part !== 'call-tool')
                  return controller.enqueue(part as never)
                await options.callTool?.().catch(() => undefined)
              }
            },
          },
          { highWaterMark: 0 },
        ),
      }),
  })
}

/** Modelo fake do AI SDK: cada chamada ao modelo devolve o próximo passo da lista. */
export const scriptedModel = (steps: readonly StreamPart[][]) => {
  let call = 0
  return new MockLanguageModelV4({
    doStream: () => {
      const parts = steps[Math.min(call, steps.length - 1)] ?? []
      call += 1
      return Promise.resolve({
        stream: new ReadableStream({
          start(controller) {
            for (const part of parts) controller.enqueue(part as never)
            controller.close()
          },
        }),
      })
    },
  })
}
