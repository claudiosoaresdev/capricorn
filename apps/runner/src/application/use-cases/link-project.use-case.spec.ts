import { describe, expect, it } from 'vitest'

import type { ProjectLinkCommand } from '@capricorn/agents'

import type { RunnerConfig } from '../../domain/runner-config.js'
import type { OutboxEventPayload } from '../ports/outbound/cloud-link.port.js'
import { FolderNotFoundError } from '../ports/outbound/folder-inspector.port.js'
import { LINK_FAILED, LinkProject } from './link-project.use-case.js'

const command = (
  overrides: Partial<ProjectLinkCommand['payload']> = {},
): ProjectLinkCommand => ({
  id: 'cmd-1',
  type: 'project.link',
  payload: {
    type: 'project.link',
    requestId: 'req-1',
    projectId: 'p2',
    companyId: 'c1',
    path: '/home/ana/novo',
    ...overrides,
  },
})

const config: RunnerConfig = {
  apiUrl: 'http://localhost:3333',
  runnerId: 'runner-1',
  projects: [
    { projectId: 'p1', companyId: 'c1', path: '/home/ana/a' },
    { projectId: 'p3', companyId: 'c1', path: '/home/ana/b' },
  ],
}

const run = async (
  cmd: ProjectLinkCommand,
  save: (config: RunnerConfig) => Promise<void> = () => Promise.resolve(),
  current: RunnerConfig = config,
) => {
  const sent: OutboxEventPayload[] = []
  const saved: RunnerConfig[] = []
  await new LinkProject({
    config: {
      load: () => Promise.resolve(current),
      save: (next) => {
        saved.push(next)
        return save(next)
      },
    },
    link: { send: (event) => sent.push(event) },
    home: '/home/ana',
  }).execute(cmd)
  return { sent, saved }
}

const ok = { type: 'runner.reply', requestId: 'req-1', ok: true, data: {} }

describe('LinkProject', () => {
  it('adds the project and replies ok', async () => {
    const { sent, saved } = await run(command())
    expect(saved[0]?.projects).toEqual([
      ...config.projects,
      { projectId: 'p2', companyId: 'c1', path: '/home/ana/novo' },
    ])
    expect(sent).toEqual([ok])
  })

  it('replaces the entry with the same projectId', async () => {
    const { saved } = await run(command({ projectId: 'p1' }))
    expect(saved[0]?.projects).toEqual([
      { projectId: 'p3', companyId: 'c1', path: '/home/ana/b' },
      { projectId: 'p1', companyId: 'c1', path: '/home/ana/novo' },
    ])
  })

  it('replaces the entry with the same path without duplicating', async () => {
    const { saved, sent } = await run(command({ path: '/home/ana/a' }))
    expect(saved[0]?.projects).toEqual([
      { projectId: 'p3', companyId: 'c1', path: '/home/ana/b' },
      { projectId: 'p2', companyId: 'c1', path: '/home/ana/a' },
    ])
    expect(sent).toEqual([ok])
  })

  it('saves the canonical path (~ and trailing separator) and matches stored paths canonically', async () => {
    const { saved, sent } = await run(command({ path: '~/a/' }), undefined, {
      ...config,
      projects: [
        { projectId: 'p1', companyId: 'c1', path: '/home/ana/a//' },
        { projectId: 'p3', companyId: 'c1', path: '/home/ana/b' },
      ],
    })
    expect(saved[0]?.projects).toEqual([
      { projectId: 'p3', companyId: 'c1', path: '/home/ana/b' },
      { projectId: 'p2', companyId: 'c1', path: '/home/ana/a' },
    ])
    expect(sent).toEqual([ok])
  })

  it('replies folder_not_found when the folder is gone', async () => {
    const { sent } = await run(command(), () =>
      Promise.reject(new FolderNotFoundError('/home/ana/novo')),
    )
    expect(sent).toEqual([
      {
        type: 'runner.reply',
        requestId: 'req-1',
        ok: false,
        code: 'folder_not_found',
        message: 'A pasta não existe: /home/ana/novo',
      },
    ])
  })

  it('replies link_failed for an unknown error', async () => {
    const { sent } = await run(command(), () => Promise.reject(new Error('x')))
    expect(sent).toEqual([
      {
        type: 'runner.reply',
        requestId: 'req-1',
        ok: false,
        code: 'link_failed',
        message: LINK_FAILED,
      },
    ])
  })
})
