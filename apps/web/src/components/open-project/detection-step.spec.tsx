import { NextIntlClientProvider } from 'next-intl'

import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { FolderInspection } from '@capricorn/agents'

import messages from '../../../messages/pt-BR.json'
import {
  type DetectionProblem,
  DetectionStep,
  formatRemote,
  useDetectionItems,
} from './detection-step'

const inspection = (
  over: Partial<FolderInspection> = {},
): FolderInspection => ({
  path: '/code/web',
  name: 'web',
  readable: true,
  git: { branch: 'main', remote: null, changed: 0 },
  stack: [],
  monorepo: null,
  commands: [],
  rules: [],
  featureDocs: true,
  secrets: [],
  existingProjectId: null,
  ...over,
})

function Harness({
  value,
  problem = null,
  onRetry = () => {},
}: {
  value: FolderInspection | null
  problem?: DetectionProblem | null
  onRetry?: () => void
}) {
  const items = useDetectionItems(value)
  return (
    <DetectionStep
      name="web"
      path="/code/web"
      inspection={value}
      items={items}
      problem={problem}
      existing={null}
      onChangeFolder={() => {}}
      onRetry={onRetry}
    />
  )
}

function renderStep(
  value: FolderInspection | null,
  problem: DetectionProblem | null = null,
  onRetry = vi.fn(),
) {
  render(
    <NextIntlClientProvider locale="pt-BR" messages={messages} timeZone="UTC">
      <Harness value={value} problem={problem} onRetry={onRetry} />
    </NextIntlClientProvider>,
  )
  return { onRetry }
}

const rows = () =>
  [...document.querySelectorAll('[data-slot="detection-row"]')].map((row) => ({
    text: row.textContent,
    status: row
      .querySelector('[data-slot="detection-status"]')
      ?.getAttribute('data-status'),
  }))

describe('formatRemote', () => {
  it.each([
    ['git@github.com:capricorn/payments.git', 'github.com/capricorn/payments'],
    ['https://github.com/capricorn/web.git', 'github.com/capricorn/web'],
    ['https://ana:token@github.com/a/b', 'github.com/a/b'],
    ['ssh://git@host:2222/a/b.git', 'host:2222/a/b'],
  ])('%s → %s', (remote, expected) => {
    expect(formatRemote(remote)).toBe(expected)
  })
})

describe('DetectionStep', () => {
  it('git sem remoto e limpo; sem stack não há linha de stack; faltando em tracejado', () => {
    renderStep(inspection())
    expect(rows()).toEqual([
      { text: 'Repositório gitmain · limpo', status: 'found' },
      { text: 'Sem comandos', status: 'missing' },
      { text: 'Sem regras dos agentes', status: 'missing' },
      {
        text: 'Fichas de funcionalidadedocs/funcionalidades',
        status: 'found',
      },
    ])
  })

  it('arquivos alterados viram Atenção; monorepo com pacotes e stack', () => {
    renderStep(
      inspection({
        git: { branch: 'dev', remote: 'git@github.com:a/b.git', changed: 3 },
        monorepo: { tool: 'turbo', packages: 4 },
        stack: ['Next', 'React'],
        commands: ['dev'],
        rules: ['AGENTS.md', 'DESIGN.md'],
        secrets: ['.env', '.env.local'],
      }),
    )
    expect(rows()).toEqual([
      { text: 'Repositório gitdev · github.com/a/b', status: 'found' },
      {
        text: '3 arquivos alteradosFora de commit · os agentes leem antes',
        status: 'warn',
      },
      { text: 'Monorepo turbo · 4 pacotesNext · React', status: 'found' },
      { text: 'Comandosdev', status: 'found' },
      { text: 'Regras dos agentesAGENTS.md · DESIGN.md', status: 'found' },
      {
        text: 'Fichas de funcionalidadedocs/funcionalidades',
        status: 'found',
      },
      {
        text: '.env com chavesOs agentes não vão ler nem copiar este arquivo',
        status: 'warn',
      },
      {
        text: '.env.local com chavesOs agentes não vão ler nem copiar este arquivo',
        status: 'warn',
      },
    ])
  })

  it('sem git é Atenção; monorepo sem stack e 1 pacote', () => {
    renderStep(
      inspection({ git: null, monorepo: { tool: 'npm', packages: 1 } }),
    )
    expect(rows().slice(0, 2)).toEqual([
      { text: 'Sem git', status: 'warn' },
      { text: 'Monorepo npm · 1 pacote', status: 'found' },
    ])
  })

  it('lendo: uma linha girando', () => {
    renderStep(null)
    expect(rows()).toEqual([{ text: 'Lendo a pasta…', status: 'reading' }])
    expect(
      document
        .querySelector('[data-slot="detection-status"]')
        ?.getAttribute('class'),
    ).toContain('animate-spin')
  })

  it.each([
    ['expired', 'O runner desligou antes de responder.'],
    ['failed', 'Não deu para ler a pasta.'],
  ] as const)('%s: linha de erro com Tentar de novo', (problem, text) => {
    const { onRetry } = renderStep(null, problem)
    expect(rows()).toEqual([{ text: `${text}Tentar de novo`, status: 'error' }])
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(onRetry).toHaveBeenCalled()
  })

  it('runner desligado: aviso com o comando', () => {
    renderStep(null, 'runner_off')
    expect(screen.getByRole('note').textContent).toContain(
      'npm run dev -w @capricorn/runner',
    )
    expect(rows()).toEqual([])
  })
})
