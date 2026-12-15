"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  MegaphoneIcon,
  Clapperboard,
  Handshake,
  ClipboardList,
  Wallet,
  Gauge,
  CalendarDays,
  FileText,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  TrendingUp,
} from "lucide-react";
import { signOut } from "@/lib/auth/actions";
import { can, type Permission, type UserRole } from "@/lib/auth/permissions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";

// Estrutura de navegação completa: docs/DESIGN_SYSTEM.md §8 /
// docs/specs/01-foundation.md. Um item só entra aqui quando sua rota
// existe de fato — nunca um placeholder "em breve" (CLAUDE.md §3).
interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  permission?: Permission;
}

interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: "Área pessoal",
    items: [{ href: "/dashboard", label: "Visão geral", icon: LayoutDashboard, permission: "dashboard" }],
  },
  {
    label: "Operação",
    items: [
      { href: "/clientes", label: "Clientes", icon: Users },
      { href: "/trafego-pago", label: "Tráfego pago", icon: MegaphoneIcon },
      { href: "/producao", label: "Produção", icon: Clapperboard },
    ],
  },
  {
    label: "Gestão",
    items: [
      { href: "/crm/pipeline", label: "Comercial", icon: Handshake, permission: "crm" },
      { href: "/forms", label: "Forms", icon: ClipboardList, permission: "forms.responses" },
      { href: "/growth", label: "Growth", icon: TrendingUp, permission: "growth" },
      { href: "/contratos", label: "Contratos", icon: FileText, permission: "contracts.summary" },
      { href: "/financeiro", label: "Financeiro", icon: Wallet, permission: "finance" },
      { href: "/agenda", label: "Agenda", icon: CalendarDays },
    ],
  },
  {
    label: "Sistema",
    items: [{ href: "/configuracoes", label: "Configurações", icon: Settings }],
  },
];

interface SidebarProps {
  userName: string;
  organizationName: string;
  role: UserRole;
  executive?: boolean;
}

export function Sidebar({ userName, organizationName, role, executive = false }: SidebarProps) {
  // Cockpit depende da concessão executiva, não do papel.
  const navGroups = executive
    ? [{ label: "Diretoria", items: [{ href: "/cockpit", label: "Cockpit", icon: Gauge }] as NavItem[] }, ...NAV_GROUPS]
    : NAV_GROUPS;
  const groups = navGroups.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.permission || can(role, item.permission)),
  })).filter((group) => group.items.length > 0);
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
        "flex h-screen shrink-0 flex-col bg-graphite text-white transition-[width]",
        collapsed ? "w-14" : "w-14 md:w-60",
      )}
    >
      <div className="flex items-center justify-between border-b border-white/10 px-3 py-4">
        {collapsed ? (
          // Logo oficial exige fundo escuro (docs/DESIGN_SYSTEM.md §4) — a
          // sidebar já é escura (bg-graphite), então é a superfície natural
          // para ela, sem precisar de uma área preta dedicada adicional.
          <Image
            src="/brand/qarvon-logo.png"
            alt="Qarvon"
            width={24}
            height={12}
            className="mx-auto h-auto w-6"
            priority
          />
        ) : (
          <div className="min-w-0 max-md:hidden">
            <Image
              src="/brand/qarvon-logo.png"
              alt="Qarvon"
              width={108}
              height={54}
              className="h-7 w-auto"
              priority
            />
            <p className="mt-1 truncate text-xs text-white/50">{organizationName}</p>
          </div>
        )}
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
          title={collapsed ? "Expandir menu" : "Recolher menu"}
          className="max-md:hidden flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-white/70 hover:bg-white/10 hover:text-white"
        >
          {collapsed ? (
            <PanelLeftOpen size={16} aria-hidden="true" />
          ) : (
            <PanelLeftClose size={16} aria-hidden="true" />
          )}
        </button>
      </div>

      <nav className="flex-1 space-y-4 overflow-y-auto px-2 py-4">
        {groups.map((group) => (
          <div key={group.label}>
            {!collapsed && (
              <p className="max-md:hidden px-2 pb-1 text-xs font-medium uppercase tracking-wide text-white/40">
                {group.label}
              </p>
            )}
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const active =
                  pathname === item.href || pathname.startsWith(`${item.href}/`);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={item.label}
                    aria-label={item.label}
                    className={cn(
                      "flex items-center rounded-md px-2 py-1.5 text-sm font-medium transition-colors",
                      collapsed ? "justify-center" : "gap-2.5 max-md:justify-center",
                      active
                        ? "bg-accent/15 text-accent"
                        : "text-white/70 hover:bg-white/10 hover:text-white",
                    )}
                  >
                    <Icon size={16} className="shrink-0" aria-hidden="true" />
                    {!collapsed && <span className="truncate max-md:hidden">{item.label}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 px-3 py-3">
        {!collapsed && (
          <p className="max-md:hidden mb-2 min-w-0 truncate text-xs text-white/50">{userName}</p>
        )}
        <form action={signOut}>
          <Button
            type="submit"
            variant="secondary"
            className={cn(
              "w-full justify-center gap-2 bg-white/10 text-white hover:bg-white/15",
              collapsed ? "px-0" : "max-md:px-0",
            )}
          >
            <LogOut size={14} aria-hidden="true" />
            {!collapsed && <span className="max-md:hidden">Sair</span>}
          </Button>
        </form>
      </div>
    </aside>
  );
}
