import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { FolderNotFoundError } from '../../../application/ports/outbound/folder-inspector.port.js'
import type { RunnerConfig } from '../../../domain/runner-config.js'
import { JsonConfigStore } from './json-config-store.adapter.js'

let root: string
let dir: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'runner-config-'))
  dir = join(root, '.capricorn')
})

afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

describe('JsonConfigStore', () => {
  it('creates runnerId once and keeps it', async () => {
    const store = new JsonConfigStore({ dir })
    const first = await store.load()
    const second = await new JsonConfigStore({ dir }).load()
    expect(first.runnerId).toMatch(/^[0-9a-f-]{36}$/)
    expect(second.runnerId).toBe(first.runnerId)
    expect(first.apiUrl).toBe('http://localhost:3333')
    expect(first.projects).toEqual([])
  })

  it('persists with private permissions', async () => {
    await new JsonConfigStore({ dir }).load()
    expect((await stat(dir)).mode & 0o777).toBe(0o700)
    expect((await stat(join(dir, 'runner.json'))).mode & 0o777).toBe(0o600)
  })

  it('uses the apiUrl option for a new config', async () => {
    const config = await new JsonConfigStore({
      dir,
      apiUrl: 'https://api.example.com',
    }).load()
    expect(config.apiUrl).toBe('https://api.example.com')
  })

  it('saves and reloads projects', async () => {
    const store = new JsonConfigStore({ dir })
    const config = await store.load()
    const next: RunnerConfig = {
      ...config,
      projects: [{ projectId: 'p1', companyId: 'c1', path: root }],
    }
    await store.save(next)
    await expect(store.load()).resolves.toEqual(next)
  })

  it('saves a new project even when another stored entry points to a deleted folder, keeping it', async () => {
    const store = new JsonConfigStore({ dir })
    const config = await store.load()
    const gone = join(root, 'apagada')
    await mkdir(gone)
    const old = { projectId: 'p1', companyId: 'c1', path: gone }
    await store.save({ ...config, projects: [old] })
    await rm(gone, { recursive: true })

    const added = { projectId: 'p2', companyId: 'c1', path: root }
    await store.save({ ...config, projects: [old, added] })
    expect((await store.load()).projects).toEqual([old, added])
  })

  it('still validates an existing entry whose path changed', async () => {
    const store = new JsonConfigStore({ dir })
    const config = await store.load()
    await store.save({
      ...config,
      projects: [{ projectId: 'p1', companyId: 'c1', path: root }],
    })
    await expect(
      store.save({
        ...config,
        projects: [
          { projectId: 'p1', companyId: 'c1', path: join(root, 'nao-existe') },
        ],
      }),
    ).rejects.toBeInstanceOf(FolderNotFoundError)
  })

  it('refuses to save a project whose folder does not exist', async () => {
    const store = new JsonConfigStore({ dir })
    const config = await store.load()
    await expect(
      store.save({
        ...config,
        projects: [
          { projectId: 'p1', companyId: 'c1', path: join(root, 'nao-existe') },
        ],
      }),
    ).rejects.toBeInstanceOf(FolderNotFoundError)
  })

  it('refuses to save a project path that is a file', async () => {
    const file = join(root, 'arquivo.txt')
    await writeFile(file, 'x')
    const store = new JsonConfigStore({ dir })
    const config = await store.load()
    await expect(
      store.save({
        ...config,
        projects: [{ projectId: 'p1', companyId: 'c1', path: file }],
      }),
    ).rejects.toThrow(/não é uma pasta/)
  })

  it('rejects a corrupted config file', async () => {
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'runner.json'), '{"apiUrl": 1}')
    await expect(new JsonConfigStore({ dir }).load()).rejects.toThrow()
  })

  it('rethrows unexpected read errors', async () => {
    await mkdir(join(dir, 'runner.json'), { recursive: true })
    await expect(new JsonConfigStore({ dir }).load()).rejects.toThrow(/EISDIR/)
  })

  it('writes valid JSON to disk', async () => {
    const config = await new JsonConfigStore({ dir }).load()
    const raw: unknown = JSON.parse(
      await readFile(join(dir, 'runner.json'), 'utf8'),
    )
    expect(raw).toEqual(config)
  })

  it('defaults the directory to ~/.capricorn', () => {
    expect(() => new JsonConfigStore()).not.toThrow()
  })
})
