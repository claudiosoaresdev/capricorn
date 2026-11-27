'use client'

import { useState } from 'react'

import { useMutation, useQuery } from '@tanstack/react-query'

import { RUNNER_REQUEST_POLL_MS } from '@capricorn/agents'

import { type ErrorCode, errorCodeOf } from '@/lib/api/errors'
import type { RunnerRequestInput, RunnerRequestView } from '@/lib/api/types'
import {
  createRunnerRequest,
  getRunnerRequest,
} from '@/services/runner.service'

// fora de ['companies', id, 'runner'] (useMyRunner): invalidar um não mexe no outro
export const runnerRequestQueryKey = (companyId: string, id: string) =>
  ['companies', companyId, 'runner-requests', id] as const

/**
 * `GET …/runner/requests/:id`: consulta a cada `RUNNER_REQUEST_POLL_MS`
 * enquanto o pedido está `pending`; para quando termina.
 */
export function useRunnerRequest(
  companyId: string | undefined,
  id: string | null,
) {
  return useQuery({
    queryKey: runnerRequestQueryKey(companyId ?? '', id ?? ''),
    queryFn: () => getRunnerRequest(companyId as string, id as string),
    enabled: Boolean(companyId) && id !== null,
    retry: false,
    refetchInterval: (query) =>
      query.state.data?.status === 'pending' ? RUNNER_REQUEST_POLL_MS : false,
  })
}

/**
 * Consulta o pedido até sair de `pending` (a cada `RUNNER_REQUEST_POLL_MS`),
 * para quem precisa agir na resposta (escolher a pasta, ligar o projeto). O
 * prazo do pedido na API garante o fim: passou dele, vem `expired`.
 */
export async function waitForRunnerRequest(
  companyId: string,
  id: string,
): Promise<RunnerRequestView> {
  for (;;) {
    const request = await getRunnerRequest(companyId, id)
    if (request.status !== 'pending') return request
    await new Promise((resolve) => setTimeout(resolve, RUNNER_REQUEST_POLL_MS))
  }
}

/** Onde está um pedido ao runner, do clique até a resposta. */
export type RunnerJobState =
  | { status: 'idle' }
  /** O `POST` ainda não voltou. */
  | { status: 'starting' }
  /** O `POST` falhou (ex.: 409 `runner_offline`). */
  | { status: 'error'; code: ErrorCode }
  | { status: 'pending' }
  | { status: 'done'; result: unknown }
  /** O runner respondeu com erro (ex.: `folder_not_found`) ou a consulta falhou. */
  | { status: 'failed'; code: string }
  /** Passou do prazo sem resposta: o runner desligou no meio. */
  | { status: 'expired' }

/** Cria um pedido ao runner (`pick` ou `inspect`) e acompanha até a resposta. */
export function useRunnerJob(companyId: string | undefined) {
  const [id, setId] = useState<string | null>(null)
  const create = useMutation({
    mutationFn: (input: RunnerRequestInput) =>
      createRunnerRequest(companyId as string, input),
    onSuccess: setId,
  })
  const request = useRunnerRequest(companyId, id)

  const state = ((): RunnerJobState => {
    if (create.isPending) return { status: 'starting' }
    if (create.isError) {
      return { status: 'error', code: errorCodeOf(create.error) }
    }
    if (id === null) return { status: 'idle' }
    if (request.isError) return { status: 'failed', code: 'unknown' }
    const data = request.data
    if (!data || data.status === 'pending') return { status: 'pending' }
    if (data.status === 'done') return { status: 'done', result: data.result }
    if (data.status === 'failed') {
      return { status: 'failed', code: data.error?.code ?? 'unknown' }
    }
    return { status: 'expired' }
  })()

  return {
    state,
    start: (input: RunnerRequestInput) => {
      setId(null)
      create.mutate(input)
    },
    reset: () => {
      setId(null)
      create.reset()
    },
  }
}

/** O runner não deu a resposta: `expired` (desligou no meio) ou o código do erro dele. */
export class RunnerRequestError extends Error {
  readonly code: string

  constructor(code: string) {
    super(`Pedido ao runner sem resposta: ${code}`)
    this.name = 'RunnerRequestError'
    this.code = code
  }
}

/**
 * "Escolher…": pede ao runner o seletor de pastas do sistema e espera a
 * pessoa escolher. Devolve o caminho, ou `null` quando ela fechou o seletor.
 */
export function usePickFolder(companyId: string | undefined) {
  return useMutation({
    mutationFn: async (): Promise<string | null> => {
      const company = companyId as string
      const id = await createRunnerRequest(company, { kind: 'pick' })
      const request = await waitForRunnerRequest(company, id)
      if (request.status === 'done') {
        return (request.result as { path: string | null }).path
      }
      throw new RunnerRequestError(
        request.status === 'expired'
          ? 'expired'
          : (request.error?.code ?? 'unknown'),
      )
    },
  })
}
