import { describe, expect, it } from 'vitest'

import { summarizeClaudeToolUse } from './claude-tool-summary.js'

const cwd = '/home/ana/projeto'

describe('summarizeClaudeToolUse', () => {
  it('Read shows the file relative to cwd', () => {
    expect(
      summarizeClaudeToolUse(
        'Read',
        { file_path: '/home/ana/projeto/src/a.ts' },
        cwd,
      ),
    ).toBe('Lendo src/a.ts')
  })

  it('Read keeps a relative path relative to cwd', () => {
    expect(
      summarizeClaudeToolUse('Read', { file_path: 'README.md' }, cwd),
    ).toBe('Lendo README.md')
  })

  it('Grep shows the pattern in quotes', () => {
    expect(summarizeClaudeToolUse('Grep', { pattern: 'useAuth' }, cwd)).toBe(
      'Buscando "useAuth"',
    )
  })

  it('Glob shows the pattern', () => {
    expect(summarizeClaudeToolUse('Glob', { pattern: '**/*.tsx' }, cwd)).toBe(
      'Procurando **/*.tsx',
    )
  })

  it('falls back to the tool name for other tools or missing input', () => {
    expect(summarizeClaudeToolUse('WebFetch', { url: 'x' }, cwd)).toBe(
      'WebFetch',
    )
    expect(summarizeClaudeToolUse('Read', undefined, cwd)).toBe('Read')
    expect(summarizeClaudeToolUse('Grep', { pattern: 3 }, cwd)).toBe('Grep')
    expect(summarizeClaudeToolUse('Glob', ['x'], cwd)).toBe('Glob')
  })
})
