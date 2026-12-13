"use client"

import React, { useState, useEffect, useRef } from "react"

export default function HomePage() {
  const [mousePos, setMousePos] = useState({ x: 0, y: 0 })
  const containerRef = useRef<HTMLDivElement>(null)

  // Subtle interactive light movement for a tactile 3D paper/card feel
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

  return (
    <div ref={containerRef} className="min-h-screen bg-[#FAFAFA] text-[#111111] font-['Inter',sans-serif] selection:bg-black selection:text-white antialiased overflow-x-hidden">
      
      {/* Navigation */}
      <nav className="border-b border-[#EAEAEA] bg-[#FAFAFA]/90 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-8 h-20 flex items-center justify-between">
          <div className="flex items-center space-x-3 group cursor-pointer">
            <div className="w-10 h-10 rounded-xl bg-[#111111] text-white flex items-center justify-center font-bold tracking-wider shadow-sm transition-transform duration-300 group-hover:scale-105">
              F
            </div>
            <span className="font-semibold text-lg tracking-tight text-[#111111]">
              ForgeOps Cloud
            </span>
          </div>

          <div className="hidden md:flex items-center space-x-10 text-sm font-medium text-[#666666]">
            <a href="#vision" className="hover:text-[#111111] transition-colors">The Vision</a>
            <a href="#architecture" className="hover:text-[#111111] transition-colors">Build Phases</a>
            <a href="#features" className="hover:text-[#111111] transition-colors">Capabilities</a>
            <a href="https://github.com" target="_blank" rel="noreferrer" className="hover:text-[#111111] transition-colors flex items-center space-x-1.5">
              <i className="fa-brands fa-github text-base"></i>
              <span>GitHub</span>
            </a>
          </div>

          <div className="flex items-center space-x-4">
            <a 
              href="/login" 
              className="text-sm font-medium text-[#666666] hover:text-[#111111] px-4 py-2.5 transition-colors"
            >
              Sign In
            </a>
            <a 
              href="/register" 
              className="text-sm font-medium bg-[#111111] hover:bg-[#262626] text-white px-5 py-2.5 rounded-full shadow-sm transition-all duration-200 hover:shadow-md"
            >
              Deploy Agent
            </a>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative pt-28 pb-20 px-8">
        <div className="max-w-4xl mx-auto text-center space-y-8">
          
          <div className="inline-flex items-center space-x-2 px-3.5 py-1.5 rounded-full border border-[#E0E0E0] bg-white text-[#444444] text-xs font-medium shadow-xs">
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
            <span>Open Source Enterprise AI Backend • MIT License</span>
          </div>

          <h1 className="text-5xl sm:text-7xl font-bold tracking-tight text-[#111111] leading-[1.08]">
            The secure backend brain for corporate AI assistants.
          </h1>

          <p className="max-w-2xl mx-auto text-lg text-[#555555] font-normal leading-relaxed">
            QuickShip, MediCare, and modern enterprises use ForgeOps Cloud to coordinate AI models, enforce strict multi-tenant isolation, and safely execute approved tools behind private firewalls.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center space-y-3 sm:space-y-0 sm:space-x-4 pt-4">
            <a 
              href="https://github.com" 
              target="_blank" 
              rel="noreferrer"
              className="w-full sm:w-auto px-7 py-4 bg-[#111111] hover:bg-[#262626] text-white font-medium rounded-full shadow-md transition-all duration-200 flex items-center justify-center space-x-2.5"
            >
              <i className="fa-brands fa-github text-lg"></i>
              <span>View Source on GitHub</span>
            </a>
            <a 
              href="#architecture" 
              className="w-full sm:w-auto px-7 py-4 bg-white hover:bg-[#F5F5F5] text-[#111111] font-medium rounded-full border border-[#E0E0E0] shadow-xs transition-all duration-200 flex items-center justify-center"
            >
              Read Build Guide
            </a>
          </div>

          {/* 3D Interactive Floating Code Card */}
          <div className="pt-12">
            <div 
              className="max-w-3xl mx-auto rounded-3xl border border-[#E2E2E2] bg-white shadow-[0_20px_50px_rgba(0,0,0,0.07)] p-2 transition-transform duration-200 ease-out"
              style={{
                transform: `perspective(1000px) rotateX(${mousePos.y * 6}deg) rotateY(${mousePos.x * -6}deg)`
              }}
            >
              <div className="rounded-2xl bg-[#0F1117] text-left overflow-hidden border border-[#1E222B] shadow-inner">
                <div className="flex items-center justify-between px-6 py-4 bg-[#161922] border-b border-[#222734]">
                  <div className="flex space-x-2">
                    <div className="w-3 h-3 rounded-full bg-[#FF5F56]"></div>
                    <div className="w-3 h-3 rounded-full bg-[#FFBD2E]"></div>
                    <div className="w-3 h-3 rounded-full bg-[#27C93F]"></div>
                  </div>
                  <span className="text-xs font-mono text-slate-400">forgeops-cloud-coordinator.ts</span>
                  <span className="text-xs font-mono text-emerald-400 font-semibold">Active Session</span>
                </div>
                <div className="p-6 font-mono text-xs sm:text-sm text-slate-300 space-y-3 overflow-x-auto leading-relaxed">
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

      {/* The Core Problem & Vision */}
      <section id="vision" className="py-24 border-t border-[#EAEAEA] bg-white px-8">
        <div className="max-w-5xl mx-auto grid grid-cols-1 md:grid-cols-2 gap-16 items-center">
          <div className="space-y-6">
            <span className="text-xs font-bold uppercase tracking-widest text-[#666666]">Real-World Scenario</span>
            <h2 className="text-3xl font-bold text-[#111111] tracking-tight">
              Why QuickShip and MediCare require strict tenant isolation.
            </h2>
            <p className="text-[#555555] leading-relaxed text-sm sm:text-base">
              When a QuickShip employee asks an agent to find order <code className="bg-[#F2F2F2] px-1.5 py-0.5 rounded text-xs font-mono">QS1042</code>, the backend verifies identity, checks company membership, confirms role permissions, and routes the call to QuickShip&apos;s private Edge Connector.
            </p>
            <p className="text-[#555555] leading-relaxed text-sm sm:text-base">
              Hiding records on the frontend is never enough. ForgeOps Cloud enforces security rules directly inside the database and Fastify backend layers.
            </p>
          </div>
          <div className="p-8 rounded-3xl bg-[#FAFAFA] border border-[#E2E2E2] space-y-5 shadow-xs">
            <div className="flex items-center space-x-3">
              <div className="w-8 h-8 rounded-lg bg-[#111111] text-white flex items-center justify-center text-xs font-bold">1</div>
              <h3 className="font-semibold text-[#111111]">Tenant Safety Rule</h3>
            </div>
            <p className="text-sm text-[#666666] leading-relaxed">
              QuickShip users can never see MediCare agents, connectors, private documents, or executions. Every query is scoped automatically to the active tenant ID.
            </p>
            <div className="border-t border-[#EAEAEA] pt-4 flex items-center justify-between text-xs text-[#777777]">
              <span>Status: Enforced at Backend</span>
              <span className="text-emerald-600 font-medium">100% Isolated</span>
            </div>
          </div>
        </div>
      </section>

      {/* Full Feature Architecture & Build Plan */}
      <section id="architecture" className="py-24 border-t border-[#EAEAEA] bg-[#FAFAFA] px-8">
        <div className="max-w-6xl mx-auto space-y-16">
          <div className="text-center max-w-2xl mx-auto space-y-3">
            <span className="text-xs font-bold uppercase tracking-widest text-[#666666]">Step-by-Step Architecture</span>
            <h2 className="text-3xl font-bold text-[#111111] tracking-tight">The 14 Build Phases</h2>
            <p className="text-[#666666] text-sm">Built incrementally from server startup to full production readiness.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            
            {/* Phase Group 1 */}
            <div className="p-8 rounded-3xl bg-white border border-[#E2E2E2] space-y-4 shadow-xs">
              <div className="w-10 h-10 rounded-xl bg-[#F2F2F2] flex items-center justify-center font-bold text-sm text-[#111111]">01</div>
              <h3 className="font-bold text-[#111111] text-lg">Server & Database</h3>
              <p className="text-sm text-[#666666] leading-relaxed">
                Fastify server startup, configuration validation, health endpoints, structured request IDs, graceful shutdown, and PostgreSQL migrations.
              </p>
            </div>

            {/* Phase Group 2 */}
            <div className="p-8 rounded-3xl bg-white border border-[#E2E2E2] space-y-4 shadow-xs">
              <div className="w-10 h-10 rounded-xl bg-[#F2F2F2] flex items-center justify-center font-bold text-sm text-[#111111]">02</div>
              <h3 className="font-bold text-[#111111] text-lg">Auth & Tenants</h3>
              <p className="text-sm text-[#666666] leading-relaxed">
                Secure authentication, role-based permissions, tenant memberships, session management, and strict cross-tenant access prevention tests.
              </p>
            </div>

            {/* Phase Group 3 */}
            <div className="p-8 rounded-3xl bg-white border border-[#F2F2F2] space-y-4 shadow-xs">
              <div className="w-10 h-10 rounded-xl bg-[#F2F2F2] flex items-center justify-center font-bold text-sm text-[#111111]">03</div>
              <h3 className="font-bold text-[#111111] text-lg">AI & Edge Connectors</h3>
              <p className="text-sm text-[#666666] leading-relaxed">
                Agent configuration, tool validation services, AI model adapters, Edge Connector control plane, audit logging, and human approval workflows.
              </p>
            </div>

          </div>
        </div>
      </section>

      {/* Comprehensive Feature List */}
      <section id="features" className="py-24 border-t border-[#EAEAEA] bg-white px-8">
        <div className="max-w-6xl mx-auto space-y-16">
          <div className="text-center max-w-2xl mx-auto space-y-3">
            <span className="text-xs font-bold uppercase tracking-widest text-[#666666]">Platform Capabilities</span>
            <h2 className="text-3xl font-bold text-[#111111] tracking-tight">Everything included in ForgeOps Cloud</h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
            <div className="space-y-2">
              <h4 className="font-semibold text-[#111111]">TypeScript & Fastify</h4>
              <p className="text-sm text-[#666666] leading-relaxed">High-performance HTTP routing, strict request validation using Zod schemas, and clean error handling.</p>
            </div>
            <div className="space-y-2">
              <h4 className="font-semibold text-[#111111]">PostgreSQL Storage</h4>
              <p className="text-sm text-[#666666] leading-relaxed">Reliable relational records for tenants, users, roles, execution history, and audit logs.</p>
            </div>
            <div className="space-y-2">
              <h4 className="font-semibold text-[#111111]">Edge Connector Control</h4>
              <p className="text-sm text-[#666666] leading-relaxed">Enroll customer connectors securely, track heartbeats, and route approved tool calls behind firewalls.</p>
            </div>
            <div className="space-y-2">
              <h4 className="font-semibold text-[#111111]">Workflows & Approvals</h4>
              <p className="text-sm text-[#666666] leading-relaxed">Multi-step tasks that pause for human approval before executing actions on external systems.</p>
            </div>
            <div className="space-y-2">
              <h4 className="font-semibold text-[#111111]">Document Search (RAG)</h4>
              <p className="text-sm text-[#666666] leading-relaxed">Knowledge base ingestion, text chunking, and embedding vector search scoped strictly to tenant permissions.</p>
            </div>
            <div className="space-y-2">
              <h4 className="font-semibold text-[#111111]">Audit Logging</h4>
              <p className="text-sm text-[#666666] leading-relaxed">Complete tamper-evident trace of user logins, role changes, tool executions, and approval decisions.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[#EAEAEA] py-16 bg-[#FAFAFA] px-8">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between text-xs text-[#777777] space-y-6 md:space-y-0">
          <div className="flex items-center space-x-3">
            <div className="w-6 h-6 rounded bg-[#111111] text-white flex items-center justify-center font-bold text-xs">F</div>
            <span>© 2026 ForgeOps Cloud. Open Source under MIT License.</span>
          </div>
          <div className="flex space-x-8 font-medium">
            <a href="https://github.com" target="_blank" rel="noreferrer" className="hover:text-[#111111] transition-colors">GitHub Repository</a>
            <a href="#architecture" className="hover:text-[#111111] transition-colors">Build Guide</a>
            <a href="/login" className="hover:text-[#111111] transition-colors">Sign In</a>
          </div>
        </div>
      </footer>

    </div>
  )
}