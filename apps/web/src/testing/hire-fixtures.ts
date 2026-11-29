import type { CompanyRole, HireDraw, HireRole, Me, Team } from '@/lib/api/types'

/** Dados de teste da contratação (funções, sorteio, equipes e sessão). */

export const hireRole = (over: Partial<HireRole>): HireRole => ({
  id: 'x',
  sector: 'marketing',
  title: 'x',
  summary: 'Resumo.',
  responsibilities: ['Entrega um'],
  tools: [],
  starterSkills: [],
  canLeadSquad: false,
  hireable: true,
  origin: 'catalog',
  ...over,
})

export const strategist = hireRole({
  id: 'marketing.campaign-strategist',
  title: 'Estrategista de campanha',
  summary: 'Planeja a campanha do briefing ao calendário.',
  responsibilities: ['Briefing com público', 'Calendário de peças'],
  tools: ['Read', 'WebSearch'],
  starterSkills: ['briefing-de-campanha'],
  canLeadSquad: true,
})

export const fullstack = hireRole({
  id: 'technology.fullstack-dev',
  sector: 'technology',
  title: 'Dev fullstack',
  tools: ['Read', 'Edit'],
  canLeadSquad: true,
})

export const socialMedia = hireRole({
  id: 'r-co',
  title: 'Social media',
  origin: 'company',
})

export const hireDraw = (name: string, face = 3): HireDraw => ({
  name,
  iconFace: face,
  iconScheme: 'a',
  personality: {
    tone: 'warm',
    pace: 'concise',
    stance: 'cautious',
    reporting: 'bullets',
    blurb: '“Fala com calma.”',
  },
  reportSample: '• Oi! Passando para contar como foi.\n• Feito: briefing.',
  modelId: 'haiku-5.5',
})

export const marketingTeams: Team[] = [
  {
    id: 't1',
    sector: 'marketing',
    label: 'Marketing',
    squads: [
      {
        id: 's1',
        name: 'Squad Lançamentos',
        leader: { id: 'a9', name: 'Vera', rank: 'elite' },
        leaderMode: 'auto',
        leaderSetByName: null,
        createdByName: null,
        createdAt: '2026-10-12T12:00:00.000Z',
        agents: [
          {
            id: 'a9',
            name: 'Vera',
            rank: 'elite',
            iconFace: 1,
            iconScheme: 'b',
            roleTitle: 'Estrategista de campanha',
            canLeadSquad: false,
            hiredAt: '2026-10-01T15:00:00.000Z',
            status: 'idle',
          },
        ],
      },
    ],
  },
]

export const sessionAs = (
  role: CompanyRole,
  projectIds: string[] = [],
): Me => ({
  user: { id: 'u1', name: 'Ana', email: 'ana@x.dev', emailVerified: true },
  companies: [{ companyId: 'c1', name: 'Capricorn Labs', role, projectIds }],
  twoFactor: { enabled: false, recoveryCodesLeft: 0 },
})
