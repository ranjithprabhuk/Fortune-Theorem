import { Elysia } from 'elysia'

export const healthRoutes = new Elysia({ prefix: '/api' })
  .get('/health', () => ({
    success: true,
    data: {
      status: 'ok',
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
    },
  }))
