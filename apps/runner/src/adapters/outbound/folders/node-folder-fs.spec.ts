import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { describe, expect, it } from 'vitest'

import { nodeFolderFs } from './node-folder-fs.js'

describe('nodeFolderFs', () => {
  it('lê pastas e arquivos de verdade', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'capricorn-fs-'))
    try {
      await mkdir(join(dir, 'sub'))
      await writeFile(join(dir, 'a.txt'), 'oi')
      expect((await nodeFolderFs.stat(dir)).isDirectory()).toBe(true)
      expect(await nodeFolderFs.readFile(join(dir, 'a.txt'))).toBe('oi')
      expect((await nodeFolderFs.readdir(dir)).sort()).toEqual(['a.txt', 'sub'])
      expect(await nodeFolderFs.exists(join(dir, 'a.txt'))).toBe(true)
      expect(await nodeFolderFs.exists(join(dir, 'nada'))).toBe(false)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})
