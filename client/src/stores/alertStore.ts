import { create } from 'zustand'
import { onMessage } from '@/services/ws'
import type { Alert, StrategySignal } from '@shared/types/events'

export interface LogEntry {
  time: string
  strategy: string
  level: 'INFO' | 'WARN' | 'ERROR'
  msg: string
}

export interface AlertEntry {
  time: string
  type: string
  severity: 'info' | 'warning' | 'critical'
  msg: string
}

interface AlertState {
  logs: LogEntry[]
  alerts: AlertEntry[]
  addLog: (entry: LogEntry) => void
  addAlert: (entry: AlertEntry) => void
  clearLogs: () => void
  clearAlerts: () => void
  init: () => () => void
}

const MAX_ENTRIES = 500

export const useAlertStore = create<AlertState>((set) => ({
  logs: [],
  alerts: [],

  addLog: (entry) =>
    set((s) => ({ logs: [entry, ...s.logs].slice(0, MAX_ENTRIES) })),

  addAlert: (entry) =>
    set((s) => ({ alerts: [entry, ...s.alerts].slice(0, MAX_ENTRIES) })),

  clearLogs: () => set({ logs: [] }),
  clearAlerts: () => set({ alerts: [] }),

  init: () => {
    const unsubscribe = onMessage((msg) => {
      const now = new Date().toLocaleTimeString('en-IN', { hour12: false })

      if (msg.type === 'signal') {
        const sig = msg.data as StrategySignal
        set((s) => ({
          logs: [
            {
              time: now,
              strategy: sig.strategyName,
              level: 'INFO' as const,
              msg: `${sig.action} signal: ${sig.tradingsymbol} @ ${sig.price}`,
            },
            ...s.logs,
          ].slice(0, MAX_ENTRIES),
        }))
      }

      if (msg.type === 'order:update') {
        const order = msg.data
        set((s) => ({
          logs: [
            {
              time: now,
              strategy: '--',
              level: 'INFO' as const,
              msg: `Order ${order.status}: ${order.side} ${order.quantity} ${order.tradingsymbol}`,
            },
            ...s.logs,
          ].slice(0, MAX_ENTRIES),
        }))
      }

      if (msg.type === 'alert') {
        const alert = msg.data as Alert
        const severity = alert.level === 'error' ? 'critical' as const : alert.level as 'info' | 'warning'
        set((s) => ({
          alerts: [
            {
              time: new Date(alert.timestamp).toLocaleTimeString('en-IN', { hour12: false }),
              type: alert.level === 'error' ? 'Error' : alert.level === 'warning' ? 'Warning' : 'Info',
              severity,
              msg: alert.message,
            },
            ...s.alerts,
          ].slice(0, MAX_ENTRIES),
        }))
      }
    })

    return unsubscribe
  },
}))
