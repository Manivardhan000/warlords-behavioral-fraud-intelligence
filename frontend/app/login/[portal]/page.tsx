import { notFound } from "next/navigation";
import { LoginExperience } from "@/components/auth/login-experience";
import type { Portal } from "@/lib/types";

const portals = ["admin", "employee", "manager", "customer"] as const;

export default function PortalLoginPage({ params }: { params: { portal: string } }) {
  if (!portals.includes(params.portal as Portal)) notFound();
  return <LoginExperience portal={params.portal as Portal} />;
}
