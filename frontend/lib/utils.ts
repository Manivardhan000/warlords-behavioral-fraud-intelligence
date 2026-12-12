import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function money(value: number | null | undefined, currency = "INR") {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(value);
}

export function compactMoney(value: number | null | undefined) {
  if (value === null || value === undefined) return "—";
  return new Intl.NumberFormat("en-IN", {
    notation: "compact",
    maximumFractionDigits: 1,
    style: "currency",
    currency: "INR",
  }).format(value);
}

export function dateTime(value: string | null | undefined) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function dateOnly(value: string | null | undefined) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function relative(value: string | null | undefined) {
  if (!value) return "—";
  const diff = Date.now() - new Date(value).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

export const riskTone: Record<string, string> = {
  low: "text-emerald-300 border-emerald-400/30 bg-emerald-400/10",
  medium: "text-amber-300 border-amber-400/30 bg-amber-400/10",
  high: "text-orange-300 border-orange-400/30 bg-orange-400/10",
  critical: "text-rose-300 border-rose-400/30 bg-rose-400/10",
};

export const statusTone: Record<string, string> = {
  completed: "text-emerald-300 border-emerald-400/25 bg-emerald-400/10",
  pending: "text-sky-300 border-sky-400/25 bg-sky-400/10",
  held: "text-amber-300 border-amber-400/25 bg-amber-400/10",
  reported: "text-rose-300 border-rose-400/25 bg-rose-400/10",
  rejected: "text-slate-300 border-slate-400/25 bg-slate-400/10",
  open: "text-sky-300 border-sky-400/25 bg-sky-400/10",
  in_review: "text-violet-300 border-violet-400/25 bg-violet-400/10",
  awaiting_customer: "text-amber-300 border-amber-400/25 bg-amber-400/10",
  escalated: "text-rose-300 border-rose-400/25 bg-rose-400/10",
  under_review: "text-violet-300 border-violet-400/25 bg-violet-400/10",
  resolved: "text-emerald-300 border-emerald-400/25 bg-emerald-400/10",
  requested: "text-amber-300 border-amber-400/25 bg-amber-400/10",
  failed: "text-rose-300 border-rose-400/25 bg-rose-400/10",
};

export function labelize(value: string | null | undefined) {
  if (!value) return "—";
  return value.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function percent(value: number | null | undefined, digits = 0) {
  if (value === null || value === undefined) return "—";
  return `${(value * 100).toFixed(digits)}%`;
}
