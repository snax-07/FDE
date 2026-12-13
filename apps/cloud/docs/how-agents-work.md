# How an agent works, end to end

Plain-language walkthrough of what an agent *is* in ForgeOps, how one gets
created, and exactly what happens between someone pressing "Run" and an answer
coming back. If you only read one file before touching this codebase, read this
one.

Place at: `apps/cloud/docs/how-agents-work.md`

---

## 1. The pieces

| Thing | What it is | Model |
|---|---|---|
| **Tenant** | A workspace. Every row in the system belongs to exactly one. | `Tenant` |
| **Agent** | A named, versioned unit of work: instructions + a model + a policy. | `Agent` |
| **Agent version** | One immutable snapshot of instructions/model/temperature. Agents are never edited in place — you add a version and publish it. | `AgentVersion` |
| **Model provider** | Where the tokens come from: OpenAI, Anthropic, Azure, Ollama, any OpenAI-compatible endpoint. Holds an encrypted credential. | `ModelProvider` + `Secret` |
| **Edge connector** | A process *you* run, on your own hardware, that executes agents locally instead of in the cloud. | `EdgeConnector` |
| **Run** | One execution of one published agent version against one input. | `AgentRun` |
| **Job** | The durable queue entry that makes a cloud run actually happen. | `Job` |
| **Conversation** | A chat thread. Each turn is a run underneath. | `Conversation` + `Message` |

The important idea: **an agent does not "run" by itself.** An agent is a
definition. A *run* is the thing that executes, and every run is either a
**cloud run** (this backend calls the model) or an **edge run** (a connector you
operate calls the model). Everything else in this document follows from that
split.

---

## 2. Creating an agent

`POST /api/v1/tenants/:tenantId/agents` — needs `AGENT_CREATE`.

```jsonc
{
  "name": "Invoice triager",
  "description": "Sorts inbound invoices by urgency",
  "executionTarget": "CLOUD",           // or "EDGE"
  "connectorId": null,                  // required when target is EDGE
  "capabilities": ["invoices", "ocr"],  // free-form lowercase tags
  "executionPolicy": {                  // all optional, these are the defaults
    "maxConcurrentRuns": 2,
    "timeoutMs": 120000,
    "maxInputChars": 20000,
    "maxOutputTokens": 1024,
    "maxRetries": 2
  },
  "config": {                           // becomes version 1
    "instructions": "You are a triage assistant...",
    "providerId": "<uuid>",             // required when target is CLOUD
    "modelName": "gpt-4o-mini",
    "temperature": 0.2,
    "changeNote": "Initial version"
  }
}
```

What the server does, in order:

1. **Validates the target.** An `EDGE` agent must name a connector that exists
   in this tenant and is not revoked. A `CLOUD` agent must name a provider that
   exists in this tenant.
2. **Derives a unique slug** from the name (`Invoice triager` → `invoice-triager`,
   then `-2`, `-3`… if taken). Two people creating the same name at the same
   instant is handled by retrying against the unique index, not by hoping.
3. **Creates the agent in `DRAFT` and version 1 in the same transaction.** You
   never get an agent with no version.
4. **Writes an audit entry** chained to the tenant's hash chain.

The agent is now `DRAFT`. **It cannot run yet.** That is deliberate: creating is
cheap and reversible, publishing is the commitment.

### Agent status

```
DRAFT ──publish──► ACTIVE ◄──resume── PAUSED
  │                   │   ──pause──►    │
  └───────archive─────┴─────────────────┴──► ARCHIVED (terminal)
```

- `DRAFT` — has versions, has never been published. Not runnable.
- `ACTIVE` — has a published version. Runnable.
- `PAUSED` — temporarily stopped. New runs are refused **and queued runs are
  abandoned**; pausing means "stop doing work", not just "stop taking work".
- `ARCHIVED` — terminal. Archiving also cancels queued runs and asks running
  ones to stop. An archived agent cannot be edited, published or resumed.

### Edge cases worth knowing

| Situation | What happens |
|---|---|
| Two people create "Support bot" at once | Both succeed: `support-bot` and `support-bot-2` |
| Two people add a version at once | Both succeed: v2 and v3 |
| You delete a provider an unpublished version points at | The version's `providerId` is nulled; publishing it later fails with `PROVIDER_REQUIRED` |
| You delete a provider a **published** agent uses | Refused with `PROVIDER_IN_USE` |
| You flip a published CLOUD agent to EDGE with no connector | Refused — the publish checks re-run on a target change |
| You archive an agent with queued runs | Those runs are cancelled; running ones are asked to stop |

---

## 3. Versions and publishing

Instructions are never edited in place. To change an agent you add a version:

`POST /api/v1/tenants/:tenantId/agents/:id/versions` — needs `AGENT_UPDATE`.

