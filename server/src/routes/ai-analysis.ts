import { Elysia, t } from 'elysia'
import { db } from '../db/client'
import { backtests, trades, strategies, optimizations } from '../db/schema'
import { eq } from 'drizzle-orm'
import { callClaude } from '../engine/ai/claude-client'
import {
  BACKTEST_ANALYSIS_SYSTEM, backtestAnalysisPrompt,
  DRAWDOWN_ANALYSIS_SYSTEM, drawdownAnalysisPrompt,
  TRADE_PATTERN_SYSTEM, tradePatternPrompt,
  STRATEGY_REFINEMENT_SYSTEM, strategyRefinementPrompt,
  OPTIMIZATION_REVIEW_SYSTEM, optimizationReviewPrompt,
} from '../engine/ai/analysis-prompts'
import {
  formatBacktestForAnalysis,
  formatTrades,
  formatStrategyForRefinement,
  formatOptimizationForReview,
} from '../engine/ai/data-formatters'
import { log } from '../utils/logger'

export const aiAnalysisRoutes = new Elysia({ prefix: '/api/ai' })

  /** Analyze a completed backtest */
  .post('/analyze-backtest', async ({ body }) => {
    try {
      const [bt] = await db.select().from(backtests).where(eq(backtests.id, body.backtestId))
      if (!bt) return { success: false, error: { code: 'NOT_FOUND', message: 'Backtest not found' } }
      if (!bt.results) return { success: false, error: { code: 'NO_RESULTS', message: 'Backtest has no results yet' } }

      const btTrades = await db.select().from(trades).where(eq(trades.backtestId, body.backtestId))

      // Get strategy name for context
      let symbol = 'Unknown'
      if (bt.strategyId) {
        const [strat] = await db.select({ tradingsymbol: strategies.tradingsymbol }).from(strategies).where(eq(strategies.id, bt.strategyId))
        if (strat?.tradingsymbol) symbol = strat.tradingsymbol
      }

      const data = formatBacktestForAnalysis(
        bt.results as any,
        btTrades as any[],
        {
          startDate: bt.startDate,
          endDate: bt.endDate,
          interval: bt.candleInterval ?? '1m',
          capital: parseFloat(bt.initialCapital),
          symbol,
        }
      )

      log.info(`[AI] Analyzing backtest #${body.backtestId} (${btTrades.length} trades)`)
      const analysis = await callClaude(BACKTEST_ANALYSIS_SYSTEM, backtestAnalysisPrompt(data))
      return { success: true, data: { analysis } }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      log.error(`[AI] Backtest analysis failed: ${msg}`)
      return { success: false, error: { code: 'AI_ERROR', message: msg } }
    }
  }, {
    body: t.Object({ backtestId: t.Number() }),
  })

  /** Analyze drawdowns and losing trades */
  .post('/analyze-drawdown', async ({ body }) => {
    try {
      const [bt] = await db.select().from(backtests).where(eq(backtests.id, body.backtestId))
      if (!bt?.results) return { success: false, error: { code: 'NO_RESULTS', message: 'Backtest not found or no results' } }

      const btTrades = await db.select().from(trades).where(eq(trades.backtestId, body.backtestId))

      // Focus on losing trades for drawdown analysis
      const losingTrades = btTrades.filter(t => parseFloat(t.pnl ?? '0') < 0)
      const data = [
        '# Backtest Metrics',
        `Max Drawdown: ${(bt.results as any).maxDrawdownPct?.toFixed(2)}%`,
        `Max DD Duration: ${(bt.results as any).maxDrawdownDurationDays} days`,
        `Total Trades: ${(bt.results as any).totalTrades}`,
        `Losing Trades: ${(bt.results as any).losingTrades}`,
        `Avg Loss: ${(bt.results as any).avgLossPct?.toFixed(2)}%`,
        '',
        '# Losing Trades',
        formatTrades(losingTrades as any[], 40),
      ].join('\n')

      log.info(`[AI] Analyzing drawdowns for backtest #${body.backtestId}`)
      const analysis = await callClaude(DRAWDOWN_ANALYSIS_SYSTEM, drawdownAnalysisPrompt(data))
      return { success: true, data: { analysis } }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      log.error(`[AI] Drawdown analysis failed: ${msg}`)
      return { success: false, error: { code: 'AI_ERROR', message: msg } }
    }
  }, {
    body: t.Object({ backtestId: t.Number() }),
  })

  /** Analyze trade patterns (winning vs losing) */
  .post('/analyze-trades', async ({ body }) => {
    try {
      const btTrades = await db.select().from(trades).where(eq(trades.backtestId, body.backtestId))
      if (btTrades.length === 0) return { success: false, error: { code: 'NO_TRADES', message: 'No trades found' } }

      const data = formatTrades(btTrades as any[], 60)

      log.info(`[AI] Analyzing trade patterns for backtest #${body.backtestId} (${btTrades.length} trades)`)
      const analysis = await callClaude(TRADE_PATTERN_SYSTEM, tradePatternPrompt(data))
      return { success: true, data: { analysis } }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      log.error(`[AI] Trade pattern analysis failed: ${msg}`)
      return { success: false, error: { code: 'AI_ERROR', message: msg } }
    }
  }, {
    body: t.Object({ backtestId: t.Number() }),
  })

  /** Suggest strategy code improvements based on backtest results */
  .post('/refine-strategy', async ({ body }) => {
    try {
      const [strat] = await db.select().from(strategies).where(eq(strategies.id, body.strategyId))
      if (!strat?.code) return { success: false, error: { code: 'NO_CODE', message: 'Strategy has no code' } }

      let metrics = null
      let stratTrades: any[] = []

      // If backtestId provided, use that specific backtest
      if (body.backtestId) {
        const [bt] = await db.select().from(backtests).where(eq(backtests.id, body.backtestId))
        if (bt?.results) metrics = bt.results
        stratTrades = await db.select().from(trades).where(eq(trades.backtestId, body.backtestId))
      }

      const data = formatStrategyForRefinement(
        strat.code,
        metrics as any,
        stratTrades as any[],
        {
          symbol: strat.tradingsymbol ?? undefined,
          capital: strat.capitalAllocated ? parseFloat(strat.capitalAllocated as any) : undefined,
        }
      )

      log.info(`[AI] Refining strategy #${body.strategyId}`)
      const analysis = await callClaude(STRATEGY_REFINEMENT_SYSTEM, strategyRefinementPrompt(data))
      return { success: true, data: { analysis } }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      log.error(`[AI] Strategy refinement failed: ${msg}`)
      return { success: false, error: { code: 'AI_ERROR', message: msg } }
    }
  }, {
    body: t.Object({
      strategyId: t.Number(),
      backtestId: t.Optional(t.Number()),
    }),
  })

  /** Assess optimization robustness */
  .post('/analyze-optimization', async ({ body }) => {
    try {
      const [opt] = await db.select().from(optimizations).where(eq(optimizations.id, body.optimizationId))
      if (!opt) return { success: false, error: { code: 'NOT_FOUND', message: 'Optimization not found' } }
      if (!opt.results) return { success: false, error: { code: 'NO_RESULTS', message: 'Optimization has no results' } }

      const data = formatOptimizationForReview(
        opt.results as any[],
        opt.walkForwardResults as any,
        {
          fitnessFunction: opt.fitnessFunction,
          searchMethod: opt.searchMethod,
          totalCombinations: opt.totalCombinations ?? 0,
        }
      )

      log.info(`[AI] Analyzing optimization #${body.optimizationId}`)
      const analysis = await callClaude(OPTIMIZATION_REVIEW_SYSTEM, optimizationReviewPrompt(data))
      return { success: true, data: { analysis } }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      log.error(`[AI] Optimization analysis failed: ${msg}`)
      return { success: false, error: { code: 'AI_ERROR', message: msg } }
    }
  }, {
    body: t.Object({ optimizationId: t.Number() }),
  })
