"use client";

import { Loader2, Plus, Search, ShieldCheck, UserRound, UsersRound } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { FieldError, Input, Label, Select } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { TableSkeleton } from "@/components/ui/skeleton";
import { api, ApiError } from "@/lib/api";
import type { Paginated } from "@/lib/types";
import { dateTime, relative } from "@/lib/utils";

interface AdminUser {
  id: number;
  username: string;
  full_name: string;
  email: string;
  role: string;
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
  customer_ref?: string;
  segment?: string;
}

const roleTone: Record<string, string> = {
  admin: "border-violet-400/25 bg-violet-400/10 text-violet-300",
  employee: "border-sky-400/25 bg-sky-400/10 text-sky-300",
  customer: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300",
};

export default function AdminUsersPage() {
  const [query, setQuery] = useState("");
  const [role, setRole] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Paginated<AdminUser> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const path = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), page_size: "20" });
    if (query.trim()) params.set("q", query.trim());
    if (role) params.set("role", role);
    return `/api/admin/users?${params.toString()}`;
  }, [page, query, role]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .get<Paginated<AdminUser>>(path)
      .then((data) => {
        if (!cancelled) setRows(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Could not load users.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [path, tick]);

  const toggleActive = async (user: AdminUser) => {
    setBusyId(user.id);
    try {
      await api.patch(`/api/admin/users/${user.id}`, {
        is_active: !user.is_active,
        reason: user.is_active ? "Access revoked by administrator" : "Access restored by administrator",
      });
      toast.success(`${user.full_name} ${user.is_active ? "deactivated" : "reactivated"}`);
      setTick((value) => value + 1);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Update failed");
    } finally {
      setBusyId(null);
    }
  };

  const totalPages = rows ? Math.max(1, Math.ceil(rows.total / rows.page_size)) : 1;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Identity & access"
        title="People and roles"
        description="Provision admin, fraud operations and customer accounts. Roles enforce a strict boundary — customers never see internal investigation data."
        actions={
          <Button onClick={() => setOpen(true)} variant="violet">
            <Plus className="h-4 w-4" /> New account
          </Button>
        }
      />

      <div className="panel overflow-hidden">
        <div className="flex flex-col gap-3 border-b border-white/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-600" />
            <Input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
              placeholder="Search name, username or email"
              className="h-9 pl-9 text-xs"
            />
          </div>
          <div className="flex items-center gap-2">
            <Select
              value={role}
              onChange={(event) => {
                setRole(event.target.value);
                setPage(1);
              }}
              className="h-9 w-36 text-xs"
            >
              <option value="">All roles</option>
              <option value="admin">Admin</option>
              <option value="employee">Employee</option>
              <option value="customer">Customer</option>
            </Select>
            <span className="text-[11px] text-slate-500">{rows?.total ?? 0} accounts</span>
          </div>
        </div>

        {loading ? (
          <div className="p-4"><TableSkeleton /></div>
        ) : error ? (
          <div className="p-8 text-center text-sm text-rose-300">{error}</div>
        ) : !rows?.items.length ? (
          <EmptyState icon={UsersRound} title="No accounts match" description="Try a different search or create a new account." />
        ) : (
          <div className="overflow-x-auto">
            <table className="table-shell min-w-[820px]">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Role</th>
                  <th>Reference</th>
                  <th>Last sign-in</th>
                  <th>Status</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.items.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <div className="flex items-center gap-3">
                        <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.03] text-[10px] font-semibold text-slate-300">
                          {user.full_name.split(" ").map((part) => part[0]).slice(0, 2).join("")}
                        </div>
                        <div>
                          <div className="text-[13px] font-medium text-slate-200">{user.full_name}</div>
                          <div className="font-mono text-[10px] text-slate-500">@{user.username} · {user.email || "no email"}</div>
                        </div>
                      </div>
                    </td>
                    <td><Badge tone={roleTone[user.role]}>{user.role}</Badge></td>
                    <td className="text-xs text-slate-400">{user.customer_ref || "—"}{user.segment ? <span className="text-slate-600"> · {user.segment}</span> : null}</td>
                    <td className="text-xs text-slate-400">{user.last_login_at ? relative(user.last_login_at) : "Never"}</td>
                    <td>
                      <span className={`inline-flex items-center gap-1.5 text-[11px] ${user.is_active ? "text-emerald-300" : "text-slate-500"}`}>
                        <span className={`h-1.5 w-1.5 rounded-full ${user.is_active ? "bg-emerald-400" : "bg-slate-600"}`} />
                        {user.is_active ? "Active" : "Disabled"}
                      </span>
                    </td>
                    <td className="text-right">
                      <Button
                        size="sm"
                        variant={user.is_active ? "danger" : "outline"}
                        disabled={busyId === user.id}
                        onClick={() => toggleActive(user)}
                      >
                        {busyId === user.id ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                        {user.is_active ? "Deactivate" : "Reactivate"}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-white/[0.06] px-4 py-3 text-[11px] text-slate-500">
          <span>Page {page} of {totalPages}</span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</Button>
            <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>Next</Button>
          </div>
        </div>
      </div>

      <div className="panel flex items-start gap-3 p-4">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-violet-300" />
        <p className="text-[11px] leading-relaxed text-slate-500">
          Passwords are hashed with Argon2id and never returned by the API. Deactivating an account
          invalidates future sessions immediately. The last active administrator cannot deactivate themselves.
        </p>
      </div>

      <CreateUserDialog
        open={open}
        onClose={() => setOpen(false)}
        onCreated={() => {
          setOpen(false);
          setTick((value) => value + 1);
        }}
      />
    </div>
  );
}

function CreateUserDialog({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [form, setForm] = useState({
    username: "",
    password: "",
    full_name: "",
    email: "",
    role: "employee",
    initial_deposit: 100000,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    const nextErrors: Record<string, string> = {};
    if (form.username.trim().length < 3) nextErrors.username = "At least 3 characters";
    if (form.password.length < 8) nextErrors.password = "At least 8 characters";
    if (form.full_name.trim().length < 2) nextErrors.full_name = "Enter the full name";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    setSubmitting(true);
    try {
      await api.post("/api/admin/users", {
        username: form.username.trim(),
        password: form.password,
        full_name: form.full_name.trim(),
        email: form.email.trim(),
        role: form.role,
        initial_deposit: Number(form.initial_deposit) || 0,
      });
      toast.success("Account created");
      setForm({ username: "", password: "", full_name: "", email: "", role: "employee", initial_deposit: 100000 });
      onCreated();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not create account");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Create account"
      description="New accounts are synthetic and audit-logged."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="violet" onClick={submit} disabled={submitting}>
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserRound className="h-4 w-4" />}
            Create account
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="new-name">Full name</Label>
            <Input id="new-name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} placeholder="Asha Menon" />
            <FieldError message={errors.full_name} />
          </div>
          <div>
            <Label htmlFor="new-username">Username</Label>
            <Input id="new-username" value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} placeholder="asha.menon" />
            <FieldError message={errors.username} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="new-role">Role</Label>
            <Select id="new-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <option value="employee">Fraud operations</option>
              <option value="customer">Customer</option>
              <option value="admin">Administrator</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="new-email">Email</Label>
            <Input id="new-email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@warlords.bank" />
          </div>
        </div>
        <div>
          <Label htmlFor="new-password">Temporary password</Label>
          <Input id="new-password" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="At least 8 characters" />
          <FieldError message={errors.password} />
        </div>
        {form.role === "customer" ? (
          <div>
            <Label htmlFor="new-deposit" hint="Synthetic only">Opening balance (INR)</Label>
            <Input id="new-deposit" type="number" value={form.initial_deposit} onChange={(e) => setForm({ ...form, initial_deposit: Number(e.target.value) })} />
          </div>
        ) : null}
        <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3 text-[10px] leading-relaxed text-slate-500">
          The new account will be created with the selected role and an audit entry. No email is sent in this demo.
        </div>
      </div>
    </Dialog>
  );
}
