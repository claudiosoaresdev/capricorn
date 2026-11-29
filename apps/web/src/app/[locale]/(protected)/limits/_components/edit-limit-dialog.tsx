'use client'

import { type FormEvent, useState } from 'react'
import { useTranslations } from 'next-intl'

import { FormAlert } from '@/components/form-alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from '@/components/ui/field'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group'
import { Progress } from '@/components/ui/progress'
import { useSetSpendingLimit } from '@/hooks/use-set-spending-limit'
import { errorCodeOf, errorMessageKey } from '@/lib/api/errors'
import type { SpendingView } from '@/lib/api/types'
import {
  type LimitInputError,
  parseUsd,
  percentOf,
  stateOf,
  toneOf,
  useMoney,
  WARN_RATIO,
} from '@/lib/spending/limits-format'

/** O limite em edição: o da empresa ou o de um squad. */
export type LimitTarget = { squadId: null } | { squadId: string }

const FIELD_ID = 'spending-limit'

/**
 * "Limite do {squad}" / "Limite da empresa" (Paper "Limites · Editar limite"):
 * campo "Limite por mês" em US$, o teto da empresa (para squad), a prévia de
 * onde o gasto fica e **Cancelar** / **Salvar limite**. "Tirar limite" volta
 * para "Sem limite". O 422 `limit_above_company` aparece no campo.
 */
export function EditLimitDialog({
  companyId,
  view,
  target,
  onClose,
}: {
  companyId: string
  view: SpendingView
  target: LimitTarget | null
  onClose: () => void
}) {
  // fechando, o formulário segue o último limite até a janela sumir
  const [last, setLast] = useState(target)
  if (target !== null && target !== last) setLast(target)
  const active = target ?? last
  const squad =
    active?.squadId != null
      ? view.squads.find((s) => s.id === active.squadId)
      : undefined

  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="w-[480px] gap-4.5 rounded-lg bg-surface p-6 shadow-[0_24px_48px_#16121C33] ring-0 sm:max-w-[480px]"
      >
        {active ? (
          <LimitForm
            key={active.squadId ?? 'company'}
            companyId={companyId}
            view={view}
            squad={squad}
            onClose={onClose}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function LimitForm({
  companyId,
  view,
  squad,
  onClose,
}: {
  companyId: string
  view: SpendingView
  squad: SpendingView['squads'][number] | undefined
  onClose: () => void
}) {
  const t = useTranslations('limits.dialog')
  const common = useTranslations('common')
  const money = useMoney()
  const save = useSetSpendingLimit(companyId)
  const current = squad ? squad.limitUsd : view.company.limitUsd
  const spent = squad ? squad.spentUsd : view.company.spentUsd
  // o teto do squad é o limite da empresa (a API confere de novo)
  const ceiling = squad ? view.company.limitUsd : null
  const [raw, setRaw] = useState(current === null ? '' : money.input(current))
  const [invalid, setInvalid] = useState<LimitInputError | null>(null)
  const [aboveCompany, setAboveCompany] = useState(false)

  const parsed = parseUsd(raw)
  const value = 'value' in parsed ? parsed.value : null
  const aboveMessage =
    ceiling === null ? null : t('aboveCompany', { limit: money.usd(ceiling) })
  const fieldError = invalid
    ? t(`invalid.${invalid}`)
    : aboveCompany
      ? (aboveMessage ?? common('errors.limit_above_company'))
      : null
  const otherError =
    save.isError && errorCodeOf(save.error) !== 'limit_above_company'
      ? save.error
      : null

  function persist(amountUsd: number | null) {
    save.mutate(
      { squadId: squad?.id ?? null, amountUsd },
      {
        onSuccess: onClose,
        onError: (error) =>
          setAboveCompany(errorCodeOf(error) === 'limit_above_company'),
      },
    )
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    if ('error' in parsed) {
      setInvalid(parsed.error)
      return
    }
    persist(parsed.value)
  }

  const percent = value === null ? 0 : percentOf(spent, value)
  const tone = toneOf(value === null ? 'ok' : stateOf(spent, value))

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4.5">
      <DialogHeader className="gap-1.5">
        <DialogTitle className="font-display text-xl leading-xl font-bold text-text">
          {squad ? t('squadTitle', { squad: squad.name }) : t('companyTitle')}
        </DialogTitle>
        <DialogDescription className="text-sm leading-base text-text-muted">
          {t('spent', { spent: money.usd(spent) })}
        </DialogDescription>
      </DialogHeader>

      {otherError ? (
        <FormAlert>{common(errorMessageKey(otherError))}</FormAlert>
      ) : null}

      <Field data-invalid={fieldError !== null} className="gap-1.5">
        <FieldLabel
          htmlFor={FIELD_ID}
          className="text-sm leading-sm font-semibold text-text"
        >
          {t('label')}
        </FieldLabel>
        <InputGroup className="h-11 gap-2 rounded-sm px-3">
          <InputGroupAddon className="p-0 font-mono text-md leading-base font-normal text-text-muted">
            US$
          </InputGroupAddon>
          <InputGroupInput
            id={FIELD_ID}
            value={raw}
            onChange={(event) => {
              setRaw(event.target.value)
              setInvalid(null)
              setAboveCompany(false)
            }}
            inputMode="decimal"
            autoComplete="off"
            autoFocus
            aria-invalid={fieldError !== null || undefined}
            aria-describedby={`${FIELD_ID}-hint`}
            className="h-full px-0 font-mono text-lg leading-md font-semibold text-text md:text-lg"
          />
        </InputGroup>
        {fieldError ? (
          <FieldError id={`${FIELD_ID}-hint`} className="text-xs leading-xs">
            {fieldError}
          </FieldError>
        ) : aboveMessage ? (
          <FieldDescription
            id={`${FIELD_ID}-hint`}
            className="text-xs leading-xs text-text-muted"
          >
            {aboveMessage}
          </FieldDescription>
        ) : null}
      </Field>

      {value !== null && fieldError === null ? (
        <div className="flex flex-col gap-2 rounded-md bg-fill-1 px-3.5 py-3">
          <div className="flex justify-between gap-3 text-sm leading-sm text-text">
            <span>
              {squad
                ? t('previewSquad', { value: money.usd(value) })
                : t('previewCompany', { value: money.usd(value) })}
            </span>
            <span className="font-mono font-semibold">{percent}%</span>
          </div>
          <Progress
            value={Math.min(percent, 100)}
            aria-hidden="true"
            className={`h-1.5 bg-fill-2 ${tone.bar}`}
          />
          <p className="text-xs leading-xs text-text-muted">
            {t('thresholds', {
              warn: money.usd(Math.round(value * WARN_RATIO * 100) / 100),
              pause: money.usd(value),
            })}
          </p>
        </div>
      ) : null}

      <DialogFooter variant="inline" className="items-center gap-2">
        {current !== null ? (
          <Button
            type="button"
            variant="destructive-ghost"
            disabled={save.isPending}
            onClick={() => persist(null)}
            className="mr-auto h-8.5 px-3.5 text-sm"
          >
            {t('remove')}
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          onClick={onClose}
          className="h-8.5 px-3.5 text-sm font-semibold text-text-muted"
        >
          {t('cancel')}
        </Button>
        <Button
          type="submit"
          disabled={save.isPending}
          className="h-8.5 px-3.5 text-sm font-semibold"
        >
          {save.isPending ? t('saving') : t('save')}
        </Button>
      </DialogFooter>
    </form>
  )
}
