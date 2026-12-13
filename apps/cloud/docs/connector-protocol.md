# Edge Connector protocol

How a connector you run on your own hardware authenticates to the ForgeOps
control plane, picks up work, and reports back. This is the complete wire
contract — everything a connector implementation needs, in the order it needs it.

Place at: `apps/cloud/docs/connector-protocol.md`

Base URL for every endpoint here: `https://<your-api>/api/v1/connector`

---

## 0. The model in one paragraph

A connector is an **outbound-only** process. It never listens on a port and
never needs an inbound firewall rule. It polls: it heartbeats, asks for work,
does the work locally, and reports results. Its identity is an **Ed25519
keypair that it generates itself** — the private key never leaves the machine.
The control plane only ever sees the public half. That means a compromise of
the control plane cannot impersonate your connector, and revoking a connector is
a single server-side flag that takes effect on its next request.

```
   your machine                             control plane
   ┌──────────────┐   register (once)      ┌──────────────┐
   │  connector   │ ─────────────────────► │              │
   │              │                        │              │
   │ private key  │   heartbeat ──────────►│   Postgres   │
   │ (never sent) │   claim runs ─────────►│              │
   │              │◄── runs to execute ────│              │
   │ runs agent   │   logs ───────────────►│              │
   │  locally     │   complete ───────────►│              │
   └──────────────┘   (all Ed25519-signed) └──────────────┘
```

---

## 1. Enrollment: getting a connector onto a machine

### Step 1 — an operator creates the connector record

In the dashboard, or:

```http
POST /api/v1/tenants/:tenantId/connectors
Authorization: Bearer <session or API key>
Content-Type: application/json

{ "name": "warehouse-eu-1", "description": "On-prem box in Rotterdam" }
```

Response — **the enrollment token is shown exactly once and never stored in
plaintext**, only its SHA-256:

```json
{
  "data": {
    "connector": { "id": "9f1c…", "name": "warehouse-eu-1", "status": "PENDING", "enrollmentPending": true },
    "enrollmentToken": "fo_enroll_8Kq2…",
    "enrollmentExpiresAt": "2026-12-11T10:00:00.000Z"
  }
}
```

The token is valid for `CONNECTOR_ENROLLMENT_TTL_HOURS` (default 24) and is
**single use**. Lost it before enrolling? `POST /connectors/:id/enrollment-token`
issues a new one — but only while the connector is still `PENDING`. Once a
device has enrolled, you cannot mint another token for it; create a new
connector instead. That is deliberate: one connector record is one device.

### Step 2 — the connector generates a keypair

On first start, on the machine itself:

```bash
openssl genpkey -algorithm ed25519 -out connector.key
openssl pkey -in connector.key -pubout -out connector.pub
```

Or in Node:

```js
import { generateKeyPairSync } from 'node:crypto'
const { publicKey, privateKey } = generateKeyPairSync('ed25519')
```

Store the private key with `0600` permissions. It is the connector's whole
identity.

### Step 3 — register

```http
POST /api/v1/connector/register
Content-Type: application/json

{
  "enrollmentToken": "fo_enroll_8Kq2…",
  "publicKey": "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2Vw…\n-----END PUBLIC KEY-----\n",
  "hostname": "wh-eu-1.internal",
  "version": "1.4.2",
  "os": "linux",
  "arch": "x64",
  "capabilities": ["ocr", "invoices"]
}
```

`publicKey` may be a PEM SPKI key **or** 32 raw bytes base64-encoded. Anything
else, or a non-Ed25519 key, is a `400`.

Response:

```json
{
  "data": {
    "connectorId": "9f1c…",
    "tenantId": "4b2a…",
    "keyFingerprint": "SHA256:Xk3…",
    "heartbeatIntervalSec": 30,
    "signatureVersion": "FORGEOPS-CONNECTOR-V1",
    "configVersion": 1
  }
}
```

Persist `connectorId` next to the private key. The token is consumed atomically
by a conditional update, so two machines racing on the same token produce
exactly one winner — the loser gets `401`.

Status moves `PENDING` → `OFFLINE`. It becomes `ONLINE` on the first heartbeat.

**This endpoint is rate limited to 10 requests/minute per IP** and is the only
connector endpoint that is not signed — it cannot be, as the key is being
introduced.

---

## 2. Request signing (every other endpoint)

