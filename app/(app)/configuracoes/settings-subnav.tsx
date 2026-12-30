import Link from "next/link";
import { cn } from "@/lib/utils/cn";

// Agrupamento aproximado da estrutura-alvo de Configurações (CLAUDE.md
// "Central de configurações"): Organização, Serviços, Comercial (pipeline),
// Produção, Agenda, Integrações. Equipe e permissões, Contratos,
// Financeiro, Automações e Segurança ainda não têm aba própria aqui —
// cada uma continua acessível pela sua própria área (ex.: /contratos,
// /financeiro) até ganhar uma tela de configuração dedicada.
const TABS = [
  { group: "Organização", href: "/configuracoes/organizacao", label: "Empresa", key: "organizacao" as const },
  { group: "Organização", href: "/configuracoes/equipe", label: "Equipe e permissões", key: "equipe" as const },
  { group: "Catálogo", href: "/configuracoes/servicos", label: "Serviços e produtos", key: "servicos" as const },
  { group: "Operação", href: "/configuracoes/pipeline", label: "Pipeline comercial", key: "pipeline" as const },
  { group: "Operação", href: "/configuracoes/producao", label: "Produção", key: "producao" as const },
  { group: "Operação", href: "/configuracoes/agenda", label: "Agenda", key: "agenda" as const },
  { group: "Operação", href: "/configuracoes/notificacoes", label: "Avisos", key: "notificacoes" as const },
  { group: "Financeiro", href: "/financeiro/contas", label: "Contas e categorias", key: "financeiro" as const },
  { group: "Integrações", href: "/configuracoes/formularios", label: "Forms", key: "formularios" as const },
  { group: "Integrações", href: "/configuracoes/integracoes", label: "Visão geral", key: "integracoes" as const },
  { group: "Integrações", href: "/configuracoes/integracoes/meta", label: "Meta Conversions API", key: "meta-conversions" as const },
  { group: "Integrações", href: "/configuracoes/integracoes/meta-marketing", label: "Meta Marketing API", key: "meta-marketing" as const },
  { group: "Integrações", href: "/configuracoes/integracoes/whatsapp", label: "WhatsApp", key: "whatsapp" as const },
  { group: "Diagnóstico", href: "/configuracoes/diagnostico", label: "Saúde do sistema", key: "diagnostico" as const },
];

interface SettingsSubnavProps {
  active:
    | "organizacao"
    | "equipe"
    | "pipeline"
    | "producao"
    | "servicos"
    | "agenda"
    | "notificacoes"
    | "meta-conversions"
    | "meta-marketing"
    | "whatsapp"
    | "integracoes"
    | "diagnostico"
    | "formularios"
    | "financeiro";
}

export function SettingsSubnav({ active }: SettingsSubnavProps) {
  const groups = [...new Set(TABS.map((t) => t.group))];
  return (
    <div className="mb-6 space-y-2 border-b border-border pb-3">
      {groups.map((group) => (
        <div key={group} className="flex flex-wrap items-center gap-1">
          <span className="w-24 shrink-0 text-xs uppercase tracking-wide text-foreground-muted">{group}</span>
          {TABS.filter((t) => t.group === group).map((tab) => (
            <Link
              key={tab.key}
              href={tab.href}
              className={cn(
                "rounded-md px-2 py-1 text-sm font-medium",
                active === tab.key ? "bg-surface-hover text-foreground" : "text-foreground-muted hover:text-foreground-secondary",
              )}
            >
              {tab.label}
            </Link>
          ))}
        </div>
      ))}
    </div>
  );
}
