import Link from "next/link";
import { cn } from "@/lib/utils/cn";

const TABS = [
  { href: "/crm/pipeline", label: "Pipeline", key: "pipeline" as const },
  { href: "/crm", label: "Leads", key: "leads" as const },
  { href: "/crm/dashboard", label: "Dashboard", key: "dashboard" as const },
];

interface CrmSubnavProps {
  active: "pipeline" | "leads" | "dashboard";
}

// Compartilhado entre /crm (lista, já existente) e /crm/pipeline (Kanban,
// novo) — a lista não foi movida nem removida, só ganhou uma aba irmã.
export function CrmSubnav({ active }: CrmSubnavProps) {
  return (
    <div className="mb-6 flex gap-4 border-b border-border">
      {TABS.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          className={cn(
            "border-b-2 px-1 pb-3 text-sm font-medium",
            active === tab.key
              ? "border-accent text-foreground"
              : "border-transparent text-foreground-muted hover:text-foreground-secondary",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </div>
  );
}
