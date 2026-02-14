import { log } from '../../utils/logger'
import type { Exchange } from '@shared/types'
import type {
  ITradingProvider, AuthResult, ConnectionStatus, OrderRequest,
  OrderModification, OrderResponse, BrokerOrder, OrderUpdate,
  BrokerTrade, BrokerPosition, Holding, AccountLimits, MarginResult,
  GTTOrderRequest, GTTOrderResponse, GTTOrder, OCOOrderRequest,
  OCOOrderResponse, UserDetails, ScripSearchResult,
} from '../../engine/broker/types'
import type { OrderStatus } from '@shared/types'
import { getFlattradeAuthURL, exchangeFlattradeToken, storeFlattradeToken, getValidJKey, invalidateJKey } from './auth'
import { flattradeRequest, flattradeArrayRequest } from './api-client'

/** Map our product types to Flattrade codes */
const PRODUCT_MAP: Record<string, string> = { CNC: 'C', MIS: 'I', NRML: 'M', BO: 'B', CO: 'H' }
const PRODUCT_REVERSE: Record<string, string> = { C: 'CNC', I: 'MIS', M: 'NRML', B: 'BO', H: 'CO' }

/** Map our order types to Flattrade codes */
const ORDER_TYPE_MAP: Record<string, string> = { MARKET: 'MKT', LIMIT: 'LMT', 'SL-LIMIT': 'SL-LMT', 'SL-MARKET': 'SL-MKT' }
const ORDER_TYPE_REVERSE: Record<string, string> = { MKT: 'MARKET', LMT: 'LIMIT', 'SL-LMT': 'SL-LIMIT', 'SL-MKT': 'SL-MARKET' }

/** Map Flattrade status strings to our OrderStatus */
const STATUS_MAP: Record<string, OrderStatus> = {
  OPEN: 'OPEN',
  COMPLETE: 'COMPLETE',
  CANCELLED: 'CANCELLED',
  REJECTED: 'REJECTED',
  TRIGGER_PENDING: 'TRIGGER_PENDING',
  PENDING: 'PENDING',
}

export class FlattradeAdapter implements ITradingProvider {
  private jKey: string | null = null
  private clientId: string = ''
  private apiKey: string
  private apiSecret: string
  private lastApiCallAt?: Date

  constructor() {
    this.apiKey = process.env.FLATTRADE_API_KEY ?? ''
    this.apiSecret = process.env.FLATTRADE_API_SECRET ?? ''
  }

  getAuthorizationURL(): string {
    return getFlattradeAuthURL(this.apiKey)
  }

  async exchangeToken(requestCode: string): Promise<AuthResult> {
    const result = await exchangeFlattradeToken(this.apiKey, this.apiSecret, requestCode)

    if (result.success && result.token) {
      this.jKey = result.token

      // Get user details to find clientId
      try {
        const userDetails = await this.getUserDetails()
        this.clientId = userDetails.userId
      } catch {
        this.clientId = process.env.FLATTRADE_CLIENT_ID ?? ''
      }

      await storeFlattradeToken(this.clientId, result.token)

      return {
        success: true,
        token: result.token,
        expiresAt: nextExpiry(),
      }
    }

    return { success: false, error: result.error }
  }

  isAuthenticated(): boolean {
    return this.jKey !== null
  }

  getConnectionStatus(): ConnectionStatus {
    if (!this.jKey) {
      return { authenticated: false, websocketConnected: false, status: 'disconnected' }
    }
    return {
      authenticated: true,
      websocketConnected: false, // Flattrade doesn't have WS in our architecture
      lastApiCallAt: this.lastApiCallAt,
      status: 'authenticated',
    }
  }

  /** Restore session from stored token */
  async restoreSession(): Promise<boolean> {
    const token = await getValidJKey()
    if (token) {
      this.jKey = token
      this.clientId = process.env.FLATTRADE_CLIENT_ID ?? ''
      log.info('[Flattrade] Session restored from stored token')
      return true
    }
    return false
  }

