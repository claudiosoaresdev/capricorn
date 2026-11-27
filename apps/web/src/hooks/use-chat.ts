'use client'

import { useMutation, useQuery } from '@tanstack/react-query'

import type { ChatHistory, ChatKey } from '@/lib/api/types'
import { queryClient } from '@/lib/query-client'
import {
  cancelRun,
  listChatMessages,
  sendChatMessage,
} from '@/services/chat.service'

/** De quanto em quanto tempo a lista (e o `runner.online`) é conferida de novo. */
const CHAT_REFETCH_MS = 30_000

export const chatMessagesKey = ({ companyId, projectId, agentId }: ChatKey) =>
  ['chat', companyId, projectId, agentId, 'messages'] as const

function requireChat(chat: ChatKey | undefined): ChatKey {
  if (!chat) throw new Error('Chat sem empresa')
  return chat
}

/**
 * Chat com um agente: as mensagens (`GET …/messages`), o envio e o "Parar".
 * Sem `companyId` (sessão ainda carregando) nada é buscado.
 */
export function useChat(
  companyId: string | undefined,
  projectId: string,
  agentId: string,
) {
  const chat = companyId ? { companyId, projectId, agentId } : undefined

  const messages = useQuery({
    queryKey: chatMessagesKey({
      companyId: companyId ?? '',
      projectId,
      agentId,
    }),
    queryFn: () => listChatMessages(requireChat(chat)),
    enabled: chat !== undefined,
    // o computador pode ligar ou desligar com o chat parado; só com a aba visível
    refetchInterval: CHAT_REFETCH_MS,
  })

  const send = useMutation({
    mutationFn: (text: string) =>
      sendChatMessage({ ...requireChat(chat), text }),
    onSuccess: (sent, text) => {
      const key = chatMessagesKey(requireChat(chat))
      // a pergunta aparece na hora; a lista da API confirma em seguida
      queryClient.setQueryData<ChatHistory>(key, (current) =>
        current
          ? {
              ...current,
              messages: [
                ...current.messages,
                {
                  id: sent.messageId,
                  role: 'person',
                  text,
                  status: 'queued',
                  runId: sent.runId,
                  createdAt: new Date().toISOString(),
                },
              ],
            }
          : current,
      )
      void queryClient.invalidateQueries({ queryKey: key })
    },
  })

  const cancel = useMutation({
    mutationFn: (runId: string) => cancelRun({ ...requireChat(chat), runId }),
  })

  return { messages, send, cancel }
}
