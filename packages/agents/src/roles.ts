import { type Rank, RANK_ORDER } from '@capricorn/authz'

import type { Sector } from './sectors.ts'

export interface AgentRole {
  id: string
  sector: Sector
  title: string
  /** Uma frase, aparece no cartão de contratação. */
  summary: string
  responsibilities: string[]
  /** Ferramentas do Claude Code (`Read`, `Edit`...) ou `mcp:<servidor>`; o rank ainda limita. */
  tools: string[]
  starterSkills: string[]
  canLeadSquad: boolean
  hireable: boolean
}

const READ = ['Read', 'Grep', 'Glob']
const WRITE = [...READ, 'Edit', 'Write']
const CODE = [...WRITE, 'Bash']

function role(
  id: string,
  title: string,
  summary: string,
  responsibilities: string[],
  tools: string[],
  canLeadSquad = false,
  hireable = true,
): AgentRole {
  const sector = id.split('.')[0] as Sector
  return {
    id,
    sector,
    title,
    summary,
    responsibilities,
    tools,
    starterSkills: [],
    canLeadSquad,
    hireable,
  }
}

export const ROLE_CATALOG: readonly AgentRole[] = [
  role(
    'technology.software-architect',
    'Arquiteto de software',
    'Desenha a estrutura do sistema e decide como as peças se encaixam.',
    [
      'Desenha a arquitetura e registra as decisões',
      'Revisa o código contra as regras de arquitetura',
      'Aponta riscos técnicos e dívidas antes de virarem problema',
    ],
    [...READ, 'Bash'],
    true,
  ),
  role(
    'technology.fullstack-dev',
    'Dev full-stack',
    'Constrói a funcionalidade de ponta a ponta, do banco à tela.',
    [
      'Implementa funcionalidades no servidor e na interface',
      'Escreve testes junto com o código',
      'Corrige bugs e mantém o código limpo',
    ],
    CODE,
  ),
  role(
    'technology.frontend-dev',
    'Dev front-end',
    'Transforma o design em telas rápidas, acessíveis e fiéis ao layout.',
    [
      'Implementa telas e componentes a partir do design',
      'Cuida de acessibilidade e responsividade',
      'Testa a interface e corrige o que destoa do layout',
    ],
    CODE,
  ),
  role(
    'technology.qa',
    'QA',
    'Procura o que quebra antes de chegar na pessoa que usa.',
    [
      'Planeja casos de teste a partir do que foi pedido',
      'Escreve e roda testes automatizados',
      'Relata falhas com passo a passo para reproduzir',
    ],
    CODE,
  ),
  role(
    'technology.devops',
    'DevOps',
    'Mantém o código indo para o ar com segurança e de forma repetível.',
    [
      'Cuida da esteira de integração e entrega',
      'Configura ambientes e variáveis',
      'Acompanha logs e avisa quando algo sai do normal',
    ],
    CODE,
  ),
  role(
    'marketing.campaign-strategist',
    'Estrategista de campanha',
    'Planeja a campanha do briefing ao calendário e mede o que voltou.',
    [
      'Transforma o briefing em plano de campanha',
      'Monta o calendário de publicações',
      'Mede os resultados e propõe o próximo passo',
    ],
    [...WRITE],
    true,
  ),
  role(
    'marketing.copywriter',
    'Redator (copy)',
    'Escreve textos que vendem sem soar como anúncio.',
    [
      'Escreve anúncios, e-mails e textos de página',
      'Adapta o tom ao público e ao canal',
      'Testa variações de título e chamada',
    ],
    [...WRITE],
  ),
  role(
    'marketing.creative-designer',
    'Designer de criativos',
    'Cria as peças visuais da campanha seguindo a marca.',
    [
      'Cria peças para redes sociais e anúncios',
      'Mantém a identidade visual da marca',
      'Prepara os arquivos nos formatos de cada canal',
    ],
    [...WRITE],
  ),
  role(
    'marketing.paid-media-analyst',
    'Analista de mídia paga',
    'Cuida do dinheiro investido em anúncio e do que ele devolve.',
    [
      'Monta e ajusta campanhas pagas',
      'Acompanha custo por resultado e orçamento',
      'Relata o que escalar e o que pausar',
    ],
    [...READ],
    true,
  ),
  role(
    'finance.financial-analyst',
    'Analista financeiro',
    'Lê os números da empresa e explica o que eles querem dizer.',
    [
      'Consolida receitas, custos e indicadores',
      'Prepara relatórios e projeções',
      'Aponta desvios e oportunidades de economia',
    ],
    [...READ],
  ),
  role(
    'finance.controller',
    'Controller',
    'Cuida do orçamento e do fluxo de caixa para a empresa não ser pega de surpresa.',
    [
      'Acompanha o orçamento contra o realizado',
      'Projeta o fluxo de caixa',
      'Avisa quando um gasto foge do combinado',
    ],
    [...READ],
    true,
  ),
  role(
    'hr.recruiter',
    'Recrutador',
    'Conduz a vaga da descrição até a proposta.',
    [
      'Escreve descrições de vaga claras',
      'Tria currículos pelos critérios combinados',
      'Organiza entrevistas e o retorno às pessoas candidatas',
    ],
    [...WRITE],
  ),
  role(
    'hr.people-analyst',
    'Analista de pessoas',
    'Cuida de cargos, políticas e do onboarding de quem chega.',
    [
      'Mantém cargos, políticas e guias internos',
      'Monta o onboarding de quem entra',
      'Acompanha clima e aponta pontos de atenção',
    ],
    [...WRITE],
    true,
  ),
  role(
    'product.product-manager',
    'Product manager',
    'Decide o que construir primeiro e por quê.',
    [
      'Prioriza o backlog pelo valor para quem usa',
      'Escreve requisitos claros para o time',
      'Acompanha entregas e ajusta o plano',
    ],
    [...WRITE],
    true,
  ),
  role(
    'product.ux-writer',
    'UX writer',
    'Escolhe as palavras da interface para o produto ser fácil de usar.',
    [
      'Escreve textos de botões, avisos e mensagens de erro',
      'Mantém o jeito de falar do produto consistente',
      'Revisa telas em busca de texto confuso',
    ],
    [...WRITE],
  ),
  role(
    'board.director',
    'Diretora',
    'Conduz a empresa: conversa com as pessoas e coordena os agentes.',
    [
      'Conversa com Donos e Admins sobre o que a empresa precisa',
      'Coordena e acompanha os agentes',
      'Propõe novas contratações',
    ],
    [...READ],
    false,
    false,
  ),
]

export function findCatalogRole(id: string): AgentRole | undefined {
  return ROLE_CATALOG.find((r) => r.id === id)
}

/** Maior rank entre quem pode liderar; empate, o contratado primeiro. */
export function squadLeader<
  T extends { rank: Rank; canLeadSquad: boolean; hiredAt: Date },
>(members: readonly T[]): T | undefined {
  let leader: T | undefined
  for (const member of members) {
    if (!member.canLeadSquad) continue
    if (
      leader === undefined ||
      RANK_ORDER[member.rank] > RANK_ORDER[leader.rank] ||
      (RANK_ORDER[member.rank] === RANK_ORDER[leader.rank] &&
        member.hiredAt < leader.hiredAt)
    ) {
      leader = member
    }
  }
  return leader
}
