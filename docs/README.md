<h1 align="center">ForgeOps</h1>

<p align="center">
  <strong>An operations control plane for AI agents.</strong><br>
  Create, configure, run, monitor, and govern AI agents across an organization —
  from one place, with real multi-tenancy.
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
  <img alt="Node 22+" src="https://img.shields.io/badge/node-22%2B-informational">
  <img alt="TypeScript" src="https://img.shields.io/badge/typescript-strict-blue">
  <img alt="Go connector" src="https://img.shields.io/badge/edge-Go-00ADD8">
</p>

---

## What this project does

**ForgeOps** is a multi-tenant platform for operating AI agents like production software, not one-off chatbots.

A **workspace** (tenant) holds **agents**. An agent is instructions + a model + a policy, and it is **versioned** — you never edit a live agent in place; you add a version and **publish** it. Running an agent produces a **run**, which executes in one of two places:

| Target | Where it runs | Why you’d use it |
| --- | --- | --- |
| **Cloud** | The ForgeOps API calls the model provider (OpenAI, Anthropic, Azure, Ollama, or any OpenAI-compatible endpoint) | Fast to start; credentials stay encrypted in ForgeOps |
| **Edge** | A **connector** you run on your own hardware claims and executes the run locally | Prompts and private systems never leave your network |

Everything else builds on that model:

- **Chat** — a conversation thread where each user turn becomes a run
- **Tools** — named capabilities bound to agent versions; the model can request them during a cloud run
- **Connectors** — enrolled edge workers that heartbeat, claim leased runs, and report results
- **Model providers** — tenant-scoped credentials, tested from the UI, decrypted only at call time
- **Members, roles, API keys** — 50+ granular permissions; the server is the authority
- **Audit log** — append-only and **hash-chained** per tenant so tampering is detectable

> Older docs under `FLOW.md` / `FLOW-DETAILED.md` describe a separate worker process and `Job` queue. The **current** cloud runtime executes cloud runs **inside the HTTP request** that creates them (`createRun` → `runOnCloud` → `finalizeRun`). There is no separate worker to start for local development.

---

## How it works (end to end)

### Concepts

| Term | Meaning |
| --- | --- |
| **Tenant / workspace** | Isolation boundary. Every row belongs to exactly one. Cross-tenant access returns **404**, never 403 |
| **Agent** | Named unit of work: instructions, model, execution target, policy |
| **Agent version** | Immutable snapshot. Publishing selects which version is live |
| **Run** | One execution of a published version against one input |
| **Provider** | Where tokens come from, plus an encrypted API key |
| **Connector** | Outbound-only edge process that claims `EDGE` runs |

### Agent lifecycle

```
DRAFT ──publish──► ACTIVE ◄──resume── PAUSED
  │                   │   ──pause──►    │
  └───────archive─────┴─────────────────┴──► ARCHIVED (terminal)
```

An agent cannot run until a version is **published** (`ACTIVE`).

### Cloud run (what happens when you press Run)

```
Dashboard / API client
        │  POST …/agents/:id/runs
        ▼
 Cloud API (Fastify)
   1. Auth + permission (RUN_CREATE)
   2. Load ACTIVE agent + published version
   3. Create AgentRun (QUEUED) + audit entry
   4. Call model provider (tool loop if tools assigned)
   5. finalizeRun → SUCCEEDED | FAILED | TIMED_OUT
        │
        ▼
 PostgreSQL  (runs, logs, audit, secrets ciphertext)
```

`POST /runs` returns the **finished** run for cloud agents. Edge agents return `QUEUED` and wait for a connector.

### Edge run (high level)

```
 Operator enrolls connector with one-time token
        │
        ▼
 Connector (Go) ──outbound HTTPS──► Cloud /api/v1/connector/*
   • heartbeat
   • claim runs under a lease
   • execute against local model / systems
   • renew lease, flush logs, complete once
```

The Cloud **never dials into** the customer network. Identity after enrollment is **Ed25519 request signatures**, not a shared API key.

### Auth model

| Client | How it authenticates |
| --- | --- |
| Dashboard (browser) | HttpOnly session cookie + double-submit CSRF |
| Programmatic user | Bearer session token (`mode: "token"` login) |
| Server-to-server | API key `Authorization: Bearer fo_live_…` (scoped ∩ creator permissions) |
| Edge connector | Ed25519 signature headers + nonce / clock skew checks |

Permissions come from the server. The dashboard only **hides** what you cannot use; it never decides access.