After registration, **every** request carries an Ed25519 signature. There is no
bearer token and no shared secret.

### The canonical string

Build this exact string, UTF-8, joined with `\n`:

```
FORGEOPS-CONNECTOR-V1
<HTTP METHOD, upper-case>
<path including query string, exactly as sent>
<unix timestamp in seconds>
<nonce>
<lower-case hex SHA-256 of the raw request body, "" hashed when there is no body>
```

The body hash is of the **raw bytes you actually send** — hash the serialized
JSON string, then send that exact string. Re-serializing differently after
signing breaks the signature.

### The headers

| Header | Value |
|---|---|
| `X-Forgeops-Connector-Id` | the UUID from registration |
| `X-Forgeops-Timestamp` | unix seconds, 9–11 digits |
| `X-Forgeops-Nonce` | 16–128 chars from `[A-Za-z0-9_-]`, unique per request |
| `X-Forgeops-Signature` | base64 Ed25519 signature of the canonical string (64 bytes) |
| `Content-Type` | `application/json` whenever there is a body |

### Reference implementation

```js
import { createHash, randomBytes, sign } from 'node:crypto'

function signedHeaders(privateKey, connectorId, method, path, bodyString = '') {
  const ts = Math.floor(Date.now() / 1000).toString()
  const nonce = randomBytes(18).toString('base64url')
  const bodyHash = createHash('sha256').update(bodyString).digest('hex')
  const canonical = ['FORGEOPS-CONNECTOR-V1', method.toUpperCase(), path, ts, nonce, bodyHash].join('\n')
  return {
    'X-Forgeops-Connector-Id': connectorId,
    'X-Forgeops-Timestamp': ts,
    'X-Forgeops-Nonce': nonce,
    'X-Forgeops-Signature': sign(null, Buffer.from(canonical), privateKey).toString('base64'),
    'Content-Type': 'application/json',
  }
}

// usage — note: serialize ONCE, sign that string, send that string
const body = JSON.stringify({ status: 'ok', activeRuns: 0 })
const path = '/api/v1/connector/heartbeat'
await fetch(`${base}${path}`, { method: 'POST', headers: signedHeaders(key, id, 'POST', path, body), body })
```

### What the server checks, in order

1. Headers are well-formed (UUID, timestamp shape, nonce charset, signature present).
2. The connector exists and has a public key.
3. The timestamp is within `CONNECTOR_SIGNATURE_SKEW_SECONDS` (default 300s) of
   server time — **keep the machine's clock synced**; a drifting clock is the
   single most common cause of sudden `401`s.
4. A body was captured if one was sent. A signed request whose body the server
   could not read is rejected rather than verified against an empty-body hash.
5. The signature verifies against the stored public key.
6. The connector is not `REVOKED`.
7. The nonce has not been seen before — stored with an expiry and enforced by a
   unique index, so **a captured request cannot be replayed**.

Any failure is `401 "Connector authentication failed"` — deliberately identical
for every cause, so an attacker learns nothing. The real reason is in the audit
log under `connector.request_rejected`.

Signed endpoints are rate limited to 600 requests/minute.

---

## 3. Heartbeat — "I'm alive, is there work?"

Send every `heartbeatIntervalSec` (the server tells you; default 30).

```http
POST /api/v1/connector/heartbeat

{ "status": "ok", "version": "1.4.2", "activeRuns": 2, "cpuPercent": 31.5, "memoryMb": 812, "latencyMs": 42 }
```

`status` is `ok` | `degraded` | `draining`. Use `draining` while shutting down:
keep finishing what you hold, claim nothing new.

```json
{
  "data": {
    "serverTime": "2026-12-10T12:00:00.000Z",
    "configVersion": 3,
    "heartbeatIntervalSec": 30,
    "pendingRuns": 2
  }
}
```

Three things to act on:

- **`pendingRuns > 0`** → claim work now instead of waiting for the next tick.
- **`configVersion` changed** → re-fetch `GET /config`.
- **`serverTime`** → compare with your clock; drift over ~60s means you are
  heading for signature rejections.

Miss heartbeats for `CONNECTOR_OFFLINE_AFTER_SECONDS` (default 90) and
maintenance marks you `OFFLINE`. Agents bound to you then report
`AWAITING_CONNECTOR` and new runs are refused with `CONNECTOR_UNAVAILABLE`.

---

## 4. Config — what you are supposed to be able to run

