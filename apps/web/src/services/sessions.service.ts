import { api } from '@/lib/api/client'
import type { DeviceSession, Pairing, PairingStatus } from '@/lib/api/types'

/** Aparelhos (sessões) e pareamento do celular: `/auth/sessions`, `/auth/pairing`. */

const sessionPath = (id: string) => `/auth/sessions/${encodeURIComponent(id)}`

export async function listSessions(): Promise<DeviceSession[]> {
  return (await api.get<{ sessions: DeviceSession[] }>('/auth/sessions')).data
    .sessions
}

export async function renameSession(input: {
  id: string
  deviceName: string
}): Promise<void> {
  await api.patch(sessionPath(input.id), { deviceName: input.deviceName })
}

export async function revokeSession(id: string): Promise<void> {
  await api.delete(sessionPath(id))
}

export async function revokeOtherSessions(): Promise<{ revoked: number }> {
  return (
    await api.delete<{ revoked: number }>('/auth/sessions', {
      params: { scope: 'others' },
    })
  ).data
}

export async function startPairing(): Promise<Pairing> {
  return (await api.post<Pairing>('/auth/pairing')).data
}

export async function getPairingStatus(
  pairingId: string,
): Promise<PairingStatus> {
  return (
    await api.get<PairingStatus>(
      `/auth/pairing/${encodeURIComponent(pairingId)}`,
    )
  ).data
}
