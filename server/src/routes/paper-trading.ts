import { Elysia, t } from 'elysia'
import { paperEngine } from '../engine/paper'

export const paperTradingRoutes = new Elysia({ prefix: '/api/paper' })

  // Engine status
  .get('/status', () => ({
    success: true,
    data: {
      running: paperEngine.isRunning(),
      cash: paperEngine.getCash(),
    },
  }))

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
    }),
  })

  // Take portfolio snapshot
  .post('/snapshot', async () => {
    await paperEngine.takeSnapshot()
    return { success: true, data: { message: 'Snapshot taken' } }
  })
