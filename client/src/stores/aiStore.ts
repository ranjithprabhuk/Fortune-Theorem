import { create } from 'zustand'
import { api } from '@/services/api'

export interface AiMessage {
  role: 'user' | 'assistant'
  content: string
  timestamp: string
}

export interface ConversationRow {
  id: number
  title: string | null
  contextType: string | null
  contextId: number | null
  messages: AiMessage[]
  createdAt: string
  updatedAt: string
}

interface AiState {
  conversations: ConversationRow[]
  current: ConversationRow | null
  loading: boolean
  sending: boolean

  fetchAll: () => Promise<void>
  select: (id: number) => Promise<void>
  create: (title?: string, contextType?: string, contextId?: number) => Promise<ConversationRow | null>
  sendMessage: (conversationId: number, message: string) => Promise<void>
  remove: (id: number) => Promise<void>
}

export const useAiStore = create<AiState>((set) => ({
  conversations: [],
  current: null,
  loading: false,
  sending: false,

  fetchAll: async () => {
    set({ loading: true })
    try {
      const res = await api.get<ConversationRow[]>('/ai/conversations')
      set({ conversations: res.data ?? [], loading: false })
    } catch { set({ loading: false }) }
  },

  select: async (id) => {
    const res = await api.get<ConversationRow>(`/ai/conversations/${id}`)
    if (res.data) set({ current: res.data })
  },

  create: async (title, contextType, contextId) => {
    const res = await api.post<ConversationRow>('/ai/conversations', {
      title: title ?? 'New Conversation',
      contextType,
      contextId,
    })
    if (res.data) {
      set((s) => ({ conversations: [res.data!, ...s.conversations], current: res.data }))
      return res.data
    }
    return null
  },

  sendMessage: async (conversationId, message) => {
    set({ sending: true })
    try {
      const res = await api.post<ConversationRow>(`/ai/conversations/${conversationId}/messages`, { message })
      if (res.data) {
        set((s) => ({
          current: res.data,
          conversations: s.conversations.map((c) => (c.id === conversationId ? res.data! : c)),
          sending: false,
        }))
      } else {
        set({ sending: false })
      }
    } catch {
      set({ sending: false })
    }
  },

  remove: async (id) => {
    await api.delete(`/ai/conversations/${id}`)
    set((s) => ({
      conversations: s.conversations.filter((c) => c.id !== id),
      current: s.current?.id === id ? null : s.current,
    }))
  },
}))
