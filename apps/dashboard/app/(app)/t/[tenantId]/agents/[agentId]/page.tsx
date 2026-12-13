"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { use, useState } from "react"
import { PageHeader } from "@/components/app-shell"
import { usePermissions } from "@/hooks/use-permissions"
import { useAgent, useAgentAction, useAgentVersions, useCreateVersion, usePublishVersion } from "@/features/agents"
import { useProviders } from "@/features/providers"
import { useCreateRun } from "@/features/runs"
import { Async, EmptyState, ErrorState, SkeletonTable } from "@/components/ui/states"
import {
  Badge, Button, ConfirmDialog, Field, KeyValue, Modal, Panel, Select, StatusBadge, statusTone,
} from "@/components/ui/primitives"
import { Icon } from "@/components/ui/icons"
import { useToast } from "@/components/ui/toast"
import { userMessage } from "@/lib/api/errors"
import { duration, number, timeAgo } from "@/lib/format"
import type { AgentDetail } from "@/features/agents"
export default function AgentPage({ params }: { params: Promise<{ tenantId: string; agentId: string }> }) {
  const { tenantId, agentId } = use(params)
  const { can } = usePermissions(tenantId)
  const agent = useAgent(tenantId, agentId)

  return (
    <div className="page-wrap">
      <Async query={agent} loadingLabel="Loading agent…">
        {(data) => <AgentView tenantId={tenantId} agent={data} can={can} />}
      </Async>
    </div>
  )
}

