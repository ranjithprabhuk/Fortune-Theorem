import { Elysia, t } from 'elysia'
import { paperEngine } from '../engine/paper'
import { db } from '../db/client'
import { positions, trades } from '../db/schema'
import { eq, sum } from 'drizzle-orm'

export const paperTradingRoutes = new Elysia({ prefix: '/api/paper' })

  // Engine status
  .get('/status', async () => {
    const paperPositions = await db.select().from(positions).where(eq(positions.mode, 'paper'))
    const positionsMap: Record<string, { symbol: string; side: string; qty: number; avgPrice: number; currentPrice: number; pnl: number }> = {}
    for (const p of paperPositions) {
      positionsMap[p.tradingsymbol] = {
        symbol: p.tradingsymbol,
        side: p.side,
        qty: p.quantity,
        avgPrice: Number(p.averageEntryPrice),
        currentPrice: Number(p.currentPrice ?? p.averageEntryPrice),
        pnl: Number(p.unrealizedPnl ?? 0),
      }
    }
    const [pnlRow] = await db.select({ total: sum(trades.pnl) }).from(trades).where(eq(trades.mode, 'paper'))
    const totalPnl = Number(pnlRow?.total ?? 0)

    return {
      success: true,
      data: {
        running: paperEngine.isRunning(),
        cash: paperEngine.getCash(),
        startingCapital: 1000000,
        positions: positionsMap,
        totalPnl,
      },
    }
  })

  // Start engine
  .post('/start', () => {
    paperEngine.start()
    return { success: true, data: { running: true } }
  })

  // Stop engine
  .post('/stop', () => {
    paperEngine.stop()
    return { success: true, data: { running: false } }
  })

  // Place paper order
  .post('/order', async ({ body }) => {
    try {
      const result = await paperEngine.placeOrder({
        exchange: body.exchange as any,
        tradingsymbol: body.tradingsymbol,
        side: body.side as any,
        quantity: body.quantity,
        orderType: body.orderType as any,
        product: body.product as any,
        price: body.price,
        validity: 'DAY',
        strategyId: body.strategyId,
        ltp: body.ltp,
        targetPrice: body.targetPrice,
        stoplossPrice: body.stoplossPrice,
      })
      return { success: true, data: result }
    } catch (e) {
      return { success: false, error: { code: 'ORDER_FAILED', message: e instanceof Error ? e.message : String(e) } }
    }
  }, {
    body: t.Object({
      exchange: t.String(),
      tradingsymbol: t.String(),
      side: t.String(),
      quantity: t.Number(),
      orderType: t.String(),
      product: t.String(),
      price: t.Optional(t.Number()),
      strategyId: t.Optional(t.Number()),
      ltp: t.Optional(t.Number()),
      targetPrice: t.Optional(t.Number()),
      stoplossPrice: t.Optional(t.Number()),
    }),
  })

  // Check and auto-exit positions that hit target/stoploss
  .post('/check-exits', async ({ body }) => {
    const prices = body.prices as Record<string, number>
    const exits: { tradingsymbol: string; reason: string; pnl: number }[] = []

    // Get paper positions with target or stoploss set
    const monitored = await db.select().from(positions).where(
      eq(positions.mode, 'paper'),
    )

    for (const pos of monitored) {
      const target = pos.targetPrice ? Number(pos.targetPrice) : null
      const stoploss = pos.stoplossPrice ? Number(pos.stoplossPrice) : null
      if (!target && !stoploss) continue

      const ltp = prices[pos.tradingsymbol]
      if (!ltp || ltp <= 0) continue

      let exitReason: string | null = null

      if (pos.side === 'BUY') {
        if (target && ltp >= target) exitReason = 'target'
        else if (stoploss && ltp <= stoploss) exitReason = 'stoploss'
      } else {
        // SELL position
        if (target && ltp <= target) exitReason = 'target'
        else if (stoploss && ltp >= stoploss) exitReason = 'stoploss'
      }

      if (exitReason) {
        try {
          const closeSide = pos.side === 'BUY' ? 'SELL' : 'BUY'
          await paperEngine.placeOrder({
            exchange: pos.exchange,
            tradingsymbol: pos.tradingsymbol,
            side: closeSide as any,
            quantity: pos.quantity,
            orderType: 'MARKET',
            product: pos.productType,
            validity: 'DAY',
            ltp,
            exitReason,
          })
          const entryPrice = Number(pos.averageEntryPrice)
          const pnl = pos.side === 'BUY'
            ? (ltp - entryPrice) * pos.quantity
            : (entryPrice - ltp) * pos.quantity
          exits.push({ tradingsymbol: pos.tradingsymbol, reason: exitReason, pnl })
        } catch (e) {
          // Skip failed exits
        }
      }
    }

    return { success: true, data: { exits, checked: monitored.length } }
  }, {
    body: t.Object({
      prices: t.Record(t.String(), t.Number()),
    }),
  })

  // Take portfolio snapshot
  .post('/snapshot', async () => {
    await paperEngine.takeSnapshot()
    return { success: true, data: { message: 'Snapshot taken' } }
  })
