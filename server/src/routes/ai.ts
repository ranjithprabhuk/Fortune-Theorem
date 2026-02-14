import { Elysia, t } from 'elysia'
import { db } from '../db/client'
import { aiConversations } from '../db/schema'
import { eq, desc } from 'drizzle-orm'

export const aiRoutes = new Elysia({ prefix: '/api/ai' })

  // List conversations
  .get('/conversations', async () => {
    const rows = await db
      .select()
      .from(aiConversations)
      .orderBy(desc(aiConversations.updatedAt))
      .limit(50)
    return { success: true, data: rows }
  })

  // Get single conversation
  .get('/conversations/:id', async ({ params }) => {
    const [row] = await db.select().from(aiConversations).where(eq(aiConversations.id, Number(params.id)))
    if (!row) return { success: false, error: { code: 'NOT_FOUND', message: 'Conversation not found' } }
    return { success: true, data: row }
  })

  // Create conversation
  .post('/conversations', async ({ body }) => {
    const [row] = await db.insert(aiConversations).values({
      title: body.title ?? 'New Conversation',
      contextType: body.contextType ?? null,
      contextId: body.contextId ?? null,
      messages: body.messages ?? [],
    }).returning()
    return { success: true, data: row }
  }, {
    body: t.Object({
      title: t.Optional(t.String()),
      contextType: t.Optional(t.String()),
      contextId: t.Optional(t.Number()),
      messages: t.Optional(t.Array(t.Any())),
    }),
  })

  // Add message to conversation
  .post('/conversations/:id/messages', async ({ params, body }) => {
    const id = Number(params.id)
    const [conversation] = await db.select().from(aiConversations).where(eq(aiConversations.id, id))
    if (!conversation) return { success: false, error: { code: 'NOT_FOUND', message: 'Conversation not found' } }

    const messages = (conversation.messages as any[]) ?? []
    const userMessage = { role: 'user', content: body.message, timestamp: new Date().toISOString() }
    messages.push(userMessage)

    // Generate a simulated AI response (placeholder for actual AI integration)
    const aiResponse = generateAIResponse(body.message)
    messages.push({ role: 'assistant', content: aiResponse, timestamp: new Date().toISOString() })

    const [row] = await db.update(aiConversations).set({
      messages,
      updatedAt: new Date(),
    }).where(eq(aiConversations.id, id)).returning()

    return { success: true, data: row }
  }, {
    body: t.Object({
      message: t.String(),
    }),
  })

  // Delete conversation
  .delete('/conversations/:id', async ({ params }) => {
    const id = Number(params.id)
    await db.delete(aiConversations).where(eq(aiConversations.id, id))
    return { success: true, data: { id } }
  })


function generateAIResponse(userMessage: string): string {
  const lower = userMessage.toLowerCase()

  if (lower.includes('strategy') || lower.includes('iron condor') || lower.includes('straddle')) {
    return 'Based on current market conditions with NIFTY trading near 22,500 and India VIX at 14.25, an iron condor strategy with strikes at 22,200-22,800 could be effective. The low volatility environment favors premium selling strategies. Consider using weekly expiry for faster time decay.'
  }
  if (lower.includes('market') || lower.includes('nifty') || lower.includes('analysis')) {
    return 'NIFTY is currently showing a bullish bias with strong support at 22,200 (highest PE OI) and resistance at 22,500 (highest CE OI). The PCR of 0.85 suggests moderate bullishness. FII flows have been positive this week at +₹1,234 Cr. Key levels to watch: 22,400 support, 22,600 resistance.'
  }
  if (lower.includes('risk') || lower.includes('drawdown') || lower.includes('loss')) {
    return 'Your current risk metrics look healthy: Max drawdown is at 12.3%, within the 15% limit. Daily loss is ₹8,500 against ₹10,000 limit (85%). I recommend reducing position sizes or pausing new entries until the daily loss resets. Consider tightening stop-losses to 1.5% from current 2%.'
  }
  if (lower.includes('backtest') || lower.includes('performance')) {
    return 'Your NIFTY Iron Condor strategy has shown consistent results in backtesting: 68.5% win rate, Sharpe ratio of 1.92, and profit factor of 2.15 over the last 3 months. The strategy performs best in low-VIX environments (VIX < 16). Consider adding a VIX filter to pause entries when VIX exceeds 18.'
  }

  return `I understand your question about "${userMessage.slice(0, 50)}...". As your trading assistant, I can help with strategy analysis, market insights, risk assessment, and trade recommendations. Please ask me about specific strategies, market conditions, or risk parameters for detailed analysis.`
}
