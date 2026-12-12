import { api } from "@/lib/api";
import type { Me, Portal } from "@/lib/types";

export const portalMeta: Record<
  Portal,
  { label: string; title: string; blurb: string; demo: { username: string; password: string }; accent: string }
> = {
  admin: {
    label: "Platform Administration",
    title: "Command the platform",
    blurb: "Governance, risk policy, model oversight and the audit trail.",
    demo: { username: "admin", password: "Admin@123" },
    accent: "violet",
  },
  employee: {
    label: "Fraud Operations",
    title: "Investigate with evidence",
    blurb: "A full investigation workspace for transaction alerts and cases.",
    demo: { username: "employee01", password: "Bank@123" },
    accent: "electric",
  },
  manager: {
    label: "Escalation Desk",
    title: "Decide with confidence",
    blurb: "Review escalations from your analysts, see why each transfer was flagged and act.",
    demo: { username: "manager01", password: "Manage@123" },
    accent: "amber",
  },
  customer: {
    label: "Secure Banking",
    title: "Your money, watched over",
    blurb: "Manage transfers, confirm activity and stay ahead of fraud.",
    demo: { username: "customer01", password: "User@123" },
    accent: "emerald",
  },
};

export async function getMe() {
  return api.get<Me>("/api/auth/me");
}

export async function login(username: string, password: string, portal: Portal) {
  return api.post<Me>("/api/auth/login", { username, password, portal });
}

export async function logout() {
  return api.post<{ ok: boolean }>("/api/auth/logout");
}

export function homeFor(role: string) {
  if (role === "admin") return "/admin";
  if (role === "employee") return "/employee";
  if (role === "manager") return "/manager";
  return "/customer";
}
