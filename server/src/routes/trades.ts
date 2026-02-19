import { Elysia, t } from 'elysia'
import { db } from '../db/client'
import { trades, orders, positions, portfolioSnapshots, strategies } from '../db/schema'
import { eq, desc, and, gte, lte, sql } from 'drizzle-orm'

export const tradeRoutes = new Elysia({ prefix: '/api/trades' })

  // List trades with filters
  .get('/', async ({ query }) => {
    const conditions = []
    if (query.mode) conditions.push(eq(trades.mode, query.mode as any))
    if (query.strategyId) conditions.push(eq(trades.strategyId, Number(query.strategyId)))
    if (query.status) conditions.push(eq(trades.status, query.status))
    if (query.from) conditions.push(gte(trades.entryTime, new Date(query.from)))
    if (query.to) conditions.push(lte(trades.entryTime, new Date(query.to)))

    const limit = Math.min(Number(query.limit ?? 100), 500)
    const offset = Number(query.offset ?? 0)

    const rows = await db
      .select()
      .from(trades)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(trades.entryTime))
      .limit(limit)
      .offset(offset)

    const [countResult] = await db
      .select({ count: sql<number>`count(*)` })
      .from(trades)
      .where(conditions.length > 0 ? and(...conditions) : undefined)

    return { success: true, data: rows, total: Number(countResult.count) }
  }, {
    query: t.Object({
      mode: t.Optional(t.String()),
      strategyId: t.Optional(t.String()),
      status: t.Optional(t.String()),
      from: t.Optional(t.String()),
      to: t.Optional(t.String()),
      limit: t.Optional(t.String()),
      offset: t.Optional(t.String()),
    }),
  })

  // Get single trade
  .get('/:id', async ({ params }) => {
    const [row] = await db.select().from(trades).where(eq(trades.id, Number(params.id)))
    if (!row) return { success: false, error: { code: 'NOT_FOUND', message: 'Trade not found' } }
    return { success: true, data: row }
  })

  // Update trade (add notes, tags)
  .put('/:id', async ({ params, body }) => {
    const id = Number(params.id)
    const updates: Record<string, unknown> = { updatedAt: new Date() }
    if (body.notes !== undefined) updates.notes = body.notes
    if (body.exitReason !== undefined) updates.exitReason = body.exitReason

    const [row] = await db.update(trades).set(updates).where(eq(trades.id, id)).returning()
    if (!row) return { success: false, error: { code: 'NOT_FOUND', message: 'Trade not found' } }
    return { success: true, data: row }
  }, {
    body: t.Object({
      notes: t.Optional(t.Nullable(t.String())),
      exitReason: t.Optional(t.Nullable(t.String())),
    }),
  })

  // Trade summary / P&L analytics
  .get('/summary', async ({ query }) => {
    const conditions = []
    if (query.mode) conditions.push(eq(trades.mode, query.mode as any))
    if (query.strategyId) conditions.push(eq(trades.strategyId, Number(query.strategyId)))
    if (query.from) conditions.push(gte(trades.entryTime, new Date(query.from)))
    if (query.to) conditions.push(lte(trades.entryTime, new Date(query.to)))

    const where = conditions.length > 0 ? and(...conditions) : undefined

    const [stats] = await db.select({
      totalTrades: sql<number>`count(*)`,
      winningTrades: sql<number>`count(*) filter (where ${trades.pnl}::numeric > 0)`,
      losingTrades: sql<number>`count(*) filter (where ${trades.pnl}::numeric < 0)`,
      totalPnl: sql<number>`coalesce(sum(${trades.pnl}::numeric), 0)`,
      totalFees: sql<number>`coalesce(sum(${trades.fees}::numeric), 0)`,
      avgWin: sql<number>`coalesce(avg(${trades.pnl}::numeric) filter (where ${trades.pnl}::numeric > 0), 0)`,
      avgLoss: sql<number>`coalesce(avg(${trades.pnl}::numeric) filter (where ${trades.pnl}::numeric < 0), 0)`,
      maxWin: sql<number>`coalesce(max(${trades.pnl}::numeric), 0)`,
      maxLoss: sql<number>`coalesce(min(${trades.pnl}::numeric), 0)`,
    }).from(trades).where(where)

    const totalTrades = Number(stats.totalTrades)
    const winningTrades = Number(stats.winningTrades)
    const winRate = totalTrades > 0 ? (winningTrades / totalTrades) * 100 : 0
    const avgWin = Number(stats.avgWin)
    const avgLoss = Math.abs(Number(stats.avgLoss))
    const profitFactor = avgLoss > 0 ? (avgWin * winningTrades) / (avgLoss * Number(stats.losingTrades)) : 0

    return {
      success: true,
      data: {
        totalTrades,
        winningTrades,
        losingTrades: Number(stats.losingTrades),
        winRate: Math.round(winRate * 100) / 100,
        totalPnl: Number(stats.totalPnl),
        totalFees: Number(stats.totalFees),
        netPnl: Number(stats.totalPnl) - Number(stats.totalFees),
        avgWin,
        avgLoss: Number(stats.avgLoss),
        maxWin: Number(stats.maxWin),
        maxLoss: Number(stats.maxLoss),
        profitFactor: Math.round(profitFactor * 100) / 100,
      },
    }
  }, {
    query: t.Object({
      mode: t.Optional(t.String()),
      strategyId: t.Optional(t.String()),
      from: t.Optional(t.String()),
      to: t.Optional(t.String()),
    }),
  })

  // Daily P&L aggregation
  .get('/daily-pnl', async ({ query }) => {
    const conditions = [eq(trades.status, 'closed')]
    if (query.mode) conditions.push(eq(trades.mode, query.mode as any))
    if (query.strategyId) conditions.push(eq(trades.strategyId, Number(query.strategyId)))
    if (query.from) conditions.push(gte(trades.exitTime, new Date(query.from)))
    if (query.to) conditions.push(lte(trades.exitTime, new Date(query.to)))

    const rows = await db.select({
      date: sql<string>`date(${trades.exitTime})`,
      pnl: sql<number>`coalesce(sum(${trades.pnl}::numeric), 0)`,
      fees: sql<number>`coalesce(sum(${trades.fees}::numeric), 0)`,
      trades: sql<number>`count(*)`,
    })
    .from(trades)
    .where(and(...conditions))
    .groupBy(sql`date(${trades.exitTime})`)
    .orderBy(sql`date(${trades.exitTime})`)

    return {
      success: true,
      data: rows.map(r => ({
        date: r.date,
        pnl: Number(r.pnl),
        fees: Number(r.fees),
        netPnl: Number(r.pnl) - Number(r.fees),
        trades: Number(r.trades),
      })),
    }
  }, {
    query: t.Object({
      mode: t.Optional(t.String()),
      strategyId: t.Optional(t.String()),
      from: t.Optional(t.String()),
      to: t.Optional(t.String()),
    }),
  })

  // P&L by strategy
  .get('/by-strategy', async ({ query }) => {
    const conditions = [eq(trades.status, 'closed')]
    if (query.mode) conditions.push(eq(trades.mode, query.mode as any))
    if (query.from) conditions.push(gte(trades.exitTime, new Date(query.from)))
    if (query.to) conditions.push(lte(trades.exitTime, new Date(query.to)))

    const rows = await db.select({
      strategyId: trades.strategyId,
      strategyName: strategies.name,
      pnl: sql<number>`coalesce(sum(${trades.pnl}::numeric), 0)`,
      fees: sql<number>`coalesce(sum(${trades.fees}::numeric), 0)`,
      trades: sql<number>`count(*)`,
      wins: sql<number>`count(*) filter (where ${trades.pnl}::numeric > 0)`,
    })
    .from(trades)
    .leftJoin(strategies, eq(trades.strategyId, strategies.id))
    .where(and(...conditions))
    .groupBy(trades.strategyId, strategies.name)

    return {
      success: true,
      data: rows.map(r => ({
        strategyId: r.strategyId,
        name: r.strategyName ?? `Strategy #${r.strategyId}`,
        pnl: Number(r.pnl),
        fees: Number(r.fees),
        netPnl: Number(r.pnl) - Number(r.fees),
        trades: Number(r.trades),
        winRate: Number(r.trades) > 0 ? Math.round((Number(r.wins) / Number(r.trades)) * 10000) / 100 : 0,
      })),
    }
  }, {
    query: t.Object({
      mode: t.Optional(t.String()),
      from: t.Optional(t.String()),
      to: t.Optional(t.String()),
    }),
  })

  // P&L by exchange/segment
  .get('/by-segment', async ({ query }) => {
    const conditions = [eq(trades.status, 'closed')]
    if (query.mode) conditions.push(eq(trades.mode, query.mode as any))
    if (query.from) conditions.push(gte(trades.exitTime, new Date(query.from)))
    if (query.to) conditions.push(lte(trades.exitTime, new Date(query.to)))

    const rows = await db.select({
      exchange: trades.exchange,
      pnl: sql<number>`coalesce(sum(${trades.pnl}::numeric), 0)`,
      fees: sql<number>`coalesce(sum(${trades.fees}::numeric), 0)`,
      trades: sql<number>`count(*)`,
    })
    .from(trades)
    .where(and(...conditions))
    .groupBy(trades.exchange)

    return {
      success: true,
      data: rows.map(r => ({
        segment: r.exchange === 'NFO' ? 'F&O' : r.exchange === 'NSE' ? 'Equity' : r.exchange === 'BSE' ? 'BSE Equity' : r.exchange,
        exchange: r.exchange,
        pnl: Number(r.pnl),
        fees: Number(r.fees),
        trades: Number(r.trades),
      })),
    }
  }, {
    query: t.Object({
      mode: t.Optional(t.String()),
      from: t.Optional(t.String()),
      to: t.Optional(t.String()),
    }),
  })

  // Charges breakdown
  .get('/charges-breakdown', async ({ query }) => {
    const conditions = [eq(trades.status, 'closed')]
    if (query.mode) conditions.push(eq(trades.mode, query.mode as any))
    if (query.from) conditions.push(gte(trades.exitTime, new Date(query.from)))
    if (query.to) conditions.push(lte(trades.exitTime, new Date(query.to)))

    const [agg] = await db.select({
      totalFees: sql<number>`coalesce(sum(${trades.fees}::numeric), 0)`,
      totalTurnover: sql<number>`coalesce(sum(abs(${trades.entryPrice}::numeric * ${trades.quantity})), 0)`,
      trades: sql<number>`count(*)`,
    })
    .from(trades)
    .where(and(...conditions))

    const totalFees = Number(agg.totalFees)
    const totalTurnover = Number(agg.totalTurnover)

    // Approximate breakdown based on Indian market standard rates
    return {
      success: true,
      data: {
        brokerage: Math.round(totalFees * 0.30 * 100) / 100,
        stt: Math.round(totalTurnover * 0.000625 * 100) / 100,
        exchangeTxn: Math.round(totalTurnover * 0.0000345 * 100) / 100,
        sebi: Math.round(totalTurnover * 0.000001 * 100) / 100,
        stampDuty: Math.round(totalTurnover * 0.00003 * 100) / 100,
        gst: Math.round(totalFees * 0.30 * 0.18 * 100) / 100,
        total: totalFees,
      },
    }
  }, {
    query: t.Object({
      mode: t.Optional(t.String()),
      from: t.Optional(t.String()),
      to: t.Optional(t.String()),
    }),
  })


