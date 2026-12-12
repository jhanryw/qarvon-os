import Link from "next/link";
import { cn } from "@/lib/utils/cn";

// Abas dentro da área de conteúdo de um cliente: Kanban e Roteiros leem a
// mesma fonte (production_tasks).
export function ClientProductionTabs({ clientId, active }: { clientId: string; active: "kanban" | "roteiros" }) {
  const tabs = [
    { key: "kanban" as const, label: "Kanban", href: `/producao/${clientId}` },
    { key: "roteiros" as const, label: "Roteiros", href: `/producao/${clientId}/roteiros` },
  ];
  return (
    <div className="flex gap-4 border-b border-border">
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          className={cn(
            "border-b-2 px-1 pb-2 text-sm font-medium",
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
