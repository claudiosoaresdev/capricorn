import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, describe, expect, it } from 'vitest'

import { findClaudeBinary, isExecutableFile } from './claude-binary.js'

describe('findClaudeBinary', () => {
  it('returns the first claude found on PATH, like spawn("claude")', () => {
    const seen: string[] = []
    const found = findClaudeBinary(
      { PATH: '/opt/nada:/home/u/.local/bin:/usr/local/bin' },
      (path) => {
        seen.push(path)
        return path !== '/opt/nada/claude'
      },
      'darwin',
    )
    expect(found).toBe('/home/u/.local/bin/claude')
    expect(seen).toEqual(['/opt/nada/claude', '/home/u/.local/bin/claude'])
  })

  it('uses claude.exe and ; on Windows', () => {
    const found = findClaudeBinary(
      { PATH: 'C:\\x;C:\\Users\\u\\.local\\bin' },
      (path) => path === 'C:\\Users\\u\\.local\\bin\\claude.exe',
      'win32',
    )
    expect(found).toBe('C:\\Users\\u\\.local\\bin\\claude.exe')
  })

  it('returns undefined without PATH or when claude is not installed', () => {
    expect(findClaudeBinary({}, () => true, 'linux')).toBeUndefined()
    expect(
      findClaudeBinary({ PATH: '/bin::/usr/bin' }, () => false, 'linux'),
    ).toBeUndefined()
  })

  it('reads process.env by default', () => {
    expect(() => findClaudeBinary()).not.toThrow()
  })
})

describe('isExecutableFile', () => {
  let dir: string | undefined
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true })
  })

  it('is true only for an executable file', () => {
    dir = mkdtempSync(join(tmpdir(), 'claude-binary-'))
    const binary = join(dir, 'claude')
    writeFileSync(binary, '#!/bin/sh\n')
    expect(isExecutableFile(binary)).toBe(false)
    chmodSync(binary, 0o755)
    expect(isExecutableFile(binary)).toBe(true)
    expect(isExecutableFile(dir)).toBe(false)
    expect(isExecutableFile(join(dir, 'nao-existe'))).toBe(false)
  })
})
