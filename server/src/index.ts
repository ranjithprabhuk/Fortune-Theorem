import { Elysia } from 'elysia'
import { cors } from '@elysiajs/cors'
import { swagger } from '@elysiajs/swagger'

import { healthRoutes } from './routes/health'
import { settingsRoutes } from './routes/settings'
import { marketDataRoutes } from './routes/market-data'
import { createWebSocketRoutes } from './ws/server'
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
      ],
    },
  }))
  .onError(({ code, error, path }) => {
    log.error(`[${code}] ${path}: ${error.message}`)
    return {
      success: false,
      error: {
        code: code === 'VALIDATION' ? 'VALIDATION_ERROR' : 'INTERNAL_ERROR',
        message: process.env.NODE_ENV === 'production' ? 'An error occurred' : error.message,
        timestamp: new Date().toISOString(),
      },
    }
  })
  .use(healthRoutes)
  .use(settingsRoutes)
  .use(marketDataRoutes)
  .use(createWebSocketRoutes())
  .listen(port)

log.info(`Server running at http://localhost:${app.server?.port}`)
