import { api } from '@/lib/api/client'
import type {
  CompanyRole,
  CreatedCompany,
  Member,
  PendingInvite,
} from '@/lib/api/types'

/** Empresa, pessoas e convites: `/companies/*`. */

const companyPath = (companyId: string, ...rest: string[]) =>
  ['/companies', companyId, ...rest]
    .map((part, index) => (index === 0 ? part : encodeURIComponent(part)))
    .join('/')

export async function createCompany(name: string): Promise<CreatedCompany> {
  return (await api.post<CreatedCompany>('/companies', { name })).data
}

export async function listMembers(companyId: string): Promise<Member[]> {
  return (
    await api.get<{ members: Member[] }>(companyPath(companyId, 'memberships'))
  ).data.members
}

export async function changeMemberRole(
  companyId: string,
  input: { membershipId: string; role: CompanyRole },
): Promise<void> {
  await api.patch(companyPath(companyId, 'memberships', input.membershipId), {
    role: input.role,
  })
}

export async function removeMember(
  companyId: string,
  membershipId: string,
): Promise<void> {
  await api.delete(companyPath(companyId, 'memberships', membershipId))
}

export async function listInvites(companyId: string): Promise<PendingInvite[]> {
  return (
    await api.get<{ invites: PendingInvite[] }>(
      companyPath(companyId, 'invites'),
    )
  ).data.invites
}

export async function createInvite(
  companyId: string,
  input: { email: string; role: 'admin' | 'member'; projectIds: string[] },
): Promise<{ inviteId: string }> {
  return (
    await api.post<{ inviteId: string }>(
      companyPath(companyId, 'invites'),
      input,
    )
  ).data
}

export async function revokeInvite(
  companyId: string,
  inviteId: string,
): Promise<void> {
  await api.delete(companyPath(companyId, 'invites', inviteId))
}
