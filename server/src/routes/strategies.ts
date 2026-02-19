import { Elysia, t } from 'elysia'
import { db } from '../db/client'
import { strategies, strategyVersions, instruments } from '../db/schema'
import { eq, desc, ilike, and } from 'drizzle-orm'
import { strategyOrchestrator } from '../engine/strategy/orchestrator'

export const strategyRoutes = new Elysia({ prefix: '/api/strategies' })

  // List strategies with optional filters
  .get('/', async ({ query }) => {
    const conditions = []
    if (query.status) conditions.push(eq(strategies.status, query.status as any))
    if (query.type) conditions.push(eq(strategies.type, query.type as any))
    if (query.folder) conditions.push(eq(strategies.folder, query.folder))
    if (query.search) conditions.push(ilike(strategies.name, `%${query.search}%`))

    const rows = await db
      .select()
      .from(strategies)
      .where(conditions.length > 0 ? and(...conditions) : undefined)
      .orderBy(desc(strategies.updatedAt))

    return { success: true, data: rows }
  }, {
    query: t.Object({
      status: t.Optional(t.String()),
      type: t.Optional(t.String()),
      folder: t.Optional(t.String()),
      search: t.Optional(t.String()),
    }),
  })

  // Get single strategy
  .get('/:id', async ({ params }) => {
    const [row] = await db.select().from(strategies).where(eq(strategies.id, Number(params.id)))
    if (!row) return { success: false, error: { code: 'NOT_FOUND', message: 'Strategy not found' } }
    return { success: true, data: row }
  })

  // Create strategy
  .post('/', async ({ body }) => {
    // Resolve Zerodha instrument token to DB instrument id (FK)
    let instrumentId: number | null = null
    if (body.instrumentToken) {
      const [inst] = await db.select({ id: instruments.id })
        .from(instruments)
        .where(eq(instruments.instrumentToken, body.instrumentToken))
        .limit(1)
      instrumentId = inst?.id ?? null
    }

    const [row] = await db.insert(strategies).values({
      name: body.name,
      description: body.description ?? null,
      type: body.type as any,
      code: body.code ?? null,
      visualDefinition: body.visualDefinition ?? null,
      parametersSchema: body.parametersSchema ?? null,
      parametersValues: body.parametersValues ?? null,
      instrumentToken: instrumentId,
      exchange: body.exchange as any ?? null,
      tradingsymbol: body.tradingsymbol ?? null,
      folder: body.folder ?? 'default',
      tags: body.tags ?? null,
      productType: body.productType as any ?? 'MIS',
      capitalAllocated: body.capitalAllocated?.toString() ?? null,
      maxPositions: body.maxPositions ?? 1,
    }).returning()

    return { success: true, data: row }
  }, {
    body: t.Object({
      name: t.String(),
      description: t.Optional(t.String()),
      type: t.String(),
      code: t.Optional(t.String()),
      visualDefinition: t.Optional(t.Any()),
      parametersSchema: t.Optional(t.Any()),
      parametersValues: t.Optional(t.Any()),
      instrumentToken: t.Optional(t.Nullable(t.Number())),
      exchange: t.Optional(t.String()),
      tradingsymbol: t.Optional(t.String()),
      folder: t.Optional(t.String()),
      tags: t.Optional(t.Array(t.String())),
      productType: t.Optional(t.String()),
      capitalAllocated: t.Optional(t.Number()),
      maxPositions: t.Optional(t.Number()),
    }),
  })

  // Update strategy
  .put('/:id', async ({ params, body }) => {
    const id = Number(params.id)
    const [existing] = await db.select().from(strategies).where(eq(strategies.id, id))
    if (!existing) return { success: false, error: { code: 'NOT_FOUND', message: 'Strategy not found' } }

    const updates: Record<string, unknown> = { updatedAt: new Date() }
    if (body.name !== undefined) updates.name = body.name
    if (body.description !== undefined) updates.description = body.description
    if (body.code !== undefined) updates.code = body.code
    if (body.visualDefinition !== undefined) updates.visualDefinition = body.visualDefinition
    if (body.parametersSchema !== undefined) updates.parametersSchema = body.parametersSchema
    if (body.parametersValues !== undefined) updates.parametersValues = body.parametersValues
    if (body.instrumentToken !== undefined) {
      if (body.instrumentToken) {
        const [inst] = await db.select({ id: instruments.id })
          .from(instruments)
          .where(eq(instruments.instrumentToken, body.instrumentToken))
          .limit(1)
        updates.instrumentToken = inst?.id ?? null
      } else {
        updates.instrumentToken = null
      }
    }
    if (body.exchange !== undefined) updates.exchange = body.exchange
    if (body.tradingsymbol !== undefined) updates.tradingsymbol = body.tradingsymbol
    if (body.folder !== undefined) updates.folder = body.folder
    if (body.tags !== undefined) updates.tags = body.tags
    if (body.status !== undefined) updates.status = body.status
    if (body.isEnabled !== undefined) updates.isEnabled = body.isEnabled
    if (body.capitalAllocated !== undefined) updates.capitalAllocated = body.capitalAllocated?.toString()
    if (body.maxPositions !== undefined) updates.maxPositions = body.maxPositions
    if (body.productType !== undefined) updates.productType = body.productType
    if (body.currentMode !== undefined) updates.currentMode = body.currentMode

    const [row] = await db.update(strategies).set(updates).where(eq(strategies.id, id)).returning()
    return { success: true, data: row }
  }, {
    body: t.Object({
      name: t.Optional(t.String()),
      description: t.Optional(t.Nullable(t.String())),
      code: t.Optional(t.Nullable(t.String())),
      visualDefinition: t.Optional(t.Any()),
      parametersSchema: t.Optional(t.Any()),
      parametersValues: t.Optional(t.Any()),
      instrumentToken: t.Optional(t.Nullable(t.Number())),
      exchange: t.Optional(t.Nullable(t.String())),
      tradingsymbol: t.Optional(t.Nullable(t.String())),
      folder: t.Optional(t.String()),
      tags: t.Optional(t.Nullable(t.Array(t.String()))),
      status: t.Optional(t.String()),
      isEnabled: t.Optional(t.Boolean()),
      capitalAllocated: t.Optional(t.Nullable(t.Number())),
      maxPositions: t.Optional(t.Number()),
      productType: t.Optional(t.String()),
      currentMode: t.Optional(t.Nullable(t.String())),
    }),
  })

  // Delete strategy
  .delete('/:id', async ({ params }) => {
    const id = Number(params.id)
    const [existing] = await db.select().from(strategies).where(eq(strategies.id, id))
    if (!existing) return { success: false, error: { code: 'NOT_FOUND', message: 'Strategy not found' } }

    await db.delete(strategies).where(eq(strategies.id, id))
    return { success: true, data: { id } }
  })

  // Save a new version (snapshot)
  .post('/:id/versions', async ({ params, body }) => {
    const id = Number(params.id)
    const [strategy] = await db.select().from(strategies).where(eq(strategies.id, id))
    if (!strategy) return { success: false, error: { code: 'NOT_FOUND', message: 'Strategy not found' } }

    const nextVersion = (strategy.version ?? 1) + 1

    const [version] = await db.insert(strategyVersions).values({
      strategyId: id,
      version: nextVersion,
      code: strategy.code,
      visualDefinition: strategy.visualDefinition,
      parametersSchema: strategy.parametersSchema,
      parametersValues: strategy.parametersValues,
      changeDescription: body?.changeDescription ?? null,
    }).returning()

    await db.update(strategies).set({ version: nextVersion, updatedAt: new Date() }).where(eq(strategies.id, id))

    return { success: true, data: version }
  }, {
    body: t.Object({
      changeDescription: t.Optional(t.String()),
    }),
  })

  // List versions
  .get('/:id/versions', async ({ params }) => {
    const id = Number(params.id)
    const rows = await db
      .select()
      .from(strategyVersions)
      .where(eq(strategyVersions.strategyId, id))
      .orderBy(desc(strategyVersions.version))

    return { success: true, data: rows }
  })

  // Deploy strategy (paper or live)
  .post('/:id/deploy', async ({ params, body }) => {
    const id = Number(params.id)
    const mode = body.mode as 'paper' | 'live'

    const result = await strategyOrchestrator.deployStrategy(id, mode)
    if (!result.success) {
      return { success: false, error: { code: 'DEPLOY_FAILED', message: result.error } }
    }

    const [row] = await db.select().from(strategies).where(eq(strategies.id, id))
    return { success: true, data: row }
  }, {
    body: t.Object({
      mode: t.String(),
    }),
  })

  // Stop strategy
  .post('/:id/stop', async ({ params }) => {
    const id = Number(params.id)

    const result = await strategyOrchestrator.stopStrategy(id)
    if (!result.success) {
      // Fallback: just update DB status even if orchestrator doesn't have it
      await db.update(strategies).set({
        status: 'stopped',
        isEnabled: false,
        updatedAt: new Date(),
      }).where(eq(strategies.id, id))
    }

    const [row] = await db.select().from(strategies).where(eq(strategies.id, id))
    if (!row) return { success: false, error: { code: 'NOT_FOUND', message: 'Strategy not found' } }
    return { success: true, data: row }
  })

  // Get running strategies
  .get('/running', () => {
    return { success: true, data: strategyOrchestrator.getRunningStrategies() }
  })
