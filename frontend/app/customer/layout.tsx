import { PortalFrame } from "@/components/layout/portal-frame";

export default function CustomerLayout({ children }: { children: React.ReactNode }) {
  return <PortalFrame portal="customer">{children}</PortalFrame>;
}