  // ─── Orders ───────────────────────────────────────────────────

  async placeOrder(order: OrderRequest): Promise<OrderResponse> {
    const jKey = await this.getToken()
    const payload: Record<string, string> = {
      uid: this.clientId,
      actid: this.clientId,
      exch: order.exchange,
      tsym: order.tradingsymbol,
      qty: order.quantity.toString(),
      prc: (order.price ?? 0).toString(),
      prctyp: ORDER_TYPE_MAP[order.orderType] ?? 'MKT',
      trantype: order.side === 'BUY' ? 'B' : 'S',
      prd: PRODUCT_MAP[order.product] ?? 'I',
      ret: order.validity,
      ordersource: 'API',
    }

    if (order.disclosedQty && order.product !== 'CO') {
      payload.dscqty = order.disclosedQty.toString()
    }
    if (order.triggerPrice) {
      payload.trgprc = order.triggerPrice.toString()
    }
    if (order.orderType === 'MARKET' || order.orderType === 'SL-MARKET') {
      payload.mkt_protection = '5'
    }
    // Bracket order fields
    if (order.product === 'BO' || order.product === 'CO') {
      if (order.stopLoss) payload.blprc = order.stopLoss.toString()
      if (order.target) payload.bpprc = order.target.toString()
      if (order.trailingStopLoss) payload.trailprc = order.trailingStopLoss.toString()
    }

    try {
      const res = await flattradeRequest<{ stat: 'Ok' | 'Not_Ok'; norenordno?: string; emsg?: string }>('PlaceOrder', payload, jKey)
      this.lastApiCallAt = new Date()
      return { success: true, orderId: res.norenordno }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Order placement failed' }
    }
  }

  async modifyOrder(orderId: string, changes: OrderModification): Promise<OrderResponse> {
    const jKey = await this.getToken()
    const payload: Record<string, string> = {
      uid: this.clientId,
      actid: this.clientId,
      norenordno: orderId,
    }

    if (changes.quantity) payload.qty = changes.quantity.toString()
    if (changes.price) payload.prc = changes.price.toString()
    if (changes.triggerPrice) payload.trgprc = changes.triggerPrice.toString()
    if (changes.orderType) payload.prctyp = ORDER_TYPE_MAP[changes.orderType] ?? 'LMT'
    if (changes.validity) payload.ret = changes.validity

    try {
      const res = await flattradeRequest<{ stat: 'Ok' | 'Not_Ok'; result?: string; emsg?: string }>('ModifyOrder', payload, jKey)
      this.lastApiCallAt = new Date()
      return { success: true, orderId: res.result ?? orderId }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Order modification failed' }
    }
  }

  async cancelOrder(orderId: string): Promise<OrderResponse> {
    const jKey = await this.getToken()
    try {
      const res = await flattradeRequest<{ stat: 'Ok' | 'Not_Ok'; result?: string; emsg?: string }>('CancelOrder', { uid: this.clientId, norenordno: orderId }, jKey)
      this.lastApiCallAt = new Date()
      return { success: true, orderId: res.result ?? orderId }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Order cancellation failed' }
    }
  }

  // ─── Order Queries ────────────────────────────────────────────

  async getOrderBook(): Promise<BrokerOrder[]> {
    const jKey = await this.getToken()
    const orders = await flattradeArrayRequest<Record<string, any>>('OrderBook', { uid: this.clientId }, jKey)
    this.lastApiCallAt = new Date()
    return orders.map(mapFlattradeOrder)
  }

  async getOrderHistory(orderId: string): Promise<OrderUpdate[]> {
    const jKey = await this.getToken()
    const history = await flattradeArrayRequest<Record<string, any>>('SingleOrdHist', { uid: this.clientId, norenordno: orderId }, jKey)
    this.lastApiCallAt = new Date()
    return history.map(h => ({
      orderId: h.norenordno ?? orderId,
      status: STATUS_MAP[h.status] ?? 'PENDING',
      timestamp: h.ordenttm ? new Date(parseInt(h.ordenttm) * 1000) : new Date(),
      filledQty: h.fillshares ? parseInt(h.fillshares) : undefined,
      fillPrice: h.avgprc ? parseFloat(h.avgprc) : undefined,
      rejectionReason: h.rejreason || undefined,
    }))
  }

