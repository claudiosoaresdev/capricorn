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
): StreamPart[] => [
  { type: 'stream-start', warnings: [] },
  { type: 'text-start', id: 't' },
  ...deltas.map((delta) => ({ type: 'text-delta', id: 't', delta })),
  { type: 'text-end', id: 't' },
  {
    type: 'finish',
    usage: usage(tokens.input, tokens.output),
    finishReason: { unified: 'stop', raw: 'end_turn' },
  },
]

export const toolCallStep = (
  prompt: string,
  tokens = { input: 10, output: 5 },
): StreamPart[] => [
  { type: 'stream-start', warnings: [] },
  {
    type: 'tool-call',
    toolCallId: `call-${prompt}`,
    toolName: 'claude_code',
    input: JSON.stringify({ prompt }),
  },
  {
    type: 'finish',
    usage: usage(tokens.input, tokens.output),
    finishReason: { unified: 'tool-calls', raw: 'tool_use' },
  },
]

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
