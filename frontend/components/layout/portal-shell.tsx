"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Bell, ChevronDown, LogOut, Menu, ShieldCheck, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Logo } from "@/components/brand/logo";
import { navConfig } from "@/components/layout/nav-config";
import { logout } from "@/lib/auth";
import type { Me, Portal } from "@/lib/types";
import { cn, labelize } from "@/lib/utils";

const portalAccent: Record<Portal, { text: string; dot: string; active: string; ring: string; glow: string }> = {
  admin: {
    text: "text-violet-300",
    dot: "bg-violet-400",
    active: "border-violet-400/25 bg-violet-400/[0.09] text-violet-100",
    ring: "ring-violet-400/20",
    glow: "bg-violet-500/10",
  },
  employee: {
    text: "text-sky-300",
    dot: "bg-sky-400",
    active: "border-sky-400/25 bg-sky-400/[0.09] text-sky-100",
    ring: "ring-sky-400/20",
    glow: "bg-sky-500/10",
  },
  manager: {
    text: "text-amber-300",
    dot: "bg-amber-400",
    active: "border-amber-400/25 bg-amber-400/[0.09] text-amber-100",
    ring: "ring-amber-400/20",
    glow: "bg-amber-500/10",
  },
  customer: {
    text: "text-emerald-300",
    dot: "bg-emerald-400",
    active: "border-emerald-400/25 bg-emerald-400/[0.09] text-emerald-100",
    ring: "ring-emerald-400/20",
    glow: "bg-emerald-500/10",
  },
};

function SidebarContent({
  portal,
  user,
  pathname,
  onNavigate,
}: {
  portal: Portal;
  user: Me;
  pathname: string;
  onNavigate?: () => void;
}) {
  const nav = navConfig[portal];
  const accent = portalAccent[portal];
  const isActive = (href: string) =>
    href === `/${portal}` ? pathname === href : pathname.startsWith(href);

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-[72px] items-center px-5">
        <Link href={`/${portal}`} onClick={onNavigate}>
          <Logo />
        </Link>
      </div>

      <div className="px-4 pb-3">
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
          <div className="flex items-center gap-2">
            <span className={cn("h-1.5 w-1.5 rounded-full", accent.dot)} />
            <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
              {labelize(portal)} portal
            </span>
          </div>
          <div className="mt-1 truncate text-sm font-medium text-slate-200">{user.full_name}</div>
        </div>
      </div>

      <nav className="flex-1 space-y-1 px-3 py-2">
        {nav.map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              className={cn(
                "group relative flex items-center gap-3 rounded-xl border border-transparent px-3 py-2.5 text-[13px] font-medium text-slate-400 transition-all hover:bg-white/[0.04] hover:text-slate-100",
                active && accent.active,
              )}
            >
              {active ? (
                <motion.span
                  layoutId={`nav-active-${portal}`}
                  className="absolute inset-0 -z-10 rounded-xl border border-white/[0.05] bg-white/[0.03]"
                  transition={{ type: "spring", stiffness: 380, damping: 32 }}
                />
              ) : null}
              <item.icon className={cn("h-[17px] w-[17px] shrink-0", active ? accent.text : "text-slate-500 group-hover:text-slate-300")} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="px-4 pb-4">
        <div className="rounded-xl border border-white/[0.06] bg-gradient-to-br from-white/[0.03] to-transparent p-3.5">
          <div className="flex items-center gap-2 text-[11px] font-medium text-slate-400">
            <ShieldCheck className={cn("h-3.5 w-3.5", accent.text)} />
            Synthetic environment
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600">
            All customers, accounts and transactions are simulated. No real banking systems are connected.
          </p>
        </div>
        <div className="mt-3 flex items-center justify-between px-1">
          <span className="font-mono text-[10px] text-slate-600">V4.0 · JATAYU S6</span>
          <Link href="/" className="text-[11px] text-slate-500 transition hover:text-slate-300">
            About
          </Link>
        </div>
      </div>
    </div>
  );
}