export const orderRoutes = new Elysia({ prefix: '/api/orders' })

  // List orders
  .get('/', async ({ query }) => {
    const conditions = []
    if (query.mode) conditions.push(eq(orders.mode, query.mode as any))
    if (query.strategyId) conditions.push(eq(orders.strategyId, Number(query.strategyId)))
    if (query.status) conditions.push(eq(orders.status, query.status as any))

    const limit = Math.min(Number(query.limit ?? 100), 500)
    const offset = Number(query.offset ?? 0)

    const rows = await db
      .select()
      .from(orders)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(orders.placedAt))
      .limit(limit)
      .offset(offset)

    return { success: true, data: rows }
  }, {
    query: t.Object({
      mode: t.Optional(t.String()),
      strategyId: t.Optional(t.String()),
      status: t.Optional(t.String()),
      limit: t.Optional(t.String()),
      offset: t.Optional(t.String()),
    }),
  })

  // Get single order
  .get('/:id', async ({ params }) => {
    const [row] = await db.select().from(orders).where(eq(orders.id, Number(params.id)))
    if (!row) return { success: false, error: { code: 'NOT_FOUND', message: 'Order not found' } }
    return { success: true, data: row }
  })

  // Cancel order
  .post('/:id/cancel', async ({ params }) => {
    const id = Number(params.id)
    const [existing] = await db.select().from(orders).where(eq(orders.id, id))
    if (!existing) return { success: false, error: { code: 'NOT_FOUND', message: 'Order not found' } }
    if (existing.status !== 'PENDING' && existing.status !== 'OPEN' && existing.status !== 'TRIGGER_PENDING') {
      return { success: false, error: { code: 'INVALID_STATE', message: `Cannot cancel order in ${existing.status} status` } }
    }

    const [row] = await db.update(orders).set({
      status: 'CANCELLED',
      cancelledAt: new Date(),
      updatedAt: new Date(),
    }).where(eq(orders.id, id)).returning()

    return { success: true, data: row }
  })


