import { create } from 'zustand'
import { onMessage, sendMessage } from '@/services/ws'
import type { Tick } from '@shared/types/market'

interface TickState {
  ticks: Map<number, Tick>
  subscribedTokens: Set<number>
  getTick: (token: number) => Tick | undefined
  subscribe: (tokens: number[], mode?: 'ltp' | 'quote' | 'full') => void
  unsubscribe: (tokens: number[]) => void
}

export const useTickStore = create<TickState>((set, get) => {
  // Listen for tick messages from WebSocket
  onMessage((msg) => {
    if (msg.type === 'tick') {
      const tick = msg.data as Tick
      set((state) => {
        const ticks = new Map(state.ticks)
        ticks.set(tick.instrumentToken, tick)
        return { ticks }
      })
    }
  })

  return {
    ticks: new Map(),
    subscribedTokens: new Set(),

    getTick: (token) => get().ticks.get(token),

    subscribe: (tokens, mode = 'full') => {
      sendMessage({ type: 'subscribe:ticks', data: { tokens, mode } })
      set((state) => {
        const subscribedTokens = new Set(state.subscribedTokens)
        for (const t of tokens) subscribedTokens.add(t)
        return { subscribedTokens }
      })
    },

    unsubscribe: (tokens) => {
      sendMessage({ type: 'unsubscribe:ticks', data: { tokens } })
      set((state) => {
        const subscribedTokens = new Set(state.subscribedTokens)
        for (const t of tokens) subscribedTokens.delete(t)
        return { subscribedTokens }
      })
    },
  }
})
