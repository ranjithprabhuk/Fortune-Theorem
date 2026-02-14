import type { ServerMessage, ClientMessage } from '@shared/types/events'

type MessageHandler = (msg: ServerMessage) => void

let socket: WebSocket | null = null
let handlers: MessageHandler[] = []
let reconnectTimer: ReturnType<typeof setTimeout> | null = null
let reconnectDelay = 500

export function connectWebSocket() {
  const protocol = location.protocol === 'https:' ? 'wss' : 'ws'
  const url = `${protocol}://${location.host}/ws`

  socket = new WebSocket(url)

  socket.onopen = () => {
    reconnectDelay = 500
  }

  socket.onmessage = (event) => {
    try {
      const msg = JSON.parse(event.data) as ServerMessage
      handlers.forEach((h) => h(msg))
    } catch {
      // ignore malformed messages
    }
  }

  socket.onclose = () => {
    scheduleReconnect()
  }

  socket.onerror = () => {
    socket?.close()
  }
}

function scheduleReconnect() {
  if (reconnectTimer) return
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null
    reconnectDelay = Math.min(reconnectDelay * 2, 10000)
    connectWebSocket()
  }, reconnectDelay)
}

export function sendMessage(msg: ClientMessage) {
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(msg))
  }
}

export function onMessage(handler: MessageHandler) {
  handlers.push(handler)
  return () => {
    handlers = handlers.filter((h) => h !== handler)
  }
}

export function disconnectWebSocket() {
  if (reconnectTimer) clearTimeout(reconnectTimer)
  reconnectTimer = null
  socket?.close()
  socket = null
}
