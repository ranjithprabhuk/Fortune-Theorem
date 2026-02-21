import postgres from 'postgres'
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * Standalone CLI migration runner.
 * Uses its own DB connection (not the server's shared pool).
 * Run with: bun server/src/db/migrate.ts
 */
const connectionString = process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/fortune_theorem'

async function migrate() {
  const sql = postgres(connectionString, { max: 1 })

  try {
    await sql`
      CREATE TABLE IF NOT EXISTS _migrations (
        id SERIAL PRIMARY KEY,
        name VARCHAR(500) NOT NULL UNIQUE,
        applied_at TIMESTAMPTZ DEFAULT NOW()
      )
    `

    const migrationsDir = join(import.meta.dir, '../../../db/migrations')
    const files = await readdir(migrationsDir)
    const sqlFiles = files.filter(f => f.endsWith('.sql')).sort()

    for (const file of sqlFiles) {
      const [existing] = await sql`SELECT id FROM _migrations WHERE name = ${file}`
      if (existing) {
        console.log(`  skip: ${file} (already applied)`)
        continue
      }

      const filePath = join(migrationsDir, file)
      const content = await readFile(filePath, 'utf-8')

      console.log(`  apply: ${file}`)
      await sql.unsafe(content)

      await sql`INSERT INTO _migrations (name) VALUES (${file})`
    }

    console.log('Migrations complete.')
  } catch (error) {
    console.error('Migration failed:', error)
    process.exit(1)
  } finally {
    await sql.end()
  }
}

migrate()
