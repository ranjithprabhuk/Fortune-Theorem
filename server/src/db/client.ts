import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'

import * as schema from './schema'

const connectionString = process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/fortune_theorem'

const sql = postgres(connectionString, { max: 20 })

export const db = drizzle(sql, { schema })

export { sql }