export const positionRoutes = new Elysia({ prefix: '/api/positions' })

  // List positions
  .get('/', async ({ query }) => {
    const conditions = []
    if (query.mode) conditions.push(eq(positions.mode, query.mode as any))
    if (query.strategyId) conditions.push(eq(positions.strategyId, Number(query.strategyId)))

    const rows = await db
      .select()
      .from(positions)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(positions.openedAt))

    return { success: true, data: rows }
  }, {
    query: t.Object({
      mode: t.Optional(t.String()),
      strategyId: t.Optional(t.String()),
    }),
  })

  // Close position (mark for closing)
  .post('/:id/close', async ({ params }) => {
    const id = Number(params.id)
    const [existing] = await db.select().from(positions).where(eq(positions.id, id))
    if (!existing) return { success: false, error: { code: 'NOT_FOUND', message: 'Position not found' } }

    // In real flow, this would place a closing order with the broker
    await db.delete(positions).where(eq(positions.id, id))
    return { success: true, data: { id, message: 'Position closed' } }
  })


export const portfolioRoutes = new Elysia({ prefix: '/api/portfolio' })

  // Portfolio overview (aggregate)
  .get('/overview', async ({ query }) => {
    const mode = (query.mode ?? 'paper') as any

    // Get all open positions for this mode
    const posRows = await db.select().from(positions).where(eq(positions.mode, mode))

    const totalPositionsValue = posRows.reduce((sum, p) => sum + Number(p.currentPrice ?? p.averageEntryPrice) * p.quantity, 0)
    const unrealizedPnl = posRows.reduce((sum, p) => sum + Number(p.unrealizedPnl ?? 0), 0)

    // Get realized P&L from closed trades
    const [realized] = await db.select({
      totalPnl: sql<number>`coalesce(sum(${trades.pnl}::numeric), 0)`,
      totalFees: sql<number>`coalesce(sum(${trades.fees}::numeric), 0)`,
    }).from(trades).where(and(eq(trades.mode, mode), eq(trades.status, 'closed')))

    return {
      success: true,
      data: {
        mode,
        openPositions: posRows.length,
        positionsValue: totalPositionsValue,
        unrealizedPnl,
        realizedPnl: Number(realized.totalPnl),
        totalFees: Number(realized.totalFees),
        netPnl: Number(realized.totalPnl) + unrealizedPnl - Number(realized.totalFees),
      },
    }
  }, {
    query: t.Object({
      mode: t.Optional(t.String()),
    }),
  })

  // P&L timeseries for chart (trade-based cumulative P&L)
  .get('/pnl-timeseries', async ({ query }) => {
    const mode = (query.mode ?? 'paper') as any
    const period = query.period ?? 'today'

    let fromDate: Date
    const now = new Date()
    switch (period) {
      case '1w': fromDate = new Date(now.getTime() - 7 * 86400000); break
      case '1m': fromDate = new Date(now.getTime() - 30 * 86400000); break
      case '3m': fromDate = new Date(now.getTime() - 90 * 86400000); break
      case 'all': fromDate = new Date('2020-01-01'); break
      default: {
        // 'today' — start of day in IST (UTC+5:30)
        const ist = new Date(now.getTime() + 5.5 * 3600000)
        ist.setUTCHours(0, 0, 0, 0)
        fromDate = new Date(ist.getTime() - 5.5 * 3600000)
      }
    }

    // First try portfolio snapshots
    const snapshots = await db.select()
      .from(portfolioSnapshots)
      .where(and(
        eq(portfolioSnapshots.mode, mode),
        gte(portfolioSnapshots.timestamp, fromDate),
      ))
      .orderBy(portfolioSnapshots.timestamp)
      .limit(1000)

    if (snapshots.length > 0) {
      return {
        success: true,
        data: snapshots.map(s => ({
          timestamp: s.timestamp.toISOString(),
          pnl: Number(s.dayPnl ?? 0),
          equity: Number(s.totalValue),
        })),
      }
    }

    // Fallback: compute cumulative P&L from closed trades
    const closedTrades = await db.select({
      exitTime: trades.exitTime,
      pnl: trades.pnl,
    })
      .from(trades)
      .where(and(
        eq(trades.mode, mode),
        eq(trades.status, 'closed'),
        gte(trades.exitTime, fromDate),
      ))
      .orderBy(trades.exitTime)

    let cumPnl = 0
    const points = closedTrades
      .filter(t => t.exitTime && t.pnl)
      .map(t => {
        cumPnl += Number(t.pnl)
        return {
          timestamp: t.exitTime!.toISOString(),
          pnl: Math.round(cumPnl * 100) / 100,
          equity: 0,
        }
      })

    return { success: true, data: points }
  }, {
    query: t.Object({
      mode: t.Optional(t.String()),
      period: t.Optional(t.String()),
    }),
  })

  // Portfolio equity curve (snapshots)
  .get('/equity-curve', async ({ query }) => {
    const conditions = []
    if (query.mode) conditions.push(eq(portfolioSnapshots.mode, query.mode as any))
    if (query.from) conditions.push(gte(portfolioSnapshots.timestamp, new Date(query.from)))
    if (query.to) conditions.push(lte(portfolioSnapshots.timestamp, new Date(query.to)))

    const rows = await db
      .select()
      .from(portfolioSnapshots)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(portfolioSnapshots.timestamp)
      .limit(1000)

    return { success: true, data: rows }
  }, {
    query: t.Object({
      mode: t.Optional(t.String()),
      from: t.Optional(t.String()),
      to: t.Optional(t.String()),
    }),
  })
