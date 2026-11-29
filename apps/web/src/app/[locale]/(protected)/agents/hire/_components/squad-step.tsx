'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { cn } from 'cn'
import { CrownIcon, PlusIcon, UsersIcon } from 'lucide-react'
import { useQueryState } from 'nuqs'

import { AgentFace } from '@/components/agent-face'
import { RankBars } from '@/components/agent-rank'
import { ApiErrorBanner } from '@/components/api-error-banner'
import { LoadError } from '@/components/load-error'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Item, ItemContent, ItemMedia, ItemTitle } from '@/components/ui/item'
import { Spinner } from '@/components/ui/spinner'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useHireAgent } from '@/hooks/use-hire-agent'
import { useTeams } from '@/hooks/use-teams'
import { errorCodeOf } from '@/lib/api/errors'
import type { HiredAgent, HireDraw, HireRole, TeamSquad } from '@/lib/api/types'

import { AgentSummary } from './agent-summary'
import { HireFrame, panelButton, StepHeading } from './hire-frame'

const NEW = 'new'
const SQUAD_NAME_ID = 'squad-name'

/**
 * Passo 3 · Squad (Paper "Escolher squad" e "Sem squad"): cartões dos squads
 * do setor, com líder e rostos, e "Novo squad em {setor}". Setor sem squad
 * pede o nome e contrata criando o squad. `?squad=<id>` (de "Contratar para o
 * squad") já deixa esse squad escolhido, se for do setor. `409 name_taken` volta para
 * Conhecer; `409 squad_name_taken` fica no campo do nome do squad.
 */
export function SquadStep({
  companyId,
  role,
  draw,
  onBack,
  onHired,
  onNameTaken,
}: {
  companyId: string
  role: HireRole
  draw: HireDraw
  onBack: () => void
  onHired: (agent: HiredAgent, squadName: string) => void
  onNameTaken: (error: unknown) => void
}) {
  const t = useTranslations('hire')
  const tErrors = useTranslations('common.errors')
  const teams = useTeams(companyId)
  const hire = useHireAgent(companyId)
  const [choice, setChoice] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [nameError, setNameError] = useState<string | null>(null)
  const [otherError, setOtherError] = useState<unknown>(null)

  const sector = t(`sectors.${role.sector}`)
  const squads =
    teams.data?.teams.find((team) => team.sector === role.sector)?.squads ?? []
  // "Contratar para o squad" (Equipes e squads) chega com `?squad=<id>`
  const [squadParam] = useQueryState('squad')
  const preselected = squads.find((item) => item.id === squadParam) ?? squads[0]
  const selected = choice ?? preselected?.id ?? NEW
  const squad = squads.find((candidate) => candidate.id === selected)
  const creating = !squad

  const squadLabel = squad
    ? squad.leader
      ? t('squad.squadLeader', { squad: squad.name, leader: squad.leader.name })
      : squad.name
    : newName.trim()
      ? t('squad.squadNew', { squad: newName.trim() })
      : '—'

  const submit = () => {
    const name = newName.trim()
    if (creating && !name) {
      setNameError(t('squad.newNameRequired'))
      return
    }
    setNameError(null)
    setOtherError(null)
    hire.mutate(
      {
        roleId: role.id,
        name: draw.name,
        iconFace: draw.iconFace,
        iconScheme: draw.iconScheme,
        personality: draw.personality,
        squad: squad ? { id: squad.id } : { newName: name },
      },
      {
        onSuccess: (agent) => onHired(agent, squad ? squad.name : name),
        onError: (error) => {
          const code = errorCodeOf(error)
          if (code === 'name_taken') onNameTaken(error)
          else if (code === 'squad_name_taken') {
            setNameError(tErrors('squad_name_taken'))
          } else setOtherError(error)
        },
      },
    )
  }

  const nameField = (
    <Field data-invalid={nameError ? true : undefined} className="gap-1.5">
      <FieldLabel htmlFor={SQUAD_NAME_ID} className="text-sm font-semibold">
        {t('squad.newName')}
      </FieldLabel>
      <Input
        id={SQUAD_NAME_ID}
        className="h-9 text-base"
        maxLength={40}
        value={newName}
        onChange={(event) => setNewName(event.target.value)}
        aria-invalid={nameError ? true : undefined}
        aria-describedby={nameError ? `${SQUAD_NAME_ID}-error` : undefined}
      />
      <FieldError id={`${SQUAD_NAME_ID}-error`}>{nameError}</FieldError>
    </Field>
  )

  return (
    <HireFrame
      step={2}
      panel={{
        eyebrow: t('squad.summary'),
        children: (
          <>
            <AgentSummary draw={draw} role={role} squad={squadLabel} />
            <p className="text-xs font-medium text-text-muted">
              {t('squad.note')}
            </p>
          </>
        ),
        actions: (
          <>
            <Button
              className={panelButton}
              disabled={hire.isPending || teams.isPending || teams.isError}
              onClick={submit}
            >
              {hire.isPending ? (
                <>
                  <Spinner aria-hidden="true" role="presentation" />
                  {t('squad.hiring')}
                </>
              ) : creating && teams.isSuccess ? (
                t('squad.createAndHire')
              ) : (
                t('squad.hire', { name: draw.name })
              )}
            </Button>
            <Button variant="outline" className={panelButton} onClick={onBack}>
              {t('squad.back')}
            </Button>
          </>
        ),
      }}
    >
      <StepHeading
        title={t('squad.title', { name: draw.name })}
        description={
          squads.length > 0
            ? t('squad.description', { sector })
            : t('squad.emptyDescription')
        }
      />
      {otherError ? <ApiErrorBanner error={otherError} /> : null}
      {teams.isPending ? (
        <p
          role="status"
          className="flex items-center gap-2 text-sm text-text-muted"
        >
          <Spinner aria-hidden="true" />
          {t('loading')}
        </p>
      ) : teams.isError ? (
        <LoadError
          message={t('loadError')}
          retryLabel={t('retry')}
          onRetry={() => void teams.refetch()}
        />
      ) : squads.length > 0 ? (
        <div className="flex flex-col gap-2.5">
          <ToggleGroup
            type="single"
            orientation="vertical"
            spacing={2.5}
            value={selected}
            onValueChange={(value) => {
              if (value) setChoice(value)
            }}
            aria-label={t('squad.squadsLabel', { sector })}
            className="w-full gap-2.5"
          >
            {squads.map((item) => (
              <SquadCard key={item.id} squad={item} />
            ))}
            <ToggleGroupItem
              value={NEW}
              className="h-auto w-full justify-start gap-2.5 rounded-md border-[1.5px] border-dashed border-border-hover bg-transparent px-4 py-3.5 text-sm font-semibold text-text hover:bg-tint-hover data-[state=on]:border-solid data-[state=on]:border-primary data-[state=on]:bg-tint-selected"
            >
              <PlusIcon aria-hidden="true" className="size-3.5" />
              {t('squad.newSquad', { sector })}
            </ToggleGroupItem>
          </ToggleGroup>
          {creating ? nameField : null}
        </div>
      ) : (
        <Empty className="items-stretch gap-[18px] rounded-lg border-[1.5px] border-border-hover p-6 text-left">
          <EmptyHeader className="max-w-none flex-row items-center gap-3">
            <EmptyMedia
              variant="icon"
              className="mb-0 size-10 rounded-md bg-warn-bg text-warn-text"
            >
              <UsersIcon aria-hidden="true" className="size-[18px]" />
            </EmptyMedia>
            <div className="flex flex-col gap-0.5">
              <EmptyTitle className="font-sans text-md font-semibold tracking-normal text-text">
                {t('squad.emptyTitle', { sector })}
              </EmptyTitle>
              <EmptyDescription className="text-sm font-medium text-text-muted">
                {t('squad.emptyHint')}
              </EmptyDescription>
            </div>
          </EmptyHeader>
          <EmptyContent className="max-w-none items-stretch gap-[18px]">
            {nameField}
            {role.canLeadSquad ? <LeadHint name={draw.name} /> : null}
          </EmptyContent>
        </Empty>
      )}
    </HireFrame>
  )
}

