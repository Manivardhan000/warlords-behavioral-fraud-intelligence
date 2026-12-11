"use client";

import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  CircleCheck,
  CircleAlert,
  Clock3,
  Landmark,
  Plus,
  Send,
  ShieldCheck,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageSkeleton } from "@/components/ui/skeleton";
import { api, ApiError } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import type { CustomerProfileData, CustomerTransferResponse } from "@/lib/types";
import { cn, labelize, money } from "@/lib/utils";

const PRESETS = [1000, 5000, 25000];

export default function TransferPage() {
  const { data: profile, loading, refresh } = useApi<CustomerProfileData>("/api/customer/profile");
  const { data: beneficiaries, refresh: refreshBeneficiaries } = useApi<{ items: CustomerProfileData["beneficiaries"] }>("/api/customer/beneficiaries");

  const [mode, setMode] = useState<"saved" | "new">("saved");
  const [beneficiaryId, setBeneficiaryId] = useState<number | null>(null);
  const [newName, setNewName] = useState("");
  const [newAccount, setNewAccount] = useState("");
  const [newBank, setNewBank] = useState("Warlords Bank");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CustomerTransferResponse | null>(null);

  if (loading || !profile) return <PageSkeleton />;

  const account = profile.accounts[0];
  const saved = beneficiaries?.items ?? [];
  const numericAmount = Number(amount);
  const insufficient = numericAmount > (account?.balance ?? 0);
  const validAmount = numericAmount > 0 && !insufficient;
  const validTarget = mode === "saved" ? beneficiaryId !== null : newName.trim().length >= 2 && newAccount.trim().length >= 6;
  const canSubmit = validAmount && validTarget && !busy;

  const reset = () => {
    setResult(null);
    setAmount("");
    setDescription("");
    setNewName("");
    setNewAccount("");
    setNewBank("Warlords Bank");
    setBeneficiaryId(null);
    setError(null);
  };

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      const payload =
        mode === "saved"
          ? { amount: numericAmount, beneficiary_id: beneficiaryId, description }
          : {
              amount: numericAmount,
              new_beneficiary: { name: newName.trim(), account_number: newAccount.trim(), bank_name: newBank.trim() || "Warlords Bank" },
              description,
            };
      const response = await api.post<CustomerTransferResponse>("/api/customer/transfers", payload);
      setResult(response);
      refresh();
      refreshBeneficiaries();
      toast.success(response.under_review ? "Transfer submitted for review" : "Transfer completed");
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Could not submit the transfer. Please retry.";
      setError(message);
      toast.error("Transfer not submitted", { description: message });
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    const held = result.under_review;
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <Link href="/customer" className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 transition hover:text-slate-300">
          <ArrowLeft className="h-3 w-3" /> Back to overview
        </Link>
        <div className={cn("panel overflow-hidden p-0", held ? "border-amber-400/25" : "border-emerald-400/25")}>
          <div className={cn("border-b px-6 py-5", held ? "border-amber-400/15 bg-amber-400/[0.05]" : "border-emerald-400/15 bg-emerald-400/[0.05]")}>
            <div className="flex items-center gap-3">
              <span className={cn("flex h-11 w-11 items-center justify-center rounded-xl border", held ? "border-amber-400/30 bg-amber-400/10 text-amber-300" : "border-emerald-400/30 bg-emerald-400/10 text-emerald-300")}>
                {held ? <Clock3 className="h-5 w-5" /> : <CircleCheck className="h-5 w-5" />}
              </span>
              <div>
                <h1 className="font-display text-xl font-semibold text-slate-50">{held ? "Transfer under review" : "Transfer complete"}</h1>
                <p className="mt-0.5 text-xs text-slate-500">{held ? "We are checking this transfer with you before it completes." : "The recipient has been credited in the simulated environment."}</p>
              </div>
            </div>
          </div>
          <div className="space-y-4 p-6">
            <div className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-slate-500">Amount</div>
                <div className="text-xl font-semibold text-slate-100">{money(result.transaction.amount)}</div>
              </div>
              <div className="text-right">
                <div className="text-[10px] uppercase tracking-wider text-slate-500">Reference</div>
                <div className="font-mono text-[11px] text-slate-300">{result.transaction.reference}</div>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Fact label="Recipient" value={result.transaction.beneficiary} />
              <Fact label="Status" value={labelize(result.transaction.status)} />
            </div>
            <p className="text-[12px] leading-relaxed text-slate-400">{result.message}</p>
            {held ? (
              <div className="rounded-xl border border-amber-400/20 bg-amber-400/[0.06] px-4 py-3 text-[11px] leading-relaxed text-amber-100/80">
                {result.verification_requested
                  ? "A confirmation request is waiting in Security Alerts. Please confirm whether you initiated this transfer."
                  : "This transfer is pending analyst review. You can track its status from Activity and Security Alerts."}
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2 pt-1">
              {held ? (
                <Link href="/customer/alerts" className="inline-flex h-10 items-center gap-2 rounded-xl bg-amber-400 px-4 text-xs font-semibold text-slate-950 transition hover:bg-amber-300">
                  <ShieldCheck className="h-4 w-4" /> Open security alerts
                </Link>
              ) : (
                <Link href="/customer/transactions" className="inline-flex h-10 items-center gap-2 rounded-xl bg-sky-500 px-4 text-xs font-semibold text-slate-950 transition hover:bg-sky-400">
                  <ArrowRight className="h-4 w-4" /> View activity
                </Link>
              )}
              <Button variant="outline" onClick={reset}>Make another transfer</Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-sky-300/70">Payments</p>
          <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-slate-50">Send money</h1>
          <p className="mt-1 text-xs text-slate-500">Simulated transfers only — no real funds move. Every transfer is assessed against your behavioral baseline.</p>
        </div>
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-2.5 text-right">
          <div className="text-[10px] uppercase tracking-wider text-slate-500">Available</div>
          <div className="text-sm font-semibold text-slate-100">{money(account?.balance ?? 0)}</div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <div className="panel p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-100">Recipient</h2>
            <div className="flex rounded-lg border border-white/10 p-0.5">
              <button onClick={() => setMode("saved")} className={cn("rounded-md px-3 py-1.5 text-[11px] transition", mode === "saved" ? "bg-white/[0.08] text-slate-100" : "text-slate-500 hover:text-slate-300")}>Saved</button>
              <button onClick={() => setMode("new")} className={cn("rounded-md px-3 py-1.5 text-[11px] transition", mode === "new" ? "bg-white/[0.08] text-slate-100" : "text-slate-500 hover:text-slate-300")}>New</button>
            </div>
          </div>

          {mode === "saved" ? (
            <div className="mt-4 space-y-2">
              {saved.length ? saved.map((beneficiary) => (
                <button
                  key={beneficiary.id}
                  onClick={() => setBeneficiaryId(beneficiary.id)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition",
                    beneficiaryId === beneficiary.id ? "border-sky-400/35 bg-sky-400/[0.07]" : "border-white/[0.07] hover:border-white/15 hover:bg-white/[0.03]",
                  )}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-[11px] font-semibold text-slate-300">
                    {beneficiary.name.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-xs font-medium text-slate-200">{beneficiary.name}</span>
                      {beneficiary.trust_level === "trusted" ? <BadgeCheck className="h-3.5 w-3.5 text-emerald-400" /> : null}
                    </div>
                    <div className="truncate font-mono text-[10px] text-slate-500">{beneficiary.account_number} · {beneficiary.bank_name}</div>
                  </div>
                  <span className={cn("h-3.5 w-3.5 rounded-full border", beneficiaryId === beneficiary.id ? "border-sky-400 bg-sky-400" : "border-white/20")} />
                </button>
              )) : (
                <div className="rounded-xl border border-dashed border-white/12 px-4 py-8 text-center">
                  <Users className="mx-auto h-6 w-6 text-slate-600" />
                  <p className="mt-2 text-xs text-slate-500">No saved beneficiaries yet.</p>
                  <button onClick={() => setMode("new")} className="mt-2 inline-flex items-center gap-1 text-[11px] text-sky-300 hover:text-sky-200"><Plus className="h-3 w-3" /> Add a new recipient</button>
                </div>
              )}
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <Field label="Recipient name">
                <Input value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="e.g. Ananya Rao" maxLength={120} />
              </Field>
              <Field label="Account number">
                <Input value={newAccount} onChange={(event) => setNewAccount(event.target.value.replace(/[^\d]/g, ""))} placeholder="Minimum 6 digits" maxLength={40} inputMode="numeric" />
              </Field>
              <Field label="Bank">
                <Input value={newBank} onChange={(event) => setNewBank(event.target.value)} maxLength={96} />
              </Field>
              <p className="flex items-center gap-1.5 text-[10px] text-slate-500"><CircleAlert className="h-3 w-3" /> A new recipient starts untrusted; the first transfer may be reviewed.</p>
            </div>
          )}
        </div>

        <div className="panel p-5">
          <h2 className="text-sm font-semibold text-slate-100">Amount</h2>
          <div className="mt-4">
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-lg text-slate-500">₹</span>
              <input
                value={amount}
                onChange={(event) => setAmount(event.target.value.replace(/[^\d.]/g, ""))}
                placeholder="0"
                inputMode="decimal"
                className="h-14 w-full rounded-xl border border-white/10 bg-white/[0.03] pl-9 pr-4 font-display text-2xl font-semibold text-slate-100 outline-none transition placeholder:text-slate-700 focus:border-sky-400/40"
                aria-label="Transfer amount"
              />
            </div>
            <div className="mt-2 flex gap-2">
              {PRESETS.map((preset) => (
                <button key={preset} onClick={() => setAmount(String(preset))} className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-slate-400 transition hover:border-sky-400/30 hover:text-slate-200">
                  ₹{preset.toLocaleString("en-IN")}
                </button>
              ))}
            </div>
            {insufficient ? <p className="mt-2 text-[11px] text-rose-300">Amount exceeds available balance.</p> : null}
          </div>
          <div className="mt-4">
            <Field label="Note (optional)">
              <Input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What is this for?" maxLength={140} />
            </Field>
          </div>
          <div className="mt-5 space-y-2 border-t border-white/[0.06] pt-4 text-[11px]">
            <div className="flex justify-between"><span className="text-slate-500">From</span><span className="font-mono text-slate-300">{account?.account_number}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Fee</span><span className="text-emerald-300">₹0 · simulated</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Remaining after send</span><span className="text-slate-300">{validAmount ? money((account?.balance ?? 0) - numericAmount) : "—"}</span></div>
          </div>
          {error ? <p className="mt-3 rounded-lg border border-rose-400/20 bg-rose-400/[0.06] px-3 py-2 text-[11px] text-rose-200">{error}</p> : null}
          <Button className="mt-5 w-full" size="lg" onClick={submit} disabled={!canSubmit}>
            <Send className="h-4 w-4" /> {busy ? "Sending…" : "Send transfer"}
          </Button>
          <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-[10px] text-slate-600">
            <Landmark className="h-3 w-3" /> Synthetic banking environment · no real transfer
          </p>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</span>
      {children}
    </label>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
      <div className="text-[9px] uppercase tracking-wider text-slate-600">{label}</div>
      <div className="mt-0.5 truncate text-xs text-slate-200">{value}</div>
    </div>
  );
}
