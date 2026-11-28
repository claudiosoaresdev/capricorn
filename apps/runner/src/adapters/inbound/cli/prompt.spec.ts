import { PassThrough } from 'node:stream'

import { describe, expect, it } from 'vitest'

import { createPrompter, INPUT_CLOSED, PROMPT_ABORTED } from './prompt.js'

const streams = (tty: boolean) => {
  const input = Object.assign(new PassThrough(), { isTTY: tty })
  const output = new PassThrough()
  let written = ''
  output.on('data', (chunk) => (written += String(chunk)))
  return { input, output, written: () => written }
}

describe('createPrompter', () => {
  it('reads answers line by line from piped stdin, even when they arrive early', async () => {
    const { input, output, written } = streams(false)
    input.write('ana@x.com\n123456\nsk-ant-secreta\n')
    const prompter = createPrompter(input, output)

    expect(await prompter.ask('E-mail: ')).toBe('ana@x.com')
    expect(await prompter.ask('Código: ')).toBe('123456')
    expect(await prompter.askSecret('Chave: ')).toBe('sk-ant-secreta')
    prompter.close()

    expect(written()).toBe('E-mail: Código: Chave: ')
  })

  it('does not echo the secret on a terminal', async () => {
    const { input, output, written } = streams(true)
    const prompter = createPrompter(input, output)

    const visible = prompter.ask('Nome: ')
    input.write('ana\r')
    expect(await visible).toBe('ana')

    const secret = prompter.askSecret('Chave: ')
    input.write('sk-ant-secreta\r')
    expect(await secret).toBe('sk-ant-secreta')
    prompter.close()

    expect(written()).toContain('Nome: ')
    expect(written()).toContain('ana')
    expect(written()).toContain('Chave: ')
    expect(written()).not.toContain('sk-ant')
  })

  it('aborts the secret question on Ctrl+C with a clear error', async () => {
    const { input, output, written } = streams(true)
    const prompter = createPrompter(input, output)

    const secret = prompter.askSecret('Senha: ')
    input.write('abc')
    input.write('\u0003')
    await expect(secret).rejects.toThrow(PROMPT_ABORTED)
    prompter.close()

    expect(written()).not.toContain('abc')
  })

  it('fails when stdin ends before the answer', async () => {
    const { input, output } = streams(false)
    const prompter = createPrompter(input, output)
    input.end()
    await expect(prompter.ask('E-mail: ')).rejects.toThrow(INPUT_CLOSED)
    prompter.close()
  })
})
