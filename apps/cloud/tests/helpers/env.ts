// Applied before any application module loads (src/config/env.ts validates at import).
process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres@localhost:5432/forgeops_test'
process.env.REDIS_URL = '' // empty (not unset) so apps/cloud/.env cannot inject one
process.env.COOKIE_SECRET = 'test-cookie-secret-0123456789abcdef0123456789'
process.env.SECRET_ENCRYPTION_KEYS = `v1:${Buffer.alloc(32, 7).toString('base64')}`
process.env.METRICS_TOKEN = 'test-metrics-token-123456'
process.env.APP_URL = 'http://localhost:3000'
process.env.ALLOW_PRIVATE_PROVIDER_URLS = 'true'
process.env.RATE_LIMIT_AUTH_PER_MIN = '1000'
process.env.RATE_LIMIT_GLOBAL_PER_MIN = '100000'
process.env.RUN_WORKER_IN_PROCESS = 'false'
process.env.SEND_NEW_LOGIN_EMAILS = 'false'
