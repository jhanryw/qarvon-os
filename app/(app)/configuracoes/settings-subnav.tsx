import Link from "next/link";
import { cn } from "@/lib/utils/cn";

// Agrupamento aproximado da estrutura-alvo de Configurações (CLAUDE.md
// "Central de configurações"): Organização, Serviços, Comercial (pipeline),
// Produção, Agenda, Integrações. Equipe e permissões, Contratos,
// Financeiro, Automações e Segurança ainda não têm aba própria aqui —
// cada uma continua acessível pela sua própria área (ex.: /contratos,
// /financeiro) até ganhar uma tela de configuração dedicada.
const TABS = [
  { href: "/configuracoes/organizacao", label: "Organização", key: "organizacao" as const },
  { href: "/configuracoes/equipe", label: "Equipe", key: "equipe" as const },
  { href: "/configuracoes/servicos", label: "Serviços", key: "servicos" as const },
  { href: "/configuracoes/pipeline", label: "Comercial", key: "pipeline" as const },
  { href: "/configuracoes/producao", label: "Produção", key: "producao" as const },
  { href: "/configuracoes/agenda", label: "Agenda", key: "agenda" as const },
  { href: "/configuracoes/integracoes", label: "Integrações", key: "integracoes" as const },
  { href: "/configuracoes/integracoes/meta", label: "Meta Conversions API", key: "meta-conversions" as const },
  { href: "/configuracoes/integracoes/meta-marketing", label: "Meta Marketing API", key: "meta-marketing" as const },
  { href: "/configuracoes/diagnostico", label: "Diagnóstico", key: "diagnostico" as const },
];

interface SettingsSubnavProps {
  active:
    | "organizacao"
    | "equipe"
    | "pipeline"
    | "producao"
    | "servicos"
    | "agenda"
    | "meta-conversions"
    | "meta-marketing"
    | "integracoes"
    | "diagnostico";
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
