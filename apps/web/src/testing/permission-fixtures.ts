import { AGENT_ACTIONS, decideAgentAction, RANKS } from '@capricorn/authz'

import type {
  PermissionExceptionItem,
  PermissionMatrix,
  ProjectPermissionsView,
} from '@/lib/api/types'

/** A matriz como a API devolve um projeto sem restrições (o padrão de cada rank). */
export const defaultMatrix = (): PermissionMatrix =>
  Object.fromEntries(
    RANKS.map((rank) => [
      rank.toUpperCase(),
      Object.fromEntries(
        AGENT_ACTIONS.map((action) => [
          action.toUpperCase(),
          decideAgentAction(
            {
              kind: 'agent',
              agentId: '',
              companyId: '',
              rank,
              projectPolicies: {},
              exceptions: [],
            },
            action,
            'p1',
          ),
        ]),
      ),
    ]),
  ) as PermissionMatrix

/** Rook · Especialista pode fazer push, marcado por Ana em 20/11. */
export const exceptionItem = (
  over: Partial<PermissionExceptionItem> = {},
): PermissionExceptionItem => ({
  id: 'e1',
  agentId: 'a1',
  agentName: 'Rook',
  agentRank: 'SPECIALIST',
  grantedAtRank: 'SPECIALIST',
  action: 'PUSH',
  grantedByName: 'Ana',
  createdAt: '2026-11-20T12:00:00.000Z',
  revokedAt: null,
  reason: null,
  ...over,
})

export const permissionsView = (
  over: Partial<ProjectPermissionsView> = {},
): ProjectPermissionsView => ({
  matrix: defaultMatrix(),
  exceptions: [],
  fallen: [],
  ...over,
})