  async getTradeBook(): Promise<BrokerTrade[]> {
    const jKey = await this.getToken()
    const trades = await flattradeArrayRequest<Record<string, any>>('TradeBook', { uid: this.clientId, actid: this.clientId }, jKey)
    this.lastApiCallAt = new Date()
    return trades.map(t => ({
      tradeId: t.flid ?? '',
      orderId: t.norenordno ?? '',
      exchange: (t.exch ?? 'NSE') as Exchange,
      tradingsymbol: t.tsym ?? '',
      side: t.trantype === 'B' ? 'BUY' as const : 'SELL' as const,
      quantity: parseInt(t.qty ?? '0'),
      price: parseFloat(t.prc ?? '0'),
      timestamp: t.fltm ? new Date(t.fltm) : new Date(),
    }))
  }

  // ─── Positions & Holdings ─────────────────────────────────────

  async getPositions(): Promise<BrokerPosition[]> {
    const jKey = await this.getToken()
    const positions = await flattradeArrayRequest<Record<string, any>>('PositionBook', { uid: this.clientId, actid: this.clientId }, jKey)
    this.lastApiCallAt = new Date()
    return positions.map(p => ({
      exchange: (p.exch ?? 'NSE') as Exchange,
      tradingsymbol: p.tsym ?? '',
      product: (PRODUCT_REVERSE[p.prd] ?? 'MIS') as any,
      side: (parseInt(p.netqty ?? '0') >= 0 ? 'BUY' : 'SELL') as any,
      quantity: Math.abs(parseInt(p.netqty ?? '0')),
      averagePrice: parseFloat(p.netavgprc ?? '0'),
      ltp: parseFloat(p.lp ?? '0'),
      pnl: parseFloat(p.urmtom ?? '0') + parseFloat(p.rpnl ?? '0'),
      dayBuyQty: parseInt(p.daybuyqty ?? '0'),
      dayBuyAvg: parseFloat(p.daybuyavgprc ?? '0'),
      daySellQty: parseInt(p.daysellqty ?? '0'),
      daySellAvg: parseFloat(p.daysellavgprc ?? '0'),
    }))
  }

  async getHoldings(): Promise<Holding[]> {
    const jKey = await this.getToken()
    const holdings = await flattradeArrayRequest<Record<string, any>>('Holdings', { uid: this.clientId, actid: this.clientId, prd: 'C' }, jKey)
    this.lastApiCallAt = new Date()
    return holdings.map(h => {
      const exchTsym = h.exch_tsym ?? ''
      const [exchange, tradingsymbol] = exchTsym.includes(':') ? exchTsym.split(':') : ['NSE', exchTsym]
      return {
        exchange: (exchange ?? 'NSE') as Exchange,
        tradingsymbol: tradingsymbol ?? '',
        quantity: parseInt(h.holdqty ?? '0'),
        averagePrice: parseFloat(h.upldprc ?? '0'),
        ltp: parseFloat(h.lp ?? '0'),
        pnl: 0, // Calculated from holdqty * (ltp - avgPrice)
        isin: h.isin ?? '',
      }
    }).map(h => ({
      ...h,
      pnl: h.quantity * (h.ltp - h.averagePrice),
    }))
  }

  // ─── Margins ──────────────────────────────────────────────────

  async getLimits(): Promise<AccountLimits> {
    const jKey = await this.getToken()
    const res = await flattradeRequest<Record<string, any>>('Limits', { uid: this.clientId, actid: this.clientId }, jKey)
    this.lastApiCallAt = new Date()
    return {
      availableCash: parseFloat(res.cash ?? '0'),
      usedMargin: parseFloat(res.marginused ?? '0'),
      collateral: parseFloat(res.brkcollamt ?? '0'),
      intradayMargin: parseFloat(res.cash ?? '0'),
      exposureLimit: parseFloat(res.cash ?? '0') + parseFloat(res.brkcollamt ?? '0'),
    }
  }

