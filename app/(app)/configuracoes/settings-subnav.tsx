import Link from "next/link";
import { cn } from "@/lib/utils/cn";

const TABS = [
  { href: "/configuracoes/pipeline", label: "Pipeline", key: "pipeline" as const },
  { href: "/configuracoes/producao", label: "Produção", key: "producao" as const },
  { href: "/configuracoes/servicos", label: "Serviços", key: "servicos" as const },
  { href: "/configuracoes/integracoes/meta", label: "Meta Conversions API", key: "meta-conversions" as const },
  { href: "/configuracoes/integracoes/meta-marketing", label: "Meta Marketing API", key: "meta-marketing" as const },
];

interface SettingsSubnavProps {
  active: "pipeline" | "producao" | "servicos" | "meta-conversions" | "meta-marketing";
}

export function SettingsSubnav({ active }: SettingsSubnavProps) {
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
