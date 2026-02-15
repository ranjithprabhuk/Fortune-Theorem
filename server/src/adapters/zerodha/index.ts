import { log } from '../../utils/logger'
import type { Instrument, Candle, Quote, Tick, Exchange } from '@shared/types'
import type {
  IMarketDataProvider, BrokerCredentials, AuthResult, ConnectionStatus,
  HistoricalParams, InstrumentKey, LTPData, TickMode,
} from '../../engine/broker/types'
import type { BrokerError } from '../../engine/broker/errors'
import { BrokerErrorCode } from '../../engine/broker/errors'
import { zerodhaLogin, getValidEnctoken, invalidateEnctoken, getCredentialsFromSettings } from './auth'
import { fetchInstrumentMaster } from './instruments'
import { fetchHistoricalCandles } from './historical'
import { fetchQuotes, fetchLTP } from './quotes'
import { ZerodhaWebSocket } from './websocket'

export class ZerodhaAdapter implements IMarketDataProvider {
  private enctoken: string | null = null
  private userId: string = ''
  private ws: ZerodhaWebSocket | null = null
  private lastApiCallAt?: Date
  private lastTickAt?: Date
  private instrumentCache = new Map<number, Instrument>()
  /** Map from token → "EXCHANGE:TRADINGSYMBOL" for quote API lookups */
  private tokenToSymbol = new Map<number, string>()

  async login(credentials: BrokerCredentials): Promise<AuthResult> {
    if (!credentials.totpSecret) {
      return { success: false, error: 'TOTP secret is required for Zerodha login' }
    }

    this.userId = credentials.userId
    const result = await zerodhaLogin(credentials.userId, credentials.password, credentials.totpSecret)

    if (result.success && result.enctoken) {
      this.enctoken = result.enctoken
      return {
        success: true,
        token: result.enctoken,
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      }
    }

    return { success: false, error: result.error }
  }

  isAuthenticated(): boolean {
    return this.enctoken !== null
  }

  getConnectionStatus(): ConnectionStatus {
    if (!this.enctoken) {
      return { authenticated: false, websocketConnected: false, status: 'disconnected' }
    }
    return {
      authenticated: true,
      websocketConnected: this.ws?.connected ?? false,
      lastApiCallAt: this.lastApiCallAt,
      lastTickAt: this.lastTickAt,
      status: this.ws?.connected ? 'connected' : 'authenticated',
    }
  }

  /** Try to restore session from stored token */
  async restoreSession(): Promise<boolean> {
    const token = await getValidEnctoken()
    if (token) {
      this.enctoken = token
      // Get userId from settings DB, fall back to env
      const creds = await getCredentialsFromSettings()
      this.userId = creds?.userId ?? process.env.ZERODHA_USER_ID ?? ''
      log.info('[Zerodha] Session restored from stored token')
      return true
    }
    return false
  }

  // ─── Instruments ──────────────────────────────────────────────

  async fetchInstruments(exchange: Exchange): Promise<Instrument[]> {
    const token = await this.getToken()
    const instruments = await fetchInstrumentMaster(exchange, token)
    this.lastApiCallAt = new Date()

    // Update cache
    for (const inst of instruments) {
      this.instrumentCache.set(inst.instrumentToken, inst)
      this.tokenToSymbol.set(inst.instrumentToken, `${inst.exchange}:${inst.tradingsymbol}`)
    }

    return instruments
  }

  async searchInstruments(query: string, exchange?: Exchange): Promise<Instrument[]> {
    const q = query.toLowerCase()
    const results: Instrument[] = []

    for (const inst of this.instrumentCache.values()) {
      if (exchange && inst.exchange !== exchange) continue
      if (
        inst.tradingsymbol.toLowerCase().includes(q) ||
        (inst.name?.toLowerCase().includes(q))
      ) {
        results.push(inst)
      }
      if (results.length >= 50) break
    }

    return results
  }

  // ─── Historical Data ──────────────────────────────────────────

  async fetchHistoricalCandles(params: HistoricalParams): Promise<Candle[]> {
    const enctoken = await this.getToken()
    const candles = await fetchHistoricalCandles({ ...params, enctoken })
    this.lastApiCallAt = new Date()
    return candles
  }

  // ─── Live Quotes ──────────────────────────────────────────────

  async getQuote(instruments: InstrumentKey[]): Promise<Quote[]> {
    const enctoken = await this.getToken()
    const quotes = await fetchQuotes(instruments, enctoken, this.tokenToSymbol)
    this.lastApiCallAt = new Date()
    return quotes
  }

  async getLTP(instruments: InstrumentKey[]): Promise<LTPData[]> {
    const enctoken = await this.getToken()
    const data = await fetchLTP(instruments, enctoken, this.tokenToSymbol)
    this.lastApiCallAt = new Date()
    return data
  }

  // ─── WebSocket Streaming ──────────────────────────────────────

  async connect(): Promise<void> {
    const enctoken = await this.getToken()
    this.ws = new ZerodhaWebSocket(this.userId, enctoken)

    this.ws.onTick((ticks) => {
      this.lastTickAt = new Date()
    })

    await this.ws.connect()
  }

  disconnect(): void {
    this.ws?.disconnect()
    this.ws = null
  }

  subscribe(tokens: number[], mode: TickMode): void {
    this.ws?.subscribe(tokens, mode)
  }

  unsubscribe(tokens: number[]): void {
    this.ws?.unsubscribe(tokens)
  }

  onTick(callback: (ticks: Tick[]) => void): void {
    this.ws?.onTick(callback)
  }

  onError(callback: (error: BrokerError) => void): void {
    this.ws?.onError(callback)
  }

  onDisconnect(callback: () => void): void {
    this.ws?.onDisconnect(callback)
  }

  // ─── Internal ─────────────────────────────────────────────────

  private async getToken(): Promise<string> {
    if (this.enctoken) return this.enctoken

    // Try restoring from DB
    const stored = await getValidEnctoken()
    if (stored) {
      this.enctoken = stored
      return stored
    }

    throw new Error('Not authenticated with Zerodha')
  }

  /** Handle 403 errors by invalidating token */
  async handleAuthExpired(): Promise<void> {
    this.enctoken = null
    await invalidateEnctoken()
    log.warn('[Zerodha] Token expired, invalidated')
  }
}
