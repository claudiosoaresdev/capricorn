'use client'

import { useTranslations } from 'next-intl'

import { cn } from 'cn'
import { CheckIcon, FolderIcon } from 'lucide-react'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group'
import { Spinner } from '@/components/ui/spinner'

/** Comando que liga o runner neste computador (monorepo do Capricorn). */
export const RUNNER_COMMAND = 'npm run dev -w @capricorn/runner'

/** Foco do Paper: 2px surface + 2px focus. */
const FOCUS =
  'focus-visible:border-border focus-visible:shadow-[0_0_0_2px_var(--color-surface),0_0_0_4px_var(--color-focus)] focus-visible:ring-0'

/** Por que o seletor não deu certo. */
/** `unavailable`: o runner não tem seletor de pastas (`picker_unavailable`); a pessoa cola o caminho. */
export type PickProblem = 'runner_off' | 'expired' | 'unavailable' | 'failed'

/**
 * Passo 1 · Pasta (Paper "Os três passos" › 1): campo de caminho 36 em fill-1
 * (mono 12) + "Escolher…" (botão com borda que abre o seletor do sistema no
 * runner; carregando enquanto a pessoa escolhe lá),
 * "Recentes" em mono 12 (atual = tint-selected + ✓) e a ajuda. Runner
 * desligado: o aviso com o comando no lugar da ajuda.
 */
export function FolderStep({
  path,
  onPathChange,
  recents,
  picking,
  problem,
  runnerDown,
  onChoose,
}: {
  path: string
  onPathChange: (path: string) => void
  /** Caminhos dos projetos da empresa, sem repetir. */
  recents: string[]
  /** O pedido `pick` está em andamento (o seletor do sistema aberto). */
  picking: boolean
  problem: PickProblem | null
  /** `GET /runner` disse que não há runner ligado: "Escolher…" desligado. */
  runnerDown: boolean
  onChoose: () => void
}) {
  const t = useTranslations('shell.openProject')
  const runnerOff = problem === 'runner_off'

  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-display text-lg font-semibold text-text">
        {t('folder.title')}
      </h3>
      <div className="flex gap-1.5">
        <InputGroup className="h-9 border-border bg-fill-1 has-[[data-slot=input-group-control]:focus-visible]:border-border has-[[data-slot=input-group-control]:focus-visible]:shadow-[0_0_0_2px_var(--color-surface),0_0_0_4px_var(--color-focus)] has-[[data-slot=input-group-control]:focus-visible]:ring-0 dark:bg-fill-1">
          <InputGroupAddon className="pl-2.5 text-text-muted">
            <FolderIcon
              aria-hidden="true"
              strokeWidth={1.5}
              className="size-3.5"
            />
          </InputGroupAddon>
          <InputGroupInput
            aria-label={t('folder.path')}
            value={path}
            onChange={(event) => onPathChange(event.target.value)}
            spellCheck={false}
            autoComplete="off"
            className="h-full font-mono text-xs text-text md:text-xs"
          />
        </InputGroup>
        <Button
          type="button"
          variant="outline"
          size="lg"
          onClick={() => {
            if (!picking) onChoose()
          }}
          disabled={runnerDown}
          aria-busy={picking}
          className={cn(
            'min-w-[84px] bg-surface px-2.5 text-text hover:border-border-hover hover:bg-surface active:border-border-hover active:bg-fill-1 disabled:bg-fill-1 disabled:text-text-disabled disabled:opacity-100 aria-busy:hover:border-border dark:bg-surface',
            FOCUS,
          )}
        >
          {picking ? (
            <Spinner
              aria-label={t('folder.choose')}
              className="text-text-muted"
            />
          ) : (
            t('folder.choose')
          )}
        </Button>
      </div>

      {recents.length > 0 ? (
        <div className="flex flex-col gap-0.5 pt-1">
          <h4 className="pb-1.5 font-mono text-2xs tracking-caps text-text-muted uppercase">
            {t('folder.recents')}
          </h4>
          {recents.map((recent) => {
            const current = recent === path
            return (
              <Button
                key={recent}
                type="button"
                variant="ghost"
                aria-pressed={current}
                onClick={() => onPathChange(recent)}
                className={cn(
                  'h-[30px] justify-between gap-2 rounded-sm px-1.5 font-mono text-xs font-normal text-text-muted hover:bg-tint-hover hover:text-text active:bg-tint-pressed',
                  current &&
                    'bg-tint-selected text-text hover:bg-tint-selected',
                  FOCUS,
                )}
              >
                <span className="truncate">{recent}</span>
                {current ? (
                  <CheckIcon
                    aria-hidden="true"
                    strokeWidth={2}
                    className="size-3 text-primary-text"
                  />
                ) : null}
              </Button>
            )
          })}
        </div>
      ) : null}

      {runnerOff ? (
        <Alert role="note" variant="warning">
          <AlertDescription className="flex flex-col gap-1.5">
            <span>{t('runnerOff')}</span>
            <code className="font-mono text-xs">{RUNNER_COMMAND}</code>
          </AlertDescription>
        </Alert>
      ) : problem === 'unavailable' ? (
        <Alert role="note" variant="warning">
          <AlertDescription>{t('folder.unavailable')}</AlertDescription>
        </Alert>
      ) : problem ? (
        <Alert variant="destructive">
          <AlertDescription className="flex flex-wrap items-center gap-x-2">
            <span>
              {problem === 'expired' ? t('expired') : t('folder.failed')}
            </span>
            <Button
              type="button"
              variant="link"
              size="inline"
              onClick={onChoose}
              className="text-danger-text"
            >
              {t('retry')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : (
        <p className="text-xs text-text-muted">{t('folder.help')}</p>
      )}
    </div>
  )
}
