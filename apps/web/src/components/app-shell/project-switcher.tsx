'use client'

import { useEffect, useState } from 'react'
import { useFormatter, useNow, useTranslations } from 'next-intl'

import { cn } from 'cn'
import { CheckIcon, ChevronDownIcon, FolderIcon, PlusIcon } from 'lucide-react'

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@/components/ui/command'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar'
import { Skeleton } from '@/components/ui/skeleton'
import { useCompanyPermissions } from '@/hooks/use-company-permissions'
import { useCurrentCompany } from '@/hooks/use-current-company'
import { useCurrentProject } from '@/hooks/use-current-project'
import { useProjects } from '@/hooks/use-projects'
import { useSelectProject } from '@/hooks/use-select-project'
import type { ProjectSituation } from '@/lib/api/types'
import { relativeUnit } from '@/lib/relative-time'
import { useProjectStore } from '@/stores/project-store'

/**
 * Cor da situação (Paper "Situações do projeto"): ponto ou ícone + palavra.
 * "Em dia" leva o ✓ 12 em live-text no lugar do ponto.
 */
const SITUATION_TONE: Record<
  ProjectSituation['kind'],
  { text: string; dot: string | null; check?: true }
> = {
  your_turn: { text: 'text-primary-text', dot: 'bg-primary' },
  working: { text: 'text-live-text', dot: 'bg-live' },
  up_to_date: { text: 'text-live-text', dot: null, check: true },
  stopped: { text: 'text-text-muted', dot: 'bg-text-muted' },
  no_computer: { text: 'text-text-muted', dot: null },
}

const MIN_ELAPSED_MS = 60_000

/** "1 sua vez", "3 trabalhando", "Em dia", "Parado · há 3 dias", "Sem computador". */
function useSituationLabel() {
  const t = useTranslations('shell.project.situation')
  const format = useFormatter()
  const now = useNow({ updateInterval: 60_000 })
  return (situation: ProjectSituation) => {
    switch (situation.kind) {
      case 'your_turn':
        return t('yourTurn', { count: situation.count })
      case 'working':
        return t('working', { count: situation.count })
      case 'up_to_date':
        return t('upToDate')
      case 'no_computer':
        return t('noComputer')
      case 'stopped': {
        if (!situation.since) return t('stoppedNever')
        const since = new Date(situation.since)
        // Piso de 1 minuto: com o relógio do navegador atrás do servidor, `since`
        // pode ser depois de `now`, e o texto sairia "em 1 minuto" (futuro).
        const elapsed = Math.max(
          now.getTime() - since.getTime(),
          MIN_ELAPSED_MS,
        )
        return t('stopped', {
          time: format.relativeTime(since, {
            now: new Date(since.getTime() + elapsed),
            unit: relativeUnit(elapsed),
          }),
        })
      }
    }
  }
}

const TRIGGER =
  'h-13 gap-2.5 rounded-md border border-border bg-surface px-2 py-0 hover:border-border-hover hover:bg-surface active:border-border-hover active:bg-fill-1 focus-visible:shadow-[0_0_0_2px_var(--color-surface),0_0_0_4px_var(--color-focus)] focus-visible:ring-0 data-[state=open]:border-primary data-[state=open]:bg-surface data-[state=open]:shadow-[0_0_0_3px_var(--color-tint-selected)] data-open:hover:bg-surface'

/**
 * Seletor de projeto (Paper 8 · Projetos › "Seletor de projeto" e "Estados"),
 * logo abaixo do `CompanySwitcher`: diz em que pasta os agentes trabalham.
 * Fechado 52 × largura do menu (pasta 32, nome Anybody 14/18 600, situação na
 * linha 2); aberto, um menu 320 (`Popover` + `Command` do shadcn) com busca,
 * projetos 44 (nome + caminho mono 11 + situação; atual tint-selected + ✓) e
 * "Abrir pasta…" (Dono/Admin). Sem projeto: tracejado com "Abrir pasta"
 * (Dono/Admin) ou "Nenhum projeto" (Membro). Carregando: skeleton de 52.
 * Escolher numa tela de projeto abre a mesma tela no outro projeto.
 */
