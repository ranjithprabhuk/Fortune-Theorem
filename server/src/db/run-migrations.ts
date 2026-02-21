import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { sql } from './client'
import { log } from '../utils/logger'

export interface MigrationResult {
  applied: string[]
  skipped: string[]
  error?: string
}

/**
 * Run pending SQL migrations from db/migrations/ folder.
 * Tracks applied migrations in the `_migrations` table.
 * Safe to call multiple times — already-applied migrations are skipped.
 */
export async function runMigrations(): Promise<MigrationResult> {
  const applied: string[] = []
  const skipped: string[] = []

  try {
    // Ensure migrations tracking table exists
    await sql`
      CREATE TABLE IF NOT EXISTS _migrations (
        id SERIAL PRIMARY KEY,
        name VARCHAR(500) NOT NULL UNIQUE,
        applied_at TIMESTAMPTZ DEFAULT NOW()
      )
    `

    const migrationsDir = join(import.meta.dir, '../../../../db/migrations')
    const files = await readdir(migrationsDir)
    const sqlFiles = files.filter(f => f.endsWith('.sql')).sort()

    for (const file of sqlFiles) {
      const [existing] = await sql`SELECT id FROM _migrations WHERE name = ${file}`
      if (existing) {
        skipped.push(file)
        continue
      }

      const filePath = join(migrationsDir, file)
      const content = await readFile(filePath, 'utf-8')

      log.info(`[Migrations] Applying: ${file}`)
      await sql.unsafe(content)
      await sql`INSERT INTO _migrations (name) VALUES (${file})`
      applied.push(file)
    }

    log.info(`[Migrations] Done: ${applied.length} applied, ${skipped.length} skipped`)
    return { applied, skipped }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown migration error'
    log.error(`[Migrations] Failed: ${msg}`)
    return { applied, skipped, error: msg }
  }
}
