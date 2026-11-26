import { useTranslations } from 'next-intl'

import { NotFoundView } from '@/components/not-found-view'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'

export default function LocaleNotFound() {
  const t = useTranslations('notFound')

  return (
    <NotFoundView
      eyebrow={t('eyebrow')}
      title={t('title')}
      description={t('description')}
      action={
        // mantém o peso 500 desta tela (o `lg` já vem 600)
        <Button asChild size="lg" className="font-medium">
          <Link href="/">{t('back')}</Link>
        </Button>
      }
    />
  )
}
