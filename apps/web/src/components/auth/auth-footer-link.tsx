import { AuthTextLink } from './auth-text-link'

type AuthFooterLinkProps = {
  prompt: string
  label: string
  href: string
}

/** Linha centrada sob o botão: "Já tem conta? Entrar". */
export function AuthFooterLink({ prompt, label, href }: AuthFooterLinkProps) {
  return (
    <p className="flex flex-wrap items-center justify-center gap-1.5 text-sm text-text-muted">
      {prompt}
      <AuthTextLink href={href}>{label}</AuthTextLink>
    </p>
  )
}
