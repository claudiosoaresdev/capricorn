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

  it('shows a path outside cwd as absolute', () => {
    expect(
      summarizeClaudeToolUse('Read', { file_path: '/etc/hosts' }, cwd),
    ).toBe('Lendo /etc/hosts')
    expect(summarizeClaudeToolUse('Edit', { file_path: '../x.ts' }, cwd)).toBe(
      'Editando /home/ana/x.ts',
    )
    expect(summarizeClaudeToolUse('Read', { file_path: cwd }, cwd)).toBe(
      `Lendo ${cwd}`,
    )
  })

  it('Edit, Write, MultiEdit and NotebookEdit show the file being edited', () => {
    expect(
      summarizeClaudeToolUse('Edit', { file_path: `${cwd}/src/a.ts` }, cwd),
    ).toBe('Editando src/a.ts')
    expect(summarizeClaudeToolUse('Write', { file_path: 'b.md' }, cwd)).toBe(
      'Editando b.md',
    )
    expect(
      summarizeClaudeToolUse('MultiEdit', { file_path: `${cwd}/c.ts` }, cwd),
    ).toBe('Editando c.ts')
    expect(
      summarizeClaudeToolUse(
        'NotebookEdit',
        { notebook_path: `${cwd}/n.ipynb` },
        cwd,
      ),
    ).toBe('Editando n.ipynb')
    expect(summarizeClaudeToolUse('Write', {}, cwd)).toBe('Write')
  })

  it('Bash shows the command on one line, up to 80 characters', () => {
    expect(summarizeClaudeToolUse('Bash', { command: 'git push' }, cwd)).toBe(
      'Rodando git push',
    )
    expect(
      summarizeClaudeToolUse('Bash', { command: 'npm  test\n  -- a' }, cwd),
    ).toBe('Rodando npm test -- a')
    const long = summarizeClaudeToolUse(
      'Bash',
      { command: 'x'.repeat(200) },
      cwd,
    )
    expect(long).toBe(`Rodando ${'x'.repeat(79)}…`)
    expect(
      summarizeClaudeToolUse('Bash', { command: 'y'.repeat(80) }, cwd),
    ).toBe(`Rodando ${'y'.repeat(80)}`)
    expect(summarizeClaudeToolUse('Bash', { command: 1 }, cwd)).toBe('Bash')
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