---

## Architecture

```
  Users ──▶ Dashboard (Next.js 16) ──┐
                                     ├──▶ Cloud API (Fastify 5) ──▶ PostgreSQL
  API clients ───────────────────────┘         │                      ▲
                                               │                      │
                                               │  decrypt secrets     │
                                               │  at call time only   │
                                               ▼                      │
                                        Model providers               │
                                     (OpenAI / Anthropic / …)         │
                                                                      │
  Edge Connectors ── outbound HTTPS ──────────────────────────────────┘
  (customer network, Go binary)
```

| Component | Path | Role | Status |
| --- | --- | --- | --- |
| **Cloud API** | `apps/cloud` | Auth, tenancy, agents, runs, chat, tools, connectors, providers, audit, settings | Implemented |
| **Dashboard** | `apps/dashboard` | Operator UI for the full API surface | Implemented |
| **Edge connector** | `apps/edge` | Outbound Go process for on-prem runs | Spec + scaffolding; implementation in progress |
| **Docs / specs** | `docs/` | API, UI, connector protocol, infrastructure | Written |
| **Infrastructure** | `infrastructure/` | Deploy manifests | Mostly empty (specs under `docs/infrastructure/`) |

### Design decisions worth knowing

| Decision | Reason |
| --- | --- |
| Invisible resources return **404**, not 403 | Tenant IDs cannot be probed |
| Creating ≠ publishing | Creating is cheap; publishing is the commitment |
| `finalizeRun` is the only terminal transition | Duplicate completions cannot flip a finished run |
| Secrets are AES-256-GCM with tenant+secret AAD | Stolen ciphertext is useless in another tenant |
| Connectors are outbound-only | No inbound firewall holes in customer networks |
| UI never trusts itself for authz | Server re-asserts every permission |

---

## Tech stack

### Cloud (`apps/cloud`)

| Layer | Choice |
| --- | --- |
| Runtime | **Node.js 22+** |
| Language | **TypeScript** (strict) |
| HTTP | **Fastify 5** (`@fastify/cookie`, `cors`, `helmet`, `rate-limit`) |
| ORM / DB | **Prisma 7** + **PostgreSQL 15+** (`pg` adapter; pgvector available) |
| Cache / limits | **Redis** via `ioredis` (optional locally; required in production for shared rate limits) |
| Validation | **Zod 4**, **Ajv** |
| Auth crypto | bcrypt, session hashing, AES-256-GCM secrets, Ed25519 connector verify |
| Email | Brevo (`@getbrevo/brevo`) or local `./.dev-mail` in non-production |
| Logging | **Pino** |
| Build / dev | **esbuild**, **tsx**, **Vitest** |

### Dashboard (`apps/dashboard`)

| Layer | Choice |
| --- | --- |
| Framework | **Next.js 16** (App Router) |
| UI | **React 19**, **Tailwind CSS 4**, Lucide icons |
| Data fetching | **TanStack Query 5** |
| Extras | Three.js (landing / visual accents) |
| Language | TypeScript |

### Edge (`apps/edge`)

| Layer | Choice |
| --- | --- |
| Language | **Go 1.23+** (static binary target) |
| Protocol | Outbound HTTPS + Ed25519 signing (stdlib crypto) |
| Spec | `docs/connector/`, `apps/edge/BUILD-SPEC.md` |

### Data store

PostgreSQL holds tenants, users, sessions, agents, versions, runs, logs, connectors, secrets (ciphertext), audit chain, tools, conversations, and related entities. See `apps/cloud/prisma/schema.prisma`.

---

## Repository layout

```
FDE/
├── README.md                 ← you are here
├── HANDOVER.md               Current status / what’s left
├── CONTRIBUTING.md           Ownership and review rules
├── FLOW.md / FLOW-DETAILED.md  Narrative flows (may lag code on worker design)
├── OWNER.md                  Deep backend build notes
├── SECURITY.md               Vulnerability reporting
├── LICENSE                   MIT
│
├── apps/
│   ├── cloud/                Backend API (Fastify + Prisma)
│   ├── dashboard/            Operator UI (Next.js)
│   └── edge/                 Edge connector (Go)
│
├── docs/
│   ├── api/                  Auth conventions, endpoints, permissions
│   ├── ui/                   Design system and UI ↔ API mapping
│   ├── connector/            Edge connector specification
│   └── infrastructure/       Deploy / scaling / security specs
│
├── infrastructure/           Deploy manifests (sparse)
└── tests/                    Integration suite hooks
```

