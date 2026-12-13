import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

/**
 * Recreates the test database from the committed migrations, so tests always
 * run against exactly the schema that production deploys (including the
 * append-only audit trigger).
 */
export default async function setup() {
  const url = new URL(process.env.TEST_DATABASE_URL ?? 'postgresql://postgres@localhost:5432/forgeops_test')
  const dbName = url.pathname.slice(1)
  const admin = new pg.Client({ connectionString: Object.assign(new URL(url), { pathname: '/postgres' }).toString() })
  await admin.connect()
  await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`)
  await admin.query(`CREATE DATABASE "${dbName}"`)
  await admin.end()

  const db = new pg.Client({ connectionString: url.toString() })
  await db.connect()
  const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../prisma/migrations')
  for (const m of readdirSync(dir).filter((d) => !d.endsWith('.toml')).sort()) {
    await db.query(readFileSync(path.join(dir, m, 'migration.sql'), 'utf8'))
  }
  await db.end()
}
