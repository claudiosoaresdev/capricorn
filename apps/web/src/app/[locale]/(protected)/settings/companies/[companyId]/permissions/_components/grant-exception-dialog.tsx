'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'
import { ChevronDownIcon } from 'lucide-react'

import { RANK_ORDER } from '@capricorn/authz'

import { AgentFace } from '@/components/agent-face'
import { RANK_TEXT } from '@/components/agent-rank'
import { FormAlert } from '@/components/form-alert'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldLabel } from '@/components/ui/field'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useGrantException } from '@/hooks/use-grant-exception'
import { useTeams } from '@/hooks/use-teams'
import { errorCodeOf, errorMessageKey } from '@/lib/api/errors'
import type {
  AgentCard,
  AgentRank,
  EditableMatrixAction,
} from '@/lib/api/types'

/** As ações que uma exceção libera (as mesmas colunas editáveis da matriz). */
export const EDITABLE_ACTIONS: readonly EditableMatrixAction[] = [
  'READ',
  'EDIT',
  'RUN_COMMAND',
  'PUSH',
]

const AGENT_FIELD = 'grant-exception-agent'

/** Barras + nome do rank, na cor do rank (Paper: mono 2xs e 12/600). */
function RankTag({ rank }: { rank: AgentRank }) {
  const t = useTranslations('company.permissions.ranks')
  return (
    <span
      className={cn(
        'flex shrink-0 items-center gap-1.5 text-xs font-semibold',
        RANK_TEXT[rank],
      )}
    >
      <span aria-hidden="true" className="font-mono text-2xs">
        {'▮'.repeat(RANK_ORDER[rank] + 1)}
      </span>
      {t(rank)}
    </span>
  )
}

/**
 * "Dar exceção" (Paper "Permissões dos agentes · Dar exceção"): escolhe o
 * agente (rosto, nome e rank) e uma das quatro ações; **Dar exceção** só
 * habilita com os dois. A duplicata (409 `exception_exists`) e as outras
 * falhas aparecem dentro do diálogo, que não fecha.
 */
