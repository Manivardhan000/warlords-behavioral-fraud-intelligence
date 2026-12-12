import {
  ArrowLeftRight,
  BellRing,
  BrainCircuit,
  FileBarChart,
  FolderSearch,
  LayoutDashboard,
  Send,
  SlidersHorizontal,
  Sparkles,
  ScrollText,
  Users,
  UsersRound,
  type LucideIcon,
} from "lucide-react";
import type { Portal } from "@/lib/types";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

export const navConfig: Record<Portal, NavItem[]> = {
  admin: [
    { href: "/admin", label: "Overview", icon: LayoutDashboard },
    { href: "/admin/users", label: "People & roles", icon: Users },
    { href: "/admin/policies", label: "Risk policy", icon: SlidersHorizontal },
    { href: "/admin/audit", label: "Audit trail", icon: ScrollText },
    { href: "/admin/system", label: "AI & model", icon: BrainCircuit },
  ],
  employee: [
    { href: "/employee", label: "Overview", icon: LayoutDashboard },
    { href: "/employee/transactions", label: "Transactions", icon: ArrowLeftRight },
    { href: "/employee/cases", label: "Cases", icon: FolderSearch },
    { href: "/employee/customers", label: "Customers", icon: UsersRound },
    { href: "/employee/reports", label: "Reports", icon: FileBarChart },
  ],
  manager: [
    { href: "/manager", label: "Overview", icon: LayoutDashboard },
    { href: "/manager/escalations", label: "Escalations", icon: BellRing },
  ],
  customer: [
    { href: "/customer", label: "Overview", icon: LayoutDashboard },
    { href: "/customer/transfer", label: "Send money", icon: Send },
    { href: "/customer/transactions", label: "Activity", icon: ArrowLeftRight },
    { href: "/customer/alerts", label: "Security alerts", icon: BellRing },
    { href: "/customer/insights", label: "Insights", icon: Sparkles },
  ],
};
