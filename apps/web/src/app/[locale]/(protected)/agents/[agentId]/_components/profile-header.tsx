'use client'

import { type FormEvent, Fragment, useState } from 'react'
import { useFormatter, useTranslations } from 'next-intl'

import { cn } from 'cn'
import { LockIcon, PencilIcon } from 'lucide-react'

import { AgentFace } from '@/components/agent-face'
import { RANK_RING, RankBadge } from '@/components/agent-rank'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useUpdateAgent } from '@/hooks/use-update-agent'
import { Link } from '@/i18n/navigation'
import { errorMessageKey } from '@/lib/api/errors'
import type { AgentDetail } from '@/lib/api/types'

/** Função da Capri: o nome dela é fixo. */
const CAPRI_ROLE_ID = 'board.director'

/**
 * Topo da ficha (Paper "Visão geral · Padrão"): caminho setor / squad / nome,
 * rosto grande com o anel do rank, nome, selo e o lápis "Renomear" (só Dono e
 * Admin, e nunca na Capri), a linha "{função} · {squad} · {setor}", "contratado em {data} por
 * {pessoa}" e "Conversar com {nome}". Membro vê o aviso de só leitura.
 */
export function ProfileHeader({
  companyId,
  agent,
  chatHref,
}: {
  companyId: string
  agent: AgentDetail
  /** Chat no projeto mais recente; sem projeto, o botão fica desligado. */
  chatHref: string | null
}) {
  const t = useTranslations('agentProfile')
  const sectors = useTranslations('hire.sectors')
  const format = useFormatter()
  const [renaming, setRenaming] = useState(false)

  const sector = agent.role ? sectors(agent.role.sector) : null
  const path = [sector, agent.squad?.name].filter((part): part is string =>
    Boolean(part),
  )
  const line = [agent.role?.title, agent.squad?.name, sector]
    .filter(Boolean)
    .join(' · ')
  const hired = t('hiredBy', {
    date: format.dateTime(new Date(agent.hiredAt), {
      day: '2-digit',
      month: '2-digit',
    }),
    by: agent.hiredBy?.name ?? t('capri'),
  })
  const chatLabel = t('chat', { name: agent.name })
  // a Capri tem nome fixo (`422 name_fixed`): sem o lápis
  const canRename = agent.canEdit && agent.role?.id !== CAPRI_ROLE_ID

  return (
    <>
      <div className="flex h-14 shrink-0 items-center border-b border-divider px-6 max-md:px-4">
        <Breadcrumb aria-label={t('pathLabel')}>
          <BreadcrumbList className="gap-2 text-sm">
            {path.map((part, index) => (
              <Fragment key={index}>
                <BreadcrumbItem className="font-medium text-text-muted">
                  {part}
                </BreadcrumbItem>
                <BreadcrumbSeparator className="text-text-disabled">
                  /
                </BreadcrumbSeparator>
              </Fragment>
            ))}
            <BreadcrumbItem>
              <BreadcrumbPage className="font-display text-lg leading-lg font-semibold text-text">
                {agent.name}
              </BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </div>

      <div className="flex items-center gap-5 px-6 pt-7 pb-5 max-md:flex-wrap max-md:px-4">
        <AgentFace
          agentId={agent.id}
          name={agent.name}
          icon={{ face: agent.iconFace, scheme: agent.iconScheme }}
          className={cn(
            'size-20 ring-2 ring-offset-[3px] ring-offset-surface',
            RANK_RING[agent.rank],
          )}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          {renaming ? (
            <RenameForm
              companyId={companyId}
              agent={agent}
              onDone={() => setRenaming(false)}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-3xl leading-3xl font-extrabold tracking-tight text-text">
                {agent.name}
              </h1>
              <RankBadge rank={agent.rank} />
              {canRename ? (
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label={t('rename')}
                  title={t('rename')}
                  className="text-text-muted"
                  onClick={() => setRenaming(true)}
                >
                  <PencilIcon aria-hidden="true" strokeWidth={1.4} />
                </Button>
              ) : null}
            </div>
          )}
          {line ? (
            <p className="text-base font-medium text-text-muted">{line}</p>
          ) : null}
          <p className="text-xs font-medium text-text-muted">{hired}</p>
          {agent.canEdit ? null : (
            <p className="flex items-center gap-1.5 text-xs font-medium text-text-muted">
              <LockIcon
                aria-hidden="true"
                className="size-3"
                strokeWidth={1.4}
              />
              {t('readOnly')}
            </p>
          )}
        </div>
        {chatHref ? (
          <Button className="shrink-0 px-3.5 font-semibold" asChild>
            <Link href={chatHref}>{chatLabel}</Link>
          </Button>
        ) : (
          <Button className="shrink-0 px-3.5 font-semibold" disabled>
            {chatLabel}
          </Button>
        )}
      </div>
    </>
  )
}

/**
 * Renomear no lugar do nome. `409 name_taken` (mesmo nome de outro agente,
 * sem contar caixa e espaços) fica no campo com a mensagem da API.
 */
function RenameForm({
  companyId,
  agent,
  onDone,
}: {
  companyId: string
  agent: AgentDetail
  onDone: () => void
}) {
  const t = useTranslations('agentProfile')
  const common = useTranslations('common')
  const update = useUpdateAgent(companyId, agent.id)
  const [name, setName] = useState(agent.name)
  const next = name.trim()
  const ready = next !== '' && next !== agent.name

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!ready) return
    update.mutate({ name: next }, { onSuccess: onDone })
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-start gap-2">
      <Field
        className="w-auto min-w-0 flex-1 gap-1.5"
        data-invalid={update.isError || undefined}
      >
        <FieldLabel htmlFor="agent-name" className="sr-only">
          {t('renameLabel')}
        </FieldLabel>
        <Input
          id="agent-name"
          autoFocus
          maxLength={40}
          className="h-10 font-display text-xl font-bold"
          aria-invalid={update.isError || undefined}
          value={name}
          onChange={(event) => {
            setName(event.target.value)
            update.reset()
          }}
        />
        {update.isError ? (
          <FieldError>{common(errorMessageKey(update.error))}</FieldError>
        ) : null}
      </Field>
      <Button
        type="submit"
        size="lg"
        className="h-10 px-3.5"
        disabled={!ready || update.isPending}
      >
        {t('renameSave')}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="h-10 px-3"
        onClick={onDone}
      >
        {t('renameCancel')}
      </Button>
    </form>
  )
}
