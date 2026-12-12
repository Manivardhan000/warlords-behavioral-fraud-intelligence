"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Loader2,
  LockKeyhole,
  Network,
  Radar,
  Scale,
  ShieldCheck,
  Sparkles,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/input";
import { ApiError } from "@/lib/api";
import { homeFor, login, portalMeta } from "@/lib/auth";
import type { Portal } from "@/lib/types";
import { cn } from "@/lib/utils";

const schema = z.object({
  username: z.string().min(3, "Enter your username"),
  password: z.string().min(1, "Enter your password"),
});

type FormValues = z.infer<typeof schema>;

const accents = {
  violet: {
    chip: "border-violet-400/25 bg-violet-400/10 text-violet-200",
    button: "violet" as const,
    text: "text-violet-300",
    ring: "focus:border-violet-400/50 focus:ring-violet-400/15",
    orb: "bg-violet-500/15",
    line: "from-violet-400 to-fuchsia-400",
  },
  electric: {
    chip: "border-sky-400/25 bg-sky-400/10 text-sky-200",
    button: "default" as const,
    text: "text-sky-300",
    ring: "focus:border-sky-400/50 focus:ring-sky-400/15",
    orb: "bg-sky-500/15",
    line: "from-sky-400 to-cyan-300",
  },
  emerald: {
    chip: "border-emerald-400/25 bg-emerald-400/10 text-emerald-200",
    button: "emerald" as const,
    text: "text-emerald-300",
    ring: "focus:border-emerald-400/50 focus:ring-emerald-400/15",
    orb: "bg-emerald-500/15",
    line: "from-emerald-400 to-teal-300",
  },
  amber: {
    chip: "border-amber-400/25 bg-amber-400/10 text-amber-200",
    button: "default" as const,
    text: "text-amber-300",
    ring: "focus:border-amber-400/50 focus:ring-amber-400/15",
    orb: "bg-amber-500/15",
    line: "from-amber-400 to-orange-300",
  },
};

