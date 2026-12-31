"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils/cn";

const TABS = [
  ["", "Visão geral", true], ["conversas", "Conversas", false], ["contatos", "Contatos", false], ["segmentos", "Segmentos", true],
  ["templates", "Templates", true], ["campanhas", "Campanhas", true], ["automacoes", "Automações", true], ["conexoes", "Conexões", true],
  ["integracoes", "Integrações", true], ["ajustes", "Ajustes", true],
] as const;

export function CompanyNav({ companyId, admin }: { companyId: string; admin: boolean }) {
  const path = usePathname();
  return (
    <nav className="flex flex-wrap gap-1 border-b border-border pb-2" aria-label="Módulos do Connect">
      {TABS.filter((t) => admin || !t[2]).map(([slug, label]) => {
        const href = `/connect/${companyId}${slug ? `/${slug}` : ""}`;
        const active = slug ? path.startsWith(href) : path === href;
        return <Link key={slug} href={href} aria-current={active ? "page" : undefined} className={cn("rounded-md px-3 py-1.5 text-sm", active ? "bg-background-subtle font-medium text-foreground" : "text-foreground-secondary hover:bg-surface-hover")}>{label}</Link>;
      })}
    </nav>
  );
}
