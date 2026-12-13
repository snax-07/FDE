import Link from "next/link"
import { Suspense } from "react"

const tabs = [
  { id: "overview", label: "Overview", icon: "◫" },
  { id: "instructions", label: "Instructions", icon: "≡" },
  { id: "knowledge", label: "Knowledge", icon: "▤" },
  { id: "tools", label: "Tools", icon: "⌘" },
  { id: "activity", label: "Activity", icon: "↗" },
] as const

type AgentTab = (typeof tabs)[number]["id"]

const knowledgeDocument = {
  name: "support-playbook.pdf",
  kind: "PDF document",
  size: "1.8 MB",
  updatedAt: "Dec 2, 2026",
  description:
    "A sample support guide covering response tone, refunds, order status, and escalation steps.",
}

const sampleInstructions = `You are a helpful customer support assistant.

Answer using the approved support knowledge provided to you. Be clear, calm, and concise. If a request needs account access or falls outside the support guide, explain the next step and escalate it to a human teammate. Never invent policies or promise an outcome you cannot verify.`

const sampleTools = [
  {
    name: "Search knowledge",
    category: "Knowledge",
    description: "Find relevant answers in the connected support document.",
  },
  {
    name: "Look up order",
    category: "Orders",
    description: "Retrieve an order status using a customer-provided order ID.",
  },
  {
    name: "Create escalation",
    category: "Support",
    description: "Prepare a handoff for a support teammate when human help is needed.",
  },
]

const sampleActivity = [
  { title: "Instructions updated", detail: "System instructions saved", when: "Today · 10:42 AM" },
  { title: "Knowledge source connected", detail: knowledgeDocument.name, when: "Yesterday · 4:18 PM" },
  { title: "Agent created", detail: "Draft created by Morgan Lee", when: "Dec 2 · 9:05 AM" },
]

function isAgentTab(value: string | null): value is AgentTab {
  return tabs.some((tab) => tab.id === value)
}

type AgentPageProps = {
  params: Promise<{ id: string; agentId: string }>
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}

export default function AgentPage(props: AgentPageProps) {
  return (
    <Suspense fallback={<AgentPageLoading />}>
      <AgentPageContent {...props} />
    </Suspense>
  )
}

function AgentPageLoading() {
  return (
    <main className="agent-page">
      <style>{styles}</style>
      <div className="agent-shell">
        <p>Loading agent workspace...</p>
      </div>
    </main>
  )
}

