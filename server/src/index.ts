import { Elysia } from 'elysia'
import { cors } from '@elysiajs/cors'

import { healthRoutes } from './routes/health'
import { settingsRoutes } from './routes/settings'
import { marketDataRoutes } from './routes/market-data'
import { createWebSocketRoutes } from './ws/server'
import { log } from './utils/logger'

const port = process.env.PORT ?? 3000

const app = new Elysia()
  .use(cors({ origin: 'http://localhost:5173' }))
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
