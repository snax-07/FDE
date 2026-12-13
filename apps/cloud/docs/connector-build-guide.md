# Building the Edge Connector

Everything on the control-plane side is finished. The connector is the one
component left to write, and this is the guide for writing it.

`connector-protocol.md` is the wire reference — exact headers, payloads, status
codes. **This** document is the shape of the program: what runs when, what state
it holds, what it must survive, and how to know it works.

---

## 1. What a connector is

A connector is a long-running process on *your* hardware that executes agents
locally, so prompts and model traffic never leave your network.

It is **outbound-only**. It opens connections; nothing connects to it. No
inbound firewall rule, no public hostname, no TLS certificate to manage. It can
sit behind NAT on a laptop.

```
        YOUR NETWORK                     │              ANTHROPIC-SIDE / YOUR CLOUD
                                         │
  ┌──────────────────────────┐           │          ┌─────────────────────────┐
  │   connector process      │           │          │   ForgeOps control      │
  │                          │  HTTPS    │          │   plane (apps/cloud)    │
  │  ┌────────────────────┐  │  outbound │          │                         │
  │  │ private key (0600) │  │  ────────────────►   │   ┌─────────────────┐   │
  │  │ never transmitted  │  │           │          │   │   PostgreSQL    │   │
  │  └────────────────────┘  │  ◄────────────────   │   │  AgentRun rows  │   │
  │                          │  runs to  │          │   └─────────────────┘   │
  │  ┌────────────────────┐  │  execute  │          │                         │
  │  │  local model       │  │           │          │   holds only your       │
  │  │  (Ollama, vLLM…)   │  │           │          │   PUBLIC key            │
  │  └────────────────────┘  │           │          └─────────────────────────┘
  └──────────────────────────┘           │
                                     firewall
```

The control plane never has your private key, so it cannot impersonate your
connector. Revocation is one server-side flag, effective on the next request.

---

## 2. The lifecycle, start to finish

```
   ┌─────────────┐
   │   PENDING   │  operator created the record; enrollment token issued
   └──────┬──────┘
          │  POST /connector/register  (token + your public key)
          │  token is consumed atomically — single use
          ▼
   ┌─────────────┐
   │   OFFLINE   │  identity established, not yet heard from
   └──────┬──────┘
          │  first POST /connector/heartbeat
          ▼
   ┌─────────────┐  ◄─── heartbeat every heartbeatIntervalSec (default 30s)
   │   ONLINE    │
   └──────┬──────┘
          │  no heartbeat for CONNECTOR_OFFLINE_AFTER_SECONDS (default 90s)
          ▼
   ┌─────────────┐
   │   OFFLINE   │  agents bound to it report AWAITING_CONNECTOR
   └──────┬──────┘
          │  operator revokes
          ▼
   ┌─────────────┐
   │   REVOKED   │  terminal. every request 401s. runs failed. enroll a new one.
   └─────────────┘
```

**OFFLINE is only reached when a worker is running** — the transition happens in
`connectorMaintenance`, which lives inside the worker process. With no worker,
a dead connector shows ONLINE forever.

---

## 3. The run lifecycle, as the connector sees it

```
  CONTROL PLANE                    CONNECTOR                      LOCAL MODEL
       │                               │                                │
       │   heartbeat ──────────────────┤                                │
       │ ◄─ { pendingRuns: 2 } ────────┤                                │
       │                               │                                │
       │ ◄── POST /runs/claim {max:2} ─┤                                │
       │  ┌──────────────────────────┐ │                                │
       │  │ UPDATE … FOR UPDATE      │ │                                │
       │  │ SKIP LOCKED              │ │  two connectors can poll at    │
       │  │ status → RUNNING         │ │  the same instant and never    │
       │  │ leaseExpiresAt = now+120s│ │  get the same run              │
       │  └──────────────────────────┘ │                                │
       │ ── [{runId, instructions,  ───┤                                │
       │      model, input, policy}]   │                                │
       │                               │                                │
       │ ◄── POST /runs/:id/logs ──────┤  "Starting"                    │
       │                               │                                │
       │                               ├── generate ───────────────────►│
       │                               │                                │
       │ ◄── POST /runs/:id/lease ─────┤  every ~40s (⅓ of the lease)   │
       │ ── {cancelRequested:false} ───┤                                │
       │                               │                                │
       │                               │ ◄───────────── text ───────────┤
       │                               │                                │
       │ ◄── POST /runs/:id/complete ──┤  {SUCCEEDED, output, usage}    │
       │  ┌──────────────────────────┐ │                                │
       │  │ finalizeRun — conditional│ │                                │
       │  │ on still RUNNING and     │ │                                │
       │  │ still yours              │ │                                │
       │  └──────────────────────────┘ │                                │
```