export function GrantExceptionDialog({
  companyId,
  projectId,
  open,
  onOpenChange,
}: {
  companyId: string
  projectId: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="w-[460px] gap-0 overflow-hidden rounded-lg bg-surface p-0 shadow-[0_24px_48px_#16121C33] ring-0 sm:max-w-[460px]"
      >
        <GrantForm
          companyId={companyId}
          projectId={projectId}
          onClose={() => onOpenChange(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

function GrantForm({
  companyId,
  projectId,
  onClose,
}: {
  companyId: string
  projectId: string
  onClose: () => void
}) {
  const t = useTranslations('company.permissions')
  const common = useTranslations('common')
  const teams = useTeams(companyId)
  const grant = useGrantException(companyId, projectId)
  const [agentId, setAgentId] = useState<string>()
  const [action, setAction] = useState<EditableMatrixAction>()
  const [picking, setPicking] = useState(false)

  const agents: AgentCard[] = (teams.data?.teams ?? []).flatMap((team) =>
    team.squads.flatMap((squad) => squad.agents),
  )
  const chosen = agents.find((agent) => agent.id === agentId)

  let error: string | null = null
  if (grant.isError) {
    const code = errorCodeOf(grant.error)
    error =
      code === 'unknown'
        ? t('grant.error')
        : common(errorMessageKey(grant.error))
  }

  const ready = agentId && action ? { agentId, action } : null

  return (
    <>
      <DialogHeader className="gap-1.5 border-b border-divider px-6 pt-6 pb-4">
        <DialogTitle className="font-display text-xl leading-xl font-bold text-text">
          {t('grant.title')}
        </DialogTitle>
        <DialogDescription className="text-sm leading-sm text-text-muted">
          {t('grant.description')}
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-4 px-6 py-5">
        <Field className="gap-1.5">
          <FieldLabel
            htmlFor={AGENT_FIELD}
            className="text-xs font-semibold text-text"
          >
            {t('grant.agent')}
          </FieldLabel>
          <Popover open={picking} onOpenChange={setPicking}>
            <PopoverTrigger asChild>
              <Button
                id={AGENT_FIELD}
                type="button"
                variant="outline"
                role="combobox"
                aria-expanded={picking}
                className="h-9 w-full justify-start gap-2.5 rounded-sm border-border bg-surface px-2.5 text-sm font-normal hover:bg-surface aria-expanded:border-focus aria-expanded:bg-surface aria-expanded:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-focus)_20%,transparent)]"
              >
                {chosen ? (
                  <>
                    <AgentFace
                      agentId={chosen.id}
                      name={chosen.name}
                      icon={{
                        face: chosen.iconFace,
                        scheme: chosen.iconScheme,
                      }}
                      className="size-[22px]"
                    />
                    <span className="min-w-0 grow truncate text-left font-semibold text-text">
                      {chosen.name}
                    </span>
                    <RankTag rank={chosen.rank} />
                  </>
                ) : (
                  <span className="grow text-left text-text-placeholder">
                    {t('grant.agentPlaceholder')}
                  </span>
                )}
                <ChevronDownIcon
                  aria-hidden="true"
                  className="size-3.5 text-text-muted"
                />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="start"
              className="w-(--radix-popover-trigger-width) gap-0 rounded-md border border-border bg-surface p-1 shadow-[0_2px_6px_#16121C14,0_16px_40px_#16121C24] ring-0"
            >
              <Command className="rounded-none! bg-transparent p-0">
                <CommandList>
                  <CommandEmpty className="py-4 text-text-muted">
                    {t('grant.noAgents')}
                  </CommandEmpty>
                  <CommandGroup className="p-0">
                    {agents.map((agent) => (
                      <CommandItem
                        key={agent.id}
                        value={agent.id}
                        keywords={[agent.name]}
                        data-checked={agent.id === agentId}
                        onSelect={(id) => {
                          setAgentId(id)
                          setPicking(false)
                          grant.reset()
                        }}
                        className="h-10 gap-2.5 rounded-sm px-2 py-0 data-selected:bg-tint-hover data-[checked=true]:bg-tint-selected"
                      >
                        <AgentFace
                          agentId={agent.id}
                          name={agent.name}
                          icon={{
                            face: agent.iconFace,
                            scheme: agent.iconScheme,
                          }}
                          className="size-6"
                        />
                        <span className="min-w-0 grow truncate text-sm font-semibold text-text">
                          {agent.name}
                        </span>
                        <RankTag rank={agent.rank} />
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        </Field>

        <Field className="gap-1.5">
          <FieldLabel
            id="grant-exception-action"
            className="text-xs font-semibold text-text"
          >
            {t('grant.action')}
          </FieldLabel>
          <ToggleGroup
            type="single"
            aria-labelledby="grant-exception-action"
            value={action ?? ''}
            onValueChange={(value) => {
              setAction((value || undefined) as EditableMatrixAction)
              grant.reset()
            }}
            spacing={2}
            className="w-full"
          >
            {EDITABLE_ACTIONS.map((item) => (
              <ToggleGroupItem
                key={item}
                value={item}
                className="h-8 flex-1 rounded-sm border border-border bg-surface text-sm font-semibold text-text hover:bg-tint-hover data-[state=on]:border-primary data-[state=on]:bg-tint-selected data-[state=on]:text-primary-text"
              >
                {t(
                  `actions.${item.toLowerCase() as Lowercase<EditableMatrixAction>}`,
                )}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Field>

        {error ? <FormAlert>{error}</FormAlert> : null}
      </div>

      <DialogFooter
        variant="inline"
        className="items-center gap-2 bg-fill-1 px-6 py-3.5 sm:flex-row"
      >
        <p className="mr-auto max-w-[200px] text-xs leading-xs text-text-muted">
          {t('grant.note')}
        </p>
        <Button
          type="button"
          variant="ghost"
          onClick={onClose}
          className="h-8 px-3.5 text-sm font-semibold text-text-muted"
        >
          {t('grant.cancel')}
        </Button>
        <Button
          type="button"
          disabled={!ready || grant.isPending}
          onClick={
            ready
              ? () => grant.mutate(ready, { onSuccess: onClose })
              : undefined
          }
          className="h-8 px-3.5 text-sm font-semibold disabled:bg-fill-2 disabled:text-text-disabled disabled:opacity-100"
        >
          {t('grant.confirm')}
        </Button>
      </DialogFooter>
    </>
  )
}