  async getOrderMargin(order: OrderRequest): Promise<MarginResult> {
    const jKey = await this.getToken()
    const payload = {
      uid: this.clientId,
      actid: this.clientId,
      exch: order.exchange,
      tsym: order.tradingsymbol,
      qty: order.quantity.toString(),
      prc: (order.price ?? 0).toString(),
      prctyp: ORDER_TYPE_MAP[order.orderType] ?? 'MKT',
      trantype: order.side === 'BUY' ? 'B' : 'S',
      prd: PRODUCT_MAP[order.product] ?? 'I',
    }

    try {
      const res = await flattradeRequest<Record<string, any>>('GetOrderMargin', payload, jKey)
      this.lastApiCallAt = new Date()
      const required = parseFloat(res.marginused ?? res.ordermargin ?? '0')
      const available = parseFloat(res.cash ?? '0')
      return { required, available, sufficient: available >= required }
    } catch {
      // Fall back to limits if margin calc fails
      const limits = await this.getLimits()
      return { required: 0, available: limits.availableCash, sufficient: true }
    }
  }

  async getBasketMargin(orders: OrderRequest[]): Promise<MarginResult> {
    const jKey = await this.getToken()
    const basketList = orders.map(o => ({
      exch: o.exchange,
      tsym: o.tradingsymbol,
      qty: o.quantity.toString(),
      prc: (o.price ?? 0).toString(),
      prctyp: ORDER_TYPE_MAP[o.orderType] ?? 'MKT',
      trantype: o.side === 'BUY' ? 'B' : 'S',
      prd: PRODUCT_MAP[o.product] ?? 'I',
    }))

    try {
      const res = await flattradeRequest<Record<string, any>>('GetBasketMargin', {
        uid: this.clientId,
        actid: this.clientId,
        basketlists: basketList,
      }, jKey)
      this.lastApiCallAt = new Date()
      const required = parseFloat(res.marginused ?? '0')
      const available = parseFloat(res.cash ?? '0')
      return { required, available, sufficient: available >= required }
    } catch {
      const limits = await this.getLimits()
      return { required: 0, available: limits.availableCash, sufficient: true }
    }
  }

  // ─── Cover & Bracket Orders ───────────────────────────────────

  async exitCoverOrder(orderId: string): Promise<OrderResponse> {
    const jKey = await this.getToken()
    try {
      await flattradeRequest('ExitSNOOrder', { uid: this.clientId, norenordno: orderId, prd: 'H' }, jKey)
      this.lastApiCallAt = new Date()
      return { success: true, orderId }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Exit CO failed' }
    }
  }