### The two things that make this safe

**The lease.** Claiming gives you a run for `CONNECTOR_RUN_LEASE_SECONDS`
(default 120). While you hold it, nobody else can touch it. Renew it or lose it:

```
  claim ──► lease expires at T+120
              │
              ├── renew at T+40  ──► expires T+160
              ├── renew at T+80  ──► expires T+200
              └── you crash at T+90
                        │
                        ▼  T+200: maintenance notices
                  attempt <= maxRetries ?
                   ├── yes → status back to QUEUED, someone claims it again
                   └── no  → TIMED_OUT, errorCode LEASE_EXPIRED
```

So **you never need crash recovery for in-flight runs.** Restart clean and
forget what you were doing; the server reassigns or times out the work. Trying
to resume an old run after a restart is the wrong instinct — the lease has
either expired (someone else owns it) or not (you are about to lose it anyway).

**The conditional finalize.** `complete` only succeeds if the run is still
`RUNNING` *and* still assigned to you. A `409` means your lease expired and the
run moved on. That is not an error to retry forever — discard the result.

---

## 4. Program shape

Three loops and a work pool:

```
┌────────────────────────────────────────────────────────────┐
│  main                                                      │
│   ├── load config (connectorId, private key, API base)     │
│   ├── if not enrolled → register, persist, continue        │
│   │                                                        │
│   ├── HEARTBEAT LOOP      every heartbeatIntervalSec       │
│   │     └── if pendingRuns > 0 and capacity → claim        │
│   │     └── if configVersion changed → refetch /config     │
│   │     └── compare serverTime with local clock            │
│   │                                                        │
│   ├── WORK POOL           bounded by maxConcurrentRuns     │
│   │     └── per run: lease-renew loop + execute + report   │
│   │                                                        │
│   └── SHUTDOWN            on SIGTERM / SIGINT              │
│         └── heartbeat "draining", stop claiming,           │
│             finish in-flight runs, report, exit            │
└────────────────────────────────────────────────────────────┘
```

### Per-run state machine

```
   claimed
      │
      ▼
   ┌─────────┐   lease renew says cancelRequested  ┌───────────┐
   │ RUNNING ├───────────────────────────────────► │ CANCELLED │
   └────┬────┘                                     └─────┬─────┘
        │                                                │
        │ model returns              lease renew says    │
        │                            status ≠ RUNNING    │
        ▼                                    │           ▼
   ┌───────────┐                             ▼      report CANCELLED
   │ SUCCEEDED │                      ┌────────────┐
   └─────┬─────┘                      │  ABANDON   │  do NOT report;
         │                            │  silently  │  it is not yours
         │ model errors               └────────────┘
         ▼
   ┌────────┐
   │ FAILED │
   └────────┘
```

---

## 5. What to build, in order

Build it in this sequence; each step is independently testable.

**Step 1 — identity.** Generate an Ed25519 keypair, store the private key at
`0600`. Implement the canonical-string signer. Test it against a known vector
before anything else: a wrong signer makes every later step fail with the same
opaque `401`.

**Step 2 — register.** Exchange an enrollment token for a `connectorId`.
Persist `connectorId` next to the key. Success looks like the connector showing
up in the dashboard as OFFLINE with your key fingerprint.

**Step 3 — heartbeat.** The loop, with `serverTime` drift checking. Success
looks like the dashboard flipping it to ONLINE, with heartbeat rows appearing on
its detail page.

**Step 4 — config.** Fetch and cache `/config`; refetch on `configVersion`
change. You now know which agents you are expected to run.

**Step 5 — claim and report, with a stub executor.** Return a canned string
instead of calling a model. Success looks like a run going `QUEUED → RUNNING →
SUCCEEDED` in the dashboard, with your text in the output pane.

**Step 6 — the real executor.** Swap the stub for your model call. Honour
`executionPolicy.timeoutMs` and `maxOutputTokens`.