Version numbers are allocated as "current max + 1" and protected by a unique
index on `(agentId, version)`, so concurrent edits produce v2 and v3 rather than
one of them failing.

Then publish one:

`POST /api/v1/tenants/:tenantId/agents/:id/publish` with `{ "version": 2 }` —
needs `AGENT_PUBLISH`.

Publishing checks that the version is actually runnable:

- **Cloud agents** — the version must reference a provider, that provider must
  belong to this tenant, and it must be enabled.
- **Edge agents** — the agent must have a connector assigned.

Publishing is atomic: it clears `isPublished` on every other version, sets it on
this one, points `Agent.publishedVersion` at it, and flips `DRAFT` → `ACTIVE`.

> **Why this matters:** runs capture `agentVersion` at creation time. Publishing
> v3 does not change a run that is already executing v2. What an agent did
> yesterday is always reconstructable.

---

## 4. Starting a run

`POST /api/v1/tenants/:tenantId/agents/:id/runs` — needs `RUN_CREATE`.

```jsonc
{
  "input": { "prompt": "Triage this invoice: ...", "context": { "vendor": "ACME" } },
  "idempotencyKey": "invoice-8821"   // or the Idempotency-Key header
}
```

Returns `202` with the run, or `200` if an existing run was returned for that
idempotency key.

Checks applied, in order — each one is a reason you might get a `4xx`:

| Check | Failure |
|---|---|
| Idempotency key already used | Returns the original run (`200`), or `409 IDEMPOTENCY_KEY_REUSED` if it was used for a *different* agent |
| Agent exists in this tenant | `404` |
| Agent is `ACTIVE` and published | `422 AGENT_NOT_RUNNABLE` |
| Prompt within `min(agent policy, tenant setting)` | `422 INPUT_TOO_LARGE` |
| Context under 50 KB | `422 INPUT_TOO_LARGE` |
| Tenant under `MAX_ACTIVE_RUNS_PER_TENANT` | `429 RUN_QUOTA` |
| Edge agent has a usable connector | `422 CONNECTOR_UNAVAILABLE` |

Then, in one transaction: the run row is created as `QUEUED`, and **for cloud
runs only** a `Job` of type `agent_run.execute` is enqueued. Edge runs get no
job — they wait for a connector to come and take them.

### Run status

```
QUEUED ──► RUNNING ──► SUCCEEDED | FAILED | TIMED_OUT | CANCELLED
   │                        ▲
   └── WAITING_FOR_APPROVAL ┘   (workflow steps only)
```

The four terminal states are final. `finalizeRun` is the only function that
writes them, and it is conditional on the run still being non-terminal.

---

## 5. What happens next: cloud runs

```
createRun ──► Job(QUEUED) ──► worker claims ──► executeAgentRun ──► provider ──► finalizeRun
```

1. **A worker claims the job.** Claiming is `UPDATE … FOR UPDATE SKIP LOCKED`,
   so any number of workers can poll the same table safely. The claim takes a
   5-minute lease; if the worker dies, the lease expires and another worker
   picks the job up. Delivery is **at-least-once**, so the handler is idempotent.

2. **`executeAgentRun` re-checks everything that could have changed** while the
   job sat in the queue: the run is not already terminal, the agent is still
   `ACTIVE`, cancellation was not requested, the provider still exists and is
   enabled, and its circuit breaker is not open.

3. **Concurrency gates.** If the agent is already at `maxConcurrentRuns`, or the
   tenant is at `runs.maxConcurrent`, the job is *deferred* — rescheduled
   without consuming a retry.

4. **The run is claimed atomically** (`QUEUED|RUNNING` → `RUNNING`, attempt+1).
   If that conditional update affects 0 rows, someone else got there first and
   this invocation stops.

5. **The model is called.** The credential is decrypted at call time. The URL is
   re-validated against the SSRF guard on every call, redirects are refused, and
   the request carries both a timeout and an abort signal. A 1-second poll
   watches `cancelRequestedAt` so a cancellation lands mid-flight.

6. **The outcome is recorded.** `finalizeRun` writes the status, token counts,
   latency, usage records and metrics — once, conditionally, so a duplicate
   delivery can never flip a finished run or double-count usage.

### Retries

| Failure | Behaviour |
|---|---|
| Rate limit / 5xx / network | Retryable. Run goes back to `QUEUED`, job retries with exponential backoff + jitter, up to `maxRetries + 1` attempts |
| Auth / bad request | Not retryable. Run fails immediately |
| Timeout | Run is `TIMED_OUT` |
| Three consecutive provider failures | Circuit opens for 60s; runs defer rather than hammering a dead provider |

---

## 6. What happens next: edge runs

