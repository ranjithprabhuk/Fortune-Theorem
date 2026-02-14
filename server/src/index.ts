import { Elysia } from 'elysia'
import { cors } from '@elysiajs/cors'

const app = new Elysia()
  .use(cors({ origin: 'http://localhost:5173' }))
  .get('/api/health', () => ({
    status: 'ok',
    timestamp: new Date().toISOString(),
  }))
  .listen(process.env.PORT ?? 3000)

console.log(`Server running at http://localhost:${app.server?.port}`)