export function LoginExperience({ portal }: { portal: Portal }) {
  const router = useRouter();
  const meta = portalMeta[portal];
  const accent = accents[meta.accent as keyof typeof accents];
  const [visible, setVisible] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { username: "", password: "" },
  });

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    try {
      const me = await login(values.username, values.password, portal);
      toast.success(`Welcome${me.full_name ? `, ${me.full_name.split(" ")[0]}` : ""}`);
      router.replace(homeFor(me.role));
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Unable to sign in right now.";
      setServerError(message);
    }
  };

  const fillDemo = () => {
    setValue("username", meta.demo.username, { shouldValidate: true });
    setValue("password", meta.demo.password, { shouldValidate: true });
    setServerError(null);
  };

  const form = (
    <form onSubmit={handleSubmit(onSubmit)} className="w-full">
      <div className="space-y-4">
        <div>
          <Label htmlFor="username">Username</Label>
          <div className="relative">
            <UserRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
            <Input
              id="username"
              autoComplete="username"
              placeholder={meta.demo.username}
              className={cn("pl-10", accent.ring)}
              {...register("username")}
            />
          </div>
          <FieldError message={errors.username?.message} />
        </div>
        <div>
          <Label htmlFor="password" hint={<span className="font-mono text-[10px] text-slate-600">HttpOnly session</span>}>
            Password
          </Label>
          <div className="relative">
            <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-600" />
            <Input
              id="password"
              type={visible ? "text" : "password"}
              autoComplete="current-password"
              placeholder="••••••••"
              className={cn("pl-10 pr-11", accent.ring)}
              {...register("password")}
            />
            <button
              type="button"
              onClick={() => setVisible((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 rounded p-1 text-slate-500 transition hover:text-slate-300"
              aria-label={visible ? "Hide password" : "Show password"}
            >
              {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <FieldError message={errors.password?.message} />
        </div>
      </div>

      <AnimatePresence>
        {serverError ? (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            className="mt-4"
          >
            <div className="rounded-xl border border-rose-400/25 bg-rose-400/[0.07] px-3.5 py-2.5 text-xs text-rose-200">
              {serverError}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <Button type="submit" variant={accent.button} size="lg" className="mt-5 w-full" disabled={isSubmitting}>
        {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Fingerprint className="h-4 w-4" />}
        {isSubmitting ? "Verifying identity…" : `Sign in to ${meta.label}`}
      </Button>

      <div className="mt-4 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={fillDemo}
          className="text-[11px] font-medium text-slate-500 transition hover:text-slate-300"
        >
          Use demo credentials
        </button>
        <span className="flex items-center gap-1.5 text-[10px] text-slate-600">
          <LockKeyhole className="h-3 w-3" />
          Rate-limited · audit-logged
        </span>
      </div>

      <div className="mt-6 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3">
        <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-600">
          <span>Demo account</span>
          <span className={accent.text}>synthetic</span>
        </div>
        <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] text-slate-400">
          <span>{meta.demo.username}</span>
          <span>{meta.demo.password}</span>
        </div>
      </div>
    </form>
  );

  const portalSwitcher = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-slate-600">
      <span>Switch portal:</span>
      {(["admin", "employee", "manager", "customer"] as Portal[])
        .filter((item) => item !== portal)
        .map((item) => (
          <Link key={item} href={`/login/${item}`} className="capitalize text-slate-400 transition hover:text-slAtE-100 hover:text-slate-100">
            {item}
          </Link>
        ))}
    </div>
  );

  if (portal === "customer") {
    return (
      <div className="noise relative flex min-h-screen flex-col overflow-hidden bg-[#050814]">
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute -left-32 top-0 h-[480px] w-[480px] rounded-full bg-emerald-500/[0.08] blur-[140px]" />
          <div className="absolute bottom-0 right-0 h-[420px] w-[420px] rounded-full bg-teal-500/[0.06] blur-[140px]" />
          <div className="absolute inset-0 grid-bg opacity-20" />
        </div>
        <header className="relative z-10 mx-auto flex h-20 w-full max-w-6xl items-center justify-between px-5">
          <Logo />
          <Link href="/" className="flex items-center gap-1.5 text-xs text-slate-500 transition hover:text-slate-200">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to platform
          </Link>
        </header>
        <main className="relative z-10 mx-auto grid w-full max-w-5xl flex-1 items-center gap-10 px-5 pb-16 lg:grid-cols-[0.95fr_1.05fr]">
          <div className="mx-auto w-full max-w-md">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/[0.07] px-3 py-1.5 text-[11px] text-emerald-200">
              <ShieldCheck className="h-3.5 w-3.5" />
              Secure customer banking
            </span>
            <h1 className="mt-5 font-display text-[34px] font-semibold leading-tight tracking-tight text-white">
              {meta.title}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-400">{meta.blurb}</p>
            <div className="panel mt-7 rounded-3xl p-6">{form}</div>
            <div className="mt-5">{portalSwitcher}</div>
          </div>

          <div className="relative hidden lg:block">
            <div className="absolute -inset-6 rounded-[36px] bg-gradient-to-br from-emerald-500/10 to-transparent blur-2xl" />
            <div className="panel relative overflow-hidden rounded-[30px] p-7">
              <div className="flex items-center justify-between">
                <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-500">Everyday account</div>
                <span className="flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/[0.08] px-2 py-1 text-[9px] uppercase tracking-wider text-emerald-300">
                  <span className="h-1 w-1 rounded-full bg-emerald-400" /> Protected
                </span>
              </div>
              <div className="mt-6 font-display text-4xl font-semibold tracking-tight text-white">₹2,84,500</div>
              <div className="mt-1 font-mono text-[11px] text-slate-500">WL00 4218 9920 · savings</div>
              <div className="mt-7 grid grid-cols-2 gap-3">
                {[
                  ["This month out", "₹48,200"],
                  ["Typical transfer", "₹1,850"],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3">
                    <div className="text-[10px] text-slate-500">{label}</div>
                    <div className="mt-1 text-sm font-semibold text-slate-200">{value}</div>
                  </div>
                ))}
              </div>
              <div className="mt-5 space-y-2.5">
                {[
                  ["Guardian Fund", "Today · 11:42", "− ₹2,400", "text-slate-200"],
                  ["Salary · Northwind", "Yesterday", "+ ₹96,000", "text-emerald-300"],
                  ["Metro Utilities", "08 Dec", "− ₹1,280", "text-slate-200"],
                ].map(([name, time, amount, tone]) => (
                  <div key={name as string} className="flex items-center justify-between rounded-xl border border-white/[0.05] px-3.5 py-2.5">
                    <div>
                      <div className="text-[12px] text-slate-300">{name as string}</div>
                      <div className="text-[10px] text-slate-600">{time as string}</div>
                    </div>
                    <div className={cn("font-mono text-[11px]", tone as string)}>{amount as string}</div>
                  </div>
                ))}
              </div>
              <div className="mt-5 flex items-center gap-2.5 rounded-xl border border-emerald-400/15 bg-emerald-400/[0.05] px-3.5 py-3 text-[11px] leading-relaxed text-emerald-200/80">
                <Sparkles className="h-4 w-4 shrink-0 text-emerald-400" />
                Unusual payments pause for your confirmation before money moves.
              </div>
            </div>
          </div>
        </main>
        <footer className="relative z-10 pb-6 text-center text-[10px] text-slate-600">
          Synthetic banking demo · No real funds move
        </footer>
      </div>
    );
  }

  const aside =
    portal === "admin" ? (
      <div className="relative hidden lg:flex lg:flex-col lg:justify-center">
        <div className="absolute -inset-8 rounded-[40px] bg-gradient-to-br from-violet-500/10 via-transparent to-fuchsia-500/[0.06] blur-2xl" />
        <div className="panel relative overflow-hidden rounded-[28px] p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
              <ShieldCheck className="h-4 w-4 text-violet-300" />
              Policy control plane
            </div>
            <span className="rounded-full border border-violet-400/25 bg-violet-400/10 px-2 py-0.5 font-mono text-[10px] text-violet-200">
              v1 active
            </span>
          </div>
          <div className="mt-5 space-y-3">
            {[
              ["Frequency", "25%"],
              ["Amount deviation", "20%"],
              ["Transaction count", "20%"],
              ["Cumulative spend", "15%"],
              ["Beneficiary novelty", "10%"],
              ["Time-of-day", "10%"],
            ].map(([label, value], index) => (
              <div key={label} className="flex items-center gap-3">
                <span className="w-32 text-[11px] text-slate-500">{label}</span>
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/[0.05]">
                  <motion.div
                    className={cn("h-full rounded-full bg-gradient-to-r", accent.line)}
                    initial={{ width: 0 }}
                    animate={{ width: value }}
                    transition={{ duration: 0.9, delay: 0.2 + index * 0.08 }}
                  />
                </div>
                <span className="w-9 text-right font-mono text-[10px] text-slate-500">{value}</span>
              </div>
            ))}
          </div>
          <div className="mt-5 rounded-xl border border-white/[0.06] bg-black/20 p-3.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-600">Audit stream</div>
            <div className="mt-2 space-y-2 font-mono text-[10px] text-slate-500">
              <div className="flex gap-2"><span className="text-violet-400/80">22:14</span> policy.updated · v1</div>
              <div className="flex gap-2"><span className="text-violet-400/80">21:58</span> admin.user_created · analyst</div>
              <div className="flex gap-2"><span className="text-violet-400/80">21:41</span> case.rejected · CASE-00007</div>
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 text-[10px] text-slate-600">
            <LockKeyhole className="h-3 w-3" />
            Least-privilege roles · immutable audit trail
          </div>
        </div>
      </div>
    ) : portal === "employee" ? (
      <div className="relative hidden lg:flex lg:flex-col lg:justify-center">
        <div className="absolute -inset-8 rounded-[40px] bg-gradient-to-br from-sky-500/10 via-transparent to-violet-500/[0.06] blur-2xl" />
        <div className="panel relative overflow-hidden rounded-[28px] p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
              <Radar className="h-4 w-4 text-sky-300" />
              Live triage queue
            </div>
            <span className="flex items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/[0.08] px-2 py-0.5 text-[9px] uppercase tracking-wider text-emerald-300">
              <span className="h-1 w-1 rounded-full bg-emerald-400" /> 12 scenarios
            </span>
          </div>
          <div className="mt-5 space-y-2.5">
            {[
              { ref: "TXN-261211-A4F9", amount: "₹2,45,000", band: "Critical", tone: "text-rose-300 border-rose-400/25 bg-rose-400/10", reason: "Cumulative spike · new beneficiary" },
              { ref: "TXN-261211-77C1", amount: "₹48,000", band: "High", tone: "text-orange-300 border-orange-400/25 bg-orange-400/10", reason: "Same-amount burst · 16 hits" },
              { ref: "TXN-261211-9B02", amount: "₹18,500", band: "Medium", tone: "text-amber-300 border-amber-400/25 bg-amber-400/10", reason: "Shared device · mule network" },
            ].map((row) => (
              <div key={row.ref} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] text-slate-300">{row.ref}</span>
                  <span className={cn("rounded-full border px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider", row.tone)}>
                    {row.band}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-[11px] text-slate-500">{row.reason}</span>
                  <span className="font-mono text-[11px] text-slate-300">{row.amount}</span>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-5 rounded-xl border border-white/[0.06] bg-black/20 p-3.5">
            <div className="flex items-center gap-2 text-[10px] uppercase tracking-wider text-slate-600">
              <Activity className="h-3.5 w-3.5 text-sky-400" />
              Five-agent pipeline
            </div>
            <div className="mt-2.5 flex items-center gap-1.5">
              {[Radar, Activity, Network, Fingerprint, Scale].map((Icon, index) => (
                <div key={index} className="flex items-center gap-1.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-sky-400/20 bg-sky-400/[0.06]">
                    <Icon className="h-3.5 w-3.5 text-sky-300" />
                  </span>
                  {index < 4 ? <span className="h-px w-3 bg-white/10" /> : null}
                </div>
              ))}
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 text-[10px] text-slate-600">
            <CheckCircle2 className="h-3 w-3 text-emerald-500" />
            Deterministic fallbacks keep monitoring alive
          </div>
        </div>
      </div>
    ) : (
      <div className="relative hidden lg:flex lg:flex-col lg:justify-center">
        <div className="absolute -inset-8 rounded-[40px] bg-gradient-to-br from-amber-500/10 via-transparent to-orange-500/[0.06] blur-2xl" />
        <div className="panel relative overflow-hidden rounded-[28px] p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
              <Scale className="h-4 w-4 text-amber-300" />
              Escalation desk
            </div>
            <span className="flex items-center gap-1.5 rounded-full border border-amber-400/20 bg-amber-400/[0.08] px-2 py-0.5 text-[9px] uppercase tracking-wider text-amber-300">
              <span className="h-1 w-1 rounded-full bg-amber-400" /> Awaiting you
            </span>
          </div>
          <div className="mt-5 space-y-2.5">
            {[
              { ref: "CASE-00929", amount: "₹2,45,000", reason: "New beneficiary · cumulative spike", who: "Rahul Deshmukh · 12m ago" },
              { ref: "CASE-00917", amount: "₹48,000", reason: "Same-amount burst · shared device", who: "Sneha Pillai · 1h ago" },
              { ref: "CASE-00904", amount: "₹18,500", reason: "High-risk relationship network", who: "Rahul Deshmukh · 3h ago" },
            ].map((row) => (
              <div key={row.ref} className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] text-slate-300">{row.ref}</span>
                  <span className="font-mono text-[11px] text-amber-200">{row.amount}</span>
                </div>
                <div className="mt-1.5 text-[11px] text-slate-500">{row.reason}</div>
                <div className="mt-1 text-[10px] text-slate-600">Escalated by {row.who}</div>
              </div>
            ))}
          </div>
          <div className="mt-5 rounded-xl border border-white/[0.06] bg-black/20 p-3.5">
            <div className="text-[10px] uppercase tracking-wider text-slate-600">One decision, three paths</div>
            <div className="mt-2.5 grid grid-cols-3 gap-2">
              {[
                ["Accept", "Block the transfer"],
                ["Decline", "Release the transfer"],
                ["Investigate", "Keep it on hold"],
              ].map(([title, hint]) => (
                <div key={title} className="rounded-lg border border-amber-400/15 bg-amber-400/[0.05] px-2.5 py-2">
                  <div className="text-[11px] font-semibold text-amber-200">{title}</div>
                  <div className="mt-0.5 text-[9px] leading-snug text-slate-500">{hint}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 text-[10px] text-slate-600">
            <LockKeyhole className="h-3 w-3" />
            Every decision writes a case note and an audit record
          </div>
        </div>
      </div>
    );

  return (
    <div className="noise relative flex min-h-screen flex-col overflow-hidden bg-[#050814]">
      <div className="pointer-events-none absolute inset-0">
        <div className={cn("absolute -left-32 top-0 h-[500px] w-[500px] rounded-full blur-[150px]", accent.orb)} />
        <div className="absolute bottom-0 right-0 h-[420px] w-[420px] rounded-full bg-cyan-500/[0.05] blur-[140px]" />
        <div className="absolute inset-0 grid-bg opacity-25" />
      </div>
      <header className="relative z-10 mx-auto flex h-20 w-full max-w-6xl items-center justify-between px-5">
        <Logo />
        <Link href="/" className="flex items-center gap-1.5 text-xs text-slate-500 transition hover:text-slate-200">
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to platform
        </Link>
      </header>
      <main className="relative z-10 mx-auto grid w-full max-w-6xl flex-1 items-center gap-14 px-5 pb-16 lg:grid-cols-2">
        <div className="mx-auto w-full max-w-md">
          <span className={cn("inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-medium", accent.chip)}>
            <ShieldCheck className="h-3.5 w-3.5" />
            {meta.label}
          </span>
          <h1 className="mt-5 font-display text-[34px] font-semibold leading-tight tracking-tight text-white">
            {meta.title}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">{meta.blurb}</p>
          <div className="panel mt-7 rounded-3xl p-6">{form}</div>
          <div className="mt-5">{portalSwitcher}</div>
        </div>
        {aside}
      </main>
      <footer className="relative z-10 pb-6 text-center text-[10px] text-slate-600">
        Synthetic banking demo · Team WARLORDS · Virtusa Jatayu Season 6
      </footer>
    </div>
  );
}
