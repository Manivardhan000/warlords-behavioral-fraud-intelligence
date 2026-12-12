"use client";

import { motion } from "framer-motion";
import {
  Activity,
  ArrowRight,
  BrainCircuit,
  Fingerprint,
  Gauge,
  Layers,
  LockKeyhole,
  Network,
  Radar,
  Scale,
  SearchCheck,
  ShieldCheck,
  Sparkles,
  Users,
  Waypoints,
  Zap,
} from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { RiskGauge } from "@/components/risk/risk-gauge";
import { cn } from "@/lib/utils";

const fade = {
  hidden: { opacity: 0, y: 18 },
  show: (index = 0) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.55, delay: index * 0.07, ease: [0.16, 1, 0.3, 1] as const },
  }),
};

const weights = [
  { label: "Frequency", value: 25, color: "bg-sky-400" },
  { label: "Amount", value: 20, color: "bg-cyan-400" },
  { label: "Count", value: 20, color: "bg-indigo-400" },
  { label: "Cumulative", value: 15, color: "bg-violet-400" },
  { label: "Beneficiary", value: 10, color: "bg-amber-400" },
  { label: "Time", value: 10, color: "bg-emerald-400" },
];

const agents = [
  {
    name: "Transaction Monitoring",
    icon: Radar,
    tint: "text-sky-300",
    desc: "Velocity, bursts and amount behaviour evaluated against robust personal baselines.",
  },
  {
    name: "Behavioural Analysis",
    icon: Activity,
    tint: "text-cyan-300",
    desc: "Median/MAD baselines, busy-hour norms and cumulative spend envelopes per customer.",
  },
  {
    name: "Network Intelligence",
    icon: Network,
    tint: "text-violet-300",
    desc: "Shared devices, mule fan-in and circular flows across customers and beneficiaries.",
  },
  {
    name: "Fraud Investigation",
    icon: SearchCheck,
    tint: "text-amber-300",
    desc: "Assembles an evidence bundle, prior outcomes and relationship context into a case view.",
  },
  {
    name: "Decision Support",
    icon: Scale,
    tint: "text-emerald-300",
    desc: "Recommends hold, review or release — always subordinate to verified evidence.",
  },
];

const portals = [
  {
    href: "/login/admin",
    label: "Admin",
    icon: ShieldCheck,
    title: "Governance cockpit",
    desc: "Users and roles, versioned risk policy, audit trail, model and agent health.",
    accent: "violet",
    demo: "admin / Admin@123",
  },
  {
    href: "/login/employee",
    label: "Fraud Operations",
    icon: Fingerprint,
    title: "Investigation workspace",
    desc: "Alert triage, explainable evidence, relationship graphs, case decisions and reports.",
    accent: "sky",
    demo: "employee01 / Bank@123",
  },
  {
    href: "/login/manager",
    label: "Escalation Desk",
    icon: Scale,
    title: "Manager decisions",
    desc: "Receive analyst escalations, see why a transfer was flagged in plain words and decide.",
    accent: "amber",
    demo: "manager01 / Manage@123",
  },
  {
    href: "/login/customer",
    label: "Customer",
    icon: Users,
    title: "Secure banking",
    desc: "Balances, simulated transfers, alerts, verification and plain-language insights.",
    accent: "emerald",
    demo: "customer01 / User@123",
  },
];