  async exitBracketOrder(orderId: string): Promise<OrderResponse> {
    const jKey = await this.getToken()
    try {
      await flattradeRequest('ExitSNOOrder', { uid: this.clientId, norenordno: orderId, prd: 'B' }, jKey)
      this.lastApiCallAt = new Date()
      return { success: true, orderId }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'Exit BO failed' }
    }
  }

  // ─── GTT Orders ───────────────────────────────────────────────

  async placeGTTOrder(order: GTTOrderRequest): Promise<GTTOrderResponse> {
    const jKey = await this.getToken()
    try {
      const res = await flattradeRequest<Record<string, any>>('PlaceGTTOrder', {
        uid: this.clientId,
        tsym: order.tradingsymbol,
        exch: order.exchange,
        ai_t: order.triggerCondition === 'above' ? 'LTP_A_O' : 'LTP_B_O',
        validity: 'GTT',
        d: order.triggerPrice.toString(),
        trantype: order.order.side === 'BUY' ? 'B' : 'S',
        qty: order.order.quantity.toString(),
        prc: (order.order.price ?? 0).toString(),
        prctyp: order.order.orderType === 'LIMIT' ? 'LMT' : 'MKT',
        prd: PRODUCT_MAP[order.order.product] ?? 'C',
      }, jKey)
      this.lastApiCallAt = new Date()
      return { success: true, alertId: res.al_id ?? res.alert_id }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'GTT placement failed' }
    }
  }

  async modifyGTTOrder(alertId: string, order: GTTOrderRequest): Promise<GTTOrderResponse> {
    const jKey = await this.getToken()
    try {
      const res = await flattradeRequest<Record<string, any>>('ModifyGTTOrder', {
        uid: this.clientId,
        al_id: alertId,
        tsym: order.tradingsymbol,
        exch: order.exchange,
        ai_t: order.triggerCondition === 'above' ? 'LTP_A_O' : 'LTP_B_O',
        d: order.triggerPrice.toString(),
        trantype: order.order.side === 'BUY' ? 'B' : 'S',
        qty: order.order.quantity.toString(),
        prc: (order.order.price ?? 0).toString(),
        prctyp: order.order.orderType === 'LIMIT' ? 'LMT' : 'MKT',
        prd: PRODUCT_MAP[order.order.product] ?? 'C',
      }, jKey)
      this.lastApiCallAt = new Date()
      return { success: true, alertId: res.al_id ?? alertId }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'GTT modify failed' }
    }
  }

  async cancelGTTOrder(alertId: string): Promise<void> {
    const jKey = await this.getToken()
    await flattradeRequest('CancelGTTOrder', { uid: this.clientId, al_id: alertId }, jKey)
    this.lastApiCallAt = new Date()
  }

  async placeOCOOrder(order: OCOOrderRequest): Promise<OCOOrderResponse> {
    const jKey = await this.getToken()
    try {
      const res = await flattradeRequest<Record<string, any>>('PlaceOCOOrder', {
        uid: this.clientId,
        tsym: order.tradingsymbol,
        exch: order.exchange,
        ai_t: 'LTP_A_O',
        validity: 'GTT',
        d: order.leg1.triggerPrice.toString(),
        oivariable: JSON.stringify([
          { d: order.leg1.triggerPrice.toString(), trantype: order.leg1.side === 'BUY' ? 'B' : 'S', qty: order.leg1.quantity.toString(), prc: (order.leg1.price ?? 0).toString(), prctyp: order.leg1.orderType === 'LIMIT' ? 'LMT' : 'MKT' },
          { d: order.leg2.triggerPrice.toString(), trantype: order.leg2.side === 'BUY' ? 'B' : 'S', qty: order.leg2.quantity.toString(), prc: (order.leg2.price ?? 0).toString(), prctyp: order.leg2.orderType === 'LIMIT' ? 'LMT' : 'MKT' },
        ]),
        prd: PRODUCT_MAP[order.leg1.product] ?? 'C',
      }, jKey)
      this.lastApiCallAt = new Date()
      return { success: true, alertId: res.al_id ?? res.alert_id }
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : 'OCO placement failed' }
    }
  }

  async modifyOCOOrder(alertId: string, order: OCOOrderRequest): Promise<OCOOrderResponse> {
    // OCO modification follows same pattern as GTT modification
    return this.placeOCOOrder(order) // Flattrade may require cancel + re-place
  }

  async cancelOCOOrder(alertId: string): Promise<void> {
    await this.cancelGTTOrder(alertId)
  }

  async getPendingGTTOrders(): Promise<GTTOrder[]> {
    const jKey = await this.getToken()
    const orders = await flattradeArrayRequest<Record<string, any>>('GetPendingGTTOrder', { uid: this.clientId }, jKey)
    this.lastApiCallAt = new Date()
    return orders.map(o => ({
      alertId: o.al_id ?? '',
      exchange: (o.exch ?? 'NSE') as Exchange,
      tradingsymbol: o.tsym ?? '',
      triggerPrice: parseFloat(o.d ?? '0'),
      triggerCondition: (o.ai_t?.includes('_A_') ? 'above' : 'below') as 'above' | 'below',
      order: {
        side: o.trantype === 'B' ? 'BUY' as const : 'SELL' as const,
        quantity: parseInt(o.qty ?? '0'),
        orderType: o.prctyp === 'LMT' ? 'LIMIT' as const : 'MARKET' as const,
        price: parseFloat(o.prc ?? '0') || undefined,
        product: (PRODUCT_REVERSE[o.prd] ?? 'CNC') as 'CNC' | 'MIS',
      },
      status: 'active' as const,
      createdAt: new Date(),
    }))
  }

  // ─── User & Funds ─────────────────────────────────────────────

  async getUserDetails(): Promise<UserDetails> {
    const jKey = await this.getToken()
    const res = await flattradeRequest<Record<string, any>>('UserDetails', { uid: this.clientId }, jKey)
    this.lastApiCallAt = new Date()
    return {
      userId: res.uid ?? res.actid ?? this.clientId,
      name: res.uname ?? '',
      email: res.email ?? '',
      exchanges: (res.exarr ?? []) as Exchange[],
      broker: 'flattrade',
    }
  }

  async getMaxPayoutAmount(): Promise<number> {
    const jKey = await this.getToken()
    const res = await flattradeRequest<Record<string, any>>('GetMaxPayoutAmount', { uid: this.clientId, actid: this.clientId }, jKey)
    this.lastApiCallAt = new Date()
    return parseFloat(res.payout ?? '0')
  }

  async searchScrip(query: string, exchange: Exchange): Promise<ScripSearchResult[]> {
    const jKey = await this.getToken()
    const res = await flattradeRequest<Record<string, any>>('SearchScrip', { uid: this.clientId, stext: query, exch: exchange }, jKey)
    this.lastApiCallAt = new Date()
    const values = res.values ?? []
    return values.map((v: any) => ({
      exchange: (v.exch ?? exchange) as Exchange,
      tradingsymbol: v.tsym ?? '',
      token: parseInt(v.token ?? '0'),
      lotSize: parseInt(v.ls ?? '1'),
      tickSize: parseFloat(v.ti ?? '0.05'),
    }))
  }

  // ─── Internal ─────────────────────────────────────────────────

  private async getToken(): Promise<string> {
    if (this.jKey) return this.jKey

    const stored = await getValidJKey()
    if (stored) {
      this.jKey = stored
      return stored
    }

    throw new Error('Not authenticated with Flattrade')
  }
}

