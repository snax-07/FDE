import type { Metadata } from "next"
import Link from "next/link"
import {
  ArrowUpRight,
  CheckCircle2,
  ShieldCheck,
  Workflow,
} from "lucide-react"
import { AgentNetwork } from "@/components/landing/agent-network"
import { LandingCta } from "@/components/landing/landing-cta"
import { ScrollStack } from "@/components/landing/scroll-stack"
import "./landing.css"

export const metadata: Metadata = {
  title: "ForgeOps — an operations control plane for AI agents",
  description:
    "Create, configure, run, monitor and govern AI agents across your whole organization.",
}

const CAPABILITIES = [
  {
    k: "Versioned agents",
    d: "Publish immutable agent versions, roll back in one click and keep every change attributable.",
    icon: "git",
  },
  {
    k: "Any model provider",
    d: "Use OpenAI, Anthropic, Azure, Ollama or any OpenAI-compatible endpoint.",
    icon: "providers",
  },
  {
    k: "Cloud or your hardware",
    d: "Run in the hosted cloud or keep prompts inside your network with a local connector.",
    icon: "targets",
  },
  {
    k: "Human approval gates",
    d: "Pause a workflow at critical moments until an authorized operator makes the call.",
    icon: "gates",
  },
  {
    k: "Permissions that enforce",
    d: "Granular scopes, custom roles and workspace membership enforced by the server.",
    icon: "permissions",
  },
  {
    k: "A verifiable audit trail",
    d: "Hash-chain every change and verify the complete workspace history at any time.",
    icon: "audit",
  },
] as const

const STEPS = [
  {
    n: "01",
    k: "Create a workspace",
    d: "Start with a workspace, invite your team and assign roles.",
  },
  {
    n: "02",
    k: "Connect a model",
    d: "Add a provider, store its key and test the connection.",
  },
  {
    n: "03",
    k: "Build an agent",
    d: "Write instructions, choose a model and publish version one.",
  },
  {
    n: "04",
    k: "Run it and watch",
    d: "Stream execution, approve gates and inspect the audit trail.",
  },
] as const

export default function Landing() {
  return (
    <div className="lp">
      <div className="lp-noise" aria-hidden="true" />

      <header className="lp-nav">
        <Link className="lp-brand" href="/" aria-label="ForgeOps home">
          <span className="lp-brand-mark" aria-hidden="true">
            F
          </span>
          <span className="lp-brand-name">ForgeOps</span>
        </Link>

        <nav className="lp-nav-links" aria-label="Primary">
          <a href="#platform">Platform</a>
          <a href="#how">How it works</a>
          <a href="#open">Open source</a>
        </nav>

        <LandingCta variant="nav" />
      </header>

      <main>
        <section className="lp-hero" aria-labelledby="hero-title">
          <div className="lp-hero-copy">
            <p className="lp-eyebrow">
              <span className="lp-eyebrow-dot" aria-hidden="true" />
              Open source · Multi-tenant · Self-hostable
            </p>
            <h1 id="hero-title">
              The control plane
              <br />
              for <span className="lp-grad">AI agents</span>.
            </h1>
            <p className="lp-lede">
              Give every agent a version, a policy and a place to run. ForgeOps brings
              configuration, permissions, approvals and audit into one calm operating layer.
            </p>
            <LandingCta variant="hero" />
            <div className="lp-proof" aria-label="ForgeOps platform facts">
              <span>
                <CheckCircle2 aria-hidden="true" />
                113 API routes
              </span>
              <span>
                <CheckCircle2 aria-hidden="true" />
                50+ permissions
              </span>
              <span>
                <CheckCircle2 aria-hidden="true" />
                Cloud &amp; edge
              </span>
            </div>
          </div>

          <div className="lp-hero-stage">
            <div className="lp-stage-glow" aria-hidden="true" />
            <div className="lp-stage-window">
              <div className="lp-stage-canvas">
                <AgentNetwork />
                <div className="lp-stage-label lp-stage-label-a">
                  <span>Research agent</span>
                  <small>executing · 1.2s</small>
                </div>
                <div className="lp-stage-label lp-stage-label-b">
                  <span>Approval gate</span>
                  <small>needs operator</small>
                </div>
                <div className="lp-stage-label lp-stage-label-c">
                  <span>Billing agent</span>
                  <small>completed · 402ms</small>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="lp-metrics" aria-label="Platform metrics">
          <div>
            <strong>113</strong>
            <span>API routes</span>
          </div>
          <div>
            <strong>50+</strong>
            <span>granular permissions</span>
          </div>
          <div>
            <strong>2</strong>
            <span>execution targets</span>
          </div>
          <div>
            <strong>1</strong>
            <span>verifiable audit chain</span>
          </div>
        </section>

        <div id="platform">
          <ScrollStack items={CAPABILITIES} />
        </div>

        <section className="lp-section lp-section-how" id="how" aria-labelledby="how-title">
          <div className="lp-section-head">
            <p className="lp-kicker">
              <Workflow aria-hidden="true" />
              OPERATOR LIFECYCLE
            </p>
            <h2 id="how-title">From nothing to a running agent</h2>
            <p>Four steps. The fourth is the one you repeat.</p>
          </div>

          <div className="lp-steps">
            {STEPS.map((step, index) => (
              <article className="lp-step" key={step.n}>
                <div className="lp-step-number">{step.n}</div>
                <div className="lp-step-node" aria-hidden="true">
                  <span />
                </div>
                <div>
                  <h3>{step.k}</h3>
                  <p>{step.d}</p>
                </div>
                {index < STEPS.length - 1 && (
                  <ArrowUpRight className="lp-step-arrow" aria-hidden="true" />
                )}
              </article>
            ))}
          </div>
        </section>

        <section className="lp-section" id="open" aria-labelledby="open-title">
          <div className="lp-open">
            <div className="lp-open-copy">
              <p className="lp-kicker">
                <ShieldCheck aria-hidden="true" />
                MIT LICENSED · POSTGRES BACKED
              </p>
              <h2 id="open-title">Read it. Run it. Change it.</h2>
              <p>
                ForgeOps is open source and runs on your own Postgres. Nothing requires a
                hosted account, and the pieces that hold credentials are documented carefully.
              </p>
              <a
                className="lp-btn lp-btn-primary lp-btn-lg"
                href="https://github.com/snax-07/FDE"
                target="_blank"
                rel="noreferrer noopener"
              >
                <span>View on GitHub</span>
                <ArrowUpRight aria-hidden="true" />
              </a>
            </div>

            <div className="lp-terminal">
              <div className="lp-terminal-top">
                <span>quickstart.sh</span>
                <span>
                  <i aria-hidden="true" />
                  ready
                </span>
              </div>
              <pre aria-label="Quick start commands">
                <code>{`cd apps/cloud
cp .env.example .env
npm install && npm run db:migrate:dev
npm run dev        # API  :8000
npm run worker     # the worker

cd ../dashboard
npm run dev        # UI   :3000`}</code>
              </pre>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <span>ForgeOps — MIT licensed</span>
        <nav aria-label="Footer">
          <Link href="/login">Sign in</Link>
          <Link href="/register">Create a workspace</Link>
          <a href="https://github.com/snax-07/FDE" target="_blank" rel="noreferrer noopener">
            GitHub
          </a>
        </nav>
      </footer>
    </div>
  )
}