export default function LandingPage() {
  return (
    <div className="noise relative min-h-screen overflow-hidden bg-[#050814]">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-40 -top-40 h-[560px] w-[560px] rounded-full bg-sky-500/[0.09] blur-[150px]" />
        <div className="absolute right-[-10%] top-24 h-[520px] w-[520px] rounded-full bg-violet-600/[0.09] blur-[150px]" />
        <div className="absolute bottom-0 left-1/3 h-[420px] w-[620px] rounded-full bg-cyan-500/[0.05] blur-[150px]" />
        <div className="absolute inset-0 grid-bg radial-fade opacity-60" />
      </div>

      <header className="relative z-20 mx-auto flex h-20 w-full max-w-7xl items-center justify-between px-5 sm:px-8">
        <Logo />
        <nav className="hidden items-center gap-7 text-[13px] text-slate-400 md:flex">
          <a href="#engine" className="transition hover:text-white">Risk engine</a>
          <a href="#agents" className="transition hover:text-white">Agent mesh</a>
          <a href="#portals" className="transition hover:text-white">Portals</a>
          <a href="#architecture" className="transition hover:text-white">Architecture</a>
        </nav>
        <div className="flex items-center gap-2">
          <Link
            href="/login/customer"
            className="hidden rounded-xl px-3.5 py-2 text-[13px] text-slate-400 transition hover:text-white sm:block"
          >
            Customer app
          </Link>
          <Link
            href="/login/employee"
            className="group inline-flex items-center gap-2 rounded-xl border border-sky-400/30 bg-sky-400/10 px-4 py-2 text-[13px] font-medium text-sky-200 transition hover:bg-sky-400/20"
          >
            Enter demo
            <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
          </Link>
        </div>
      </header>

      <main className="relative z-10">
        <section className="mx-auto grid w-full max-w-7xl items-center gap-12 px-5 pb-20 pt-14 sm:px-8 lg:grid-cols-[1.05fr_0.95fr] lg:pt-20">
          <div>
            <motion.div initial="hidden" animate="show" custom={0} variants={fade}>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-[11px] font-medium text-slate-400">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky-400 opacity-60" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-sky-400" />
                </span>
                Virtusa Jatayu Season 6 · Team WARLORDS
                <span className="text-slate-600">·</span>
                V4.0
              </span>
            </motion.div>
            <motion.h1
              initial="hidden"
              animate="show"
              custom={1}
              variants={fade}
              className="mt-6 font-display text-[42px] font-semibold leading-[1.04] tracking-tight text-white sm:text-6xl"
            >
              Fraud doesn&apos;t announce itself.
              <br />
              <span className="bg-gradient-to-r from-sky-300 via-cyan-200 to-violet-300 bg-clip-text text-transparent">
                Your intelligence should.
              </span>
            </motion.h1>
            <motion.p
              initial="hidden"
              animate="show"
              custom={2}
              variants={fade}
              className="mt-6 max-w-xl text-[15px] leading-relaxed text-slate-400"
            >
              WARLORDS turns raw transaction streams into explainable, evidence-backed fraud decisions.
              A deterministic scoring core, five collaborating agents and a relationship graph — in one
              coherent investigation platform.
            </motion.p>
            <motion.div initial="hidden" animate="show" custom={3} variants={fade} className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/login/employee"
                className="group inline-flex items-center gap-2 rounded-2xl bg-sky-500 px-6 py-3.5 text-sm font-semibold text-slate-950 shadow-[0_18px_50px_-18px_rgba(14,165,233,0.8)] transition hover:bg-sky-400"
              >
                Enter the fraud workspace
                <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
              </Link>
              <Link
                href="/login/customer"
                className="inline-flex items-center gap-2 rounded-2xl border border-white/12 bg-white/[0.03] px-6 py-3.5 text-sm font-medium text-slate-200 transition hover:border-white/25 hover:bg-white/[0.06]"
              >
                View the customer app
              </Link>
            </motion.div>
            <motion.div
              initial="hidden"
              animate="show"
              custom={4}
              variants={fade}
              className="mt-10 grid max-w-xl grid-cols-2 gap-x-8 gap-y-4 border-t border-white/[0.06] pt-6 sm:grid-cols-4"
            >
              {[
                ["5", "Specialist agents"],
                ["6", "Risk signals"],
                ["12", "Fraud scenarios"],
                ["100%", "Synthetic data"],
              ].map(([value, label]) => (
                <div key={label}>
                  <div className="font-display text-xl font-semibold text-white">{value}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500">{label}</div>
                </div>
              ))}
            </motion.div>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.15, ease: [0.16, 1, 0.3, 1] }}
            className="relative mx-auto w-full max-w-[520px]"
          >
            <div className="absolute -inset-6 rounded-[32px] bg-gradient-to-br from-sky-500/10 via-transparent to-violet-500/10 blur-2xl" />
            <div className="panel relative overflow-hidden rounded-[26px] p-5">
              <div className="flex items-center justify-between border-b border-white/[0.06] pb-4">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">Live investigation</div>
                  <div className="mt-1 font-mono text-sm text-slate-200">TXN-261211-A4F93C</div>
                </div>
                <span className="rounded-full border border-rose-400/25 bg-rose-400/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-rose-300">
                  Critical
                </span>
              </div>
              <div className="grid grid-cols-[auto_1fr] items-center gap-4 py-4">
                <RiskGauge score={94.3} band="critical" size={170} label="Composite" />
                <div className="space-y-2.5">
                  {[
                    { label: "Cumulative spike", value: 92, color: "bg-rose-400" },
                    { label: "Velocity burst", value: 88, color: "bg-orange-400" },
                    { label: "New beneficiary", value: 78, color: "bg-amber-400" },
                    { label: "Network signal", value: 35, color: "bg-violet-400" },
                  ].map((row, index) => (
                    <div key={row.label}>
                      <div className="mb-1 flex items-center justify-between text-[10px]">
                        <span className="text-slate-500">{row.label}</span>
                        <span className="font-mono text-slate-400">{row.value}</span>
                      </div>
                      <div className="h-1 overflow-hidden rounded-full bg-white/[0.06]">
                        <motion.div
                          className={cn("h-full rounded-full", row.color)}
                          initial={{ width: 0 }}
                          animate={{ width: `${row.value}%` }}
                          transition={{ duration: 0.9, delay: 0.4 + index * 0.1 }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-white/[0.06] bg-black/20 p-3.5">
                <div className="flex items-center gap-2 text-[11px] font-medium text-slate-300">
                  <Waypoints className="h-3.5 w-3.5 text-sky-400" />
                  Agent pipeline
                </div>
                <div className="mt-3 space-y-2.5">
                  {[
                    ["Monitoring", "Velocity 7.4× baseline"],
                    ["Behavioural", "Hourly spend beyond p95"],
                    ["Network", "Shared device detected"],
                    ["Investigation", "Evidence bundle assembled"],
                    ["Decision", "Hold + customer verification"],
                  ].map(([name, detail], index) => (
                    <div key={name} className="flex items-center gap-2.5 text-[10px]">
                      <div className="relative flex h-4 w-4 items-center justify-center rounded-full border border-emerald-400/30 bg-emerald-400/10">
                        <div className="h-1 w-1 rounded-full bg-emerald-400" />
                        {index < 4 ? <div className="absolute top-4 h-[9px] w-px bg-white/10" /> : null}
                      </div>
                      <span className="w-20 text-slate-400">{name}</span>
                      <span className="truncate text-slate-500">{detail}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <motion.div
              animate={{ y: [0, -8, 0] }}
              transition={{ duration: 6, repeat: Infinity, ease: "easeInOut" }}
              className="glass absolute -left-6 bottom-20 hidden rounded-xl px-3.5 py-2.5 text-[11px] text-slate-300 shadow-xl sm:block"
            >
              <div className="flex items-center gap-2">
                <LockKeyhole className="h-3.5 w-3.5 text-emerald-400" />
                Verified evidence overrides ML
              </div>
            </motion.div>
            <motion.div
              animate={{ y: [0, 7, 0] }}
              transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
              className="glass absolute -right-4 top-16 hidden rounded-xl px-3.5 py-2.5 text-[11px] text-slate-300 shadow-xl sm:block"
            >
              <div className="flex items-center gap-2">
                <Zap className="h-3.5 w-3.5 text-amber-400" />
                Deterministic core · ~190 ms
              </div>
            </motion.div>
          </motion.div>
        </section>

        <section id="engine" className="mx-auto w-full max-w-7xl px-5 py-16 sm:px-8">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div className="max-w-2xl">
              <span className="label text-sky-400/80">Explainable by construction</span>
              <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                A score you can defend line by line.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-400">
                Every decision decomposes into six weighted signals, robust historical baselines and
                escalation rules. Isolation Forest informs — it never overrides verified evidence.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ["0–34", "Low", "text-emerald-300"],
                ["35–69", "Medium", "text-amber-300"],
                ["70–89", "High", "text-orange-300"],
                ["90–100", "Critical", "text-rose-300"],
              ].map(([range, label, tone]) => (
                <div key={label} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
                  <div className={cn("font-mono text-xs", tone)}>{range}</div>
                  <div className="mt-0.5 text-[10px] uppercase tracking-wider text-slate-500">{label}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-10 grid gap-4 lg:grid-cols-3">
            <div className="panel p-6 lg:col-span-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-medium text-slate-200">
                  <Gauge className="h-4 w-4 text-sky-400" />
                  Configurable weights
                </div>
                <span className="rounded-full border border-white/10 px-2 py-0.5 font-mono text-[10px] text-slate-500">
                  policy v1 · sums to 100%
                </span>
              </div>
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                {weights.map((item, index) => (
                  <div key={item.label}>
                    <div className="mb-1.5 flex items-center justify-between text-[11px]">
                      <span className="text-slate-400">{item.label}</span>
                      <span className="font-mono text-slate-500">{item.value}%</span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.05]">
                      <motion.div
                        className={cn("h-full rounded-full", item.color)}
                        initial={{ width: 0 }}
                        whileInView={{ width: `${item.value * 4}%` }}
                        viewport={{ once: true }}
                        transition={{ duration: 0.8, delay: index * 0.06 }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-6 rounded-xl border border-white/[0.06] bg-black/20 p-4 text-[12px] leading-relaxed text-slate-500">
                <span className="font-medium text-slate-300">Escalation floors:</span> same-amount bursts,
                cumulative spend spikes, ATO patterns and large outliers lift the floor automatically.
                Boundaries remain transparent and versioned by the admin.
              </div>
            </div>
            <div className="space-y-4">
              {[
                {
                  icon: BrainCircuit,
                  title: "ML as a supporting signal",
                  desc: "Isolation Forest anomaly score adds at most 8 points. Cold-start and limited history are handled explicitly.",
                  tone: "text-violet-300 border-violet-400/20 bg-violet-400/[0.06]",
                },
                {
                  icon: Network,
                  title: "Network intelligence",
                  desc: "Shared devices, mule fan-in and cycles across customers surface organized behaviour, not just single events.",
                  tone: "text-sky-300 border-sky-400/20 bg-sky-400/[0.06]",
                },
                {
                  icon: ShieldCheck,
                  title: "Human decision, audited",
                  desc: "Hold, allow, reject or escalate. Every action is attributed and written to an immutable audit trail.",
                  tone: "text-emerald-300 border-emerald-400/20 bg-emerald-400/[0.06]",
                },
              ].map((item) => (
                <div key={item.title} className="panel panel-hover flex gap-4 p-5">
                  <div className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border", item.tone)}>
                    <item.icon className="h-4 w-4" />
                  </div>
                  <div>
                    <div className="text-[13px] font-semibold text-slate-200">{item.title}</div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="agents" className="relative border-y border-white/[0.05] bg-white/[0.012] py-16">
          <div className="mx-auto w-full max-w-7xl px-5 sm:px-8">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <span className="label text-violet-400/80">Sequential orchestration</span>
                <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                  Five agents. One evidence trail.
                </h2>
              </div>
              <p className="max-w-md text-sm leading-relaxed text-slate-500">
                Each execution is tracked with timings, retries and findings. Deterministic fallbacks keep
                monitoring alive even when a step degrades.
              </p>
            </div>
            <div className="mt-10 grid gap-3 md:grid-cols-2 xl:grid-cols-5">
              {agents.map((agent, index) => (
                <motion.div
                  key={agent.name}
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.4, delay: index * 0.06 }}
                  className="panel panel-hover relative overflow-hidden p-5"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03]">
                      <agent.icon className={cn("h-4 w-4", agent.tint)} />
                    </div>
                    <span className="font-mono text-[10px] text-slate-600">0{index + 1}</span>
                  </div>
                  <h3 className="mt-4 text-[13px] font-semibold text-slate-200">{agent.name}</h3>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">{agent.desc}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        <section id="portals" className="mx-auto w-full max-w-7xl px-5 py-16 sm:px-8">
          <div className="text-center">
            <span className="label text-amber-400/80">Four purpose-built experiences</span>
            <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              One platform. Four points of view.
            </h2>
            <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-slate-400">
              Strict role separation: the customer never sees investigation internals; analysts never
              manage policy; admins oversee everything.
            </p>
          </div>
          <div className="mt-10 grid gap-4 lg:grid-cols-2 xl:grid-cols-4">
            {portals.map((portal) => (
              <Link
                key={portal.href}
                href={portal.href}
                className={cn(
                  "panel panel-hover group relative overflow-hidden p-6",
                  portal.accent === "violet" && "hover:border-violet-400/25",
                  portal.accent === "sky" && "hover:border-sky-400/25",
                  portal.accent === "amber" && "hover:border-amber-400/25",
                  portal.accent === "emerald" && "hover:border-emerald-400/25",
                )}
              >
                <div
                  className={cn(
                    "pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full blur-3xl transition-opacity group-hover:opacity-100",
                    portal.accent === "violet" && "bg-violet-500/15",
                    portal.accent === "sky" && "bg-sky-500/15",
                    portal.accent === "amber" && "bg-amber-500/15",
                    portal.accent === "emerald" && "bg-emerald-500/15",
                  )}
                />
                <div className="relative">
                  <div
                    className={cn(
                      "flex h-11 w-11 items-center justify-center rounded-2xl border",
                      portal.accent === "violet" && "border-violet-400/25 bg-violet-400/[0.08] text-violet-300",
                      portal.accent === "sky" && "border-sky-400/25 bg-sky-400/[0.08] text-sky-300",
                      portal.accent === "amber" && "border-amber-400/25 bg-amber-400/[0.08] text-amber-300",
                      portal.accent === "emerald" && "border-emerald-400/25 bg-emerald-400/[0.08] text-emerald-300",
                    )}
                  >
                    <portal.icon className="h-5 w-5" />
                  </div>
                  <div className="mt-4 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">{portal.label}</div>
                  <h3 className="mt-1 font-display text-xl font-semibold text-white">{portal.title}</h3>
                  <p className="mt-2 min-h-[60px] text-xs leading-relaxed text-slate-500">{portal.desc}</p>
                  <div className="mt-5 flex items-center justify-between border-t border-white/[0.06] pt-4">
                    <span className="font-mono text-[10px] text-slate-600">{portal.demo}</span>
                    <span className="flex items-center gap-1 text-[11px] font-medium text-slate-300">
                      Sign in
                      <ArrowRight className="h-3 w-3 transition group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>

        <section id="architecture" className="mx-auto w-full max-w-7xl px-5 pb-20 sm:px-8">
          <div className="panel relative overflow-hidden p-6 sm:p-10">
            <div className="absolute inset-0 grid-bg opacity-30" />
            <div className="relative grid gap-10 lg:grid-cols-[0.9fr_1.1fr]">
              <div>
                <span className="label text-cyan-400/80">System shape</span>
                <h2 className="mt-3 font-display text-3xl font-semibold tracking-tight text-white">
                  Engineered as one system, not five prototypes.
                </h2>
                <p className="mt-3 text-sm leading-relaxed text-slate-400">
                  A typed Next.js experience over a FastAPI core. HTTP-only cookie sessions, RBAC at the
                  boundary, customer-scoped queries, versioned risk policy and a seeded synthetic dataset
                  that makes every scenario reproducible.
                </p>
                <div className="mt-6 space-y-2.5 text-xs text-slate-500">
                  {[
                    [Layers, "Next.js 14 · TypeScript · Tailwind · Recharts · React Flow"],
                    [Zap, "FastAPI · SQLAlchemy · Pydantic · Argon2id · JWT HttpOnly"],
                    [BrainCircuit, "scikit-learn Isolation Forest · NetworkX · versioned artifacts"],
                    [Sparkles, "Optional LLM narratives restricted to supplied evidence"],
                  ].map(([Icon, text]) => (
                    <div key={text as string} className="flex items-center gap-2.5">
                      <Icon className="h-3.5 w-3.5 shrink-0 text-slate-600" />
                      {text as string}
                    </div>
                  ))}
                </div>
              </div>
              <div className="space-y-2.5">
                {[
                  { label: "Experience layer", detail: "Admin · Fraud Ops · Customer", tone: "border-sky-400/20 bg-sky-400/[0.04]" },
                  { label: "API boundary", detail: "Auth · RBAC · customer isolation · audit", tone: "border-cyan-400/20 bg-cyan-400/[0.04]" },
                  { label: "Decision layer", detail: "Orchestrator → five agents → risk engine", tone: "border-violet-400/20 bg-violet-400/[0.04]" },
                  { label: "Intelligence layer", detail: "Baselines · Isolation Forest · NetworkX", tone: "border-amber-400/20 bg-amber-400/[0.04]" },
                  { label: "Evidence layer", detail: "PostgreSQL / SQLite · risk evidence · audit", tone: "border-emerald-400/20 bg-emerald-400/[0.04]" },
                ].map((layer, index) => (
                  <div key={layer.label} className={cn("flex items-center justify-between rounded-xl border px-4 py-3.5", layer.tone)}>
                    <div>
                      <div className="text-[12px] font-semibold text-slate-200">{layer.label}</div>
                      <div className="mt-0.5 text-[11px] text-slate-500">{layer.detail}</div>
                    </div>
                    <span className="font-mono text-[10px] text-slate-600">L{index + 1}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto w-full max-w-5xl px-5 pb-24 text-center sm:px-8">
          <h2 className="font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Walk into a live case.
          </h2>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-relaxed text-slate-400">
            The demo is pre-seeded with twelve behavioural scenarios — from same-amount bursts to mule
            networks. No setup, no real money.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <Link href="/login/employee" className="inline-flex items-center gap-2 rounded-2xl bg-white px-6 py-3.5 text-sm font-semibold text-slate-950 transition hover:bg-slate-200">
              Investigate as analyst
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link href="/login/admin" className="inline-flex items-center gap-2 rounded-2xl border border-violet-400/25 bg-violet-400/10 px-6 py-3.5 text-sm font-medium text-violet-200 transition hover:bg-violet-400/20">
              Open governance
            </Link>
            <Link href="/login/customer" className="inline-flex items-center gap-2 rounded-2xl border border-emerald-400/25 bg-emerald-400/10 px-6 py-3.5 text-sm font-medium text-emerald-200 transition hover:bg-emerald-400/20">
              Banking experience
            </Link>
          </div>
        </section>
      </main>

      <footer className="relative z-10 border-t border-white/[0.06] py-8">
        <div className="mx-auto flex w-full max-w-7xl flex-col items-center justify-between gap-4 px-5 text-center text-[11px] text-slate-600 sm:flex-row sm:px-8 sm:text-left">
          <div className="flex items-center gap-2">
            <Logo showWord={false} className="scale-90" />
            <span>© 2026 Team WARLORDS · Virtusa Jatayu Season 6</span>
          </div>
          <p className="max-w-xl leading-relaxed">
            Proof of concept using synthetic banking data only. Not connected to real banking systems and
            not claimed to be compliant with any regulatory standard.
          </p>
        </div>
      </footer>
    </div>
  );
}
