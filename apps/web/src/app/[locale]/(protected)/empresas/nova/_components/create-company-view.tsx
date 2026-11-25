'use client'

import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'
import { MailWarningIcon } from 'lucide-react'

import { ApiErrorBanner } from '@/components/api-error-banner'
import { AuthButton } from '@/components/auth/auth-button'
import { AuthField } from '@/components/auth/auth-field'
import { AuthHeader } from '@/components/auth/auth-header'
import { authInputClass } from '@/components/auth/auth-input'
import { Spinner } from '@/components/ui/spinner'
import { useCreateCompany } from '@/hooks/use-create-company'
import { useSession } from '@/hooks/use-session'
import { Link } from '@/i18n/navigation'
import { companyHref } from '@/lib/company/paths'
import type { ValidationMessage } from '@/lib/validation/auth'
import {
  type CreateCompanyInput,
  createCompanySchema,
} from '@/lib/validation/company'
import { useCompanyStore } from '@/stores/company-store'

const NAME_ID = 'company-name'

/**
 * Criar empresa (Paper AUTH-01, "Criar empresa" e "Capri contratada"). Na
 * primeira empresa é o passo 2 de 2 do cadastro. Quem cria vira Dono e a
 * Capri (Lenda) vem junto.
 */
export function CreateCompanyView() {
  const [created, setCreated] = useState<{ id: string; name: string } | null>(
    null,
  )

  return (
    <div className="mx-auto flex w-full max-w-[380px] flex-col gap-7 px-4 py-10 sm:py-16">
      {created ? (
        <CapriArrived companyId={created.id} companyName={created.name} />
      ) : (
        <CreateCompanyForm onCreated={(id, name) => setCreated({ id, name })} />
      )}
    </div>
  )
}

function CreateCompanyForm({
  onCreated,
}: {
  onCreated: (companyId: string, name: string) => void
}) {
  const t = useTranslations('company.create')
  const tAuth = useTranslations('auth')
  const me = useSession().data
  const create = useCreateCompany()
  const setLastCompanyId = useCompanyStore((state) => state.setLastCompanyId)
  const form = useForm<CreateCompanyInput>({
    resolver: zodResolver(createCompanySchema),
    defaultValues: { name: '' },
  })
  const error = form.formState.errors.name?.message
  const firstCompany = me?.companies.length === 0

  const onSubmit = form.handleSubmit(({ name }) =>
    create.mutate(name, {
      onSuccess: ({ companyId }) => {
        setLastCompanyId(companyId)
        onCreated(companyId, name)
      },
    }),
  )

  return (
    <>
      <AuthHeader
        eyebrow={firstCompany ? t('eyebrow') : undefined}
        title={t('title')}
        description={t('description')}
      />

      {me && !me.user.emailVerified ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-sm bg-warn-bg px-3.5 py-3 text-sm text-warn-text"
        >
          <MailWarningIcon
            aria-hidden="true"
            strokeWidth={1.6}
            className="mt-px size-4 shrink-0"
          />
          <div className="flex flex-col gap-0.5">
            <p className="font-semibold">{t('verifyTitle')}</p>
            <p>{t('verifyDescription', { email: me.user.email })}</p>
          </div>
        </div>
      ) : null}

      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        {create.isError ? <ApiErrorBanner error={create.error} /> : null}
        <AuthField
          id={NAME_ID}
          label={t('nameLabel')}
          error={
            error
              ? tAuth(`validation.${error as ValidationMessage}`)
              : undefined
          }
        >
          <input
            id={NAME_ID}
            autoComplete="organization"
            autoFocus
            placeholder={t('namePlaceholder')}
            className={authInputClass}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${NAME_ID}-error` : undefined}
            {...form.register('name')}
          />
        </AuthField>
        <AuthButton
          type="submit"
          disabled={create.isPending}
          className="w-full"
        >
          {create.isPending ? (
            <>
              <Spinner aria-hidden="true" role="presentation" />
              {t('submitting')}
            </>
          ) : (
            t('submit')
          )}
        </AuthButton>
      </form>

      <div className="flex items-center gap-3 rounded-md border border-border bg-fill-1 px-4 py-3">
        <span
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-ink font-display text-base font-bold text-brand-pink"
        >
          C
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="flex flex-wrap items-baseline gap-x-2 text-base font-semibold text-text">
            {t('capriName')}
            <span className="font-mono text-2xs font-normal text-text">
              <span aria-hidden="true">▮▮▮▮▮ </span>
              {t('capriRank')}
            </span>
          </p>
          <p className="text-sm text-text-muted">{t('capriDescription')}</p>
        </div>
      </div>
    </>
  )
}

function CapriArrived({
  companyId,
  companyName,
}: {
  companyId: string
  companyName: string
}) {
  const t = useTranslations('company.create.success')

  return (
    <>
      <AuthHeader
        eyebrow={t('eyebrow', { company: companyName })}
        title={t('title')}
        description={t('description')}
      />
      <div className="flex flex-col gap-3">
        <AuthButton asChild className="w-full">
          <Link href={companyHref(companyId, 'pessoas')}>{t('people')}</Link>
        </AuthButton>
        <AuthButton asChild tone="secondary" className="w-full">
          <Link href="/">{t('home')}</Link>
        </AuthButton>
      </div>
    </>
  )
}
