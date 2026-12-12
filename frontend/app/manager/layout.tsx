import { PortalFrame } from "@/components/layout/portal-frame";

export default function ManagerLayout({ children }: { children: React.ReactNode }) {
  return <PortalFrame portal="manager">{children}</PortalFrame>;
}