async function AgentPageContent({
  params,
  searchParams,
}: AgentPageProps) {
  const [routeParams, query] = await Promise.all([params, searchParams])
  const requestedTab = typeof query.tab === "string" ? query.tab : null
  const activeTab = isAgentTab(requestedTab) ? requestedTab : "overview"
  const tenantId = routeParams.id
  const agentId = routeParams.agentId
  const tenantHref = `/dashboard/tenant/${encodeURIComponent(tenantId)}`
  const agentHref = `/dashboard/tenant/${encodeURIComponent(tenantId)}/agents/${encodeURIComponent(agentId)}`

  return (
    <main className="agent-page">
      <style>{styles}</style>
      <div className="agent-shell">
        <header className="agent-topbar">
          <Link className="agent-back" href={tenantHref}>
            <span aria-hidden="true">←</span>
            <span>Back to tenant</span>
          </Link>
          <div className="agent-breadcrumb" aria-label="Breadcrumb">
            <span>Tenant workspace</span>
            <span aria-hidden="true">/</span>
            <span>Agents</span>
            <span aria-hidden="true">/</span>
            <strong>Agent Studio</strong>
          </div>
          <span className="agent-environment">
            <i aria-hidden="true" />
            Sample workspace
          </span>
        </header>

        <section className="agent-heading">
          <div className="agent-heading-copy">
            <div className="agent-avatar" aria-hidden="true">✦</div>
            <div className="agent-title">
              <div className="agent-kicker">AGENT STUDIO <span>·</span> {agentId}</div>
              <h1>Customer Support Agent</h1>
              <p>Configure how this agent responds, what it knows, and which tools it can use.</p>
            </div>
          </div>
          <div className="agent-heading-actions">
            <span className="agent-status"><i aria-hidden="true" /> Draft</span>
            <Link className="agent-button agent-button-primary" href={`${agentHref}?tab=activity`}>
              View activity <span aria-hidden="true">↗</span>
            </Link>
          </div>
        </section>

        <nav className="agent-tabs" aria-label="Agent sections">
          {tabs.map((tab) => (
            <Link
              key={tab.id}
              className={`agent-tab${activeTab === tab.id ? " is-active" : ""}`}
              href={`${agentHref}?tab=${tab.id}`}
              aria-current={activeTab === tab.id ? "page" : undefined}
            >
              <span className="agent-tab-icon" aria-hidden="true">{tab.icon}</span>
              {tab.label}
              {tab.id === "knowledge" && <span className="agent-tab-count">1</span>}
            </Link>
          ))}
        </nav>

        <div className="agent-content">
          {activeTab === "overview" && (
            <>
              <section className="agent-welcome agent-card">
                <div className="agent-welcome-copy">
                  <span className="agent-eyebrow">YOUR AGENT WORKSPACE</span>
                  <h2>Make this agent yours.</h2>
                  <p>
                    Add clear instructions, connect trusted knowledge, and choose the tools this
                    agent needs to help your team.
                  </p>
                  <Link className="agent-button agent-button-primary" href={`${agentHref}?tab=instructions`}>
                    Configure instructions <span aria-hidden="true">→</span>
                  </Link>
                </div>
                <div className="agent-welcome-art" aria-hidden="true">
                  <div className="agent-orbit agent-orbit-one" />
                  <div className="agent-orbit agent-orbit-two" />
                  <div className="agent-orbit-core">✦</div>
                  <span className="agent-orbit-node agent-node-one">≡</span>
                  <span className="agent-orbit-node agent-node-two">⌘</span>
                  <span className="agent-orbit-node agent-node-three">▤</span>
                </div>
              </section>

              <section className="agent-summary-grid" aria-label="Agent configuration summary">
                <Link className="agent-summary-card agent-card" href={`${agentHref}?tab=instructions`}>
                  <span className="agent-summary-icon violet">≡</span>
                  <span className="agent-summary-copy">
                    <strong>Instructions</strong>
                    <small>Define your agent’s role and response style.</small>
                  </span>
                  <span className="agent-summary-arrow" aria-hidden="true">→</span>
                </Link>
                <Link className="agent-summary-card agent-card" href={`${agentHref}?tab=knowledge`}>
                  <span className="agent-summary-icon blue">▤</span>
                  <span className="agent-summary-copy">
                    <strong>Knowledge</strong>
                    <small>1 sample source connected</small>
                  </span>
                  <span className="agent-summary-arrow" aria-hidden="true">→</span>
                </Link>
                <Link className="agent-summary-card agent-card" href={`${agentHref}?tab=tools`}>
                  <span className="agent-summary-icon amber">⌘</span>
                  <span className="agent-summary-copy">
                    <strong>Tools</strong>
                    <small>Review the tools available to this agent.</small>
                  </span>
                  <span className="agent-summary-arrow" aria-hidden="true">→</span>
                </Link>
              </section>

              <section className="agent-lower-grid">
                <div className="agent-card agent-details">
                  <div className="agent-section-heading">
                    <div><h2>Agent details</h2><p>Identity and current configuration</p></div>
                    <span className="agent-status"><i aria-hidden="true" /> Draft</span>
                  </div>
                  <dl className="agent-detail-list">
                    <div><dt>Agent ID</dt><dd className="agent-mono">{agentId}</dd></div>
                    <div><dt>Model</dt><dd>ForgeOps Default</dd></div>
                    <div><dt>Knowledge sources</dt><dd>1 sample document</dd></div>
                    <div><dt>Last updated</dt><dd>Dec 2, 2026</dd></div>
                  </dl>
                </div>
                <div className="agent-card agent-next-steps">
                  <div className="agent-section-heading">
                    <div><h2>Suggested next steps</h2><p>Prepare your agent for a first run</p></div>
                  </div>
                  <ol className="agent-checklist">
                    <li><span className="agent-check">✓</span><span><strong>Review instructions</strong><small>Check the agent’s behavior and boundaries.</small></span><Link href={`${agentHref}?tab=instructions`} aria-label="Review instructions">→</Link></li>
                    <li><span className="agent-check">✓</span><span><strong>Verify knowledge</strong><small>Confirm the source is relevant and current.</small></span><Link href={`${agentHref}?tab=knowledge`} aria-label="Verify knowledge">→</Link></li>
                    <li><span className="agent-check agent-check-pending">3</span><span><strong>Review available tools</strong><small>Make sure each tool fits the use case.</small></span><Link href={`${agentHref}?tab=tools`} aria-label="Review tools">→</Link></li>
                  </ol>
                </div>
              </section>
            </>
          )}

          {activeTab === "instructions" && (
            <section className="agent-card agent-panel">
              <div className="agent-section-heading">
                <div>
                  <span className="agent-eyebrow">BEHAVIOR</span>
                  <h2>System instructions</h2>
                  <p>These sample instructions describe how the agent should respond.</p>
                </div>
                <span className="agent-readonly">Sample configuration</span>
              </div>
              <pre className="agent-instructions">{sampleInstructions}</pre>
              <div className="agent-note"><span aria-hidden="true">i</span><p>This is demonstration content. Connect your agent configuration service to save live changes.</p></div>
            </section>
          )}

          {activeTab === "knowledge" && (
            <section className="agent-card agent-panel">
              <div className="agent-section-heading agent-knowledge-heading">
                <div>
                  <span className="agent-eyebrow">REFERENCE MATERIAL</span>
                  <h2>Knowledge sources <span className="agent-inline-count">1</span></h2>
                  <p>One sample document is included to show how connected knowledge appears.</p>
                </div>
                <span className="agent-readonly">Sample data</span>
              </div>
              <article className="agent-document">
                <div className="agent-document-icon" aria-hidden="true">PDF</div>
                <div className="agent-document-copy">
                  <strong>{knowledgeDocument.name}</strong>
                  <p>{knowledgeDocument.description}</p>
                  <div className="agent-document-meta">
                    <span>{knowledgeDocument.kind}</span><i>·</i>
                    <span>{knowledgeDocument.size}</span><i>·</i>
                    <span>Updated {knowledgeDocument.updatedAt}</span>
                  </div>
                </div>
                <span className="agent-source-status"><i aria-hidden="true" /> Connected</span>
              </article>
              <div className="agent-note"><span aria-hidden="true">i</span><p>Knowledge content is sample data and is not uploaded or searchable.</p></div>
            </section>
          )}

          {activeTab === "tools" && (
            <section className="agent-card agent-panel">
              <div className="agent-section-heading">
                <div>
                  <span className="agent-eyebrow">CAPABILITIES</span>
                  <h2>Available tools <span className="agent-inline-count">{sampleTools.length}</span></h2>
                  <p>Sample capabilities the agent could use while handling a request.</p>
                </div>
                <span className="agent-readonly">Sample configuration</span>
              </div>
              <div className="agent-tool-list">
                {sampleTools.map((tool) => (
                  <article className="agent-tool" key={tool.name}>
                    <span className="agent-tool-icon" aria-hidden="true">⌘</span>
                    <div className="agent-tool-copy">
                      <strong>{tool.name}</strong>
                      <p>{tool.description}</p>
                    </div>
                    <span className="agent-tool-category">{tool.category}</span>
                    <span className="agent-enabled"><i aria-hidden="true" /> Enabled</span>
                  </article>
                ))}
              </div>
              <div className="agent-note"><span aria-hidden="true">i</span><p>Tools are illustrative only; no external actions are connected in this demo.</p></div>
            </section>
          )}

          {activeTab === "activity" && (
            <section className="agent-card agent-panel">
              <div className="agent-section-heading">
                <div>
                  <span className="agent-eyebrow">CHANGE HISTORY</span>
                  <h2>Recent activity</h2>
                  <p>A short sample timeline for this agent.</p>
                </div>
                <span className="agent-readonly">Sample data</span>
              </div>
              <ol className="agent-activity-list">
                {sampleActivity.map((item, index) => (
                  <li className="agent-activity-item" key={item.title}>
                    <span className={`agent-activity-marker${index === 0 ? " is-current" : ""}`} aria-hidden="true">
                      {index === 0 ? "•" : ""}
                    </span>
                    <div className="agent-activity-copy">
                      <strong>{item.title}</strong>
                      <p>{item.detail}</p>
                    </div>
                    <time>{item.when}</time>
                  </li>
                ))}
              </ol>
            </section>
          )}

          <footer className="agent-footer">
            <span>Agent Studio <span aria-hidden="true">·</span> Sample workspace</span>
            <Link href={tenantHref}>Return to tenant workspace <span aria-hidden="true">→</span></Link>
          </footer>
        </div>
      </div>
    </main>
  )
}

