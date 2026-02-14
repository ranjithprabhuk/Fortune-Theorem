import { log } from '../../utils/logger'
import type { Tick } from '@shared/types'
import type { TickMode } from '../../engine/broker/types'
import type { BrokerError } from '../../engine/broker/errors'
import { BrokerErrorCode } from '../../engine/broker/errors'

const WS_URL = 'wss://ws.zerodha.com'
const PING_INTERVAL = 5000
const PONG_TIMEOUT = 5000
const MAX_RECONNECT_ATTEMPTS = 20
const MAX_SUBSCRIPTIONS = 3000

/** Known index tokens that have shorter packet sizes */
const INDEX_TOKENS = new Set([256265, 260105, 257801, 288009])

interface SubscriptionEntry {
  token: number
  mode: TickMode
}

export class ZerodhaWebSocket {
  private ws: WebSocket | null = null
  private userId: string
  private enctoken: string
  private subscriptions = new Map<number, TickMode>()
  private reconnectAttempts = 0
  private pingTimer: ReturnType<typeof setInterval> | null = null
  private pongTimer: ReturnType<typeof setTimeout> | null = null
  private awaitingPong = false
  private missedPongs = 0
  private shouldReconnect = true
  private isConnected = false

  private tickCallbacks: Array<(ticks: Tick[]) => void> = []
  private errorCallbacks: Array<(error: BrokerError) => void> = []
  private disconnectCallbacks: Array<() => void> = []

  constructor(userId: string, enctoken: string) {
    this.userId = userId
    this.enctoken = enctoken
  }

  async connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const uid = Date.now()
      const url = `${WS_URL}/?api_key=kitefront&user_id=${this.userId}&enctoken=${encodeURIComponent(this.enctoken)}&uid=${uid}`

      this.ws = new WebSocket(url)
      this.ws.binaryType = 'arraybuffer'

      this.ws.onopen = () => {
        log.info('[ZerodhaWS] Connected')
        this.isConnected = true
        this.reconnectAttempts = 0
        this.startHeartbeat()
        resolve()
      }

      this.ws.onmessage = (event) => {
        if (event.data instanceof ArrayBuffer) {
          this.handleBinaryMessage(event.data)
        } else {
          // Text message (heartbeat response or status)
          this.handleTextMessage(event.data as string)
        }
      }

      this.ws.onclose = (event) => {
        this.isConnected = false
        this.stopHeartbeat()
        log.warn(`[ZerodhaWS] Disconnected: code=${event.code} reason=${event.reason}`)
        this.disconnectCallbacks.forEach(cb => cb())

        if (event.code === 4403) {
          this.errorCallbacks.forEach(cb => cb({
            code: BrokerErrorCode.AUTH_EXPIRED,
            message: 'WebSocket auth expired',
            broker: 'zerodha',
            retryable: false,
          }))
          return
        }

        if (this.shouldReconnect) {
          this.attemptReconnect()
        }
      }

