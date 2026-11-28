'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { isAxiosError } from 'axios'
import { cn } from 'cn'
import { ChevronRightIcon, XIcon } from 'lucide-react'

import {
  DEFAULT_PROJECT_PERMISSIONS,
  type FolderInspection,
  type ProjectPermissions,
} from '@capricorn/agents'

import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from '@/components/ui/dialog'
import { Spinner } from '@/components/ui/spinner'
import { useCurrentCompany } from '@/hooks/use-current-company'
import { useMyRunner } from '@/hooks/use-my-runner'
import { useOpenProject } from '@/hooks/use-open-project'
import { useProjects } from '@/hooks/use-projects'
import {
  type RunnerJobState,
  RunnerRequestError,
  usePickFolder,
  useRunnerJob,
} from '@/hooks/use-runner-request'
import { useSelectProject } from '@/hooks/use-select-project'
import { errorCodeOf, errorMessageKey } from '@/lib/api/errors'

import {
  type DetectionProblem,
  DetectionStep,
  useDetectionItems,
} from './detection-step'
import { FolderStep, type PickProblem } from './folder-step'
import { PermissionsStep } from './permissions-step'

type Step = 1 | 2 | 3

const STEPS = ['folder', 'detection', 'permissions'] as const

/** Última parte do caminho (o nome provisório da pasta enquanto o runner lê). */
const baseName = (path: string) =>
  path.split(/[\\/]/).filter(Boolean).at(-1) ?? path

function pickProblemOf(error: unknown): PickProblem | null {
  if (error === null) return null
  if (error instanceof RunnerRequestError) {
    if (error.code === 'expired') return 'expired'
    return error.code === 'picker_unavailable' ? 'unavailable' : 'failed'
  }
  if (isAxiosError(error) && errorCodeOf(error) === 'runner_offline') {
    return 'runner_off'
  }
  return 'failed'
}

function detectionProblemOf(state: RunnerJobState): DetectionProblem | null {
  switch (state.status) {
    case 'error':
      return state.code === 'runner_offline' ? 'runner_off' : 'failed'
    case 'expired':
      return 'expired'
    case 'failed':
      return state.code === 'folder_not_found' ? 'not_found' : 'failed'
    default:
      return null
  }
}

/** Indicador 1·2·3 (Paper): feito = ✓ live, atual = número em primary + palavra 600, depois = número em círculo de borda. */
function StepIndicator({ step }: { step: Step }) {
  const t = useTranslations('shell.openProject.steps')
  return (
    <ol aria-label={t('label')} className="hidden items-center gap-2.5 md:flex">
      {STEPS.map((key, index) => {
        const number = (index + 1) as Step
        const state =
          number < step ? 'done' : number === step ? 'current' : 'next'
        return [
          index > 0 ? (
            <li
              key={`line-${key}`}
              aria-hidden="true"
              className="h-px flex-1 bg-border"
            />
          ) : null,
          <li
            key={key}
            data-state={state}
            aria-current={state === 'current' ? 'step' : undefined}
            className="flex items-center gap-1.5"
          >
            {state === 'done' ? (
              <svg
                aria-hidden="true"
                viewBox="0 0 18 18"
                className="size-[18px] shrink-0"
              >
                <circle cx="9" cy="9" r="9" fill="var(--color-live-bg)" />
                <path
                  d="M5.2 9.3 7.6 11.7 12.8 6.5"
                  fill="none"
                  stroke="var(--color-live-text)"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : (
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-[18px] shrink-0 items-center justify-center rounded-full font-mono text-[10px]/3 font-bold',
                  state === 'current'
                    ? 'bg-primary text-on-primary'
                    : 'border-[1.5px] border-border-hover text-text-muted',
                )}
              >
                {number}
              </span>
            )}
            <span
              className={cn(
                'text-sm',
                state === 'current'
                  ? 'font-semibold text-text'
                  : state === 'done'
                    ? 'font-semibold text-text-muted'
                    : 'font-medium text-text-muted',
              )}
            >
              {t(key)}
            </span>
          </li>,
        ]
      })}
    </ol>
  )
}