// ─── Helpers ─────────────────────────────────────────────────────

function mapFlattradeOrder(o: Record<string, any>): BrokerOrder {
  return {
    orderId: o.norenordno ?? '',
    exchange: (o.exch ?? 'NSE') as Exchange,
    tradingsymbol: o.tsym ?? '',
    side: o.trantype === 'B' ? 'BUY' : 'SELL',
    quantity: parseInt(o.qty ?? '0'),
    filledQty: parseInt(o.fillshares ?? '0'),
    price: parseFloat(o.prc ?? '0'),
    triggerPrice: parseFloat(o.trgprc ?? '0'),
    orderType: (ORDER_TYPE_REVERSE[o.prctyp] ?? 'MARKET') as any,
    product: (PRODUCT_REVERSE[o.prd] ?? 'MIS') as any,
    status: (STATUS_MAP[o.status] ?? 'PENDING') as OrderStatus,
    placedAt: o.ordenttm ? new Date(parseInt(o.ordenttm) * 1000) : new Date(),
    updatedAt: o.ordenttm ? new Date(parseInt(o.ordenttm) * 1000) : new Date(),
    averagePrice: parseFloat(o.avgprc ?? '0') || undefined,
    rejectionReason: o.rejreason || undefined,
  }
}

function nextExpiry(): Date {
  // Flattrade tokens expire between 5-6 AM IST next day
  const d = new Date()
  d.setDate(d.getDate() + 1)
  d.setHours(5, 0, 0, 0)
  return d
}
