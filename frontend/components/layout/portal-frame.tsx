"use client";

import { PortalShell } from "@/components/layout/portal-shell";
import { PageSkeleton } from "@/components/ui/skeleton";
import { useSession } from "@/lib/use-session";
import type { Portal } from "@/lib/types";

export function PortalFrame({ portal, children }: { portal: Portal; children: React.ReactNode }) {
  const { user, loading } = useSession(portal);
  if (loading || !user) {
    return (
      <div className="min-h-screen bg-[#050814] p-6 lg:p-10">
        <PageSkeleton />
      </div>
    );
  }
  return (
    <PortalShell portal={portal} user={user}>
      {children}
    </PortalShell>
  );
}