      this.ws.onerror = (event) => {
        log.error('[ZerodhaWS] Error:', event)
        if (!this.isConnected) reject(new Error('WebSocket connection failed'))
      }
    })
  }

  disconnect(): void {
    this.shouldReconnect = false
    this.stopHeartbeat()
    if (this.ws) {
      this.ws.close(1000, 'Client disconnect')
      this.ws = null
    }
    this.isConnected = false
  }

  subscribe(tokens: number[], mode: TickMode): void {
    if (!this.ws || !this.isConnected) return

    // Check subscription limit
    const newCount = tokens.filter(t => !this.subscriptions.has(t)).length
    if (this.subscriptions.size + newCount > MAX_SUBSCRIPTIONS) {
      log.error(`[ZerodhaWS] Cannot subscribe: would exceed ${MAX_SUBSCRIPTIONS} limit`)
      return
    }

    if (this.subscriptions.size + newCount > 2500) {
      log.warn(`[ZerodhaWS] Approaching subscription limit: ${this.subscriptions.size + newCount}/${MAX_SUBSCRIPTIONS}`)
    }

    // Subscribe in batches of 200
    for (let i = 0; i < tokens.length; i += 200) {
      const batch = tokens.slice(i, i + 200)
      this.ws.send(JSON.stringify({ a: 'subscribe', v: batch }))
    }

    // Set mode
    this.ws.send(JSON.stringify({ a: 'mode', v: [mode, tokens] }))

    // Track subscriptions
    for (const t of tokens) {
      this.subscriptions.set(t, mode)
    }
  }

  unsubscribe(tokens: number[]): void {
    if (!this.ws || !this.isConnected) return

    this.ws.send(JSON.stringify({ a: 'unsubscribe', v: tokens }))
    for (const t of tokens) {
      this.subscriptions.delete(t)
    }
  }

  onTick(callback: (ticks: Tick[]) => void): void {
    this.tickCallbacks.push(callback)
  }

  onError(callback: (error: BrokerError) => void): void {
    this.errorCallbacks.push(callback)
  }

  onDisconnect(callback: () => void): void {
    this.disconnectCallbacks.push(callback)
  }

  get connected(): boolean {
    return this.isConnected
  }

  get subscriptionCount(): number {
    return this.subscriptions.size
  }

  updateToken(enctoken: string): void {
    this.enctoken = enctoken
  }

  // ─── Binary Parsing ────────────────────────────────────────────

  private handleBinaryMessage(buffer: ArrayBuffer): void {
    const view = new DataView(buffer)
    if (buffer.byteLength < 2) return

    const numPackets = view.getInt16(0)
    let offset = 2
    const ticks: Tick[] = []

    for (let i = 0; i < numPackets; i++) {
      if (offset + 2 > buffer.byteLength) break
      const packetLength = view.getInt16(offset)
      offset += 2

      if (offset + packetLength > buffer.byteLength) break
      const packet = new DataView(buffer, offset, packetLength)
      const tick = this.parsePacket(packet, packetLength)
      if (tick) ticks.push(tick)

      offset += packetLength
    }

    if (ticks.length > 0) {
      this.tickCallbacks.forEach(cb => cb(ticks))
    }
  }

  private parsePacket(view: DataView, length: number): Tick | null {
    if (length < 8) return null

    const instrumentToken = view.getInt32(0)
    const isIndex = INDEX_TOKENS.has(instrumentToken) || length === 28

    // LTP mode: 8 bytes
    if (length === 8) {
      return {
        instrumentToken,
        tradingsymbol: '',
        ltp: view.getInt32(4) / 100,
        open: 0, high: 0, low: 0, close: 0,
        volume: 0, oi: 0, change: 0, changePercent: 0,
        lastTradeTime: '',
      }
    }

    // Index quote: 28 bytes
    if (length === 28) {
      const ltp = view.getInt32(4) / 100
      const close = view.getInt32(20) / 100
      return {
        instrumentToken,
        tradingsymbol: '',
        ltp,
        high: view.getInt32(8) / 100,
        low: view.getInt32(12) / 100,
        open: view.getInt32(16) / 100,
        close,
        volume: 0,
        oi: 0,
        change: view.getInt32(24) / 100,
        changePercent: close ? ((ltp - close) / close) * 100 : 0,
        lastTradeTime: '',
      }
    }

    // Quote mode: 44 bytes
    if (length >= 44) {
      const ltp = view.getInt32(4) / 100
      const close = view.getInt32(20) / 100
      const exchangeTs = view.getInt32(28)

      const tick: Tick = {
        instrumentToken,
        tradingsymbol: '',
        ltp,
        high: view.getInt32(8) / 100,
        low: view.getInt32(12) / 100,
        open: view.getInt32(16) / 100,
        close,
        change: view.getInt32(24) / 100,
        volume: view.getInt32(32),
        oi: view.getInt32(36),
        changePercent: close ? ((ltp - close) / close) * 100 : 0,
        lastTradeTime: exchangeTs ? new Date(exchangeTs * 1000).toISOString() : '',
      }

      // Full mode: 184 bytes - parse depth
      if (length >= 184) {
        const buyDepth = []
        const sellDepth = []

        for (let d = 0; d < 5; d++) {
          const bidOffset = 44 + d * 12
          buyDepth.push({
            quantity: view.getInt32(bidOffset),
            price: view.getInt32(bidOffset + 4) / 100,
            orders: view.getInt32(bidOffset + 8),
          })
        }

        for (let d = 0; d < 5; d++) {
          const askOffset = 104 + d * 12
          sellDepth.push({
            quantity: view.getInt32(askOffset),
            price: view.getInt32(askOffset + 4) / 100,
            orders: view.getInt32(askOffset + 8),
          })
        }

        tick.buyDepth = buyDepth
        tick.sellDepth = sellDepth
      }

      return tick
    }

    return null
  }

  private handleTextMessage(data: string): void {
    // Heartbeat or status messages
    if (data === 'pong' || data === '') {
      this.awaitingPong = false
      this.missedPongs = 0
      return
    }
    log.debug(`[ZerodhaWS] Text: ${data}`)
  }

  // ─── Heartbeat ─────────────────────────────────────────────────

  private startHeartbeat(): void {
    this.stopHeartbeat()
    this.pingTimer = setInterval(() => {
      if (!this.ws || !this.isConnected) return

      if (this.awaitingPong) {
        this.missedPongs++
        if (this.missedPongs >= 2) {
          log.warn('[ZerodhaWS] 2 consecutive missed pongs, reconnecting')
          this.ws.close()
          return
        }
      }

      this.awaitingPong = true
      try {
        this.ws.send('ping')
      } catch {
        // Connection might be dead
      }
    }, PING_INTERVAL)
  }

  private stopHeartbeat(): void {
    if (this.pingTimer) { clearInterval(this.pingTimer); this.pingTimer = null }
    if (this.pongTimer) { clearTimeout(this.pongTimer); this.pongTimer = null }
    this.awaitingPong = false
    this.missedPongs = 0
  }

  // ─── Reconnection ──────────────────────────────────────────────

  private async attemptReconnect(): Promise<void> {
    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      log.error(`[ZerodhaWS] Max reconnect attempts (${MAX_RECONNECT_ATTEMPTS}) reached`)
      this.errorCallbacks.forEach(cb => cb({
        code: BrokerErrorCode.NETWORK_ERROR,
        message: 'WebSocket max reconnection attempts reached',
        broker: 'zerodha',
        retryable: false,
      }))
      return
    }

    this.reconnectAttempts++
    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts - 1), 30000)
    log.info(`[ZerodhaWS] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempts}/${MAX_RECONNECT_ATTEMPTS})`)

    await new Promise(r => setTimeout(r, delay))

    try {
      await this.connect()
      // Re-subscribe to all previous instruments
      this.resubscribeAll()
    } catch (err) {
      log.error(`[ZerodhaWS] Reconnect attempt ${this.reconnectAttempts} failed`)
      if (this.shouldReconnect) {
        this.attemptReconnect()
      }
    }
  }

  private resubscribeAll(): void {
    if (this.subscriptions.size === 0) return

    // Group by mode
    const byMode = new Map<TickMode, number[]>()
    for (const [token, mode] of this.subscriptions) {
      if (!byMode.has(mode)) byMode.set(mode, [])
      byMode.get(mode)!.push(token)
    }

    for (const [mode, tokens] of byMode) {
      // Temporarily clear subscriptions to avoid limit check issues
      const saved = new Map(this.subscriptions)
      this.subscriptions.clear()
      this.subscribe(tokens, mode)
      // Restore tracking
      for (const [t, m] of saved) this.subscriptions.set(t, m)
    }

    log.info(`[ZerodhaWS] Re-subscribed ${this.subscriptions.size} instruments`)
  }
}
