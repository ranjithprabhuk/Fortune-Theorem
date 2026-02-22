// Load root .env (Bun workspace runner doesn't propagate parent .env)
import { readFileSync } from 'fs'
import { resolve } from 'path'
try {
  const envPath = resolve(import.meta.dir, '../../.env')
  const envContent = readFileSync(envPath, 'utf-8')
  for (const line of envContent.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eqIdx = trimmed.indexOf('=')
    if (eqIdx === -1) continue
    const key = trimmed.slice(0, eqIdx).trim()
    let value = trimmed.slice(eqIdx + 1).trim()
    // Strip surrounding quotes
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    // Only set if not already in environment (don't override explicit env vars)
    if (!process.env[key]) {
      process.env[key] = value
    }
  }
} catch { /* root .env not found — use existing env vars */ }

import { Elysia } from 'elysia'
import { cors } from '@elysiajs/cors'
import { swagger } from '@elysiajs/swagger'

import { healthRoutes } from './routes/health'
import { settingsRoutes } from './routes/settings'
import { marketDataRoutes } from './routes/market-data'
import { strategyRoutes } from './routes/strategies'
import { tradeRoutes, orderRoutes, positionRoutes, portfolioRoutes } from './routes/trades'
import { backtestRoutes } from './routes/backtests'
import { optimizerRoutes } from './routes/optimizer'
import { mlRoutes } from './routes/ml'
import { watchlistRoutes } from './routes/watchlists'
import { aiRoutes } from './routes/ai'
import { aiAnalysisRoutes } from './routes/ai-analysis'
import { paperTradingRoutes } from './routes/paper-trading'
import { liveTradingRoutes } from './routes/live-trading'
import { brokerRoutes } from './routes/broker'
import { createWebSocketRoutes } from './ws/server'
import { bootstrap } from './startup'
import { log } from './utils/logger'

const port = process.env.PORT ?? 3000

const app = new Elysia()
  .use(cors({ origin: 'http://localhost:5173' }))
  .use(swagger({
    documentation: {
      info: {
        title: 'Fortune Theorem API',
        version: '1.0.0',
        description: 'AI-Powered Algorithmic Trading Platform for Indian Markets',
      },
      tags: [
        { name: 'Health', description: 'Server health checks' },
        { name: 'Settings', description: 'Application settings management' },
        { name: 'Market Data', description: 'Instruments, candles, and historical data' },
        { name: 'Strategies', description: 'Strategy CRUD and version management' },
        { name: 'Trades', description: 'Trade history and P&L analytics' },
        { name: 'Orders', description: 'Order management' },
        { name: 'Positions', description: 'Open position tracking' },
        { name: 'Portfolio', description: 'Portfolio overview and equity curves' },
        { name: 'Backtests', description: 'Backtesting engine and results' },
        { name: 'Watchlists', description: 'Watchlist management' },
        { name: 'AI', description: 'AI trading assistant conversations' },
        { name: 'Paper Trading', description: 'Paper trading engine management' },
        { name: 'Live Trading', description: 'Live trading engine and risk management' },
        { name: 'Broker', description: 'Broker connection and authentication' },
      ],
    },
  }))
  .onError(({ code, error, path }) => {
    const msg = 'message' in error ? error.message : String(error)
    log.error(`[${code}] ${path}: ${msg}`)
    return {
      success: false,
      error: {
        code: code === 'VALIDATION' ? 'VALIDATION_ERROR' : 'INTERNAL_ERROR',
        message: process.env.NODE_ENV === 'production' ? 'An error occurred' : msg,
        timestamp: new Date().toISOString(),
      },
    }
  })
  .use(healthRoutes)
  .use(settingsRoutes)
  .use(marketDataRoutes)
  .use(strategyRoutes)
  .use(tradeRoutes)
  .use(orderRoutes)
  .use(positionRoutes)
  .use(portfolioRoutes)
  .use(backtestRoutes)
  .use(optimizerRoutes)
  .use(mlRoutes)
  .use(watchlistRoutes)
  .use(aiRoutes)
  .use(aiAnalysisRoutes)
  .use(paperTradingRoutes)
  .use(liveTradingRoutes)
  .use(brokerRoutes)
  .use(createWebSocketRoutes())
  .listen(port)

log.info(`Server running at http://localhost:${app.server?.port}`)

// Bootstrap engines after server is listening
bootstrap().catch(err => {
  log.error(`[Bootstrap] Failed: ${err instanceof Error ? err.message : err}`)
})
