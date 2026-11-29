'use client'

import { useId, useState } from 'react'
import { useTranslations } from 'next-intl'

import { CrownIcon } from 'lucide-react'

import { AgentFace } from '@/components/agent-face'
import { RankBars } from '@/components/agent-rank'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group'
import { useCreateSquad } from '@/hooks/use-team-mutations'
import { apiErrorMessage, errorCodeOf, errorMessageKey } from '@/lib/api/errors'
import type { Team } from '@/lib/api/types'
import { autoLeaderOf } from '@/lib/company/auto-leader'
import { type LimitInputError, parseUsd } from '@/lib/spending/limits-format'

import { ActionPanel, PanelNote } from './action-panel'
import { shortSquadName } from './org-chart'

const labelClass = 'text-sm leading-sm font-semibold text-text'

/**
 * "Novo squad" (Paper "Criar squad"), no lugar do painel do squad: a equipe
 * fixa, "Nome do squad", "Quem entra" só com os agentes da equipe ("{nome} ·
 * vem de {squad}"), a prévia "Líder automático: {nome}, …" que segue as
 * marcas e o "Limite do mês · opcional". 409 `squad_name_taken` e 422
 * `limit_above_company` mostram a mensagem da API no campo.
 */
export function NewSquadSheet({
  companyId,
  team,
  onClose,
  onCreated,
}: {
  companyId: string
  team: Team
  onClose: () => void
  /** O squad criado (para abrir no painel). */
  onCreated: (squadId: string) => void
}) {
  const t = useTranslations('teams.newSquadPanel')
  const actions = useTranslations('teams.actions')
  const limits = useTranslations('limits.dialog')
  const common = useTranslations('common')
  const create = useCreateSquad(companyId)
  const id = useId()
  const [name, setName] = useState('')
  const [nameMissing, setNameMissing] = useState(false)
  const [rawLimit, setRawLimit] = useState('')
  const [limitInvalid, setLimitInvalid] = useState<LimitInputError | null>(null)
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set())

  const candidates = team.squads.flatMap((squad) =>
    squad.agents.map((agent) => ({ agent, from: squad })),
  )
  const chosen = candidates
    .filter(({ agent }) => checked.has(agent.id))
    .map(({ agent }) => agent)
  const leader = autoLeaderOf(chosen)

  const code = create.isError ? errorCodeOf(create.error) : null
  const apiMessage = () =>
    apiErrorMessage(create.error) ?? common(errorMessageKey(create.error))
  const nameError = nameMissing
    ? t('nameRequired')
    : code === 'squad_name_taken'
      ? apiMessage()
      : null
  const limitError = limitInvalid
    ? limits(`invalid.${limitInvalid}`)
    : code === 'limit_above_company'
      ? apiMessage()
      : null
  const otherError =
    code !== null &&
    code !== 'squad_name_taken' &&
    code !== 'limit_above_company'
      ? create.error
      : undefined

  function toggle(agentId: string, on: boolean) {
    const next = new Set(checked)
    if (on) next.add(agentId)
    else next.delete(agentId)
    setChecked(next)
  }

  function submit() {
    const trimmed = name.trim()
    const parsed = rawLimit.trim() === '' ? { value: null } : parseUsd(rawLimit)
    setNameMissing(trimmed === '')
    setLimitInvalid('error' in parsed ? parsed.error : null)
    if (trimmed === '' || 'error' in parsed) return
    create.mutate(
      {
        teamId: team.id,
        name: trimmed,
        memberIds: chosen.map((agent) => agent.id),
        monthlyLimitUsd: parsed.value,
      },
      { onSuccess: ({ id: squadId }) => onCreated(squadId) },
    )
  }

  return (
    <ActionPanel
      label={t('eyebrow')}
      eyebrowText={t('eyebrow')}
      submitLabel={create.isPending ? actions('saving') : t('submit')}
      submitDisabled={create.isPending}
      error={otherError}
      onSubmit={submit}
      onClose={onClose}
    >
      <div className="flex flex-col gap-4.5">
        <Field className="gap-1.5">
          <FieldLabel htmlFor={`${id}-team`} className={labelClass}>
            {t('team')}
          </FieldLabel>
          <Input
            id={`${id}-team`}
            value={team.label}
            readOnly
            className="h-9 rounded-sm text-base font-medium text-text"
          />
        </Field>

        <Field data-invalid={nameError !== null} className="gap-1.5">
          <FieldLabel htmlFor={`${id}-name`} className={labelClass}>
            {t('name')}
          </FieldLabel>
          <Input
            id={`${id}-name`}
            value={name}
            onChange={(event) => {
              setName(event.target.value)
              setNameMissing(false)
              create.reset()
            }}
            placeholder={t('namePlaceholder')}
            autoComplete="off"
            autoFocus
            aria-invalid={nameError !== null || undefined}
            aria-describedby={nameError ? `${id}-name-error` : undefined}
            className="h-9 rounded-sm text-base font-medium text-text"
          />
          {nameError ? (
            <FieldError id={`${id}-name-error`} className="text-xs">
              {nameError}
            </FieldError>
          ) : null}
        </Field>

        <fieldset className="flex flex-col gap-2">
          <legend className={`${labelClass} pb-2`}>{t('members')}</legend>
          {candidates.length === 0 ? (
            <p className="text-xs font-medium text-text-muted">
              {t('noAgents')}
            </p>
          ) : (
            candidates.map(({ agent, from }) => (
              <label
                key={agent.id}
                className="flex cursor-pointer items-center gap-2.5 rounded-sm border border-border px-2.5 py-2"
              >
                <Checkbox
                  checked={checked.has(agent.id)}
                  onCheckedChange={(on) => toggle(agent.id, on === true)}
                  className="border-[1.5px] border-border-hover"
                />
                <span aria-hidden="true" className="flex">
                  <AgentFace
                    agentId={agent.id}
                    name={agent.name}
                    icon={{ face: agent.iconFace, scheme: agent.iconScheme }}
                    className="size-[22px]"
                  />
                </span>
                <span className="min-w-0 flex-1 text-sm font-semibold text-text">
                  {`${agent.name} `}
                  <span className="font-medium text-text-muted">
                    {t('memberFrom', { squad: shortSquadName(from.name) })}
                  </span>
                </span>
                <RankBars rank={agent.rank} withLabel />
              </label>
            ))
          )}
          <p className="text-xs font-medium text-text-muted">
            {t('membersHint')}
          </p>
        </fieldset>

        {leader ? (
          <PanelNote icon={<CrownIcon aria-hidden="true" strokeWidth={1.4} />}>
            {t('leaderPreview', { name: leader.name })}
          </PanelNote>
        ) : null}

        <Field data-invalid={limitError !== null} className="gap-1.5">
          <FieldLabel htmlFor={`${id}-limit`} className={labelClass}>
            <span>{t('limit')}</span>{' '}
            <span className="font-medium text-text-muted">{t('optional')}</span>
          </FieldLabel>
          <InputGroup className="h-9 gap-2 rounded-sm px-3">
            <InputGroupAddon className="p-0 font-mono text-xs font-normal text-text-muted">
              US$
            </InputGroupAddon>
            <InputGroupInput
              id={`${id}-limit`}
              value={rawLimit}
              onChange={(event) => {
                setRawLimit(event.target.value)
                setLimitInvalid(null)
                create.reset()
              }}
              inputMode="decimal"
              autoComplete="off"
              aria-invalid={limitError !== null || undefined}
              aria-describedby={`${id}-limit-hint`}
              className="h-full px-0 text-base font-medium text-text"
            />
          </InputGroup>
          {limitError ? (
            <FieldError id={`${id}-limit-hint`} className="text-xs">
              {limitError}
            </FieldError>
          ) : (
            <FieldDescription
              id={`${id}-limit-hint`}
              className="text-xs font-medium text-text-muted"
            >
              {t('limitHint')}
            </FieldDescription>
          )}
        </Field>
      </div>
    </ActionPanel>
  )
}