export function ProjectSwitcher({
  onOpenFolder,
  onNavigate,
}: {
  /** Abre a janela "Abrir projeto". */
  onOpenFolder: () => void
  onNavigate?: () => void
}) {
  const t = useTranslations('shell.project')
  const situationLabel = useSituationLabel()
  const { company } = useCurrentCompany()
  const canOpenFolder = useCompanyPermissions(company)?.openFolder ?? false
  const { project, isPending } = useCurrentProject()
  const projects = useProjects(company?.companyId).data ?? []
  const [open, setOpen] = useState(false)
  const selectProject = useSelectProject(company?.companyId)

  useEffect(() => {
    void useProjectStore.persist.rehydrate()
  }, [])

  if (!company) return null

  if (isPending) {
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          <div
            role="status"
            aria-label={t('loading')}
            className="flex h-13 items-center gap-2.5 rounded-md border border-border bg-surface px-2"
          >
            <Skeleton className="size-8 shrink-0 rounded-sm bg-fill-2" />
            <Skeleton className="h-2 w-24 rounded-full bg-fill-2" />
          </div>
        </SidebarMenuItem>
      </SidebarMenu>
    )
  }

  if (!project) {
    return (
      <SidebarMenu>
        <SidebarMenuItem>
          {canOpenFolder ? (
            <SidebarMenuButton
              size="lg"
              data-slot="project-switcher"
              onClick={onOpenFolder}
              className="h-13 gap-2 rounded-md border border-dashed border-border-hover bg-surface px-3 py-0 font-semibold text-primary-text hover:bg-surface hover:text-primary-text active:bg-fill-1 active:text-primary-text focus-visible:shadow-[0_0_0_2px_var(--color-surface),0_0_0_4px_var(--color-focus)] focus-visible:ring-0"
            >
              <PlusIcon aria-hidden="true" />
              <span>{t('openFolder')}</span>
            </SidebarMenuButton>
          ) : (
            <div
              data-slot="project-switcher-empty"
              className="flex h-13 items-center gap-2 rounded-md border border-dashed border-border-hover px-3 text-sm text-text-muted"
            >
              <FolderIcon aria-hidden="true" className="size-4 shrink-0" />
              <span>{t('none')}</span>
            </div>
          )}
        </SidebarMenuItem>
      </SidebarMenu>
    )
  }

  const choose = (projectId: string) => {
    setOpen(false)
    if (projectId === project.id) return
    if (selectProject(projectId)) onNavigate?.()
  }

  const openFolder = () => {
    setOpen(false)
    onOpenFolder()
  }

  const tone = SITUATION_TONE[project.situation.kind]

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <SidebarMenuButton
              size="lg"
              data-slot="project-switcher"
              aria-label={t('switch', {
                name: project.name,
                situation: situationLabel(project.situation),
              })}
              className={TRIGGER}
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-sm bg-fill-2">
                <FolderIcon
                  aria-hidden="true"
                  strokeWidth={1.5}
                  className="size-[18px]! text-text"
                />
              </span>
              <span className="grid min-w-0 flex-1 gap-px">
                <span className="truncate font-display text-base/[18px] font-semibold text-text">
                  {project.name}
                </span>
                <span className="truncate text-2xs font-semibold">
                  {tone.check ? (
                    <CheckIcon
                      aria-hidden="true"
                      data-slot="situation-check"
                      strokeWidth={2.5}
                      className={cn(
                        'mr-1 inline size-3! align-[-2px]',
                        tone.text,
                      )}
                    />
                  ) : null}
                  {tone.dot ? (
                    <span aria-hidden="true" className={tone.text}>
                      ●{' '}
                    </span>
                  ) : null}
                  <span className={tone.text}>
                    {situationLabel(project.situation)}
                  </span>
                </span>
              </span>
              <ChevronDownIcon
                aria-hidden="true"
                strokeWidth={1.5}
                className="size-3! text-text-muted"
              />
            </SidebarMenuButton>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className="w-80 gap-0 rounded-lg border border-border bg-surface p-1.5 shadow-[0_1px_2px_#16121c0f,0_4px_12px_#16121c0f] ring-0"
          >
            <Command className="rounded-none! bg-transparent p-0">
              <CommandInput
                variant="line"
                placeholder={t('search')}
                className="placeholder:text-text-placeholder"
              />
              <CommandList>
                <CommandEmpty className="py-4 text-text-muted">
                  {t('noResults')}
                </CommandEmpty>
                <CommandGroup className="p-0">
                  {projects.map((item) => {
                    const current = item.id === project.id
                    const itemTone = SITUATION_TONE[item.situation.kind]
                    return (
                      <CommandItem
                        key={item.id}
                        value={item.id}
                        keywords={[item.name, item.path ?? '']}
                        data-checked={current}
                        onSelect={choose}
                        className="h-11 gap-2.5 rounded-sm px-2 py-0 data-selected:bg-tint-hover data-[checked=true]:bg-tint-selected [&>svg:last-child]:size-3.5! [&>svg:last-child]:text-primary-text!"
                      >
                        <span className="flex min-w-0 flex-1 flex-col gap-px">
                          <span className="truncate font-display text-sm/4 font-semibold text-text">
                            {item.name}
                          </span>
                          {item.path ? (
                            <span className="truncate font-mono text-2xs text-text-muted">
                              {item.path}
                            </span>
                          ) : null}
                        </span>
                        <span className="flex shrink-0 items-center gap-1">
                          {itemTone.check ? (
                            <CheckIcon
                              aria-hidden="true"
                              data-slot="situation-check"
                              strokeWidth={2.5}
                              className={cn('size-3 shrink-0', itemTone.text)}
                            />
                          ) : null}
                          {itemTone.dot ? (
                            <span
                              aria-hidden="true"
                              className={cn(
                                'size-1.5 shrink-0 rounded-full',
                                itemTone.dot,
                              )}
                            />
                          ) : null}
                          <span
                            className={cn(
                              'text-xs font-semibold',
                              itemTone.text,
                            )}
                          >
                            {situationLabel(item.situation)}
                          </span>
                        </span>
                      </CommandItem>
                    )
                  })}
                </CommandGroup>
                {canOpenFolder ? (
                  <>
                    <CommandSeparator
                      alwaysRender
                      className="mx-0 my-1 bg-divider"
                    />
                    <CommandGroup forceMount className="p-0">
                      <CommandItem
                        forceMount
                        value="open-folder"
                        onSelect={openFolder}
                        className="h-9 gap-2 rounded-sm px-2 py-0 font-semibold text-text data-selected:bg-tint-hover"
                      >
                        <PlusIcon aria-hidden="true" className="text-text" />
                        <span className="flex-1">{t('openFolderMenu')}</span>
                      </CommandItem>
                    </CommandGroup>
                  </>
                ) : null}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