Per-app READMEs:

- [`apps/cloud/README.md`](apps/cloud/README.md)
- [`apps/dashboard/README.md`](apps/dashboard/README.md)
- [`apps/edge/README.md`](apps/edge/README.md)
- [`docs/README.md`](docs/README.md) — documentation map

---

## Quick start

**Requires:** Node.js **22+**, PostgreSQL **15+**.

```bash
git clone https://github.com/snax-07/FDE.git forgeops
cd forgeops

# 1. Backend
cd apps/cloud
cp .env.example .env          # fill DATABASE_URL, COOKIE_SECRET, SECRET_ENCRYPTION_KEYS
npm install
npm run db:generate
npm run db:migrate:dev
npm run dev                   # http://localhost:8000

# 2. Dashboard — second terminal
cd ../dashboard
npm install
npm run dev                   # http://localhost:3000
```

Generate secrets:

```bash
echo "COOKIE_SECRET=$(openssl rand -hex 32)"
echo "SECRET_ENCRYPTION_KEYS=v1:$(openssl rand -base64 32)"
```

Point the dashboard at the API with `NEXT_PUBLIC_API_BASE_URL` if needed (default `http://localhost:8000`).

> **No separate worker.** Cloud runs finish inside the request. Edge runs stay `QUEUED` until your connector claims them.

### First path through the product

1. **Register** — creates your account and first workspace.
2. Add a **model provider** and run the connectivity test.
3. **Create an agent**, set instructions / model, **publish version 1**.
4. Start a **run**, or open **Chat**.

Optional: create a connector enrollment token in the UI and run the edge binary once it is built (see [`apps/edge/README.md`](apps/edge/README.md)).

---

## Configuration (cloud)

Every option is documented in [`apps/cloud/.env.example`](apps/cloud/.env.example). The ones that bite:

| Variable | Why it matters |
| --- | --- |
| `DATABASE_URL` | Postgres connection string (Neon/Supabase: pin SSL mode deliberately) |
| `DATABASE_CONNECT_TIMEOUT_MS` | Serverless Postgres cold starts need more than a few seconds |
| `COOKIE_SECRET` | Session cookie signing |
| `SECRET_ENCRYPTION_KEYS` | `v1:<base64 32 bytes>`; rotate by appending `v2:` |
| `APP_URL` | Dashboard origin for CORS / CSRF / email links |
| `TRUST_PROXY` | Must match whether a proxy overwrites `X-Forwarded-For` |
| `REDIS_URL` | Optional locally; required in production for shared rate limits |
| `REQUEST_TIMEOUT_MS` | Cloud run executes inside the HTTP request — must exceed model latency (default 120s) |
| `MAX_ACTIVE_RUNS_PER_TENANT` | Cap on concurrent queued/running work per workspace |

---

## Security highlights

- Multi-tenant isolation on every query; failed access looks like “not found”
- Secrets never returned by the API; ciphertext bound to tenant + secret id
- Session tokens stored as hashes; CSRF on cookie-authenticated mutating requests
- Connector identity via Ed25519 + replay protection (nonce / skew)
- Hash-chained audit log; `POST …/audit-logs/verify` recomputes the chain
- Report vulnerabilities privately — see [`SECURITY.md`](SECURITY.md)

---

## Documentation map

| You want… | Read |
| --- | --- |
| Current project status | [`HANDOVER.md`](HANDOVER.md) |
| How an agent runs (cloud docs) | [`apps/cloud/docs/how-agents-work.md`](apps/cloud/docs/how-agents-work.md) |
| API conventions + every endpoint | [`docs/api/`](docs/api/README.md) |
| Permissions and system roles | [`docs/api/permissions.md`](docs/api/permissions.md) |
| Edge connector protocol | [`docs/connector/`](docs/connector/README.md), [`apps/cloud/docs/connector-protocol.md`](apps/cloud/docs/connector-protocol.md) |
| Building the connector | [`apps/edge/BUILD-SPEC.md`](apps/edge/BUILD-SPEC.md), [`apps/cloud/docs/connector-build-guide.md`](apps/cloud/docs/connector-build-guide.md) |
| Dashboard IA / design | [`docs/ui/`](docs/ui/README.md) |
| Contributing / ownership | [`CONTRIBUTING.md`](CONTRIBUTING.md) |

---

## License

[MIT](LICENSE).
