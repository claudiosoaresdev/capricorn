'use client'

import { useId, useState } from 'react'
import { useTranslations } from 'next-intl'

import { CopyIcon, DownloadIcon } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, FieldLabel } from '@/components/ui/field'
import { copyText } from '@/lib/clipboard'
import { downloadText } from '@/lib/download'
import { recoveryCodesText } from '@/lib/recovery-codes'

import { StepHeader } from './two-factor-dialog-parts'

type RecoveryCodesViewProps = {
  codes: string[]
  eyebrow?: string
  title: string
  description: string
  onDone: () => void
}

/**
 * Os 10 códigos de recuperação, mostrados uma vez (Paper "Guarde os códigos
 * de recuperação"): copiar, baixar .txt e confirmar que guardou.
 */
export function RecoveryCodesView({
  codes,
  eyebrow,
  title,
  description,
  onDone,
}: RecoveryCodesViewProps) {
  const t = useTranslations('settings.twoFactor.codes')
  const tCommon = useTranslations('common')
  const [saved, setSaved] = useState(false)
  const checkId = useId()
  const listId = useId()

  const text = () =>
    recoveryCodesText(codes, { title: t('fileTitle'), note: t('fileNote') })

  const copy = async () => {
    if (await copyText(codes.join('\n'))) toast.success(t('copied'))
    else toast.error(tCommon('copyFailed'))
  }

  return (
    <div className="flex flex-col gap-5">
      <StepHeader eyebrow={eyebrow} title={title} description={description} />
      <p id={listId} className="sr-only">
        {t('listLabel')}
      </p>
      {/* borda (não o ring do Card) e px-5 py-4 do design */}
      <Card className="gap-0 rounded-md border border-border bg-fill-1 py-4 ring-0 [--card-spacing:--spacing(5)]">
        <CardContent>
          <ul
            aria-labelledby={listId}
            className="grid grid-cols-2 gap-x-6 gap-y-2"
          >
            {codes.map((code) => (
              <li key={code} className="font-mono text-md text-text">
                {code}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => void copy()}
          className="font-semibold"
        >
          <CopyIcon aria-hidden="true" />
          {t('copy')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => downloadText(t('fileName'), text())}
          className="font-semibold"
        >
          <DownloadIcon aria-hidden="true" />
          {t('download')}
        </Button>
      </div>
      <Field orientation="horizontal" className="items-start gap-3">
        <Checkbox
          id={checkId}
          checked={saved}
          onCheckedChange={(value) => setSaved(value === true)}
          className="mt-0.5"
        />
        <FieldLabel
          htmlFor={checkId}
          className="text-base font-normal text-text"
        >
          {t('savedCheck')}
        </FieldLabel>
      </Field>
      <Button size="xl" onClick={onDone} disabled={!saved} className="self-end">
        {t('done')}
      </Button>
    </div>
  )
}
