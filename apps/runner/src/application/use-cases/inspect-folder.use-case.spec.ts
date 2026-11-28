import { describe, expect, it } from 'vitest'

import type { FolderInspectCommand, FolderInspection } from '@capricorn/agents'

import type { RunnerConfig } from '../../domain/runner-config.js'
import type { OutboxEventPayload } from '../ports/outbound/cloud-link.port.js'
import {
  FolderNotFoundError,
  type LinkedProject,
} from '../ports/outbound/folder-inspector.port.js'
import { INSPECT_FAILED, InspectFolder } from './inspect-folder.use-case.js'

const command: FolderInspectCommand = {
  id: 'cmd-1',
  type: 'folder.inspect',
  payload: {
    type: 'folder.inspect',
    requestId: 'req-1',
    path: '/home/ana/app',
  },
}

const config: RunnerConfig = {
  apiUrl: 'http://localhost:3333',
  runnerId: 'runner-1',
  projects: [{ projectId: 'p1', companyId: 'c1', path: '/home/ana/outro' }],
}

const run = async (
  inspect: (path: string, linked: readonly LinkedProject[]) => Promise<unknown>,
) => {
  const sent: OutboxEventPayload[] = []
  await new InspectFolder({
    inspector: {
      inspect: inspect as (
        path: string,
        linked: readonly LinkedProject[],
      ) => Promise<FolderInspection>,
    },
    config: {
      load: () => Promise.resolve(config),
      save: () => Promise.resolve(),
    },
    link: { send: (event) => sent.push(event) },
  }).execute(command)
  return sent
}

describe('InspectFolder', () => {
  it('inspects with the config projects as linked and replies with the result', async () => {
    const calls: [string, readonly LinkedProject[]][] = []
    const inspection = { path: '/home/ana/app', name: 'app' }
    const sent = await run((path, linked) => {
      calls.push([path, linked])
      return Promise.resolve(inspection)
    })
    expect(calls).toEqual([
      [
        '/home/ana/app',
        [{ projectId: 'p1', companyId: 'c1', path: '/home/ana/outro' }],
      ],
    ])
    expect(sent).toEqual([
      { type: 'runner.reply', requestId: 'req-1', ok: true, data: inspection },
    ])
  })

  it('replies folder_not_found for a missing folder', async () => {
    const sent = await run(() =>
      Promise.reject(new FolderNotFoundError('/home/ana/app')),
    )
    expect(sent).toEqual([
      {
        type: 'runner.reply',
        requestId: 'req-1',
        ok: false,
        code: 'folder_not_found',
        message: 'A pasta não existe: /home/ana/app',
      },
    ])
  })

  it('replies inspect_failed for an unknown error', async () => {
    const sent = await run(() => Promise.reject(new Error('boom')))
    expect(sent).toEqual([
      {
        type: 'runner.reply',
        requestId: 'req-1',
        ok: false,
        code: 'inspect_failed',
        message: INSPECT_FAILED,
      },
    ])
  })
})
