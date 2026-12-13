# Contributing to the Cloud API (`apps/cloud/`)

Repository-wide rules and the full ownership table: [`/CONTRIBUTING.md`](../../CONTRIBUTING.md).

## 1. Layout

```
src/
  app.ts                  Fastify instance: hooks, timeouts, metrics
  server.ts               HTTP entry point, graceful shutdown
  worker.ts               Worker entry point
  bootstrap/              plugin and route registration, worker wiring
  config/                 env schema (zod), logger + redaction
  domain/
    errors/               AppError and the typed constructors
    policies/             permissions, TenantContext
  http/
    middleware/           authentication, authorization, tenant-context,
                          connector-auth, error-handler, request-id
    schemas/v1/           request schemas
    validation.ts         parse(), pagination, sortBy() allow-list
    request-meta.ts       cookie setting, request metadata
  infrastructure/         database, cache, crypto, queue, email, providers,
                          observability — everything that talks to the outside
  modules/<name>/         <name>.routes.ts + <name>.service.ts
  events/                 in-process publishers and consumers
```

### Rules the layout encodes

| Rule | Why |
| --- | --- |
| Routes parse and delegate; **services hold the logic** | Routes are the HTTP shape, not the behaviour. A service must be callable from a worker |
| Services take a `TenantContext`, never a raw `tenantId` from a request | The context carries verified permissions. A bare id carries nothing |
| Services re-assert permissions with `assertPermission` | Defence in depth: a mis-wired route cannot skip the check |
| `infrastructure/` is the only layer that talks to the outside world | Database, Redis, HTTP, email, crypto. Modules depend on it, never the reverse |
| `domain/` depends on nothing | Pure policy |
| No module imports another module's **service** except through its public exports | Keeps the dependency graph readable |

## 2. Adding an endpoint

1. **Schema.** A zod schema in the service (or `http/schemas/v1/`). Every field
   bounded — a string without a `.max()` is a denial-of-service waiting to be
   found.
2. **Service.** Takes `(ctx: TenantContext, input)`. First line is
   `assertPermission(ctx, 'THE_PERMISSION')`. Every query filters by
   `ctx.tenantId`.
3. **Route.** `tenantGuard('THE_PERMISSION')` as the pre-handler, `parse(...)`
   on params, query and body. Add a `config.rateLimit` if the operation is
   expensive or abusable.
4. **Audit.** Call `audit(fromCtx(ctx, 'noun.verb', {...}))` for anything that
   changes state, inside the same transaction as the write.
5. **Tests.** An integration test covering the happy path, a permission denial,
   and **cross-tenant access returning 404**.
6. **Docs.** [`docs/api/endpoints.md`](../../docs/api/endpoints.md), and
   `permissions.md` if you added a permission.

```ts
// routes
app.post('/:tenantId/widgets', { preHandler: tenantGuard('WIDGET_CREATE') }, async (request, reply) => {
  return reply.status(201).send({ data: await svc.createWidget(requireTenant(request), parse(svc.createWidgetSchema, request.body)) })
})

// service
export async function createWidget(ctx: TenantContext, input: CreateWidget) {
  assertPermission(ctx, 'WIDGET_CREATE')
  return prisma.$transaction(async (tx) => {
    const w = await tx.widget.create({ data: { tenantId: ctx.tenantId, ...input } })
    await audit(fromCtx(ctx, 'widget.created', { entityType: 'Widget', entityId: w.id }), tx)
    return serializeWidget(w)
  })
}
```

## 3. Non-negotiables

| Rule | Consequence of breaking it |
| --- | --- |
| Every tenant-scoped query filters by `tenantId` | Cross-tenant data leak |
| Load with a tenant filter **before** updating by id | Same |
| A resource the caller cannot see returns **404**, never 403 | Id enumeration |
| No `$queryRawUnsafe` / `$executeRawUnsafe` with interpolation | SQL injection. Tagged `$queryRaw` or explicit `$n` only, Security approval either way |
| `sortBy()` for any client-supplied ordering | Arbitrary `orderBy` |
| Every string field has a `.max()` | Memory and storage exhaustion |
| Secrets are hashed or encrypted, never stored or returned in plaintext | Credential disclosure |
| New credential field names go in `REDACT_PATHS` | Credentials in logs |
| Audit entries go in the same transaction as the write they describe | A gap in the evidence chain |
| Errors use `AppError` constructors | Internals leaking through the error handler |
| `console.log` never | It bypasses redaction entirely. Use `request.log` or the module logger |

## 4. Prisma

* **`npm run db:generate` after every `schema.prisma` change.** The generated
  client is what TypeScript checks against. A stale client produces hundreds of
  errors across files you did not touch, all of which look like real bugs and
  none of which are. If `typecheck` suddenly explodes, run this before
  investigating anything else.
* Every schema change ships with a migration in the same PR, and the PR names
  the expand/contract phase ([`docs/infrastructure/09-deployment.md §9.4`](../../docs/infrastructure/09-deployment.md)).
* `prisma migrate dev` is a laptop command. CI and deployments use
  `migrate deploy`.
* Enum values can be added but **never removed**. Think before adding one.
* `AuditLog` rejects `UPDATE` and `DELETE` at the database level. Any migration
  that tries to rewrite it fails, by design.

## 5. Tests

| Kind | Location | Needs a database |
| --- | --- | --- |
| Unit | `tests/unit/` | no |
| Integration | `tests/integration/` | yes |

Integration tests drive the real app through `app.inject()` against a real
database (`tests/helpers/harness.ts`). Mocking the database would test the mock.

Every new route needs, at minimum:

- [ ] happy path
- [ ] a caller without the permission → 403
- [ ] a caller from another tenant → **404**
- [ ] invalid input → 400 with the expected `details` path
- [ ] the audit entry was written

`tests/integration/security.test.ts` is the file that encodes the invariants in
§3. If you are adding a security control, add it there too.

## 6. Performance

Before merging anything on a hot path, know its cost:

* How many queries does one request make? Two are already spent on
  authentication and tenant context before your handler runs
  ([`docs/infrastructure/08-scaling.md §8.4`](../../docs/infrastructure/08-scaling.md)).
* Is it an N+1? `include` and a single query, not a loop of `findUnique`.
* Is the result bounded? Every list is paginated, cap 100.
* Does it hold a transaction across an HTTP call? Never do that.
* Does it add an audited write to a high-frequency path? The audit chain
  serialises per tenant (§8.5 of the same document).

## 7. What will get a PR rejected on sight

* A query on a tenant-scoped table with no `tenantId` filter.
* `403` where the convention is `404`.
* `$queryRawUnsafe` with a template literal.
* An unbounded string or array in a request schema.
* A state change with no audit entry.
* `console.log`.
* A schema change with no migration.
* A new permission that is not in `docs/api/permissions.md` **and** backfilled
  onto existing tenants' system roles.
* A new env var that is not in `.env.example` and
  `docs/infrastructure/reference/env-vars.md`.
* A rate limit removed or raised without a note in the scaling document.
* `skipOnError` or an equivalent fail-open added to an **authorization** path.
  The rate limiter fails open deliberately; authorization never may.
