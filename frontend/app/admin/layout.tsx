import { PortalFrame } from "@/components/layout/portal-frame";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <PortalFrame portal="admin">{children}</PortalFrame>;
}