/** Corpo da janela: o estado dela some ao fechar (o Dialog desmonta o conteúdo). */
function OpenProjectWindow({ onClose }: { onClose: () => void }) {
  const t = useTranslations('shell.openProject')
  const tCommon = useTranslations('common')
  const { company } = useCurrentCompany()
  const companyId = company?.companyId
  const projects = useProjects(companyId).data ?? []
  const runner = useMyRunner(companyId)
  const selectProject = useSelectProject(companyId)

  const [step, setStep] = useState<Step>(1)
  const [path, setPath] = useState('')
  const [permissions, setPermissions] = useState<ProjectPermissions>(
    DEFAULT_PROJECT_PERMISSIONS,
  )
  const pick = usePickFolder(companyId)
  const inspect = useRunnerJob(companyId)
  const opening = useOpenProject(companyId, { onOpened: onClose })

  const recents = [
    ...new Set(projects.flatMap((project) => project.path ?? [])),
  ]
  const runnerDown = runner.data === null
  const pickProblem: PickProblem | null = runnerDown
    ? 'runner_off'
    : pickProblemOf(pick.error)

  const inspection =
    inspect.state.status === 'done'
      ? (inspect.state.result as FolderInspection)
      : null
  const items = useDetectionItems(inspection)
  const nameOf = (projectId: string, fallback: string) =>
    projects.find((project) => project.id === projectId)?.name ?? fallback

  const goTo = (projectId: string) => {
    selectProject(projectId)
    onClose()
  }

  const inspectFolder = (folder: string) => {
    opening.reset()
    setPath(folder)
    setStep(2)
    inspect.start({ kind: 'inspect', path: folder })
  }

  const choose = () =>
    pick.mutate(undefined, {
      onSuccess: (chosen) => {
        // `null`: a pessoa fechou o seletor; fica no passo 1, sem erro
        if (chosen) inspectFolder(chosen)
      },
    })

  const existingId = inspection?.existingProjectId ?? null
  const canContinue =
    step === 1
      ? !runnerDown && path.trim() !== '' && !pick.isPending
      : step === 2
        ? inspection?.readable === true && existingId === null
        : !opening.isOpening && opening.existingProjectId === null

  const next = () => {
    if (step === 1) inspectFolder(path.trim())
    else if (step === 2) setStep(3)
    else {
      const { name, path: folder } = inspection as FolderInspection
      opening.open({ name, path: folder, permissions })
    }
  }

  const back = () => {
    opening.reset()
    if (step === 2) {
      inspect.reset()
      setStep(1)
    } else setStep(2)
  }

  return (
    <>
      <div className="flex flex-col gap-4 border-b border-divider px-6 pt-6 pb-[18px]">
        <div className="flex items-center gap-3">
          <DialogTitle className="flex-1 text-xl font-bold tracking-normal text-text">
            {t('title')}
          </DialogTitle>
          <DialogClose asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('close')}
              className="-mr-1.5 text-text-muted hover:text-text"
            >
              <XIcon aria-hidden="true" />
            </Button>
          </DialogClose>
        </div>
        <StepIndicator step={step} />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
        <p className="text-base text-text-muted md:hidden">
          {t('desktopOnly')}
        </p>
        <div className="hidden md:block">
          {step === 1 ? (
            <FolderStep
              path={path}
              onPathChange={setPath}
              recents={recents}
              picking={pick.isPending}
              problem={pickProblem}
              runnerDown={runnerDown}
              onChoose={choose}
            />
          ) : step === 2 ? (
            <DetectionStep
              name={inspection?.name ?? baseName(path)}
              path={inspection?.path ?? path}
              inspection={inspection}
              items={items}
              problem={detectionProblemOf(inspect.state)}
              existing={
                existingId
                  ? {
                      name: nameOf(
                        existingId,
                        (inspection as FolderInspection).name,
                      ),
                      onGo: () => goTo(existingId),
                    }
                  : null
              }
              onChangeFolder={back}
              onRetry={() => inspectFolder(path)}
            />
          ) : (
            <div className="flex flex-col gap-4">
              <PermissionsStep
                permissions={permissions}
                onChange={setPermissions}
              />
              {opening.existingProjectId ? (
                <Alert role="note" variant="info">
                  <AlertDescription className="flex flex-wrap items-center gap-x-1 text-text">
                    <span>
                      {t('exists', {
                        name: nameOf(
                          opening.existingProjectId,
                          (inspection as FolderInspection).name,
                        ),
                      })}
                    </span>
                    <Button
                      type="button"
                      variant="link"
                      size="inline"
                      onClick={() => goTo(opening.existingProjectId as string)}
                    >
                      {t('goToProject')}
                    </Button>
                  </AlertDescription>
                </Alert>
              ) : opening.error ? (
                <Alert variant="destructive">
                  <AlertDescription>
                    {tCommon(errorMessageKey(opening.error))}
                  </AlertDescription>
                </Alert>
              ) : null}
            </div>
          )}
        </div>
      </div>

      <div className="hidden items-center gap-2 border-t border-divider bg-fill-1 px-6 py-3.5 md:flex">
        {step > 1 ? (
          <Button
            type="button"
            variant="ghost"
            onClick={back}
            className="h-8 px-3 font-semibold text-text-muted hover:bg-tint-hover hover:text-text"
          >
            {t('back')}
          </Button>
        ) : null}
        <span className="flex-1 text-xs text-text-muted">
          {step === 2 && inspection?.readable
            ? t('count', { read: items.length, total: items.length })
            : null}
        </span>
        <Button
          type="button"
          onClick={next}
          disabled={!canContinue}
          aria-busy={opening.isOpening}
          className="h-8 gap-1.5 px-3.5 font-semibold text-on-primary"
        >
          {step === 3 ? (
            <>
              {opening.isOpening ? (
                <Spinner aria-hidden="true" className="size-3.5" />
              ) : null}
              {t('open')}
            </>
          ) : (
            <>
              {t('continue')}
              <ChevronRightIcon aria-hidden="true" className="size-3" />
            </>
          )}
        </Button>
      </div>
    </>
  )
}

/**
 * Janela "Abrir projeto" (Paper 8 · Projetos › "Janela · 640" e "Os três
 * passos"): 640, raio lg, sombra forte; indicador 1·2·3 no topo e rodapé
 * Voltar · contagem · Continuar ("Abrir projeto" no passo 3). Passo 1 escolhe
 * a pasta (o runner abre o seletor do sistema), passo 2 mostra o que o runner
 * achou nela, passo 3 a matriz de permissões. Abaixo de `md` não abre pasta:
 * só a nota de usar o Capricorn no computador.
 */
export function OpenProjectDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-lg bg-surface p-0 text-text shadow-[0_2px_6px_#16121c14,0_16px_40px_#16121c24] ring-0 sm:max-w-[640px]"
      >
        <OpenProjectWindow onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}
