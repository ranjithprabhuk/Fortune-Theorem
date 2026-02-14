import { Elysia, t } from 'elysia'
import { liveEngine } from '../engine/live'

export const liveTradingRoutes = new Elysia({ prefix: '/api/live' })

  // Engine status
  .get('/status', () => ({
    success: true,
    data: {
      running: liveEngine.isRunning(),
      dailyPnl: liveEngine.getDailyPnl(),
      riskLimits: liveEngine.getRiskLimits(),
    },
  }))

  // Start engine
  .post('/start', () => {
    liveEngine.start()
    return { success: true, data: { running: true } }
  })

  // Stop engine
  .post('/stop', () => {
    liveEngine.stop()
    return { success: true, data: { running: false } }
  })

  // Kill switch
  .post('/kill', async () => {
    await liveEngine.killSwitch()
    return { success: true, data: { message: 'Kill switch activated' } }
  })

  // Place live order
  .post('/order', async ({ body }) => {
    const result = await liveEngine.placeOrder({
      exchange: body.exchange as any,
      tradingsymbol: body.tradingsymbol,
      side: body.side as any,
      quantity: body.quantity,
      orderType: body.orderType as any,
      product: body.product as any,
      price: body.price,
      triggerPrice: body.triggerPrice,
      stopLoss: body.stopLoss,
      target: body.target,
      validity: 'DAY',
      strategyId: body.strategyId,
    })
    return result.success
      ? { success: true, data: result }
      : { success: false, error: { code: 'ORDER_FAILED', message: result.error } }
  }, {
    body: t.Object({
      exchange: t.String(),
      tradingsymbol: t.String(),
      side: t.String(),
      quantity: t.Number(),
      orderType: t.String(),
      product: t.String(),
      price: t.Optional(t.Number()),
      triggerPrice: t.Optional(t.Number()),
      stopLoss: t.Optional(t.Number()),
      target: t.Optional(t.Number()),
      strategyId: t.Optional(t.Number()),
    }),
  })

  // Update risk limits
  .put('/risk-limits', ({ body }) => {
    liveEngine.setRiskLimits(body)
    return { success: true, data: liveEngine.getRiskLimits() }
  }, {
    body: t.Object({
      maxDailyLoss: t.Optional(t.Number()),
      maxPositionSize: t.Optional(t.Number()),
      maxOpenPositions: t.Optional(t.Number()),
      maxOrderValue: t.Optional(t.Number()),
    }),
  })

  // Sync order statuses from broker
  .post('/sync-orders', async () => {
    await liveEngine.syncOrders()
    return { success: true, data: { message: 'Orders synced' } }
  })
