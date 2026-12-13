"use client"

import React, { useState, useEffect, useRef } from "react"

export default function HomePage() {
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 })
  const containerRef = useRef<HTMLDivElement>(null)
  const [copied, setCopied] = useState(false)

  // Senior Frontend Engineer touch: subtle 3D mouse parallax response
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!containerRef.current) return
      const rect = containerRef.current.getBoundingClientRect()
      const x = (e.clientX - rect.left) / rect.width - 0.5
      const y = (e.clientY - rect.top) / rect.height - 0.5
      setMousePos({ x, y })
    }
    window.addEventListener("mousemove", handleMouseMove)
    return () => window.removeEventListener("mousemove", handleMouseMove)
  }, [])

  const copyInstallCommand = () => {
    navigator.clipboard.writeText("git clone https://github.com/forgeops/cloud.git && cd cloud && npm install")
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div ref={containerRef} className="min-h-screen bg-[#FFFFFF] text-[#111111] font-['Inter',sans-serif] selection:bg-black selection:text-white antialiased overflow-x-hidden">
      
      {/* Top Open Source Banner */}
      <div className="bg-[#111111] text-white px-4 py-2 text-center text-xs font-mono flex items-center justify-center space-x-3">
        <span className="bg-emerald-500/20 text-emerald-400 px-2 py-0.5 rounded-full text-[10px] font-semibold border border-emerald-500/30">v0.1.0-beta</span>
        <span className="hidden sm:inline">ForgeOps Cloud is open source under MIT License.</span>
        <a href="https://github.com" target="_blank" rel="noreferrer" className="underline hover:text-emerald-400 transition-colors">Star on GitHub →</a>
      </div>

      {/* Responsive Navigation */}
      <nav className="border-b border-[#EAEAEA] bg-white/80 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-20 flex items-center justify-between">
          <div className="flex items-center space-x-3 group cursor-pointer">
            <div className="w-10 h-10 rounded-xl bg-[#111111] text-white flex items-center justify-center font-bold tracking-wider shadow-sm transition-transform duration-300 group-hover:scale-105">
              F
            </div>
            <div>
              <span className="font-bold text-base tracking-tight text-[#111111] block leading-none">ForgeOps</span>
              <span className="text-[10px] font-mono font-medium text-[#777777] uppercase tracking-wider">Cloud Control Plane</span>
            </div>
          </div>

          <div className="hidden lg:flex items-center space-x-8 text-sm font-medium text-[#555555]">
            <a href="#vision" className="hover:text-[#111111] transition-colors">Architecture</a>
            <a href="#phases" className="hover:text-[#111111] transition-colors">14 Build Phases</a>
            <a href="#features" className="hover:text-[#111111] transition-colors">Capabilities</a>
            <a href="https://github.com" target="_blank" rel="noreferrer" className="hover:text-[#111111] transition-colors flex items-center space-x-1.5">
              <i className="fa-brands fa-github text-base"></i>
              <span>GitHub</span>
            </a>
          </div>

          <div className="flex items-center space-x-3 sm:space-x-4">
            <a 
              href="/login" 
              className="text-sm font-medium text-[#555555] hover:text-[#111111] px-3 py-2 transition-colors"
            >
              Sign In
            </a>
            <a 
              href="/register" 
              className="text-sm font-medium bg-[#111111] hover:bg-[#262626] text-white px-4 sm:px-5 py-2.5 rounded-full shadow-sm transition-all duration-200 hover:shadow-md"
            >
              Get Started
            </a>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative pt-20 sm:pt-32 pb-16 sm:pb-24 px-4 sm:px-8">
        <div className="max-w-5xl mx-auto text-center space-y-6 sm:space-y-8">
          
          <div className="inline-flex items-center space-x-2 px-3.5 py-1.5 rounded-full border border-[#E0E0E0] bg-[#FAFAFA] text-[#444444] text-xs font-medium shadow-xs">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>TypeScript • Fastify • PostgreSQL • Zod</span>
          </div>

          <h1 className="text-4xl sm:text-6xl lg:text-7xl font-bold tracking-tight text-[#111111] leading-[1.1]">
            The secure backend brain for corporate AI assistants.
          </h1>

          <p className="max-w-2xl mx-auto text-base sm:text-lg text-[#555555] font-normal leading-relaxed">
            Coordinate AI models, enforce strict multi-tenant isolation, safely execute approved tools, and bridge private systems via Edge Connectors.
          </p>

          {/* Quick Install Bar (Open Source Vibe) */}
          <div className="max-w-md mx-auto bg-[#FAFAFA] border border-[#E2E2E2] rounded-2xl p-2 flex items-center justify-between shadow-xs">
            <span className="font-mono text-xs text-[#555555] pl-3 truncate select-all">git clone github.com/forgeops/cloud</span>
            <button 
              onClick={copyInstallCommand}
              className="bg-[#111111] hover:bg-[#262626] text-white px-4 py-2 rounded-xl text-xs font-medium transition-colors shrink-0"
            >
              {copied ? "Copied!" : "Copy URL"}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center space-y-3 sm:space-y-0 sm:space-x-4 pt-2">
            <a 
              href="https://github.com" 
              target="_blank" 
              rel="noreferrer"
              className="w-full sm:w-auto px-7 py-4 bg-[#111111] hover:bg-[#262626] text-white font-medium rounded-full shadow-md transition-all duration-200 flex items-center justify-center space-x-2.5"
            >
              <i className="fa-brands fa-github text-lg"></i>
              <span>View Repository</span>
            </a>
            <a 
              href="#phases" 
              className="w-full sm:w-auto px-7 py-4 bg-white hover:bg-[#F5F5F5] text-[#111111] font-medium rounded-full border border-[#E0E0E0] shadow-xs transition-all duration-200 flex items-center justify-center"
            >
              View Build Plan
            </a>
          </div>

          {/* 3D Interactive Floating Code Card */}
          <div className="pt-8 sm:pt-12">
            <div 
              className="max-w-3xl mx-auto rounded-3xl border border-[#E2E2E2] bg-white shadow-[0_20px_50px_rgba(0,0,0,0.06)] p-2 transition-transform duration-200 ease-out"
              style={{
                transform: `perspective(1000px) rotateX(${mousePos.y * 4}deg) rotateY(${mousePos.x * -4}deg)`
              }}
            >
              <div className="rounded-2xl bg-[#0F1117] text-left overflow-hidden border border-[#1E222B] shadow-inner">
                <div className="flex items-center justify-between px-4 sm:px-6 py-4 bg-[#161922] border-b border-[#222734]">
                  <div className="flex space-x-2">
                    <div className="w-3 h-3 rounded-full bg-[#FF5F56]"></div>
                    <div className="w-3 h-3 rounded-full bg-[#FFBD2E]"></div>
                    <div className="w-3 h-3 rounded-full bg-[#27C93F]"></div>
                  </div>
                  <span className="text-xs font-mono text-slate-400">forgeops-cloud-coordinator.ts</span>
                  <span className="text-xs font-mono text-emerald-400 font-semibold">Active</span>
                </div>
                <div className="p-4 sm:p-6 font-mono text-xs sm:text-sm text-slate-300 space-y-2 sm:space-y-3 overflow-x-auto leading-relaxed">
                  <p className="text-slate-500">// 1. Authenticate user and resolve tenant isolation boundary</p>
                  <p><span className="text-purple-400">const</span> tenantContext = <span className="text-blue-400">await</span> <span className="text-amber-300">authService</span>.<span className="text-blue-400">resolveActiveTenant</span>(req);</p>
                  <p className="text-slate-500 pt-1">// 2. Validate tool permissions & route safely to Edge Connector</p>
                  <p><span className="text-purple-400">const</span> result = <span className="text-blue-400">await</span> <span className="text-amber-300">edgeConnectorRouter</span>.<span className="text-blue-400">dispatchSafely</span>(&#123;</p>
                  <p className="pl-4 text-slate-300">tenantId: tenantContext.id,</p>
                  <p className="pl-4 text-slate-300">tool: <span className="text-emerald-300">"get_shipment_status"</span>,</p>
                  <p className="pl-4 text-slate-300">args: &#123; trackingId: <span className="text-emerald-300">"QS1042"</span> &#125;</p>
                  <p>&#125;);</p>
                </div>
              </div>
            </div>
          </div>

        </div>
      </section>

      {/* Multi-Tenant Isolation Rule */}
      <section id="vision" className="py-20 sm:py-24 border-t border-[#EAEAEA] bg-[#FAFAFA] px-4 sm:px-8">
        <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-12 sm:gap-16 items-center">
          <div className="space-y-6">
            <span className="text-xs font-bold uppercase tracking-widest text-[#666666]">Security Architecture</span>
            <h2 className="text-3xl font-bold text-[#111111] tracking-tight">
              QuickShip and MediCare data never cross paths.
            </h2>
            <p className="text-[#555555] leading-relaxed text-sm sm:text-base">
              Frontend hiding is never enough. ForgeOps Cloud enforces strict multi-tenancy inside PostgreSQL and Fastify backend middleware.
            </p>
            <ul className="space-y-3 text-sm text-[#555555]">
              <li className="flex items-center space-x-2">
                <i className="fa-solid fa-check text-emerald-600"></i>
                <span>Every database lookup scoped to tenant ID</span>
              </li>
              <li className="flex items-center space-x-2">
                <i className="fa-solid fa-check text-emerald-600"></i>
                <span>Backend permission verification per tool call</span>
              </li>
              <li className="flex items-center space-x-2">
                <i className="fa-solid fa-check text-emerald-600"></i>
                <span>Automated cross-tenant access prevention tests</span>
              </li>
            </ul>
          </div>
          <div className="p-6 sm:p-8 rounded-3xl bg-white border border-[#E2E2E2] space-y-5 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono text-[#777777]">tenant_isolation_check.spec.ts</span>
              <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-xs font-medium border border-emerald-200">Passing</span>
            </div>
            <div className="p-4 rounded-xl bg-[#FAFAFA] border border-[#EEEEEE] font-mono text-xs text-[#333333] space-y-2">
              <p className="text-[#888888]">// Test deliberate cross-tenant violation</p>
              <p>it(&apos;denies quickship user access to medicare&apos;, async () =&gt; &#123;</p>
              <p className="pl-4">const res = await client.get(&apos;/api/v1/medicare/agents&apos;);</p>
              <p className="pl-4 text-red-600">expect(res.status).toBe(403);</p>
              <p>&#125;);</p>
            </div>
          </div>
        </div>
      </section>

      {/* 14 Build Phases Roadmap */}
      <section id="phases" className="py-20 sm:py-24 border-t border-[#EAEAEA] bg-white px-4 sm:px-8">
        <div className="max-w-6xl mx-auto space-y-12 sm:space-y-16">
          <div className="text-center max-w-2xl mx-auto space-y-3">
            <span className="text-xs font-bold uppercase tracking-widest text-[#666666]">System Roadmap</span>
            <h2 className="text-3xl font-bold text-[#111111] tracking-tight">The 14 Build Phases</h2>
            <p className="text-[#666666] text-sm">Followed sequentially to build a robust, production-ready enterprise backend.</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            <div className="p-6 rounded-2xl bg-[#FAFAFA] border border-[#E2E2E2] space-y-3">
              <span className="text-xs font-mono font-bold text-[#888888]">PHASE 01 - 03</span>
              <h3 className="font-bold text-[#111111]">Server, DB & Tenants</h3>
              <p className="text-xs sm:text-sm text-[#666666] leading-relaxed">Fastify setup, structured logging, PostgreSQL connection pooling, migrations, and tenant membership controls.</p>
            </div>
            <div className="p-6 rounded-2xl bg-[#FAFAFA] border border-[#E2E2E2] space-y-3">
              <span className="text-xs font-mono font-bold text-[#888888]">PHASE 04 - 07</span>
              <h3 className="font-bold text-[#111111]">Auth, API & Agents</h3>
              <p className="text-xs sm:text-sm text-[#666666] leading-relaxed">Session management, Zod request validation, agent configuration metadata, and centralized tool definitions.</p>
            </div>
            <div className="p-6 rounded-2xl bg-[#FAFAFA] border border-[#E2E2E2] space-y-3">
              <span className="text-xs font-mono font-bold text-[#888888]">PHASE 08 - 14</span>
              <h3 className="font-bold text-[#111111]">AI, Connectors & Scale</h3>
              <p className="text-xs sm:text-sm text-[#666666] leading-relaxed">AI model orchestration, Edge Connectors, audit logs, approval workflows, document RAG, and production readiness.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Comprehensive Features Grid */}
      <section id="features" className="py-20 sm:py-24 border-t border-[#EAEAEA] bg-[#FAFAFA] px-4 sm:px-8">
        <div className="max-w-6xl mx-auto space-y-12 sm:space-y-16">
          <div className="text-center max-w-2xl mx-auto space-y-3">
            <span className="text-xs font-bold uppercase tracking-widest text-[#666666]">Platform Capabilities</span>
            <h2 className="text-3xl font-bold text-[#111111] tracking-tight">Engineered for production reliability</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
            <div className="p-6 rounded-2xl bg-white border border-[#E2E2E2] space-y-2">
              <h4 className="font-semibold text-[#111111]">TypeScript & Fastify</h4>
              <p className="text-xs sm:text-sm text-[#666666] leading-relaxed">High-performance HTTP routing, strict request validation using Zod schemas, and clean error handling.</p>
            </div>
            <div className="p-6 rounded-2xl bg-white border border-[#E2E2E2] space-y-2">
              <h4 className="font-semibold text-[#111111]">PostgreSQL Storage</h4>
              <p className="text-xs sm:text-sm text-[#666666] leading-relaxed">Reliable relational records for tenants, users, roles, execution history, and audit logs.</p>
            </div>
            <div className="p-6 rounded-2xl bg-white border border-[#E2E2E2] space-y-2">
              <h4 className="font-semibold text-[#111111]">Edge Connector Control</h4>
              <p className="text-xs sm:text-sm text-[#666666] leading-relaxed">Enroll customer connectors securely, track heartbeats, and route approved tool calls behind firewalls.</p>
            </div>
            <div className="p-6 rounded-2xl bg-white border border-[#E2E2E2] space-y-2">
              <h4 className="font-semibold text-[#111111]">Workflows & Approvals</h4>
              <p className="text-xs sm:text-sm text-[#666666] leading-relaxed">Multi-step tasks that pause for human approval before executing actions on external systems.</p>
            </div>
            <div className="p-6 rounded-2xl bg-white border border-[#E2E2E2] space-y-2">
              <h4 className="font-semibold text-[#111111]">Document Search (RAG)</h4>
              <p className="text-xs sm:text-sm text-[#666666] leading-relaxed">Knowledge base ingestion, text chunking, and embedding vector search scoped strictly to tenant permissions.</p>
            </div>
            <div className="p-6 rounded-2xl bg-white border border-[#E2E2E2] space-y-2">
              <h4 className="font-semibold text-[#111111]">Audit Logging</h4>
              <p className="text-xs sm:text-sm text-[#666666] leading-relaxed">Complete tamper-evident trace of user logins, role changes, tool executions, and approval decisions.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[#EAEAEA] py-16 bg-white px-4 sm:px-8">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between text-xs text-[#777777] space-y-6 md:space-y-0">
          <div className="flex items-center space-x-3">
            <div className="w-6 h-6 rounded bg-[#111111] text-white flex items-center justify-center font-bold text-xs">F</div>
            <span>© 2026 ForgeOps Cloud. Open Source under MIT License.</span>
          </div>
          <div className="flex space-x-6 sm:space-x-8 font-medium">
            <a href="https://github.com" target="_blank" rel="noreferrer" className="hover:text-[#111111] transition-colors">GitHub Repository</a>
            <a href="#phases" className="hover:text-[#111111] transition-colors">Build Guide</a>
            <a href="/login" className="hover:text-[#111111] transition-colors">Sign In</a>
          </div>
        </div>
      </footer>

    </div>
  )
}