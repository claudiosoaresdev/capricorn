import { describe, expect, it } from 'vitest'

import { nodeExecFile } from './node-exec-file.js'

describe('nodeExecFile', () => {
  it('returns stdout', async () => {
    const { stdout } = await nodeExecFile()(process.execPath, [
      '-e',
      'process.stdout.write("oi")',
    ])
    expect(stdout).toBe('oi')
  })

  it('rejects with the exit code', async () => {
    await expect(
      nodeExecFile()(process.execPath, ['-e', 'process.exit(3)']),
    ).rejects.toMatchObject({ code: 3 })
  })

  it('rejects with ENOENT for a missing binary', async () => {
    await expect(
      nodeExecFile()('capricorn-nao-existe', []),
    ).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('kills the process after the timeout', async () => {
    await expect(
      nodeExecFile({ timeoutMs: 50 })(process.execPath, [
        '-e',
        'setTimeout(() => {}, 5000)',
      ]),
    ).rejects.toMatchObject({ killed: true })
  })
})
