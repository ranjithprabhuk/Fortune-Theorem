import { Elysia, t } from 'elysia'
import { db } from '../db/client'
import { watchlists, watchlistItems } from '../db/schema'
import { eq, desc, asc } from 'drizzle-orm'

export const watchlistRoutes = new Elysia({ prefix: '/api/watchlists' })

  // List all watchlists
  .get('/', async () => {
    const rows = await db.select().from(watchlists).orderBy(asc(watchlists.sortOrder))
    return { success: true, data: rows }
  })

  // Create watchlist
  .post('/', async ({ body }) => {
    const [row] = await db.insert(watchlists).values({
      name: body.name,
      sortOrder: body.sortOrder ?? 0,
    }).returning()
    return { success: true, data: row }
  }, {
    body: t.Object({
      name: t.String(),
      sortOrder: t.Optional(t.Number()),
    }),
  })

  // Update watchlist
  .put('/:id', async ({ params, body }) => {
    const id = Number(params.id)
    const updates: Record<string, unknown> = { updatedAt: new Date() }
    if (body.name !== undefined) updates.name = body.name
    if (body.sortOrder !== undefined) updates.sortOrder = body.sortOrder

    const [row] = await db.update(watchlists).set(updates).where(eq(watchlists.id, id)).returning()
    if (!row) return { success: false, error: { code: 'NOT_FOUND', message: 'Watchlist not found' } }
    return { success: true, data: row }
  }, {
    body: t.Object({
      name: t.Optional(t.String()),
      sortOrder: t.Optional(t.Number()),
    }),
  })

  // Delete watchlist
  .delete('/:id', async ({ params }) => {
    const id = Number(params.id)
    const [existing] = await db.select().from(watchlists).where(eq(watchlists.id, id))
    if (!existing) return { success: false, error: { code: 'NOT_FOUND', message: 'Watchlist not found' } }
    await db.delete(watchlists).where(eq(watchlists.id, id))
    return { success: true, data: { id } }
  })

  // Get watchlist items
  .get('/:id/items', async ({ params }) => {
    const rows = await db
      .select()
      .from(watchlistItems)
      .where(eq(watchlistItems.watchlistId, Number(params.id)))
      .orderBy(asc(watchlistItems.sortOrder))
    return { success: true, data: rows }
  })

  // Add item to watchlist
  .post('/:id/items', async ({ params, body }) => {
    const watchlistId = Number(params.id)
    const [row] = await db.insert(watchlistItems).values({
      watchlistId,
      instrumentToken: body.instrumentToken,
      exchange: body.exchange as any,
      tradingsymbol: body.tradingsymbol,
      sortOrder: body.sortOrder ?? 0,
    }).returning()
    return { success: true, data: row }
  }, {
    body: t.Object({
      instrumentToken: t.Number(),
      exchange: t.String(),
      tradingsymbol: t.String(),
      sortOrder: t.Optional(t.Number()),
    }),
  })

  // Remove item from watchlist
  .delete('/:watchlistId/items/:itemId', async ({ params }) => {
    const itemId = Number(params.itemId)
    const [existing] = await db.select().from(watchlistItems).where(eq(watchlistItems.id, itemId))
    if (!existing) return { success: false, error: { code: 'NOT_FOUND', message: 'Item not found' } }
    await db.delete(watchlistItems).where(eq(watchlistItems.id, itemId))
    return { success: true, data: { id: itemId } }
  })