**Step 7 — leases, cancellation, logs, draining shutdown.** The resilience
layer. This is where most of the real work is.

**Step 8 — key rotation.** Last, because it is the only step that can lock you
out if it is wrong. Write the new key to disk *before* you stop using the old
one, and only delete the old key once a request signed with the new one has
succeeded.

---

## 6. Config the connector needs

```jsonc
{
  "apiBaseUrl": "https://your-api.example.com",
  "connectorId": "9f1c…",              // written by step 2
  "privateKeyPath": "/etc/forgeops/connector.key",
  "maxConcurrentRuns": 4,              // your own cap, on top of each agent's
  "model": { "kind": "ollama", "baseUrl": "http://localhost:11434" },
  "logLevel": "info"
}
```

Everything else — heartbeat interval, lease window, which agents to run — comes
from the server. Do not hard-code them; they are workspace settings an operator
can change.

---

## 7. Failure handling

| Situation | What the connector does |
|---|---|
| `401` on a signed request | Check clock drift **first** — it is the usual cause. Then suspect revocation. Back off exponentially; never hammer. |
| `401` persists with a correct clock | You are probably revoked. Stop claiming, log loudly, alert the operator. |
| `409` on `complete` | Your lease expired and the run was reassigned. Discard the result and move on. Expected, not exceptional. |
| `429` | Respect `Retry-After`. You are over 600 req/min — usually a lease-renew loop that is too eager. |
| Network drops mid-run | Finish locally, retry `complete` with backoff. Expect `409` if the lease expired. |
| Process crashes mid-run | Do nothing on restart. The lease expires and the server requeues or times out the run. |
| Model is down | Report `FAILED` with a clear `errorCode`. Do not hold the run hoping it recovers. |
| Clean shutdown | Heartbeat `draining`, stop claiming, finish in-flight, report, exit. |
| Disk full / key unreadable | Exit non-zero immediately. A connector that cannot sign is not a connector. |

### Back-off

Use exponential back-off with jitter on every retry loop, capped at ~5 minutes.
Without jitter, a fleet of connectors that lose connectivity together will come
back in lockstep and stampede the API.

---

## 8. How to know it works

Test in this order — each level catches what the one below cannot:

**Unit.** The canonical-string builder against fixed vectors. The signature
verifies with the matching public key, and fails with a different one.

**Integration, against a real control plane.**

| Check | What proves it |
|---|---|
| Registration is single use | Second register with the same token → `401` |
| Replay is blocked | Resend a byte-identical signed request → `401` |
| Clock skew is enforced | Sign with a timestamp 10 minutes old → `401` |
| Body is covered | Sign one body, send another → `401` |
| Two connectors never share a run | Run two instances; every run executes exactly once |
| Lease expiry requeues | Claim, then stop renewing; the run returns to QUEUED |
| Cancellation lands | Cancel in the dashboard; the next renew reports `cancelRequested: true` |
| Revocation is immediate | Revoke; the very next request `401`s |

**Soak.** Run it for a day against a trickle of runs. Watch for file descriptor
leaks in the renew loops, memory growth in the work pool, and whether it
survives a laptop sleep/wake (a long clock jump is the realistic version of
"clock drift").

---

## 9. Security checklist

- [ ] Private key `0600`, owned by the service user, never logged, never sent
- [ ] NTP running — drift over 300s breaks every request
- [ ] Nonces random and ≥16 chars, never a counter that resets on restart
- [ ] Request body serialized **once**, hashed, and sent byte-for-byte
- [ ] API base URL pinned in config, never taken from a server response
- [ ] Model output never logged at `info` (it is tenant data)
- [ ] Rotation writes the new key before retiring the old one
- [ ] Run inputs and outputs are not written to disk unless you intend to

---

## 10. Where it meets the rest of the system

- Operators create, enroll and revoke connectors in the dashboard under
  **Connectors** — the enrollment token appears once there.
- An **edge agent** is an agent with `executionTarget: EDGE` assigned to one
  connector. It cannot be published until a connector is assigned.
- Claiming only returns runs whose agent is still `ACTIVE`, so pausing an agent
  stops work that was already queued.
- Everything the connector reports — logs, outcome, token usage — shows up on
  the run detail page exactly like a cloud run.

Read `connector-protocol.md` next for the exact wire format, and
`how-agents-work.md` for how runs reach you in the first place.
