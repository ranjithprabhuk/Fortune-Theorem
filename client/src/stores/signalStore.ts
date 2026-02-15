import { create } from 'zustand'
import { onMessage } from '@/services/ws'
import type { StrategySignal } from '@shared/types/events'

interface SignalState {
  signals: StrategySignal[]
  addSignal: (signal: StrategySignal) => void
  clearSignals: () => void
}

export const useSignalStore = create<SignalState>((set) => {
  // Listen for strategy signal messages from WebSocket
  onMessage((msg) => {
    if (msg.type === 'signal') {
      set((state) => ({
        signals: [msg.data, ...state.signals].slice(0, 100), // Keep last 100
      }))
    }
  })

  return {
    signals: [],
    addSignal: (signal) => set((state) => ({
      signals: [signal, ...state.signals].slice(0, 100),
    })),
    clearSignals: () => set({ signals: [] }),
  }
})
