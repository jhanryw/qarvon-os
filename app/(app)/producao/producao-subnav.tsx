import Link from "next/link";
import { cn } from "@/lib/utils/cn";

const TABS = [
  { href: "/producao", label: "Por cliente", key: "clientes" as const },
  { href: "/producao/todas", label: "Todas as tarefas", key: "todas" as const },
  { href: "/producao/minhas-tarefas", label: "Minhas tarefas", key: "minhas" as const },
  { href: "/producao/calendario", label: "Calendário editorial", key: "calendario" as const },
  { href: "/producao/gravacoes", label: "Agenda de gravações", key: "gravacoes" as const },
];

interface ProducaoSubnavProps {
  active: "clientes" | "todas" | "minhas" | "calendario" | "gravacoes";
}

export function ProducaoSubnav({ active }: ProducaoSubnavProps) {
  return (
    <div className="mb-6 flex flex-wrap gap-4 border-b border-border">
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