function LeadHint({ name }: { name: string }) {
  const t = useTranslations('hire.squad')
  return (
    <Item
      variant="muted"
      className="flex-nowrap gap-2.5 rounded-md bg-fill-1 px-3.5 py-3"
    >
      <ItemMedia>
        <CrownIcon aria-hidden="true" className="size-4 text-text" />
      </ItemMedia>
      <ItemContent>
        <ItemTitle className="line-clamp-none text-sm font-medium text-text">
          {t('leadHint', { name })}
        </ItemTitle>
      </ItemContent>
    </Item>
  )
}

/** Cartão de squad: bolinha de escolha, nome, líder e os rostos. */
function SquadCard({ squad }: { squad: TeamSquad }) {
  const t = useTranslations('hire.squad')
  const leader = squad.leader
  const leaderCard = squad.agents.find((agent) => agent.id === leader?.id)
  return (
    <ToggleGroupItem
      value={squad.id}
      className="group/squad h-auto w-full justify-start gap-3.5 rounded-md border border-border bg-transparent px-4 py-3.5 text-left whitespace-normal hover:bg-tint-hover data-[state=on]:border-[1.5px] data-[state=on]:border-primary data-[state=on]:bg-tint-selected"
    >
      <span
        aria-hidden="true"
        className="size-[18px] shrink-0 rounded-full border-[1.5px] border-border-hover group-data-[state=on]/squad:border-[5px] group-data-[state=on]/squad:border-primary"
      />
      <span className="flex min-w-0 grow flex-col gap-1">
        <span className="text-md leading-5 font-semibold text-text">
          {squad.name}
        </span>
        <span className="flex flex-wrap items-center gap-1.5 text-xs">
          {leader ? (
            <>
              <AgentFace
                agentId={leader.id}
                name={leader.name}
                icon={
                  leaderCard
                    ? {
                        face: leaderCard.iconFace,
                        scheme: leaderCard.iconScheme,
                      }
                    : undefined
                }
                className="size-[18px]"
              />
              <span className="font-semibold text-text">{leader.name}</span>
              <RankBars rank={leader.rank} />
              <span className="font-medium text-text-muted">
                {t('leader')} · {t('agents', { count: squad.agents.length })}
              </span>
            </>
          ) : (
            <span className="font-medium text-text-muted">
              {t('noLeader')} · {t('agents', { count: squad.agents.length })}
            </span>
          )}
        </span>
      </span>
      <span className="flex shrink-0 items-center">
        {squad.agents.slice(0, 4).map((agent) => (
          <AgentFace
            key={agent.id}
            agentId={agent.id}
            name={agent.name}
            icon={{ face: agent.iconFace, scheme: agent.iconScheme }}
            className={cn(
              'size-[26px] shadow-[0_0_0_2px_var(--color-surface)]',
              'group-data-[state=on]/squad:shadow-[0_0_0_2px_var(--color-tint-selected)]',
            )}
          />
        ))}
      </span>
    </ToggleGroupItem>
  )
}
