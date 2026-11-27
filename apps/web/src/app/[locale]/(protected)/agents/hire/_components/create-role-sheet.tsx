'use client'

import { type FormEvent, useState } from 'react'
import { useTranslations } from 'next-intl'

import { ApiErrorBanner } from '@/components/api-error-banner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { useCreateRole } from '@/hooks/use-create-role'
import {
  type HireRole,
  HIRING_SECTORS,
  type HiringSector,
} from '@/lib/api/types'

import { chip, Eyebrow, panelButton } from './hire-frame'

const lines = (value: string) =>
  value
    .split('\n')
    .map((line) => line.replace(/^[•\-*]\s*/, '').trim())
    .filter(Boolean)
const commaList = (value: string) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)

/**
 * "Criar função" (Paper "Criar função"): painel lateral de 440px com nome,
 * setor, "Pode liderar squad", resumo, entregas, ferramentas e skills.
 * A função criada já fica escolhida.
 */
export function CreateRoleSheet({
  companyId,
  open,
  defaultSector,
  onOpenChange,
  onCreated,
}: {
  companyId: string
  open: boolean
  defaultSector: HiringSector
  onOpenChange: (open: boolean) => void
  onCreated: (role: HireRole) => void
}) {
  const t = useTranslations('hire')
  const create = useCreateRole(companyId)
  const [title, setTitle] = useState('')
  const [sector, setSector] = useState<HiringSector | null>(null)
  const [canLeadSquad, setCanLeadSquad] = useState(false)
  const [summary, setSummary] = useState('')
  const [delivers, setDelivers] = useState('')
  const [tools, setTools] = useState('')
  const [skills, setSkills] = useState('')

  const responsibilities = lines(delivers)
  const toolList = commaList(tools)
  const skillList = commaList(skills)
  const ready =
    title.trim() !== '' && summary.trim() !== '' && responsibilities.length > 0

  // o painel só abre pelo cartão "Criar função": aqui é sempre para fechar
  const close = () => {
    onOpenChange(false)
    create.reset()
    setTitle('')
    setSector(null)
    setCanLeadSquad(false)
    setSummary('')
    setDelivers('')
    setTools('')
    setSkills('')
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    create.mutate(
      {
        title: title.trim(),
        sector: sector ?? defaultSector,
        summary: summary.trim(),
        responsibilities,
        tools: toolList,
        starterSkills: skillList,
        canLeadSquad,
      },
      {
        onSuccess: (role) => {
          onCreated(role)
          close()
        },
      },
    )
  }

  return (
    <Sheet open={open} onOpenChange={close}>
      <SheetContent className="w-full gap-0 p-0 sm:max-w-panel">
        <form onSubmit={submit} className="flex h-full flex-col">
          <SheetHeader className="h-14 shrink-0 justify-center border-b border-divider px-5 py-0">
            <SheetTitle asChild>
              <Eyebrow>{t('newRole.eyebrow')}</Eyebrow>
            </SheetTitle>
            <SheetDescription className="sr-only">
              {t('newRole.summaryHint')}
            </SheetDescription>
          </SheetHeader>
          <div className="flex flex-1 flex-col gap-[18px] overflow-y-auto p-5">
            {create.isError ? <ApiErrorBanner error={create.error} /> : null}
            <Field className="gap-1.5">
              <FieldLabel
                htmlFor="role-title"
                className="text-sm font-semibold"
              >
                {t('newRole.name')}
              </FieldLabel>
              <Input
                id="role-title"
                size="lg"
                className="h-9"
                maxLength={60}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </Field>
            <div className="flex gap-3">
              <Field className="flex-1 gap-1.5">
                <FieldLabel
                  htmlFor="role-sector"
                  className="text-sm font-semibold"
                >
                  {t('newRole.sector')}
                </FieldLabel>
                <NativeSelect
                  id="role-sector"
                  className="w-full *:data-[slot=native-select]:h-9 *:data-[slot=native-select]:text-base"
                  value={sector ?? defaultSector}
                  onChange={(event) =>
                    setSector(event.target.value as HiringSector)
                  }
                >
                  {HIRING_SECTORS.map((value) => (
                    <NativeSelectOption key={value} value={value}>
                      {t(`sectors.${value}`)}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
              <Field className="flex-1 gap-1.5">
                <FieldLabel
                  htmlFor="role-lead"
                  className="text-sm font-semibold"
                >
                  {t('newRole.canLead')}
                </FieldLabel>
                <div className="flex h-9 items-center gap-2">
                  <Switch
                    id="role-lead"
                    checked={canLeadSquad}
                    onCheckedChange={setCanLeadSquad}
                  />
                  <span className="text-sm font-medium text-text">
                    {canLeadSquad ? t('newRole.yes') : t('newRole.no')}
                  </span>
                </div>
              </Field>
            </div>
            <Field className="gap-1.5">
              <FieldLabel
                htmlFor="role-summary"
                className="text-sm font-semibold"
              >
                {t('newRole.summary')}
              </FieldLabel>
              <Input
                id="role-summary"
                size="lg"
                className="h-9"
                maxLength={140}
                value={summary}
                onChange={(event) => setSummary(event.target.value)}
              />
              <FieldDescription className="text-xs font-medium text-text-muted">
                {t('newRole.summaryHint')}
              </FieldDescription>
            </Field>
            <Field className="gap-1.5">
              <FieldLabel
                htmlFor="role-delivers"
                className="text-sm font-semibold"
              >
                {t('newRole.delivers')}
              </FieldLabel>
              <Textarea
                id="role-delivers"
                rows={3}
                className="text-sm"
                value={delivers}
                onChange={(event) => setDelivers(event.target.value)}
              />
              <FieldDescription className="text-xs font-medium text-text-muted">
                {t('newRole.deliversHint')}
              </FieldDescription>
            </Field>
            <div className="flex gap-3">
              <Field className="flex-1 gap-1.5">
                <FieldLabel
                  htmlFor="role-tools"
                  className="text-sm font-semibold"
                >
                  {t('newRole.tools')}
                </FieldLabel>
                <Input
                  id="role-tools"
                  className="font-mono text-xs"
                  value={tools}
                  onChange={(event) => setTools(event.target.value)}
                />
              </Field>
              <Field className="flex-1 gap-1.5">
                <FieldLabel
                  htmlFor="role-skills"
                  className="text-sm font-semibold"
                >
                  {t('newRole.skills')}
                </FieldLabel>
                <Input
                  id="role-skills"
                  className="font-mono text-xs"
                  value={skills}
                  onChange={(event) => setSkills(event.target.value)}
                />
              </Field>
            </div>
            <div className="flex flex-col gap-2">
              {toolList.length + skillList.length > 0 ? (
                <ul className="flex flex-wrap gap-1.5">
                  {toolList.map((tool) => (
                    <li key={`tool-${tool}`}>
                      <Badge
                        variant="muted"
                        shape="tag"
                        className={`${chip} bg-fill-1`}
                      >
                        {tool}
                      </Badge>
                    </li>
                  ))}
                  {skillList.map((skill) => (
                    <li key={`skill-${skill}`}>
                      <Badge variant="outline" shape="tag" className={chip}>
                        {skill}
                      </Badge>
                    </li>
                  ))}
                </ul>
              ) : null}
              <p className="text-xs font-medium text-text-muted">
                {t('newRole.listHint')} {t('newRole.toolsHint')}
              </p>
            </div>
          </div>
          <SheetFooter className="mt-0 flex-row items-center gap-2 border-t border-divider px-5 py-4">
            <Button
              type="submit"
              className={panelButton}
              disabled={!ready || create.isPending}
            >
              {create.isPending ? t('newRole.submitting') : t('newRole.submit')}
            </Button>
            <Button
              type="button"
              variant="outline"
              className={panelButton}
              onClick={close}
            >
              {t('newRole.cancel')}
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  )
}
