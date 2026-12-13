# Contributing to ForgeOps

This document is the repository-wide contract: who owns what, who may merge
what, and the rules that apply everywhere. Each area has its own document with
the detail:

| Area | Document |
| --- | --- |
| Cloud API and worker | [`apps/cloud/CONTRIBUTING.md`](apps/cloud/CONTRIBUTING.md) |
| Dashboard | [`apps/dashboard/CONTRIBUTING.md`](apps/dashboard/CONTRIBUTING.md) |
| Edge Connector | [`docs/connector/CONTRIBUTING.md`](docs/connector/CONTRIBUTING.md) |
| Infrastructure | [`docs/infrastructure/CONTRIBUTING.md`](docs/infrastructure/CONTRIBUTING.md) |

---

## 1. Ownership and rights, by folder

**Owner** — the group accountable for the code and consulted on design.
**Merge** — who may approve and merge. **Reviews** — minimum approvals.

| Folder | Owner | Merge | Reviews | Extra requirement |
| --- | --- | --- | --- | --- |
| `apps/cloud/prisma/schema.prisma` | Cloud | Cloud maintainers | **2** | A migration in the same PR, and the expand/contract phase named |
| `apps/cloud/prisma/migrations/**` | Cloud | Cloud maintainers | **2** | Reviewed against [`docs/infrastructure/09-deployment.md §9.4`](docs/infrastructure/09-deployment.md) |
| `apps/cloud/src/config/env.ts` | Platform | Platform + Cloud | **2** | `reference/env-vars.md`, `.env.example` and Helm values updated in the same PR |
| `apps/cloud/src/http/middleware/**` | Security | Security + Cloud | **2** | Auth, CSRF, tenancy and connector signatures live here |
| `apps/cloud/src/domain/policies/**` | Security | Security + Cloud | **2** | Permission model |
| `apps/cloud/src/infrastructure/crypto/**` | Security | Security | **2** | One Security approval is mandatory |
| `apps/cloud/src/modules/auth/**` | Security | Security + Cloud | **2** | |
| `apps/cloud/src/modules/audit/**` | Security | Security + Cloud | **2** | The hash chain is evidence |
| `apps/cloud/src/modules/connectors/**` | Cloud | Cloud + a Connector maintainer | **2** | Two-sided contract — see §3 |
| `apps/cloud/src/modules/**` (other) | Cloud | Cloud maintainers | 1 | |
| `apps/cloud/tests/**` | Cloud | Cloud maintainers | 1 | Deleting or skipping a test needs 2 |
| `apps/dashboard/lib/api/**`, `lib/auth/**` | Dashboard + Security | Dashboard + Security | **2** | Session and CSRF handling |
| `apps/dashboard/features/**` | Dashboard | Dashboard maintainers | 1 | |
| `apps/dashboard/components/**` | Dashboard | Dashboard maintainers | 1 | |
| `apps/edge/pkg/protocol/**` | Platform | Platform + Cloud | **2** | Two-sided contract — see §3 |
| `apps/edge/internal/keystore/**` | Security | Security + Platform | **2** | |
| `apps/edge/**` (other) | Connector | Connector maintainers | 1 | |
| `infrastructure/terraform/envs/prod/**` | Platform | **Platform lead** | **2** | `terraform plan` in the PR |
| `infrastructure/terraform/**/{iam,kms,security-group,network-policy}*` | Security | Security + Platform | **2** | |
| `infrastructure/monitoring/**` | SRE | SRE | 1 | Removing or loosening an alert needs **2** |
| `infrastructure/**` (other) | Platform | Platform maintainers | 1 | |
| `docs/connector/reference/**` | Platform | Platform + Cloud | **2** | Normative protocol documents |
| `docs/api/**` | Cloud | Cloud maintainers | 1 | Must change with the routes it describes |
| `docs/infrastructure/14-security.md` | Security | Security + Platform | **2** | |
| `docs/**` (other) | the area's owner | that area's maintainers | 1 | |
| `/CONTRIBUTING.md`, `/README.md`, `.github/**` | Platform | Platform lead | **2** | |

Enforce it with `CODEOWNERS` — a table in a document that CI does not check is a
suggestion:

```
# .github/CODEOWNERS
*                                        @forgeops/platform

/apps/cloud/prisma/                      @forgeops/cloud
/apps/cloud/src/config/env.ts            @forgeops/platform @forgeops/cloud
/apps/cloud/src/http/middleware/         @forgeops/security @forgeops/cloud
/apps/cloud/src/domain/policies/         @forgeops/security @forgeops/cloud
/apps/cloud/src/infrastructure/crypto/   @forgeops/security
/apps/cloud/src/modules/auth/            @forgeops/security @forgeops/cloud
/apps/cloud/src/modules/audit/           @forgeops/security @forgeops/cloud
/apps/cloud/src/modules/connectors/      @forgeops/cloud @forgeops/connector
/apps/cloud/                             @forgeops/cloud

/apps/dashboard/lib/api/                 @forgeops/dashboard @forgeops/security
/apps/dashboard/lib/auth/                @forgeops/dashboard @forgeops/security
/apps/dashboard/                         @forgeops/dashboard

/apps/edge/pkg/protocol/                 @forgeops/platform @forgeops/cloud
/apps/edge/internal/keystore/            @forgeops/security @forgeops/platform
/apps/edge/                              @forgeops/connector

/infrastructure/terraform/envs/prod/     @forgeops/platform-leads @forgeops/platform
/infrastructure/terraform/**/iam*        @forgeops/security @forgeops/platform
/infrastructure/terraform/**/kms*        @forgeops/security @forgeops/platform
/infrastructure/monitoring/              @forgeops/sre
/infrastructure/                         @forgeops/platform

/docs/connector/reference/               @forgeops/platform @forgeops/cloud
/docs/infrastructure/14-security.md      @forgeops/security @forgeops/platform
/docs/api/                               @forgeops/cloud
/docs/connector/                         @forgeops/connector
/docs/infrastructure/                    @forgeops/platform

/CONTRIBUTING.md                         @forgeops/platform-leads
/.github/                                @forgeops/platform-leads
```