const styles = `
.agent-page{--agent-ink:#191a1c;--agent-muted:#74777e;--agent-line:#e9e9e7;--agent-soft:#f7f7f5;min-height:100vh;background:#f7f6f3;color:var(--agent-ink);font-family:var(--font-sans,Inter,"Segoe UI",Arial,sans-serif);font-size:13px}
.agent-page *{box-sizing:border-box}
.agent-shell{max-width:1220px;margin:0 auto;padding:0 40px}
.agent-topbar{min-height:65px;display:flex;align-items:center;gap:25px;border-bottom:1px solid #e8e7e4}
.agent-back{display:inline-flex;align-items:center;gap:8px;color:#55585d;font-size:12px;text-decoration:none;white-space:nowrap}
.agent-back span:first-child{font-size:17px}
.agent-back:hover,.agent-footer a:hover{color:#111}
.agent-breadcrumb{display:flex;align-items:center;gap:10px;color:#92949a;font-size:11px;min-width:0}
.agent-breadcrumb strong{color:#414348;font-weight:600}
.agent-environment{display:inline-flex;align-items:center;gap:7px;margin-left:auto;color:#777a80;font-size:10px;white-space:nowrap}
.agent-environment i,.agent-status i,.agent-source-status i,.agent-enabled i{display:inline-block;width:7px;height:7px;border-radius:50%;background:#a5a6a8}
.agent-heading{display:flex;justify-content:space-between;align-items:center;gap:20px;padding:31px 0 25px}
.agent-heading-copy{display:flex;align-items:center;gap:15px;min-width:0}
.agent-avatar{height:48px;width:48px;display:grid;place-items:center;flex:0 0 auto;background:#ebe8ff;border:1px solid #ddd8ff;border-radius:14px;color:#6654c7;font-size:22px}
.agent-title{min-width:0}
.agent-kicker,.agent-eyebrow{display:block;color:#85878d;font-size:9px;font-weight:700;letter-spacing:1.05px;text-transform:uppercase}
.agent-kicker span{padding:0 5px;color:#c3c4c6}
.agent-title h1{margin:6px 0 5px;font-size:25px;line-height:1.2;letter-spacing:-.7px;font-weight:650;color:#191a1c}
.agent-title p{margin:0;color:#777a80;font-size:12px;line-height:1.55}
.agent-heading-actions{display:flex;align-items:center;gap:12px;flex:0 0 auto}
.agent-status,.agent-source-status,.agent-enabled{display:inline-flex;align-items:center;gap:7px;border:1px solid #e6e6e3;border-radius:20px;padding:7px 10px;color:#777a80;background:#fff;font-size:10px;white-space:nowrap}
.agent-status i{background:#d89d39;box-shadow:0 0 0 3px #fff3dc}
.agent-button{min-height:36px;padding:0 13px;border:1px solid #dededb;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;gap:8px;text-decoration:none;font-size:11px;font-weight:600;white-space:nowrap;transition:background .15s,border-color .15s}
.agent-button-primary{background:#171819;border-color:#171819;color:#fff}
.agent-button-primary:hover{background:#343638;border-color:#343638}
.agent-tabs{display:flex;align-items:stretch;gap:6px;border-bottom:1px solid #e6e5e2;overflow-x:auto;scrollbar-width:thin}
.agent-tab{position:relative;display:inline-flex;flex:0 0 auto;align-items:center;gap:8px;min-height:48px;padding:0 13px;color:#73767d;text-decoration:none;font-size:11px;font-weight:550;white-space:nowrap}
.agent-tab:hover{color:#252629}
.agent-tab.is-active{color:#1d1e20}
.agent-tab.is-active:after{position:absolute;right:11px;bottom:-1px;left:11px;height:2px;background:#1d1e20;content:""}
.agent-tab-icon{font-size:14px;color:#878990}
.agent-tab.is-active .agent-tab-icon{color:#292a2d}
.agent-tab-count,.agent-inline-count{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:#f0f0ee;color:#62656a;font-size:9px;font-weight:600}
.agent-content{padding-top:23px}
.agent-card{background:#fff;border:1px solid #e9e8e5;border-radius:10px;box-shadow:0 2px 6px rgba(30,30,30,.025)}
.agent-welcome{position:relative;display:flex;align-items:center;justify-content:space-between;min-height:228px;overflow:hidden;padding:28px 34px}
.agent-welcome-copy{position:relative;z-index:1;max-width:540px}
.agent-welcome-copy h2{margin:9px 0 8px;font-size:22px;letter-spacing:-.55px;line-height:1.25}
.agent-welcome-copy p{max-width:495px;margin:0 0 18px;color:#777a80;font-size:12px;line-height:1.65}
.agent-welcome-art{position:relative;width:245px;height:180px;flex:0 0 auto;margin-right:28px}
.agent-orbit{position:absolute;left:50%;top:50%;border:1px solid #e4e0fa;border-radius:50%;transform:translate(-50%,-50%) rotate(-24deg)}
.agent-orbit-one{width:205px;height:113px}
.agent-orbit-two{width:155px;height:178px;transform:translate(-50%,-50%) rotate(54deg)}
.agent-orbit-core{position:absolute;left:50%;top:50%;display:grid;place-items:center;width:53px;height:53px;border-radius:17px;background:#eeeaff;color:#6b59cb;font-size:25px;transform:translate(-50%,-50%);box-shadow:0 5px 15px rgba(95,78,194,.11)}
.agent-orbit-node{position:absolute;display:grid;place-items:center;width:29px;height:29px;border:1px solid #eceaf2;border-radius:9px;background:white;color:#7772a5;font-size:13px;box-shadow:0 4px 12px rgba(25,25,25,.06)}
.agent-node-one{left:29px;top:33px}.agent-node-two{right:13px;top:70px}.agent-node-three{left:70px;bottom:2px}
.agent-summary-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:13px;margin-top:14px}
.agent-summary-card{display:flex;align-items:center;gap:12px;min-height:83px;padding:15px;text-decoration:none;color:inherit;transition:border-color .15s,transform .15s}
.agent-summary-card:hover{border-color:#d6d3e2;transform:translateY(-1px)}
.agent-summary-icon{display:grid;place-items:center;width:35px;height:35px;flex:0 0 auto;border-radius:9px;font-size:16px}
.agent-summary-icon.violet{background:#f1eeff;color:#6d5bd0}.agent-summary-icon.blue{background:#edf5ff;color:#4e82be}.agent-summary-icon.amber{background:#fff5e7;color:#b78436}
.agent-summary-copy{display:flex;flex-direction:column;gap:5px;min-width:0;flex:1}
.agent-summary-copy strong{font-size:11px;font-weight:650}
.agent-summary-copy small{color:#85878d;font-size:10px;line-height:1.45}
.agent-summary-arrow{color:#999ba0;font-size:14px}
.agent-lower-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;margin-top:14px}
.agent-details,.agent-next-steps{padding:18px 19px}
.agent-section-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:15px}
.agent-section-heading h2{margin:0;color:#28292c;font-size:14px;font-weight:650;letter-spacing:-.15px}
.agent-section-heading p{margin:5px 0 0;color:#85878d;font-size:10px;line-height:1.5}
.agent-section-heading .agent-eyebrow{margin-bottom:7px}
.agent-section-heading>.agent-status{margin-top:-2px}
.agent-detail-list{margin:15px 0 0}
.agent-detail-list>div{display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-top:1px solid #f0f0ee}
.agent-detail-list dt{color:#85878d;font-size:10px}
.agent-detail-list dd{margin:0;text-align:right;color:#414348;font-size:10px;font-weight:550}
.agent-mono{max-width:60%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.agent-checklist{list-style:none;padding:0;margin:13px 0 0}
.agent-checklist li{display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid #f0f0ee}
.agent-check{display:grid;place-items:center;flex:0 0 auto;width:19px;height:19px;border-radius:50%;background:#edf8f2;color:#388a65;font-size:10px;font-weight:700}
.agent-check-pending{background:#f4f4f2;color:#81838a}
.agent-checklist li>span:nth-child(2){display:flex;flex:1;min-width:0;flex-direction:column;gap:3px}
.agent-checklist strong{font-size:10px;font-weight:600}
.agent-checklist small{color:#898b91;font-size:9px;line-height:1.4}
.agent-checklist a{display:grid;place-items:center;width:25px;height:25px;border-radius:5px;color:#82848a;text-decoration:none}
.agent-checklist a:hover{background:#f4f4f2;color:#242528}
.agent-panel{padding:24px}
.agent-panel>.agent-section-heading{margin-bottom:20px}
.agent-readonly{display:inline-flex;align-items:center;min-height:25px;padding:0 9px;border:1px solid #ebebe8;border-radius:5px;background:#fbfbfa;color:#777a80;font-size:9px;white-space:nowrap}
.agent-instructions{margin:0;padding:19px 20px;white-space:pre-wrap;overflow-wrap:anywhere;border:1px solid #ecebe8;border-radius:8px;background:#fafaf9;color:#3d3f43;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;line-height:1.8}
.agent-note{display:flex;align-items:flex-start;gap:9px;margin-top:17px;padding:11px 12px;border:1px solid #eeeafc;border-radius:7px;background:#fbfaff}
.agent-note>span{display:grid;place-items:center;flex:0 0 auto;width:15px;height:15px;border-radius:50%;background:#ece8ff;color:#6c5acb;font-family:Georgia,serif;font-size:10px;font-style:italic}
.agent-note p{margin:0;color:#797783;font-size:10px;line-height:1.55}
.agent-inline-count{margin-left:4px;vertical-align:2px}
.agent-document{display:flex;align-items:center;gap:15px;padding:16px;border:1px solid #ecebe8;border-radius:8px;background:#fdfdfc}
.agent-document-icon{display:grid;place-items:center;width:43px;height:48px;flex:0 0 auto;border:1px solid #f1dada;border-radius:6px;background:#fff7f6;color:#bc6560;font-size:9px;font-weight:750;letter-spacing:.3px}
.agent-document-copy{min-width:0;flex:1}
.agent-document-copy strong{font-size:11px;font-weight:650}
.agent-document-copy p{margin:5px 0 8px;color:#777a80;font-size:10px;line-height:1.5}
.agent-document-meta{display:flex;align-items:center;gap:7px;flex-wrap:wrap;color:#92949a;font-size:9px}
.agent-document-meta i{font-style:normal;color:#c1c2c3}
.agent-source-status{border-color:#e4eee7;background:#f7fcf8;color:#538166}
.agent-source-status i,.agent-enabled i{background:#4b9b70}
.agent-tool-list{border-top:1px solid #efefed}
.agent-tool{display:flex;align-items:center;gap:13px;min-height:75px;border-bottom:1px solid #efefed}
.agent-tool-icon{display:grid;place-items:center;width:34px;height:34px;flex:0 0 auto;border-radius:8px;background:#f3f1ff;color:#6b5ac9;font-size:15px}
.agent-tool-copy{min-width:0;flex:1}
.agent-tool-copy strong{font-size:11px;font-weight:650}
.agent-tool-copy p{margin:4px 0 0;color:#85878d;font-size:10px;line-height:1.45}
.agent-tool-category{padding:5px 8px;border-radius:4px;background:#f3f3f1;color:#777a80;font-size:9px;white-space:nowrap}
.agent-enabled{border:0;background:transparent;color:#5a8268;padding-right:0}
.agent-enabled i{width:6px;height:6px}
.agent-activity-list{list-style:none;margin:0;padding:0}
.agent-activity-item{position:relative;display:flex;align-items:flex-start;gap:13px;min-height:73px;padding:15px 2px;border-top:1px solid #efefed}
.agent-activity-marker{position:relative;display:grid;place-items:center;width:19px;height:19px;flex:0 0 auto;border:1px solid #e6e6e3;border-radius:50%;background:#fff;color:#6c5acb;font-size:18px;line-height:10px}
.agent-activity-marker.is-current{border-color:#e7e1ff;background:#f1eeff}
.agent-activity-copy{min-width:0;flex:1}
.agent-activity-copy strong{font-size:11px;font-weight:600}
.agent-activity-copy p{margin:5px 0 0;color:#85878d;font-size:10px}
.agent-activity-item time{color:#92949a;font-size:9px;white-space:nowrap}
.agent-footer{display:flex;justify-content:space-between;align-items:center;gap:15px;padding:22px 2px 25px;color:#92949a;font-size:9px}
.agent-footer a{color:#686a70;text-decoration:none}
.agent-footer a span{padding-left:4px}
@media(max-width:850px){.agent-shell{padding:0 24px}.agent-welcome-art{margin-right:0}.agent-lower-grid{grid-template-columns:1fr}}
@media(max-width:620px){.agent-shell{padding:0 16px}.agent-topbar{min-height:56px;gap:12px}.agent-breadcrumb{display:none}.agent-heading{align-items:flex-start;flex-direction:column;padding:23px 0 18px}.agent-heading-copy{align-items:flex-start}.agent-avatar{width:41px;height:41px;border-radius:12px}.agent-title h1{font-size:21px}.agent-title p{font-size:11px}.agent-heading-actions{width:100%;justify-content:space-between}.agent-tabs{margin-right:-16px;padding-right:16px}.agent-tab{padding:0 10px;min-height:45px}.agent-content{padding-top:15px}.agent-welcome{min-height:0;padding:22px}.agent-welcome-art{display:none}.agent-welcome-copy h2{font-size:20px}.agent-summary-grid{grid-template-columns:1fr;gap:9px;margin-top:10px}.agent-summary-card{min-height:70px}.agent-lower-grid{gap:10px;margin-top:10px}.agent-details,.agent-next-steps{padding:16px}.agent-panel{padding:18px 15px}.agent-section-heading{gap:9px}.agent-readonly{font-size:8px;padding:0 7px}.agent-document{align-items:flex-start;gap:10px;padding:12px}.agent-document-icon{width:36px;height:42px}.agent-source-status{align-self:flex-start;padding:6px 7px;font-size:9px}.agent-tool{gap:9px;flex-wrap:wrap;padding:12px 0}.agent-tool-copy{flex-basis:calc(100% - 48px)}.agent-tool-category{margin-left:43px}.agent-enabled{margin-left:auto}.agent-activity-item{gap:9px;flex-wrap:wrap}.agent-activity-item time{width:calc(100% - 29px);margin-left:28px;margin-top:-7px}.agent-footer{align-items:flex-start;flex-direction:column;padding-bottom:20px}}
@media(prefers-reduced-motion:reduce){.agent-page *{scroll-behavior:auto!important;animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}
`