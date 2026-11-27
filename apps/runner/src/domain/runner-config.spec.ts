import { describe, expect, it } from 'vitest'

import { parseRunnerConfig } from './runner-config.js'

const valid = {
  apiUrl: 'http://localhost:3333',
  runnerId: '6f1d3f0e-6b0e-4a43-9a6e-1d3a3a1f9a11',
  projects: [{ projectId: 'p1', companyId: 'c1', path: '/home/dev/app' }],
}

describe('parseRunnerConfig', () => {
  it('accepts a valid config', () => {
    expect(parseRunnerConfig(valid)).toEqual(valid)
  })

  it('rejects relative path', () => {
    const raw = {
      ...valid,
      projects: [{ projectId: 'p1', companyId: 'c1', path: '../app' }],
    }
    expect(() => parseRunnerConfig(raw)).toThrow(/absoluto/)
  })

  it('rejects an invalid apiUrl', () => {
    expect(() => parseRunnerConfig({ ...valid, apiUrl: 'nope' })).toThrow()
  })

  it('rejects non-object input', () => {
    expect(() => parseRunnerConfig(null)).toThrow()
  })
})