### Branch protection on `main`

* No direct pushes.
* Required status checks: typecheck, lint, unit, integration, image scan,
  `gitleaks`.
* `CODEOWNERS` review required.
* Stale approvals dismissed on a new push.
* Linear history; squash merges.

---

## 2. Rules that apply everywhere

1. **Never commit a secret.** `gitleaks` runs in CI. If one lands anyway: rotate
   it first, then scrub history.
2. **Never weaken a security control to unblock a feature.** Raise it as a
   design question instead. "Temporarily" is how controls disappear.
3. **Tests that fail are not skipped.** Fix the test or fix the code. Deleting
   or `.skip`-ing one needs a second approval and a linked issue.
4. **Documentation is part of the change.** A PR that alters observable
   behaviour and leaves the relevant document stale is incomplete. Reviewers
   treat a stale document like a failing test.
5. **No breaking API change inside `v1`.** See
   [`docs/api/README.md §8`](docs/api/README.md).
6. **Every tenant-scoped query filters by `tenantId`.** Not "usually" — every
   one. A reviewer who sees a `findUnique` by id without a tenant filter should
   block the PR until the loading path is shown to be tenant-scoped.
7. **No new `$queryRawUnsafe` / `$executeRawUnsafe` with interpolation.**
   Tagged-template `$queryRaw` or explicit `$n` parameters only, and a Security
   approval either way. See
   [`docs/infrastructure/14-security.md §14.2`](docs/infrastructure/14-security.md).
8. **New credential-bearing field names go into `REDACT_PATHS`** in
   `apps/cloud/src/config/logger.ts`, in the same PR.
9. **Conventional commits**: `feat:`, `fix:`, `docs:`, `refactor:`, `test:`,
   `chore:`, `perf:`, `ci:`. Breaking changes marked `!`.
10. **One concern per PR.** A refactor bundled with a behaviour change is a PR
    that cannot be reviewed properly or reverted cleanly.

---

## 3. Two-sided contracts

Two contracts span components. A change to either side is a change to both, in
the same pull request, or it is a breaking change.

### Connector ↔ Cloud

The canonical string, the header set, the enrollment flow, the machine-API
schemas, and the error codes. Specified in
[`docs/connector/reference/`](docs/connector/reference/).

Touching `apps/cloud/src/modules/connectors/**` or
`apps/cloud/src/http/middleware/connector-auth.ts` requires updating those
reference documents and a Connector maintainer's approval. Connectors run on
machines you do not control — assume a long tail of old versions.

### Dashboard ↔ Cloud

The response envelopes, the error codes, the cookie and CSRF contract, and the
permission names the UI gates on. Specified in [`docs/api/`](docs/api/).

A dashboard that ships before the Cloud route it calls is a broken dashboard.
Merge the Cloud side first.

---

## 4. Pull request requirements

Every PR states:

* **What** changed and **why**.
* **Blast radius**: who or what is affected if it is wrong.
* **Verification**: what you ran, and what a reviewer should run.
* **Rollback**: whether reverting the commit is sufficient, and if not, what else
  is needed.

Security review is required when a PR touches authentication, authorization,
tenancy, cryptography, the audit log, rate limiting, secret handling, network
exposure, or what data leaves a customer's network. Tick the box honestly; a
reviewer who finds an unticked box on a security-relevant change should send the
PR back without reading further.

---

## 5. Local setup

```sh
# Cloud API
cd apps/cloud
cp .env.example .env         # fill COOKIE_SECRET and SECRET_ENCRYPTION_KEYS
npm install
npm run db:generate          # REQUIRED after any schema.prisma change
npm run db:migrate && npm run db:seed
npm run dev

# Dashboard
cd ../dashboard
npm install && npm run dev
```

`npm run db:generate` is not optional. The generated Prisma client is what
TypeScript checks against; a stale client produces hundreds of type errors that
look like real bugs and are not. If `npm run typecheck` suddenly reports errors
across files you did not touch, run it before investigating anything else.

---

## 6. Definition of done

- [ ] `npm run typecheck` clean in every app you touched
- [ ] `npm run lint` clean
- [ ] `npm test` passes, including integration tests if you touched a route or a service
- [ ] New behaviour has a test
- [ ] Documentation updated in the same PR
- [ ] No secret, no `console.log`, no commented-out code, no `TODO` without an issue
- [ ] Any new env var is in the schema, `.env.example`, `reference/env-vars.md` and the deployment values
- [ ] Rollback is a revert, or the PR says what else is needed
