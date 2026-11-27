import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'

export const INPUT_CLOSED = 'A entrada terminou antes da resposta.'

export interface Prompter {
  ask(question: string): Promise<string>
  /** Como `ask`, mas sem eco do que é digitado no terminal. */
  askSecret(question: string): Promise<string>
  close(): void
}

/**
 * Perguntas no terminal. Lê linha a linha (as linhas que chegam antes da pergunta ficam
 * guardadas, o que permite `echo chave | capricorn-runner keys set anthropic`). No terminal
 * (TTY), o eco do `readline` passa por uma saída que fica muda durante `askSecret`.
 */
export function createPrompter(
  input: NodeJS.ReadableStream & { isTTY?: boolean },
  output: NodeJS.WritableStream,
): Prompter {
  let muted = false
  const echo = new Writable({
    write(chunk, _encoding, callback) {
      if (!muted) output.write(chunk)
      callback()
    },
  })
  const rl = createInterface({
    input,
    output: echo,
    terminal: input.isTTY === true,
  })
  const lines = rl[Symbol.asyncIterator]()

  const ask = async (question: string) => {
    output.write(question)
    const next = await lines.next()
    if (next.done === true) throw new Error(INPUT_CLOSED)
    return next.value
  }

  return {
    ask,
    async askSecret(question) {
      muted = true
      try {
        return await ask(question)
      } finally {
        muted = false
        if (input.isTTY === true) output.write('\n')
      }
    },
    close: () => rl.close(),
  }
}
