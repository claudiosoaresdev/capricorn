'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'
import { FolderIcon } from 'lucide-react'

import type { FolderInspection } from '@capricorn/agents'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'

import { RUNNER_COMMAND } from './folder-step'
import { type DetectionStatus, StatusIcon } from './status-icon'

type Tone = 'mono' | 'info' | 'warn' | 'danger'

/** Uma linha da lista de detecção: ícone de status, título e detalhe. */
export type DetectionItem = {
  key: string
  status: DetectionStatus
  title: string
  detail?: string
  tone?: Tone
}

const TONE: Record<Tone, string> = {
  mono: 'font-mono text-2xs text-text-muted',
  info: 'text-xs text-info',
  warn: 'text-xs text-warn-text',
  danger: 'text-xs text-danger-text',
}

/** `git@github.com:a/b.git` e `https://x@github.com/a/b.git` → `github.com/a/b` (sem credencial). */
export function formatRemote(remote: string): string {
  return remote
    .replace(/^[a-z+]+:\/\//i, '')
    .replace(/^[^@/]+@/, '')
    .replace(/\.git$/, '')
    .replace(/^([^/:]+):(?!\d)/, '$1/')
}

/**
 * As linhas do passo 2, nesta ordem: repositório git (ramo · remoto · limpo,
 * ou os arquivos alterados em Atenção; sem git = Atenção), stack (monorepo e
 * rótulos com " · "), comandos, regras dos agentes, fichas de funcionalidade
 * (faltando = tracejado info) e cada arquivo de chaves (Atenção).
 */
export function useDetectionItems(
  inspection: FolderInspection | null,
): DetectionItem[] {
  const t = useTranslations('shell.openProject.detection')
  if (!inspection?.readable) return []
  const { git, monorepo, stack, commands, rules, featureDocs, secrets } =
    inspection
  const items: DetectionItem[] = []

  if (git) {
    const parts = [git.branch]
    if (git.remote) parts.push(formatRemote(git.remote))
    if (git.changed === 0) parts.push(t('clean'))
    items.push({
      key: 'git',
      status: 'found',
      title: t('git'),
      detail: parts.join(' · '),
      tone: 'mono',
    })
    if (git.changed > 0) {
      items.push({
        key: 'changed',
        status: 'warn',
        title: t('changed', { count: git.changed }),
        detail: t('changedHint'),
        tone: 'warn',
      })
    }
  } else {
    items.push({ key: 'git', status: 'warn', title: t('noGit') })
  }

  if (monorepo) {
    items.push({
      key: 'stack',
      status: 'found',
      title: t('monorepo', { tool: monorepo.tool, count: monorepo.packages }),
      ...(stack.length > 0 && { detail: stack.join(' · '), tone: 'mono' }),
    })
  } else if (stack.length > 0) {
    items.push({ key: 'stack', status: 'found', title: stack.join(' · ') })
  }

  items.push(
    commands.length > 0
      ? {
          key: 'commands',
          status: 'found',
          title: t('commands'),
          detail: commands.join(' · '),
          tone: 'mono',
        }
      : { key: 'commands', status: 'missing', title: t('noCommands') },
  )

  items.push(
    rules.length > 0
      ? {
          key: 'rules',
          status: 'found',
          title: t('rules'),
          detail: rules.join(' · '),
          tone: 'mono',
        }
      : { key: 'rules', status: 'missing', title: t('noRules') },
  )

  items.push(
    featureDocs
      ? {
          key: 'featureDocs',
          status: 'found',
          title: t('featureDocs'),
          detail: 'docs/funcionalidades',
          tone: 'mono',
        }
      : {
          key: 'featureDocs',
          status: 'missing',
          title: t('noFeatureDocs'),
          detail: t('featureDocsHint'),
          tone: 'info',
        },
  )

  for (const file of secrets) {
    items.push({
      key: `secret:${file}`,
      status: 'warn',
      title: t('secret', { file }),
      detail: t('secretHint'),
      tone: 'warn',
    })
  }
  return items
}

/** Linha da detecção (Paper: min 44, ícone 18, título 14/18 600, detalhe mono 11 ou frase 12 na cor do status). */
function DetectionRow({
  status,
  title,
  detail,
  tone = 'mono',
  children,
}: Omit<DetectionItem, 'key'> & { children?: ReactNode }) {
  return (
    <li
      data-slot="detection-row"
      className="flex min-h-11 items-center gap-2.5 rounded-sm px-2 py-1.5"
    >
      <StatusIcon status={status} />
      <div className="flex min-w-0 flex-1 flex-col gap-px">
        <span className="text-base/[18px] font-semibold text-text">
          {title}
        </span>
        {detail ? (
          <span className={cn('break-words', TONE[tone])}>{detail}</span>
        ) : null}
      </div>
      {children}
    </li>
  )
}

/** O que impediu a leitura da pasta. */
export type DetectionProblem = 'runner_off' | 'expired' | 'not_found' | 'failed'

/**
 * Passo 2 · Detecção (Paper "Janela · 640"): cabeça fill-1 com a pasta (nome
 * Anybody 14/18 600 + caminho mono 11) e "Trocar pasta"; abaixo, a lista do
 * que o runner achou. Lendo: uma linha "Lendo a pasta…". Sem acesso
 * (`readable: false`, EACCES): Não deu para ler + o texto de Privacidade.
 * A pasta já é projeto: "{nome} já está aberto. Ir para o projeto?".
 */
export function DetectionStep({
  name,
  path,
  inspection,
  items,
  problem,
  existing,
  onChangeFolder,
  onRetry,
}: {
  name: string
  path: string
  /** `null` enquanto o runner lê. */
  inspection: FolderInspection | null
  items: DetectionItem[]
  problem: DetectionProblem | null
  /** A pasta já é projeto da empresa. */
  existing: { name: string; onGo: () => void } | null
  onChangeFolder: () => void
  onRetry: () => void
}) {
  const t = useTranslations('shell.openProject')

  const retry = (
    <Button
      type="button"
      variant="link"
      size="inline"
      onClick={onRetry}
      className="shrink-0"
    >
      {t('retry')}
    </Button>
  )

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2.5 rounded-sm bg-fill-1 px-3 py-2.5">
        <FolderIcon
          aria-hidden="true"
          strokeWidth={1.5}
          className="size-4 shrink-0 text-text"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-px">
          <span className="truncate font-display text-base/[18px] font-semibold text-text">
            {name}
          </span>
          <span className="truncate font-mono text-2xs text-text-muted">
            {path}
          </span>
        </div>
        <Button
          type="button"
          variant="link"
          size="inline"
          onClick={onChangeFolder}
          className="shrink-0"
        >
          {t('detection.changeFolder')}
        </Button>
      </div>

      {existing ? (
        <Alert role="note" variant="info">
          <AlertDescription className="flex flex-wrap items-center gap-x-1 text-text">
            <span>{t('exists', { name: existing.name })}</span>
            <Button
              type="button"
              variant="link"
              size="inline"
              onClick={existing.onGo}
            >
              {t('goToProject')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {problem === 'runner_off' ? (
        <Alert role="note" variant="warning">
          <AlertDescription className="flex flex-col items-start gap-1.5">
            <span>{t('runnerOff')}</span>
            <code className="font-mono text-xs">{RUNNER_COMMAND}</code>
            {retry}
          </AlertDescription>
        </Alert>
      ) : (
        <ul className="flex flex-col gap-1">
          {problem === 'expired' ? (
            <DetectionRow status="error" title={t('expired')}>
              {retry}
            </DetectionRow>
          ) : problem === 'not_found' ? (
            <DetectionRow status="error" title={t('detection.notFound')} />
          ) : problem === 'failed' ? (
            <DetectionRow status="error" title={t('detection.failed')}>
              {retry}
            </DetectionRow>
          ) : !inspection ? (
            <DetectionRow status="reading" title={t('detection.reading')} />
          ) : !inspection.readable ? (
            <DetectionRow
              status="error"
              title={t('detection.unreadableTitle')}
              detail={t('detection.unreadable')}
              tone="danger"
            />
          ) : (
            items.map(({ key, ...item }) => (
              <DetectionRow key={key} {...item} />
            ))
          )}
        </ul>
      )}
    </div>
  )
}
