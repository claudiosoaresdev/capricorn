'use client'

import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import { zodResolver } from '@hookform/resolvers/zod'
import { MailWarningIcon } from 'lucide-react'

import { ApiErrorBanner } from '@/components/api-error-banner'
import { AuthHeader } from '@/components/auth/auth-header'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from '@/components/ui/item'
import { Spinner } from '@/components/ui/spinner'
import { useCreateCompany } from '@/hooks/use-create-company'
import { useFieldMessage } from '@/hooks/use-field-message'
import { useSession } from '@/hooks/use-session'
import { Link } from '@/i18n/navigation'
import { companyHref } from '@/lib/company/paths'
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
  const fieldMessage = useFieldMessage()
  const me = useSession().data
  const create = useCreateCompany()
  const setLastCompanyId = useCompanyStore((state) => state.setLastCompanyId)
  const form = useForm<CreateCompanyInput>({
    resolver: zodResolver(createCompanySchema),
    defaultValues: { name: '' },
  })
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
        // aviso, não erro: `status` no lugar do `alert` padrão do Alert
        <Alert
          role="status"
          className="border-transparent bg-warn-bg px-3.5 py-3 text-warn-text"
        >
          <MailWarningIcon aria-hidden="true" strokeWidth={1.6} />
          <AlertTitle>{t('verifyTitle')}</AlertTitle>
          <AlertDescription className="text-warn-text">
            {t('verifyDescription', { email: me.user.email })}
          </AlertDescription>
        </Alert>
      ) : null}

      <form noValidate onSubmit={onSubmit} className="flex flex-col gap-4">
        {create.isError ? <ApiErrorBanner error={create.error} /> : null}
        <Controller
          name="name"
          control={form.control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={NAME_ID}>{t('nameLabel')}</FieldLabel>
              <Input
                {...field}
                id={NAME_ID}
                size="lg"
                autoComplete="organization"
                autoFocus
                placeholder={t('namePlaceholder')}
                aria-invalid={fieldState.invalid || undefined}
                aria-describedby={
                  fieldState.invalid ? `${NAME_ID}-error` : undefined
                }
              />
              <FieldError id={`${NAME_ID}-error`}>
                {fieldMessage(fieldState.error)}
              </FieldError>
            </Field>
          )}
        />
        <Button
          size="xl"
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
        </Button>
      </form>

      <Item
        variant="outline"
        className="flex-nowrap gap-3 rounded-md bg-fill-1 px-4 py-3"
      >
        <ItemMedia>
          <Avatar
            aria-hidden="true"
            className="size-10 after:border-transparent"
          >
            <AvatarFallback className="bg-brand-ink font-display text-base font-bold text-brand-pink">
              C
            </AvatarFallback>
          </Avatar>
        </ItemMedia>
        <ItemContent className="min-w-0 gap-0.5">
          <ItemTitle className="line-clamp-none flex-wrap items-baseline gap-x-2 text-base font-semibold text-text">
            {t('capriName')}
            <span className="font-mono text-2xs font-normal text-text">
              <span aria-hidden="true">▮▮▮▮▮ </span>
              {t('capriRank')}
            </span>
          </ItemTitle>
          <ItemDescription className="text-sm text-text-muted">
            {t('capriDescription')}
          </ItemDescription>
        </ItemContent>
      </Item>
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
        <Button size="xl" asChild className="w-full">
          <Link href={companyHref(companyId, 'people')}>{t('people')}</Link>
        </Button>
        <Button size="xl" variant="outline" asChild className="w-full">
          <Link href="/">{t('home')}</Link>
        </Button>
      </div>
    </>
  )
}
