"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getMe, homeFor } from "@/lib/auth";
import type { Me, Portal } from "@/lib/types";

export function useSession(portal: Portal) {
  const router = useRouter();
  const [user, setUser] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    getMe()
      .then((me) => {
        if (cancelled) return;
        if (me.role !== portal) {
          router.replace(homeFor(me.role));
          return;
        }
        setUser(me);
      })
      .catch(() => {
        if (!cancelled) router.replace(`/login/${portal}`);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [portal, router]);

  return { user, loading };
}
