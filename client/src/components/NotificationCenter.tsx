import { useState, useEffect } from 'react'
import { Badge } from '@/components/ui/badge'

export interface Notification {
  id: string
  type: 'info' | 'success' | 'warning' | 'error'
  title: string
  message: string
  timestamp: Date
  read: boolean
}

// Simple notification store (not Zustand to keep it lightweight)
let notifications: Notification[] = []
let listeners: (() => void)[] = []

function notify() { listeners.forEach(l => l()) }

export function addNotification(n: Omit<Notification, 'id' | 'timestamp' | 'read'>) {
  notifications = [
    { ...n, id: Date.now().toString(), timestamp: new Date(), read: false },
    ...notifications,
  ].slice(0, 50)
  notify()
}

export function NotificationCenter() {
  const [open, setOpen] = useState(false)
  const [, forceUpdate] = useState(0)

  useEffect(() => {
    const listener = () => forceUpdate(n => n + 1)
    listeners.push(listener)
    return () => { listeners = listeners.filter(l => l !== listener) }
  }, [])

  const unread = notifications.filter(n => !n.read).length

  function markAllRead() {
    notifications = notifications.map(n => ({ ...n, read: true }))
    notify()
  }

  function clearAll() {
    notifications = []
    notify()
    setOpen(false)
  }

  const typeColors = {
    info: 'text-blue-500 bg-blue-500/10 border-blue-500/30',
    success: 'text-green-500 bg-green-500/10 border-green-500/30',
    warning: 'text-yellow-500 bg-yellow-500/10 border-yellow-500/30',
    error: 'text-red-500 bg-red-500/10 border-red-500/30',
  }

  return (
    <div className="relative">
      <button
        onClick={() => { setOpen(!open); if (!open) markAllRead() }}
        className="relative text-muted-foreground hover:text-foreground text-sm px-2 py-1"
      >
        Alerts
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 text-white text-[9px] rounded-full flex items-center justify-center">
            {unread}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full mt-2 w-80 bg-card border border-border rounded-lg shadow-xl z-50 overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2 border-b border-border">
              <span className="text-sm font-medium">Notifications</span>
              <button onClick={clearAll} className="text-[10px] text-muted-foreground hover:text-foreground">
                Clear All
              </button>
            </div>

            <div className="max-h-[360px] overflow-y-auto">
              {notifications.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-8">No notifications</p>
              )}
              {notifications.map(n => (
                <div key={n.id} className={`px-3 py-2.5 border-b border-border/30 ${!n.read ? 'bg-accent/20' : ''}`}>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className={`text-[9px] py-0 h-4 ${typeColors[n.type]}`}>
                      {n.type}
                    </Badge>
                    <span className="text-xs font-medium">{n.title}</span>
                    <span className="text-[10px] text-muted-foreground ml-auto">
                      {n.timestamp.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false })}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">{n.message}</p>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
