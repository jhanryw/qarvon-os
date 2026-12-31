"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  MessageCircle,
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
  Bell,
  Menu,
  X,
} from "lucide-react";
import { SignOutButton } from "@/components/notifications/sign-out-button";
import { can, type Permission, type UserRole } from "@/lib/auth/permissions";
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
      { href: "/notificacoes", label: "Notificações", icon: Bell, permission: "traffic.write" },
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
      { href: "/connect", label: "Connect", icon: MessageCircle, permission: "connect.use" },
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
  unread?: number;
}

export function Sidebar({ userName, organizationName, role, executive = false, unread = 0 }: SidebarProps) {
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

  // celular: barra no topo e menu em gaveta; fecha ao navegar
  const [open, setOpen] = useState(false);
  const [openedAt, setOpenedAt] = useState(pathname);
  if (openedAt !== pathname) { setOpenedAt(pathname); setOpen(false); }
  const badge = unread > 0 && <span className="rounded-full bg-accent px-1.5 text-xs font-semibold text-black">{unread > 99 ? "99+" : unread}</span>;

  function toggleCollapsed() {
    setCollapsed((current) => !current);
  }

  return (
    <>
      <header className="sticky top-0 z-30 flex items-center justify-between bg-graphite px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] text-white md:hidden">
        <Image src="/brand/qarvon-logo.png" alt="Qarvon" width={64} height={32} className="h-6 w-auto" priority />
        <div className="flex items-center gap-1">
          {can(role, "traffic.write") && (
            <Link href="/notificacoes" aria-label={`Notificações (${unread} não lidas)`} className="flex h-11 min-w-11 items-center justify-center gap-1 rounded-md">
              <Bell size={20} aria-hidden="true" />{badge}
            </Link>
          )}
          <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? "Fechar menu" : "Abrir menu"} className="flex h-11 w-11 items-center justify-center rounded-md">
            {open ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
          </button>
        </div>
      </header>
      {open && <button type="button" aria-label="Fechar menu" onClick={() => setOpen(false)} className="fixed inset-0 z-30 bg-black/50 md:hidden" />}
    <aside
      className={cn(
        "flex shrink-0 flex-col bg-graphite text-white transition-[width]",
        "max-md:fixed max-md:bottom-0 max-md:right-0 max-md:top-0 max-md:z-40 max-md:w-72 max-md:pt-[env(safe-area-inset-top)] max-md:pb-[env(safe-area-inset-bottom)]",
        !open && "max-md:hidden",
        "md:sticky md:top-0 md:h-screen",
        collapsed ? "md:w-14" : "md:w-60",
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
          <div className="min-w-0">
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
              <p className="px-2 pb-1 text-xs font-medium uppercase tracking-wide text-white/40">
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
                      collapsed ? "justify-center max-md:justify-start max-md:gap-2.5" : "gap-2.5",
                      "max-md:min-h-11",
                      active
                        ? "bg-accent/15 text-accent"
                        : "text-white/70 hover:bg-white/10 hover:text-white",
                    )}
                  >
                    <Icon size={16} className="shrink-0" aria-hidden="true" />
                    <span className={cn("truncate", collapsed && "md:hidden")}>{item.label}</span>
                    {item.href === "/notificacoes" && <span className={cn("ml-auto", collapsed && "md:hidden")}>{badge}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-white/10 px-3 py-3">
        {!collapsed && (
          <p className="mb-2 min-w-0 truncate text-xs text-white/50">{userName}</p>
        )}
        <SignOutButton className="flex min-h-9 w-full items-center justify-center gap-2 rounded-md bg-white/10 text-sm font-medium text-white hover:bg-white/15">
          <LogOut size={14} aria-hidden="true" />
          <span className={cn(collapsed && "md:hidden")}>Sair</span>
        </SignOutButton>
      </div>
    </aside>
    </>
  );
}
