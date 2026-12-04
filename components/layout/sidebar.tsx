"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut } from "@/lib/auth/actions";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { cn } from "@/lib/utils/cn";

// Estrutura de navegação completa: docs/DESIGN_SYSTEM.md §8 /
// docs/specs/01-foundation.md. Um item só entra aqui quando sua rota
// existe de fato — nunca um placeholder "em breve" (CLAUDE.md §3).
interface NavItem {
  href: string;
  label: string;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: "Área pessoal",
    items: [{ href: "/dashboard", label: "Visão geral" }],
  },
  {
    label: "Operação",
    items: [
      { href: "/clientes", label: "Clientes" },
      { href: "/trafego-pago", label: "Tráfego pago" },
    ],
  },
  {
    label: "Gestão",
    items: [
      { href: "/crm/pipeline", label: "Comercial" },
      { href: "/financeiro", label: "Financeiro" },
    ],
  },
  {
    label: "Sistema",
    items: [{ href: "/configuracoes", label: "Configurações" }],
  },
];

interface SidebarProps {
  userName: string;
  organizationName: string;
}

export function Sidebar({ userName, organizationName }: SidebarProps) {
  const pathname = usePathname();
  // Estado só de sessão (sem persistência): simples e sem risco de
  // mismatch de hidratação (servidor e cliente sempre partem de
  // "expandido"). Persistir entre reloads não foi pedido no briefing —
  // CLAUDE.md §14/§19, não otimizar/adicionar o que não foi requisitado.
  const [collapsed, setCollapsed] = useState(false);

  function toggleCollapsed() {
    setCollapsed((current) => !current);
  }

  return (
    <aside
      className={cn(
        "flex h-screen shrink-0 flex-col border-r border-border bg-surface transition-[width]",
        collapsed ? "w-14" : "w-60",
      )}
    >
      <div className="flex items-center justify-between border-b border-border px-3 py-4">
        {!collapsed && (
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-foreground">
              Qarvon OS
            </p>
            <p className="truncate text-xs text-foreground-muted">
              {organizationName}
            </p>
          </div>
        )}
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
          title={collapsed ? "Expandir menu" : "Recolher menu"}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-foreground-secondary hover:bg-surface-hover"
        >
          <svg
            viewBox="0 0 16 16"
            width="14"
            height="14"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            aria-hidden="true"
          >
            <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" />
            <path d={collapsed ? "M6.5 2.5v11" : "M10.5 2.5v11"} />
          </svg>
        </button>
      </div>

      <nav className="flex-1 space-y-4 overflow-y-auto px-2 py-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            {!collapsed && (
              <p className="px-2 pb-1 text-xs font-medium uppercase tracking-wide text-foreground-muted">
                {group.label}
              </p>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const active =
                  pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={collapsed ? item.label : undefined}
                    className={cn(
                      "flex items-center rounded-md px-2 py-1.5 text-sm font-medium transition-colors",
                      collapsed ? "justify-center" : "gap-2",
                      active
                        ? "bg-accent-subtle text-accent"
                        : "text-foreground-secondary hover:bg-surface-hover hover:text-foreground",
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-5 w-5 shrink-0 items-center justify-center rounded text-xs font-semibold",
                        active ? "bg-accent text-accent-foreground" : "bg-surface-hover",
                      )}
                    >
                      {item.label.charAt(0)}
                    </span>
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-border px-3 py-3">
        <div
          className={cn(
            "flex items-center",
            collapsed ? "flex-col gap-2" : "justify-between gap-2",
          )}
        >
          {!collapsed && (
            <p className="min-w-0 truncate text-xs text-foreground-muted">
              {userName}
            </p>
          )}
          <ThemeToggle />
        </div>
        <form action={signOut} className={collapsed ? "mt-2" : "mt-2"}>
          <Button
            type="submit"
            variant="secondary"
            className={cn("w-full", collapsed && "px-0 text-xs")}
          >
            {collapsed ? "Sair" : "Sair"}
          </Button>
        </form>
      </div>
    </aside>
  );
}