function AgentView({ tenantId, agent, can }: { tenantId: string; agent: AgentDetail; can: (...p: never[]) => boolean }) {
  const router = useRouter()
  const toast = useToast()
  const versions = useAgentVersions(tenantId, agent.id)
  const providers = useProviders(tenantId)
  const publish = usePublishVersion(tenantId, agent.id)
  const action = useAgentAction(tenantId, agent.id)
  const newVersion = useCreateVersion(tenantId, agent.id)
  const run = useCreateRun(tenantId, agent.id)

  const [runOpen, setRunOpen] = useState(false)
  const [prompt, setPrompt] = useState("")
  const [versionOpen, setVersionOpen] = useState(false)
  const [archiveOpen, setArchiveOpen] = useState(false)
  const [draft, setDraft] = useState({
    instructions: agent.published?.instructions ?? "",
    modelName: agent.published?.modelName ?? "",
    providerId: agent.published?.provider?.id ?? "",
    temperature: agent.published?.temperature ?? 0.2,
    changeNote: "",
  })

  const archived = agent.status === "ARCHIVED"
  const runnable = agent.status === "ACTIVE" && agent.publishedVersion !== null
  // Mirrors the server's publish-time checks so the reason is visible up front.
  const edgeBlocked = agent.executionTarget === "EDGE" && !agent.connector
  const maxChars = agent.executionPolicy.maxInputChars
  const last7 = agent.stats.last7d
  const total7 = Object.values(last7).reduce((a, b) => a + b, 0)

  async function doAction(a: "pause" | "resume" | "archive") {
    try {
      await action.mutateAsync(a)
      toast.show(a === "archive" ? "Agent archived. Queued runs were cancelled." : `Agent ${a}d.`)
      setArchiveOpen(false)
    } catch (err) {
      toast.show(userMessage(err), "error")
    }
  }

  async function startRun(event: React.FormEvent) {
    event.preventDefault()
    try {
      const created = await run.mutateAsync({ input: { prompt } })
      toast.show("Run queued.")
      setRunOpen(false)
      setPrompt("")
      router.push(`/t/${tenantId}/runs/${created.id}`)
    } catch (err) {
      toast.show(userMessage(err), "error")
    }
  }

  async function saveVersion(event: React.FormEvent) {
    event.preventDefault()
    try {
      const created = await newVersion.mutateAsync({
        instructions: draft.instructions,
        modelName: draft.modelName,
        providerId: agent.executionTarget === "CLOUD" ? draft.providerId : draft.providerId || null,
        temperature: draft.temperature,
        changeNote: draft.changeNote || undefined,
      })
      toast.show(`Version ${created.version} created. Publish it to make it live.`)
      setVersionOpen(false)
    } catch (err) {
      toast.show(userMessage(err), "error")
    }
  }

  return (
    <>
      <PageHeader
        back={{ href: `/t/${tenantId}/agents`, label: "All agents" }}
        eyebrow={<>{agent.executionTarget === "EDGE" ? "Edge agent" : "Cloud agent"} · {agent.slug}</>}
        title={agent.name}
        description={agent.description ?? undefined}
        actions={
          <>
            {runnable && can("RUN_CREATE" as never) ? <Button variant="primary" icon="run" onClick={() => setRunOpen(true)}>Run</Button> : null}
            {runnable ? <Button icon="chat" onClick={() => router.push(`/t/${tenantId}/chat?agent=${agent.id}`)}>Chat</Button> : null}
            {!archived && can("AGENT_UPDATE" as never) ? <Button icon="plus" onClick={() => setVersionOpen(true)}>New version</Button> : null}
            {!archived && agent.status === "ACTIVE" && can("AGENT_UPDATE" as never) ? (
              <Button icon="pause" loading={action.isPending} onClick={() => void doAction("pause")}>Pause</Button>
            ) : null}
            {!archived && agent.status === "PAUSED" && can("AGENT_UPDATE" as never) ? (
              <Button icon="run" loading={action.isPending} onClick={() => void doAction("resume")}>Resume</Button>
            ) : null}
            {!archived && can("AGENT_DELETE" as never) ? (
              <Button variant="danger" icon="archive" onClick={() => setArchiveOpen(true)}>Archive</Button>
            ) : null}
          </>
        }
      />

      <div className="row-wrap" style={{ marginBottom: 14 }}>
        <StatusBadge status={agent.status} />
        {agent.publishedVersion ? <Badge tone="ok">published v{agent.publishedVersion}</Badge> : <Badge tone="warn">never published</Badge>}
        <Badge tone={statusTone(agent.health.state)}>{agent.health.state.toLowerCase().replace(/_/g, " ")}</Badge>
        <span className="dim">{agent.health.reason}</span>
      </div>

      {!runnable && !archived ? (
        <div className="notice warn" style={{ marginBottom: 14 }}>
          <span className="icon"><Icon name="alert" size={17} /></span>
          <div>
            <strong>This agent cannot run yet</strong>
            {agent.status === "PAUSED"
              ? "It is paused — resume it to accept runs again."
              : edgeBlocked
                ? "Assign a connector to this agent, then publish a version."
                : agent.publishedVersion === null
                  ? "Create a version and publish it. Creating is cheap and reversible; publishing is the commitment."
                  : null}
          </div>
        </div>
      ) : null}

      <div className="detail-grid">
        <div className="stack">
          <Panel
            title="Published version"
            icon="file"
            description={agent.published ? `Live since ${timeAgo(agent.published.createdAt)}` : undefined}
            action={!archived && can("AGENT_UPDATE" as never) ? <Button size="compact" icon="edit" onClick={() => setVersionOpen(true)}>New version</Button> : null}
          >
            {agent.published ? (
              <div className="stack" style={{ gap: 12 }}>
                <div className="row-wrap">
                  <Badge tone="ok">v{agent.published.version}</Badge>
                  <Badge tone="muted">{agent.published.modelName}</Badge>
                  {agent.published.provider
                    ? <Badge tone={statusTone(agent.published.provider.status)}>{agent.published.provider.name}</Badge>
                    : <Badge tone="bad">no provider</Badge>}
                  {agent.published.temperature !== null ? <Badge tone="muted">temp {agent.published.temperature}</Badge> : null}
                </div>
                <div>
                  <div className="dim" style={{ fontSize: "var(--t-xs)", fontWeight: 700, letterSpacing: ".07em", marginBottom: 6, textTransform: "uppercase" }}>
                    Instructions
                  </div>
                  <pre className="code-block" style={{ maxHeight: 320 }}>{agent.published.instructions}</pre>
                </div>
              </div>
            ) : (
              <EmptyState
                icon="file"
                title="Nothing published"
                description="Create a version and publish it to make this agent runnable."
                action={!archived && can("AGENT_UPDATE" as never) ? <Button variant="primary" icon="plus" onClick={() => setVersionOpen(true)}>Create version</Button> : null}
              />
            )}
          </Panel>

          <Panel
            title="Versions"
            icon="history"
            description="Immutable — publishing switches which one is live"
            flush
          >
            {versions.isPending ? (
              <SkeletonTable rows={3} cols={4} />
            ) : versions.isError ? (
              <ErrorState error={versions.error} onRetry={() => void versions.refetch()} />
            ) : (versions.data ?? []).length === 0 ? (
              <EmptyState icon="history" title="No versions yet" description="The first version is created with the agent's instructions." />
            ) : (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">Version</th>
                      <th scope="col">Model</th>
                      <th scope="col">Note</th>
                      <th scope="col">Created</th>
                      <th scope="col" className="action-heading" />
                    </tr>
                  </thead>
                  <tbody>
                    {(versions.data ?? []).map((v) => (
                      <tr key={v.version}>
                        <td>
                          <span className="row" style={{ gap: 6 }}>
                            <strong className="mono">v{v.version}</strong>
                            {v.isPublished ? <Badge tone="ok">live</Badge> : null}
                          </span>
                        </td>
                        <td>
                          <div className="cell-primary">{v.modelName}</div>
                          <span className="cell-sub">{v.provider?.name ?? v.modelProvider}</span>
                        </td>
                        <td className="dim">{v.changeNote ?? "—"}</td>
                        <td className="dim">{timeAgo(v.createdAt)}</td>
                        <td>
                          <div className="row-actions">
                            {!v.isPublished && !archived && can("AGENT_PUBLISH" as never) ? (
                              <Button
                                size="compact"
                                loading={publish.isPending}
                                onClick={async () => {
                                  try {
                                    await publish.mutateAsync(v.version)
                                    toast.show(`v${v.version} published.`)
                                  } catch (err) {
                                    toast.show(userMessage(err), "error")
                                  }
                                }}
                              >
                                Publish
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>

        <div className="stack">
          <Panel title="Last 7 days" icon="bolt">
            {total7 === 0 ? (
              <p className="dim">No runs in the last 7 days.</p>
            ) : (
              <div className="stack" style={{ gap: 10 }}>
                {Object.entries(last7).map(([status, count]) => (
                  <div key={status}>
                    <div className="row spread" style={{ marginBottom: 5 }}>
                      <StatusBadge status={status} />
                      <strong className="num">{number(count)}</strong>
                    </div>
                    <div className="meter">
                      <i
                        className={statusTone(status) === "bad" ? "bad" : statusTone(status) === "ok" ? "good" : "warn"}
                        style={{ width: `${(count / total7) * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="Details" icon="info">
            <KeyValue
              rows={[
                { k: "Average latency", v: duration(agent.stats.avgLatencyMs) },
                { k: "Tokens in / out", v: `${number(agent.stats.tokens.prompt)} / ${number(agent.stats.tokens.completion)}` },
                { k: "Runs on", v: agent.executionTarget === "EDGE" ? "Your hardware (edge)" : "ForgeOps cloud" },
                agent.connector
                  ? {
                      k: "Connector",
                      v: (
                        <Link href={`/t/${tenantId}/connectors/${agent.connector.id}`} className="text-button">
                          {agent.connector.name}<Icon name="arrowRight" size={13} />
                        </Link>
                      ),
                    }
                  : false,
                { k: "Max concurrent runs", v: number(agent.executionPolicy.maxConcurrentRuns) },
                { k: "Timeout", v: duration(agent.executionPolicy.timeoutMs) },
                { k: "Max input", v: `${number(agent.executionPolicy.maxInputChars)} chars` },
                { k: "Max output", v: `${number(agent.executionPolicy.maxOutputTokens)} tokens` },
                { k: "Retries", v: number(agent.executionPolicy.maxRetries) },
                { k: "Created", v: timeAgo(agent.createdAt) },
              ]}
            />
          </Panel>
        </div>
      </div>

      <Modal
        open={runOpen}
        onClose={() => setRunOpen(false)}
        title={`Run ${agent.name}`}
        description={`Using published v${agent.publishedVersion}.`}
        actions={
          <>
            <Button onClick={() => setRunOpen(false)}>Cancel</Button>
            <Button variant="primary" icon="run" loading={run.isPending} onClick={startRun} disabled={!prompt.trim() || prompt.length > maxChars}>
              Start run
            </Button>
          </>
        }
      >
        <form onSubmit={startRun}>
          <Field
            label="Input"
            required
            error={prompt.length > maxChars ? `This agent accepts at most ${maxChars.toLocaleString()} characters.` : undefined}
            hint={`${prompt.length.toLocaleString()} / ${maxChars.toLocaleString()} characters`}
          >
            <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={8} autoFocus />
          </Field>
        </form>
      </Modal>

      <Modal
        open={versionOpen}
        onClose={() => setVersionOpen(false)}
        wide
        title="New version"
        description="Versions are immutable. This creates a draft you can publish when you are ready."
        actions={
          <>
            <Button onClick={() => setVersionOpen(false)}>Cancel</Button>
            <Button variant="primary" loading={newVersion.isPending} onClick={saveVersion}>Create version</Button>
          </>
        }
      >
        <form onSubmit={saveVersion} className="stack">
          <div className="form-grid">
            {agent.executionTarget === "CLOUD" ? (
              <Field label="Model provider" required>
                <Select value={draft.providerId} onChange={(e) => setDraft({ ...draft, providerId: e.target.value })} required chevron={false}>
                  <option value="">Select…</option>
                  {(providers.data ?? []).filter((p) => p.isEnabled).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </Select>
              </Field>
            ) : null}
            <Field label="Model" required hint="The model id as the provider names it">
              <input value={draft.modelName} onChange={(e) => setDraft({ ...draft, modelName: e.target.value })} required />
            </Field>
            <Field label={`Temperature — ${draft.temperature}`} hint="Lower is more deterministic">
              <input type="range" min={0} max={2} step={0.1} value={draft.temperature} onChange={(e) => setDraft({ ...draft, temperature: Number(e.target.value) })} />
            </Field>
            <Field label="Instructions" required>
              <textarea
                className="code"
                value={draft.instructions}
                onChange={(e) => setDraft({ ...draft, instructions: e.target.value })}
                rows={11}
                required
                maxLength={20_000}
              />
            </Field>
            <Field label="Change note">
              <input value={draft.changeNote} onChange={(e) => setDraft({ ...draft, changeNote: e.target.value })} maxLength={200} placeholder="What changed and why" />
            </Field>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        onConfirm={() => void doAction("archive")}
        busy={action.isPending}
        title={`Archive ${agent.name}?`}
        confirmLabel="Archive permanently"
        phrase={agent.slug}
        description={
          <>
            Archiving is permanent. Queued runs are cancelled and running ones are asked to stop. The agent cannot be
            edited, published or resumed afterwards — runs already finished are kept for the audit trail.
          </>
        }
      />
    </>
  )
}