export function PortalShell({
  portal,
  user,
  children,
}: {
  portal: Portal;
  user: Me;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const nav = navConfig[portal];
  const active =
    [...nav].reverse().find((item) => (item.href === `/${portal}` ? pathname === item.href : pathname.startsWith(item.href))) ??
    nav[0];
  const accent = portalAccent[portal];

  const onLogout = async () => {
    try {
      await logout();
      toast.success("Signed out securely");
      router.replace(`/login/${portal}`);
    } catch {
      toast.error("Could not sign out. Try again.");
    }
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#050814]">
      <div className="pointer-events-none fixed inset-0 z-0">
        <div className={cn("absolute -left-40 top-0 h-[420px] w-[420px] rounded-full blur-[130px]", accent.glow)} />
        <div className="absolute right-0 top-1/3 h-[360px] w-[360px] rounded-full bg-sky-500/[0.05] blur-[130px]" />
        <div className="absolute inset-0 grid-bg opacity-40" />
      </div>

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[264px] border-r border-white/[0.06] bg-[#070c1c]/90 backdrop-blur-xl lg:block">
        <SidebarContent portal={portal} user={user} pathname={pathname} />
      </aside>

      <AnimatePresence>
        {mobileOpen ? (
          <motion.div className="fixed inset-0 z-40 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
            <motion.aside
              className="absolute inset-y-0 left-0 w-[280px] border-r border-white/[0.08] bg-[#070c1c]"
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: "spring", damping: 30, stiffness: 300 }}
            >
              <button
                className="absolute right-3 top-4 rounded-lg p-2 text-slate-400 hover:bg-white/[0.06]"
                onClick={() => setMobileOpen(false)}
                aria-label="Close navigation"
              >
                <X className="h-4 w-4" />
              </button>
              <SidebarContent portal={portal} user={user} pathname={pathname} onNavigate={() => setMobileOpen(false)} />
            </motion.aside>
          </motion.div>
        ) : null}
      </AnimatePresence>

      <div className="relative z-10 lg:pl-[264px]">
        <header className="sticky top-0 z-20 flex h-[72px] items-center justify-between gap-3 border-b border-white/[0.06] bg-[#050814]/80 px-4 backdrop-blur-xl sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              className="rounded-lg border border-white/[0.08] p-2 text-slate-300 lg:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] text-slate-600">
                <span>{labelize(portal)}</span>
                <span>/</span>
                <span className={accent.text}>{active.label}</span>
              </div>
              <h2 className="truncate text-[15px] font-semibold text-slate-100">{active.label}</h2>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden items-center gap-1.5 rounded-full border border-emerald-400/15 bg-emerald-400/[0.06] px-2.5 py-1 text-[10px] font-medium text-emerald-300/90 sm:flex">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
              </span>
              Pipeline live
            </div>
            {portal === "manager" ? (
              <Link
                href="/manager/escalations"
                className="relative rounded-xl border border-white/[0.08] bg-white/[0.02] p-2 text-amber-300/80 transition hover:text-amber-200"
                aria-label="Escalation notifications"
              >
                <Bell className="h-4 w-4" />
                <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-amber-400" />
              </Link>
            ) : (
              <button className="relative rounded-xl border border-white/[0.08] bg-white/[0.02] p-2 text-slate-400 transition hover:text-slate-200" aria-label="Notifications">
                <Bell className="h-4 w-4" />
                <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-sky-400" />
              </button>
            )}
            <div className="relative">
              <button
                onClick={() => setMenuOpen((v) => !v)}
                className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.02] px-2 py-1.5 transition hover:bg-white/[0.05]"
              >
                <span className={cn("flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-slate-600 to-slate-800 text-[11px] font-semibold text-white ring-1", accent.ring)}>
                  {user.full_name.split(" ").map((p) => p[0]).slice(0, 2).join("")}
                </span>
                <span className="hidden text-left sm:block">
                  <span className="block max-w-[120px] truncate text-xs font-medium text-slate-200">{user.full_name}</span>
                  <span className="block text-[10px] text-slate-500">{labelize(user.role)}</span>
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-500" />
              </button>
              <AnimatePresence>
                {menuOpen ? (
                  <>
                    <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
                    <motion.div
                      initial={{ opacity: 0, y: -4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -4 }}
                      className="panel absolute right-0 top-[calc(100%+8px)] z-20 w-56 overflow-hidden p-1.5"
                    >
                      <div className="px-3 py-2">
                        <p className="text-xs font-medium text-slate-200">{user.full_name}</p>
                        <p className="truncate text-[11px] text-slate-500">{user.email}</p>
                      </div>
                      <div className="my-1 h-px bg-white/[0.06]" />
                      <button
                        onClick={onLogout}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs text-slate-400 transition hover:bg-rose-500/10 hover:text-rose-200"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Sign out
                      </button>
                    </motion.div>
                  </>
                ) : null}
              </AnimatePresence>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
