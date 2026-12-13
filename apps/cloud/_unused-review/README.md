# Unused files held for review

These files were unreferenced by any import in `src/` as of 2026-12-09 and were
moved here rather than deleted so you can confirm before removing them.

Why each one was taken out of `src/`:

| File | Reason |
| --- | --- |
| `config/resend.ts`, `application/services/resendEmail.ts` | Import the `resend` package, which is not in `package.json`, and read `ENV.resend_api_key`, which is not in the env schema. Breaks `npm run typecheck`. |
| `config/brevo.ts`, `application/services/brevoEmail.ts` | Superseded by `src/infrastructure/email/mailer.ts` + `templates.ts`. |
| `modules/workflows/workflows.services.ts` | Duplicate of `workflows.service.ts`; actually contained *tenant* code and `console.log`/`console.dir` of tenant rows. |
| `modules/agents/agents.services.ts` | Duplicate of `agents.service.ts`. |
| `modules/auth/password-reset-email.ts` | Superseded by `infrastructure/email/templates.ts`. |
| `modules/organizations/*` | Superseded by `modules/tenants/*`. |
| `application/dto/*`, `application/ports/unit-of-work.ts`, `infrastructure/database/transaction.ts`, `infrastructure/cache/cache-service.ts` | Unused abstractions; the live code uses Prisma `$transaction` and `infrastructure/cache/redis-client.ts` directly. |
| `contracts/*`, `http/plugins/*`, `http/routes/*`, `domain/policies/tenant-isolation.ts`, `infrastructure/observability/tracing.ts`, `infrastructure/queue/job-options.ts` | Empty (0-byte) scaffolding files. Their intended responsibilities live in `bootstrap/register-plugins.ts`, `bootstrap/register-routes.ts`, `http/middleware/tenant-context.ts` and `infrastructure/observability/metrics.ts`. |

Delete this whole directory once you agree:

```sh
rm -rf apps/cloud/_unused-review
```