```http
GET /api/v1/connector/config
```

```json
{
  "data": {
    "configVersion": 3,
    "config": { "anything": "the operator set" },
    "agents": [
      {
        "id": "7c2…", "name": "Invoice triager", "slug": "invoice-triager",
        "capabilities": ["invoices"],
        "executionPolicy": { "maxConcurrentRuns": 2, "timeoutMs": 120000, "maxOutputTokens": 1024, "maxRetries": 2, "maxInputChars": 20000 },
        "version": { "version": 4, "instructions": "You are…", "modelName": "llama3.1:8b", "modelConfig": { "temperature": 0.2 } }
      }
    ]
  }
}
```

Only `ACTIVE`, published, EDGE agents assigned to *this* connector appear.
Cache it and refresh when `configVersion` changes.

---

## 5. Claiming runs

```http
POST /api/v1/connector/runs/claim

{ "max": 3 }
```

Honour your own concurrency: ask for at most `maxConcurrentRuns - inFlight`.

```json
{
  "data": [
    {
      "runId": "a91…", "agentId": "7c2…", "agentVersion": 4, "attempt": 1,
      "input": { "prompt": "Triage this invoice…", "context": { "vendor": "ACME" } },
      "instructions": "You are…", "model": "llama3.1:8b",
      "modelConfig": { "temperature": 0.2 },
      "executionPolicy": { "timeoutMs": 120000, "maxOutputTokens": 1024 },
      "leaseExpiresAt": "2026-12-10T12:02:00.000Z"
    }
  ]
}
```

An empty array is normal — it means no work, not an error.

The claim is a single atomic `UPDATE … FOR UPDATE SKIP LOCKED`: two connectors
polling simultaneously can never get the same run. Only runs whose agent is
still `ACTIVE` are handed out, so a paused agent stops work that was already
queued.

**You now hold a lease until `leaseExpiresAt`** (`CONNECTOR_RUN_LEASE_SECONDS`,
default 120s). Renew it or lose the run.

---

## 6. While the run is executing

### Renew the lease

Every ~⅓ of the lease window:

```http
POST /api/v1/connector/runs/:runId/lease
```

```json
{ "data": { "status": "RUNNING", "cancelRequested": false, "leaseExpiresAt": "2026-12-10T12:04:00.000Z" } }
```

**This is also how you learn about cancellation.** If `cancelRequested` is
`true`, stop the work and report `CANCELLED`. If `status` is no longer
`RUNNING`, the run was taken from you (lease expired and it was re-queued) —
abandon it silently; do not report an outcome.

### Stream logs

```http
POST /api/v1/connector/runs/:runId/logs

{ "entries": [ { "level": "INFO", "message": "Loaded model", "data": { "ms": 420 } } ] }
```

Up to 100 entries per call; levels `DEBUG` | `INFO` | `WARN` | `ERROR`. These
appear in the run's log stream tagged `connector:<name>`, interleaved with
server-side entries by sequence number. Only accepted while the run is
`RUNNING`.

---

## 7. Reporting the outcome

Exactly once per run, when you are done:

```http
POST /api/v1/connector/runs/:runId/complete

{
  "status": "SUCCEEDED",
  "output": { "text": "Urgent: payment due in 3 days." },
  "usage": { "promptTokens": 820, "completionTokens": 64 },
  "llmLatencyMs": 1830
}
```

or

```json
{ "status": "FAILED", "error": "Local model returned no output", "errorCode": "EDGE_MODEL_ERROR" }
```

`status` is `SUCCEEDED` | `FAILED` | `TIMED_OUT` | `CANCELLED`. `output.text` is
what surfaces to the user, so always set it on success.

The server finalizes the run conditionally on it still being `RUNNING` **and
still assigned to you**. A late or replayed report gets `409 RUN_NOT_RUNNING`
and is audited — treat it as "someone else already finished this" and move on.

---

## 8. Key rotation

```http
POST /api/v1/connector/keys/rotate

{ "newPublicKey": "-----BEGIN PUBLIC KEY-----\n…" }
```

Signed with the **current** key. On success the new key takes effect
immediately — switch to the new private key for the very next request. The new
key must differ from the current one and must not already belong to another
connector.

Rotate on a schedule, and immediately if the host is ever in doubt.

---

## 9. Revocation

An operator can revoke a connector at any time:

```http
POST /api/v1/tenants/:tenantId/connectors/:id/revoke
```

