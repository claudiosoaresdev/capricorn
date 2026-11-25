import { Link } from '@/i18n/navigation'

type AuthFooterLinkProps = {
  prompt: string
  label: string
  href: string
}

/** Linha centrada sob o botão: "Já tem conta? Entrar". */
export function AuthFooterLink({ prompt, label, href }: AuthFooterLinkProps) {
  return (
    <p className="flex flex-wrap justify-center gap-1.5 text-sm text-text-muted">
      {prompt}
      <Link
        href={href}
        className="rounded-xs font-semibold text-primary-text underline-offset-4 outline-none hover:underline focus-visible:underline"
      >
        {label}
      </Link>
    </p>
  )
}
