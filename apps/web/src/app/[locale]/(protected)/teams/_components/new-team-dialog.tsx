'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { InfoIcon } from 'lucide-react'

import { HIRING_SECTORS, SECTOR_LABELS } from '@capricorn/agents'

import { RadioGroup } from '@/components/ui/radio-group'
import { useRoles } from '@/hooks/use-roles'
import { useCreateTeam } from '@/hooks/use-team-mutations'
import { errorCodeOf } from '@/lib/api/errors'
import type { Sector, Team } from '@/lib/api/types'

import { ActionPanel, ChoiceOption, PanelNote } from './action-panel'

/**
 * "Nova equipe" (Paper "Criar equipe · Escolher setor"), no lugar do painel do
 * squad: "Qual setor?" com os setores de contratação; o que já tem equipe fica
 * desligado ("já existe" · "Já existe uma equipe de {setor}."), o marcado
 * mostra as funções do setor. O 409 `team_exists` vira o mesmo texto.
 */
export function NewTeamDialog({
  companyId,
  teams,
  onClose,
}: {
  companyId: string
  teams: Team[]
  onClose: () => void
}) {
  const t = useTranslations('teams.newTeamPanel')
  const actions = useTranslations('teams.actions')
  const roles = useRoles(companyId)
  const create = useCreateTeam(companyId)
  const taken = new Set<Sector>(teams.map((team) => team.sector))
  const free = HIRING_SECTORS.filter((sector) => !taken.has(sector))
  const [sector, setSector] = useState<Sector | undefined>(free[0])

  const exists = create.isError && errorCodeOf(create.error) === 'team_exists'
  const roleTitles = (roles.data ?? [])
    .filter((role) => role.sector === sector)
    .map((role) => role.title)

  return (
    <ActionPanel
      label={t('eyebrow')}
      eyebrowText={t('eyebrow')}
      submitLabel={
        create.isPending
          ? actions('saving')
          : sector
            ? t('submit', { sector: SECTOR_LABELS[sector] })
            : t('submitEmpty')
      }
      submitDisabled={!sector || create.isPending}
      error={create.isError && !exists ? create.error : undefined}
      onSubmit={() => {
        if (sector) create.mutate(sector, { onSuccess: onClose })
      }}
      onClose={onClose}
    >
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-xl font-bold text-text">
          {t('title')}
        </h2>
        <p className="text-sm font-medium text-text-muted">
          {t('description')}
        </p>
      </div>

      {exists && sector ? (
        <p role="alert" className="text-sm font-medium text-danger-text">
          {t('existsFull', { sector: SECTOR_LABELS[sector] })}
        </p>
      ) : null}

      <RadioGroup
        aria-label={t('title')}
        value={sector ?? ''}
        onValueChange={(value) => {
          create.reset()
          setSector(value as Sector)
        }}
        className="gap-2"
      >
        {HIRING_SECTORS.map((option) => {
          const label = SECTOR_LABELS[option]
          const disabled = taken.has(option)
          return (
            <ChoiceOption key={option} value={option} disabled={disabled}>
              <span className="flex min-w-0 flex-1 flex-col">
                <span
                  className={
                    disabled
                      ? 'text-base font-semibold text-text-disabled'
                      : 'text-base font-semibold text-text'
                  }
                >
                  {label}
                </span>
                {option === sector && roleTitles.length > 0 ? (
                  <span className="text-xs font-medium text-text-muted">
                    {t('roles', { roles: roleTitles.join(', ') })}
                  </span>
                ) : null}
              </span>
              {disabled ? (
                <span
                  title={t('existsFull', { sector: label })}
                  className="text-xs font-medium text-text-disabled"
                >
                  {t('exists')}
                  <span className="sr-only">
                    {` · ${t('existsFull', { sector: label })}`}
                  </span>
                </span>
              ) : null}
            </ChoiceOption>
          )
        })}
      </RadioGroup>

      {sector ? (
        <PanelNote icon={<InfoIcon aria-hidden="true" strokeWidth={1.4} />}>
          {t('info')}
        </PanelNote>
      ) : (
        <p className="text-sm font-medium text-text-muted">{t('noneLeft')}</p>
      )}
    </ActionPanel>
  )
}