Effects, immediately:

- Every signed request from it returns `401`, valid signature or not.
- Its queued and running runs are failed with `CONNECTOR_REVOKED`.
- Its enrollment token hash is cleared.
- Revocation is **permanent** — enroll a new connector for that machine.

---

## 10. Failure handling: what to do when

| Situation | Connector behaviour |
|---|---|
| `401` on a signed request | Check clock drift first, then whether you were revoked. Back off; do not hammer. |
| `401` with a correct clock, repeatedly | You are probably revoked. Stop, log loudly, alert the operator. |
| `409 RUN_NOT_RUNNING` on complete | Your lease expired and the run moved on. Discard the result. |
| `429` | Respect `Retry-After`; you are over 600 req/min. |
| Network down mid-run | Finish the work locally, keep retrying `complete` with backoff. If the lease expired, expect `409` and drop it. |
| Process crash mid-run | On restart, do nothing about old runs — the lease expires and the server re-queues or times them out. |
| Clean shutdown | Heartbeat `draining`, stop claiming, finish in-flight runs, report them, exit. |
| Lease expired but work finished | Report anyway; `409` is the expected answer and tells you the run was reassigned. |

### Server-side recovery

When a lease expires, maintenance either **re-queues** the run (if `attempt <=
maxRetries`) or **times it out** with `LEASE_EXPIRED`. This is part of the
worker, so it only happens when a worker is running — see the note at the end of
`how-agents-work.md`.

---

## 11. Minimal connector loop

```js
let config = await get('/config')

setInterval(async () => {
  const hb = await post('/heartbeat', { status: draining ? 'draining' : 'ok', activeRuns: inFlight.size })
  if (hb.configVersion !== config.configVersion) config = await get('/config')
  if (hb.pendingRuns > 0 && !draining) await claim()
}, config.heartbeatIntervalSec * 1000)

async function claim() {
  const free = MAX_CONCURRENT - inFlight.size
  if (free <= 0) return
  for (const run of await post('/runs/claim', { max: free })) execute(run)
}

async function execute(run) {
  inFlight.add(run.runId)
  const renew = setInterval(async () => {
    const s = await post(`/runs/${run.runId}/lease`, {})
    if (s.cancelRequested || s.status !== 'RUNNING') abort(run.runId)
  }, (LEASE_SECONDS / 3) * 1000)
  try {
    await post(`/runs/${run.runId}/logs`, { entries: [{ level: 'INFO', message: 'Starting' }] })
    const result = await runLocally(run)           // your model call
    await post(`/runs/${run.runId}/complete`, { status: 'SUCCEEDED', output: { text: result.text }, usage: result.usage })
  } catch (err) {
    await post(`/runs/${run.runId}/complete`, { status: 'FAILED', error: String(err).slice(0, 2000), errorCode: 'EDGE_ERROR' })
      .catch(() => {})                              // 409 means it was reassigned; that is fine
  } finally {
    clearInterval(renew)
    inFlight.delete(run.runId)
  }
}
```

---

## 12. Security properties you can rely on

| Property | How |
|---|---|
| The control plane cannot impersonate a connector | It only ever holds the public key |
| A captured request cannot be replayed | Per-connector nonce with a unique index, plus a 5-minute timestamp window |
| A captured signature cannot be reused with a different body | The body's SHA-256 is inside the signed string, and a request whose body cannot be read is rejected rather than treated as empty |
| A revoked connector stops instantly | Checked on every request, after signature verification |
| One connector cannot touch another's runs | Every run lookup is scoped to `tenantId` + `connectorId` |
| An enrollment token cannot be used twice | Consumed by a conditional update; the loser of a race gets `401` |
| Rejections leak nothing | Every failure is the same `401`; the reason goes to the audit log |

## 13. Connector-side checklist

- [ ] Private key `0600`, never logged, never transmitted
- [ ] Clock synced (NTP) — drift over 300s breaks every request
- [ ] Nonce is unique per request (random ≥16 chars, not a counter that resets)
- [ ] Body serialized once, hashed, and sent byte-for-byte
- [ ] Lease renewed at ~⅓ of the window, and `cancelRequested` acted on
- [ ] Concurrency capped at the agent's `maxConcurrentRuns`
- [ ] `409` on complete treated as normal, not as an error to retry forever
- [ ] Clean shutdown drains instead of dropping runs