Nothing happens in the cloud. The run sits in `QUEUED` until a connector you
operate comes and takes it. See **`connector-protocol.md`** for the wire
protocol; the short version:

1. The connector heartbeats; the response tells it `pendingRuns > 0`.
2. It calls `POST /connector/runs/claim`, which atomically moves runs to
   `RUNNING` with a lease (`CONNECTOR_RUN_LEASE_SECONDS`, default 120s) and
   hands back the instructions, model and input.
3. It renews the lease while working, streams logs, and reports the outcome.
4. If it stops renewing — crash, network loss — maintenance re-queues the run
   (or times it out once the retry budget is spent).

Claiming only returns runs whose agent is still `ACTIVE`, so pausing an agent
stops edge work already in the queue too.

---

## 7. Cancellation

Cancellation is **cooperative**, because a run may be executing inside someone
else's process.

- **Not started yet** (`QUEUED`, never claimed) — cancelled immediately and its
  queue job is cancelled with it.
- **Already running** — `cancelRequestedAt` is set. The cloud executor polls it
  every second and aborts the HTTP call; a connector sees it on its next lease
  renewal and stops. The run reaches `CANCELLED` when the executor says so, not
  when the request is made.

---

## 8. Chat

A conversation is a thread; **each turn is a run**. That is the whole design —
chat inherits quotas, idempotency, cancellation, circuit breaking, logging and
audit for free, because it is not a separate execution path.

```
POST /conversations                      → thread (optionally with first message)
POST /conversations/:id/messages         → persist USER message, start a run
GET  /conversations/:id/messages?after=  → poll; meta.pending is true while a reply is in flight
```

Per turn:

1. The user's message is persisted **first and on its own**, so a turn is never
   lost because the run could not start. If the run is rejected (quota, paused
   agent, dead provider) a `SYSTEM` message explains why, in the thread.
2. The last 20 user/assistant turns are replayed to the model as real messages —
   not flattened into one prompt — so the model sees a conversation.
3. When the run finishes, `runs.service` writes the assistant turn. It is keyed
   on the run id, so a retried job or a replayed connector report cannot produce
   a duplicate bubble.
4. A failed run still produces a turn. Silence in a chat window is the one
   outcome a user cannot act on.

Only one reply may be in flight per thread (`409 REPLY_IN_FLIGHT`) — a second
question sent mid-answer would run against history that does not yet contain the
pending answer.

Threads are personal. Another member's conversation is invisible without
`CONVERSATION_READ_ALL`, and invisible means `404`, not `403`.

### Chat edge cases

| Situation | What the user sees |
|---|---|
| Agent paused between turns | `422 AGENT_NOT_RUNNABLE`; the question stays in the thread with a SYSTEM note |
| Provider circuit open | Run defers, then fails; a SYSTEM turn explains it |
| Reply still in flight | `409 REPLY_IN_FLIGHT` — the composer should be disabled while `meta.pending` |
| Model returns empty text | `(the agent returned an empty answer)` rather than a blank bubble |
| Run cancelled mid-reply | `This reply was cancelled.` as a SYSTEM turn |
| Thread deleted while a run is live | Refused — cancel the run first |

---

## 9. Workflows

A workflow chains agent steps and approval gates. `{{input.prompt}}` and
`{{steps.<key>.output}}` interpolate, and a step may only reference steps that
run before it (enforced at save time).

The engine runs as the user who triggered it, **with that user's current
permissions**. If they have been demoted and can no longer start runs, the
execution fails rather than quietly running with borrowed authority.

---

## 10. Reading what happened

| Question | Where |
|---|---|
| What did this run do? | `GET /runs/:id` — status, tokens, latency, spans |
| What did it log? | `GET /runs/:id/logs?afterSeq=` — monotonic `seq`, safe to tail |
| Is this agent healthy? | `GET /agents/:id` — `health` is derived from the last 7 days of real outcomes, never stored as a guess |
| Who changed what? | `GET /audit-logs` — hash-chained; `POST /audit-logs/verify` recomputes the chain |
| Is the queue backed up? | `GET /system/health` — worker liveness, queue depth, oldest queued age |

---

## 11. The one piece of operational setup people miss

Maintenance — marking connectors offline, re-queueing expired edge leases,
expiring invitations and approvals, pruning nonces — runs **inside the worker**.

If you set `RUN_WORKER_IN_PROCESS=false` you must run the worker yourself:

```bash
npm run worker        # development
npm run start:worker  # production
```

With `RUN_WORKER_IN_PROCESS=false` and no worker process, cloud runs sit in
`QUEUED` forever, connectors never go offline, and expired edge leases are never
recovered. The API looks completely healthy while nothing executes.
`GET /system/health` reports `workers.alive`, which is the fastest way to spot it.
