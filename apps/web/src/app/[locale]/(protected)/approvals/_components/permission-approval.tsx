'use client'

import { useTranslations } from 'next-intl'

import { AgentFace } from '@/components/agent-face'
import { RankBars } from '@/components/agent-rank'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import type { ApprovalItem } from '@/lib/api/types'

import { shortCommand, useApprovalClock } from './approval-format'

type Permission = NonNullable<ApprovalItem['permission']>

/**
 * O que o agente quer liberar, nas três formas que o pedido mostra:
 * - `thing`: o comando curto ("git push") ou o nome da ação ("edição"), em
 *   "{agente} quer liberar {coisa}";
 * - `title`: o mesmo com a ação em maiúscula ("Edição"), em "{coisa} · {agente}";
 * - `target`: o comando curto ou o caminho (nenhum → `null`), na linha mono;
 * - `noun`: só o nome da ação, para "O push do Rook".
 */
export function usePermissionThing(permission: Permission) {
  const t = useTranslations('approvals.permission.things')
  const command = permission.command ? shortCommand(permission.command) : null
  const noun = t(permission.action)
  return {
    /** O nome da ação ("push", "comando"), sem o comando. */
    noun,
    thing: command ?? noun,
    title: command ?? noun.charAt(0).toLocaleUpperCase() + noun.slice(1),
    target: command ?? permission.path,
  }
}

/**
 * Cabeça do pedido de permissão aberto (Paper "Sua vez · Fila do projeto"):
 * selo "Permissão" com o ponto, rosto 20, nome 13/600, as barras do rank com o
 * nome e, à direita, a hora do pedido e o prazo em mono 11.
 */
export function PermissionHeader({ item }: { item: ApprovalItem }) {
  const t = useTranslations('approvals')
  const clock = useApprovalClock()
  const { requestedBy } = item
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge
        shape="tag"
        className="h-[22px] gap-1.5 bg-primary-bg px-2 text-xs font-semibold text-primary-text"
      >
        <span
          aria-hidden="true"
          className="size-1.5 shrink-0 rounded-full bg-primary"
        />
        {t('types.permission')}
      </Badge>
      <AgentFace
        agentId={requestedBy.agentId}
        name={requestedBy.name}
        icon={{ face: requestedBy.iconFace, scheme: requestedBy.iconScheme }}
        className="size-5"
      />
      <span className="font-display text-sm font-semibold text-text">
        {requestedBy.name}
      </span>
      <RankBars rank={requestedBy.rank} withLabel />
      <span className="grow" />
      <span className="font-mono text-2xs text-text-muted">
        {t('permission.when', {
          time: clock.time(item.createdAt),
          expiry: clock.expiry(item).label,
        })}
      </span>
    </div>
  )
}

/**
 * Corpo do pedido de permissão: "{agente} quer liberar {coisa}" 17/600, o
 * porquê 13/500 muted ("A tarefa espera.") e a caixa fill-1 com o comando ou o
 * caminho em mono 13.
 */
export function PermissionApproval({
  item,
  permission,
}: {
  item: ApprovalItem
  permission: Permission
}) {
  const t = useTranslations('approvals.permission')
  const ranks = useTranslations('hire.ranks')
  const { thing } = usePermissionThing(permission)
  const target = permission.command ?? permission.path
  return (
    <>
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-lg leading-6 font-semibold text-text">
          {t('wants', { agent: item.requestedBy.name, thing })}
        </h2>
        <p className="text-sm leading-[18px] font-medium text-text-muted">
          {t('body', {
            rank: ranks(item.requestedBy.rank),
            does: t(`does.${permission.action}`),
          })}
        </p>
      </div>
      {target ? (
        <div className="rounded-sm bg-fill-1 px-3 py-2.5">
          <code className="font-mono text-sm leading-5 break-all text-text">
            {target}
          </code>
        </div>
      ) : null}
    </>
  )
}

/** "Sempre para {agente} neste projeto" ao lado dos botões (checkbox 14, 12/500 muted). */
export function AlwaysCheckbox({
  id,
  agent,
  checked,
  disabled,
  onCheckedChange,
}: {
  id: string
  agent: string
  checked: boolean
  disabled: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  const t = useTranslations('approvals.permission')
  return (
    <div className="flex items-center gap-2 md:ml-auto">
      <Checkbox
        id={id}
        checked={checked}
        disabled={disabled}
        onCheckedChange={(value) => onCheckedChange(value === true)}
        className="size-3.5 rounded-[3px] border-[1.5px] border-border-hover"
      />
      <Label
        htmlFor={id}
        className="text-xs leading-4 font-medium text-text-muted"
      >
        {t('always', { agent })}
      </Label>
    </div>
  )
}

/**
 * Topo do painel do pedido de permissão: "PEDIDO DE PERMISSÃO" 12/600 caps,
 * "{coisa} · {agente}" 22/600 e a linha mono 11 de onde veio o pedido.
 */
export function PermissionDetailHeader({
  item,
  permission,
}: {
  item: ApprovalItem
  permission: Permission
}) {
  const t = useTranslations('approvals.permission')
  const { title, target } = usePermissionThing(permission)
  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs font-semibold tracking-caps text-text-muted uppercase">
        {item.state === 'expired_blocking' ? t('eyebrowExpired') : t('eyebrow')}
      </p>
      <p className="font-display text-xl font-semibold text-text">
        {t('title', { thing: title, agent: item.requestedBy.name })}
      </p>
      <p className="font-mono text-2xs leading-4 text-text-muted">
        {t('trace', {
          tool: target
            ? `${permission.toolName}(${target})`
            : permission.toolName,
          action: permission.action,
        })}
      </p>
    </div>
  )
}

/** Caixa fill-1 do painel que explica o "Sempre para" (só quem pode marcar a vê). */
export function AlwaysNote({ item }: { item: ApprovalItem }) {
  const t = useTranslations('approvals.permission')
  const agent = item.requestedBy.name
  return (
    <div className="flex flex-col gap-1.5 rounded-md bg-fill-1 p-3">
      <p className="text-sm font-semibold text-text">
        {t('always', { agent })}
      </p>
      <p className="text-xs leading-[18px] text-text-muted">
        {t('alwaysHint', { project: item.project.name, agent })}
      </p>
    </div>
  )
}

/** Caixa fill-1 do painel do pedido expirado que pausou o passo: por que ele não saiu da fila. */
export function ExpiredBlockingNote({
  permission,
}: {
  permission: Permission
}) {
  const t = useTranslations('approvals.detail')
  const { noun: thing } = usePermissionThing(permission)
  return (
    <div className="flex flex-col gap-1.5 rounded-md bg-fill-1 p-3">
      <p className="text-sm font-semibold text-text">{t('ifOptional')}</p>
      <p className="text-xs leading-[18px] text-text-muted">
        {t('ifOptionalBody', { thing })}
      </p>
    </div>
  )
}
