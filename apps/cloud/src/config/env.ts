import { config as loadDotenv } from 'dotenv'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'

// Load apps/cloud/.env (never committed). Real environment variables win.
loadDotenv({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true })

const bool = (def: boolean) =>
  z
    .enum(['true', 'false', '1', '0'])
    .optional()
    .transform((v) => (v === undefined ? def : v === 'true' || v === '1'))

const csv = z
  .string()
  .optional()
  .transform((v) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : []))

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().default(8000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  DATABASE_POOL_MAX: z.coerce.number().int().positive().default(10),
  /** How long to wait for a pooled connection. Serverless Postgres (Neon, Supabase)
   *  suspends idle compute and can take several seconds to wake, so this has to be
   *  larger than it looks: a cold start should cost a slow request, not a failed one. */
  DATABASE_CONNECT_TIMEOUT_MS: z.coerce.number().int().positive().default(15_000),
  DATABASE_IDLE_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
  /** Hard cap on a single statement, so a runaway query cannot pin a connection. */
  DATABASE_STATEMENT_TIMEOUT_MS: z.coerce.number().int().positive().default(15_000),
  /** Retries for failures that happen while acquiring a connection (safe: nothing ran). */
  DATABASE_CONNECT_RETRIES: z.coerce.number().int().nonnegative().default(2),
  /** Budget for one interactive transaction. Prisma defaults to 5s, which is
   *  not enough for a multi-statement transaction against a database in
   *  another region — tenant creation alone is several round trips. */
  DATABASE_TRANSACTION_TIMEOUT_MS: z.coerce.number().int().positive().default(20_000),
  /** How long a transaction may wait for a free connection before giving up. */
  DATABASE_TRANSACTION_MAX_WAIT_MS: z.coerce.number().int().positive().default(10_000),
  REDIS_URL: z.string().optional(),

  /** Public URL of the dashboard, used in emails and for CORS/Origin checks. */
  APP_URL: z.string().url().default('http://localhost:3000'),
  /** Extra allowed browser origins (comma separated). APP_URL is always allowed. */
  CORS_ORIGINS: csv,
  TRUST_PROXY: bool(false),
  COOKIE_SECRET: z.string().min(32, 'COOKIE_SECRET must be at least 32 characters'),
  COOKIE_SECURE: bool(false),

  /** Base64 32-byte key(s) for AES-256-GCM secret encryption. Format: "v1:<base64>,v2:<base64>". The highest version encrypts. */
  SECRET_ENCRYPTION_KEYS: z.string().min(1, 'SECRET_ENCRYPTION_KEYS is required'),
  /** Token required to read /metrics (Prometheus). Unset = metrics endpoint disabled. */
  METRICS_TOKEN: z.string().min(16).optional(),

  SESSION_TTL_HOURS: z.coerce.number().positive().default(24 * 7),
  SESSION_IDLE_TTL_HOURS: z.coerce.number().positive().default(12),
  REQUIRE_EMAIL_VERIFICATION: bool(false),
  /** open: any verified user may create tenants. restricted: only PLATFORM_ADMIN or users with canCreateTenants. */
  TENANT_CREATION_POLICY: z.enum(['open', 'restricted']).default('open'),
  MAX_TENANTS_PER_USER: z.coerce.number().int().positive().default(10),

  LOGIN_MAX_FAILURES: z.coerce.number().int().positive().default(5),
  LOGIN_LOCKOUT_MINUTES: z.coerce.number().int().positive().default(15),
  RATE_LIMIT_GLOBAL_PER_MIN: z.coerce.number().int().positive().default(300),
  RATE_LIMIT_AUTH_PER_MIN: z.coerce.number().int().positive().default(10),
  BODY_LIMIT_BYTES: z.coerce.number().int().positive().default(1_048_576),
  REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),

  /** How long graceful shutdown may take before the process exits anyway.
   *  Defaults: 25s in production (drain real traffic), 3s elsewhere — the dev
   *  file watcher force-kills after 5s, and a half-killed process is what
   *  leaves the port occupied for the next start. */
  SHUTDOWN_GRACE_MS: z.coerce.number().int().positive().optional(),
  /** How long to keep retrying the port bind when the previous process has not
   *  released it yet. Defaults: 0 in production (fail loudly), 5s elsewhere. */
  PORT_BIND_RETRY_MS: z.coerce.number().int().nonnegative().optional(),

  /** Run the background worker inside the API process (convenient for local dev). */
  RUN_WORKER_IN_PROCESS: bool(true),
  WORKER_CONCURRENCY: z.coerce.number().int().positive().default(4),
  WORKER_POLL_MS: z.coerce.number().int().positive().default(1000),
  MAX_QUEUED_JOBS_PER_TENANT: z.coerce.number().int().positive().default(500),
  MAX_ACTIVE_RUNS_PER_TENANT: z.coerce.number().int().positive().default(20),

  CONNECTOR_SIGNATURE_SKEW_SECONDS: z.coerce.number().int().positive().default(300),
  CONNECTOR_ENROLLMENT_TTL_HOURS: z.coerce.number().int().positive().default(24),
  CONNECTOR_OFFLINE_AFTER_SECONDS: z.coerce.number().int().positive().default(90),
  CONNECTOR_RUN_LEASE_SECONDS: z.coerce.number().int().positive().default(120),

  /** Allow model providers whose base URL resolves to private/loopback addresses (e.g. local Ollama). Off in production. */
  ALLOW_PRIVATE_PROVIDER_URLS: bool(false),

  /** Email: brevo when DEV_BREVO_API_KEY/BREVO_API_KEY is set, otherwise a local file outbox (non-production only). */
  BREVO_API_KEY: z.string().optional(),
  DEV_BREVO_API_KEY: z.string().optional(),
  BREVO_SENDER_EMAIL: z.string().optional(),
  BREVO_SENDER_NAME: z.string().default('ForgeOps'),
  MAIL_OUTBOX_DIR: z.string().default('.dev-mail'),
  SEND_NEW_LOGIN_EMAILS: bool(true),
})

type RawEnv = z.infer<typeof schema>
export type Env = Omit<RawEnv, 'SHUTDOWN_GRACE_MS' | 'PORT_BIND_RETRY_MS'> & {
  SHUTDOWN_GRACE_MS: number
  PORT_BIND_RETRY_MS: number
}

function load(): Env {
  const parsed = schema.safeParse(process.env)
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n')
    // Fail fast: misconfiguration must never start a half-secure server.
    throw new Error(`Invalid environment configuration:\n${issues}`)
  }
  const env = parsed.data
  if (env.NODE_ENV === 'production') {
    const problems: string[] = []
    if (!env.COOKIE_SECURE) problems.push('COOKIE_SECURE must be true in production')
    if (env.ALLOW_PRIVATE_PROVIDER_URLS) problems.push('ALLOW_PRIVATE_PROVIDER_URLS must be false in production')
    if (!env.REDIS_URL) problems.push('REDIS_URL is required in production (distributed rate limiting)')
    if (problems.length) throw new Error(`Unsafe production configuration:\n  - ${problems.join('\n  - ')}`)
  }
  const isProd = env.NODE_ENV === 'production'
  return {
    ...env,
    SHUTDOWN_GRACE_MS: env.SHUTDOWN_GRACE_MS ?? (isProd ? 25_000 : 3_000),
    PORT_BIND_RETRY_MS: env.PORT_BIND_RETRY_MS ?? (isProd ? 0 : 5_000),
  }
}

export const ENV: Env = load()
export default ENV
