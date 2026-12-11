import { PortalFrame } from "@/components/layout/portal-frame";

export default function EmployeeLayout({ children }: { children: React.ReactNode }) {
  return <PortalFrame portal="employee">{children}</PortalFrame>;
}
