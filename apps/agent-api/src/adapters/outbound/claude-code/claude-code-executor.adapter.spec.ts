import { chmod, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { beforeAll, describe, expect, it } from 'vitest'

import { ClaudeCodeExecutor } from './claude-code-executor.adapter.js'

let dir: string

async function fakeClaude(name: string, body: string): Promise<string> {
  const path = join(dir, name)
  await writeFile(path, `#!/bin/sh\n${body}\n`)
  await chmod(path, 0o755)
  return path
}

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'fake-claude-'))
})

describe('ClaudeCodeExecutor', () => {
  it('passa prompt e ferramentas e lê a saída JSON', async () => {
    const argsFile = join(dir, 'args.txt')
    const binary = await fakeClaude(
      'ok',
      `printf '%s\\n' "$@" > "${argsFile}"\necho '{"result":"pronto","session_id":"s1"}'`,
    )

    const result = await new ClaudeCodeExecutor({ binary, cwd: dir }).execute({
      prompt: 'faça',
      allowedTools: ['Read', 'Grep'],
    })

    expect(result).toEqual({ output: 'pronto', sessionId: 's1' })
    expect((await readFile(argsFile, 'utf8')).trim().split('\n')).toEqual([
      '-p',
      'faça',
      '--output-format',
      'json',
      '--allowedTools',
      'Read,Grep',
    ])
  })

  it('omite --allowedTools quando não há ferramentas', async () => {
    const binary = await fakeClaude(
      'no-tools',
      `case "$*" in *allowedTools*) exit 9;; esac\necho '{"result":"ok"}'`,
    )

    const result = await new ClaudeCodeExecutor({ binary }).execute({
      prompt: 'x',
      allowedTools: [],
    })

    expect(result).toEqual({ output: 'ok', sessionId: undefined })
  })

  it('rejeita quando o processo sai com erro', async () => {
    const binary = await fakeClaude('fail', 'echo boom >&2\nexit 2')

    await expect(
      new ClaudeCodeExecutor({ binary }).execute({
        prompt: 'x',
        allowedTools: [],
      }),
    ).rejects.toThrow('claude saiu com código 2: boom')
  })

  it('rejeita quando a saída não é JSON válido', async () => {
    const binary = await fakeClaude('garbage', 'echo isto-nao-e-json')

    await expect(
      new ClaudeCodeExecutor({ binary }).execute({
        prompt: 'x',
        allowedTools: [],
      }),
    ).rejects.toThrow()
  })

  it('rejeita quando o binário não existe', async () => {
    await expect(
      new ClaudeCodeExecutor({ binary: join(dir, 'inexistente') }).execute({
        prompt: 'x',
        allowedTools: [],
      }),
    ).rejects.toThrow(/ENOENT/)
  })

  it('usa o binário `claude` por padrão', () => {
    expect(new ClaudeCodeExecutor()).toBeInstanceOf(ClaudeCodeExecutor)
  })
})
