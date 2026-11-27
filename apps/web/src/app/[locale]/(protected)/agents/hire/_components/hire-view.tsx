'use client'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { useTranslations } from 'next-intl'

import { parseAsStringLiteral, useQueryState } from 'nuqs'

import { LoadError } from '@/components/load-error'
import { Spinner } from '@/components/ui/spinner'
import { useCompanyPermissions } from '@/hooks/use-company-permissions'
import { useCurrentCompany } from '@/hooks/use-current-company'
import { useHireDraw } from '@/hooks/use-hire-draw'
import { useRoles } from '@/hooks/use-roles'
import type {
  CompanyMembership,
  HiredAgent,
  HireDraw,
  HireRole,
} from '@/lib/api/types'
import { agentChatHref } from '@/lib/company/paths'

import { HireForbidden } from './hire-forbidden'
import { HIRE_STEPS, HireFrame } from './hire-frame'
import { HiredStep } from './hired-step'
import { MeetStep } from './meet-step'
import { RoleStep } from './role-step'
import { SquadStep } from './squad-step'

const stepParser = parseAsStringLiteral(HIRE_STEPS).withDefault('role')

function Loading() {
  const t = useTranslations('hire')
  return (
    <HireFrame step={null}>
      <p
        role="status"
        className="flex items-center gap-2 text-sm text-text-muted"
      >
        <Spinner aria-hidden="true" />
        {t('loading')}
      </p>
    </HireFrame>
  )
}

/**
 * Contratar agente (Paper AGT-02). Membro vê a entrada "forbidden"; Dono e
 * Admin seguem os passos Função → Conhecer → Squad.
 */
export function HireView() {
  const { company } = useCurrentCompany()
  const can = useCompanyPermissions(company)

  if (!company || !can) return <Loading />
  if (!can.hireAgent) return <HireForbidden />
  return <HireFlow key={company.companyId} company={company} />
}

/**
 * Os passos ficam na mesma rota (`?step=role|meet|squad`). O sorteio fica só
 * em memória: recarregar a página volta para "Função". Nada é gravado até
 * "Contratar".
 */
function HireFlow({ company }: { company: CompanyMembership }) {
  const t = useTranslations('hire')
  const { companyId } = company
  const params = useParams<{ projectId?: string }>()
  const [stepParam, setStep] = useQueryState('step', stepParser)
  const roles = useRoles(companyId)
  const drawer = useHireDraw(companyId)
  const [roleId, setRoleId] = useState<string | null>(null)
  const [draw, setDraw] = useState<HireDraw | null>(null)
  /** Já pediu um sorteio nesta visita (some ao recarregar). */
  const [drawStarted, setDrawStarted] = useState(false)
  const [hireError, setHireError] = useState<unknown>(null)
  const [hired, setHired] = useState<{
    agent: HiredAgent
    squadName: string
  } | null>(null)

  // sem o estado em memória (recarregou em ?step=meet|squad), o passo da URL
  // não vale: volta para "Função"
  const stepValid =
    stepParam === 'role' ||
    (roleId !== null && (stepParam === 'meet' ? drawStarted : draw !== null))
  useEffect(() => {
    if (!stepValid) void setStep('role')
  }, [stepValid, setStep])

  if (roles.isPending) return <Loading />
  if (roles.isError) {
    return (
      <HireFrame step={0}>
        <LoadError
          message={t('loadError')}
          retryLabel={t('retry')}
          onRetry={() => void roles.refetch()}
        />
      </HireFrame>
    )
  }

  const role: HireRole | null =
    roles.data.find((candidate) => candidate.id === roleId) ?? null

  const drawFor = (id: string) => {
    setDrawStarted(true)
    setHireError(null)
    drawer.mutate(id, { onSuccess: setDraw })
  }

  const restart = () => {
    setRoleId(null)
    setDraw(null)
    setDrawStarted(false)
    setHireError(null)
    setHired(null)
    void setStep('role')
  }

  if (role && draw && hired) {
    // projeto atual: o da URL, senão o primeiro do vínculo; sem projeto, a ficha
    const projectId = params.projectId ?? company.projectIds[0] ?? null
    return (
      <HiredStep
        companyId={companyId}
        role={role}
        draw={draw}
        agent={hired.agent}
        squadName={hired.squadName}
        chatHref={agentChatHref(hired.agent.id, projectId)}
        onAnother={restart}
      />
    )
  }

  if (!role || !stepValid || stepParam === 'role') {
    return (
      <RoleStep
        companyId={companyId}
        roles={roles.data}
        selected={role}
        onSelect={(next) => setRoleId(next.id)}
        onContinue={(chosen) => {
          setDraw(null)
          drawFor(chosen.id)
          void setStep('meet')
        }}
      />
    )
  }

  if (stepParam === 'squad' && draw) {
    return (
      <SquadStep
        companyId={companyId}
        role={role}
        draw={draw}
        onBack={() => void setStep('meet')}
        onHired={(agent, squadName) => setHired({ agent, squadName })}
        onNameTaken={(error) => {
          setHireError(error)
          void setStep('meet')
        }}
      />
    )
  }

  return (
    <MeetStep
      role={role}
      draw={draw}
      drawing={drawer.isPending}
      drawError={drawer.isError}
      hireError={hireError}
      onRedraw={() => drawFor(role.id)}
      onBack={() => void setStep('role')}
      onContinue={() => void setStep('squad')}
    />
  )
}
