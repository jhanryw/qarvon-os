import Link from "next/link";

// Navegação enxuta: receber/pagar são filtros de Lançamentos; contas e categorias
// ficam em Configurações. As demais telas continuam acessíveis por URL (dados preservados).
const LINKS = [
  ["/financeiro", "Visão geral"],
  ["/financeiro/lancamentos", "Lançamentos"],
  ["/financeiro/fluxo", "Fluxo de caixa"],
] as const;

export function FinanceNav() {
  return (
    <nav aria-label="Financeiro" className="mx-auto mb-4 flex max-w-6xl flex-wrap items-center gap-1">
      {LINKS.map(([href, label]) => (
        <Link key={href} href={href} className="rounded-md px-2 py-1 text-sm text-foreground-muted hover:bg-surface-hover hover:text-foreground">
          {label}
        </Link>
      ))}
      <Link href="/financeiro/lancamentos?novo=1" className="ml-auto rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-white">
        Novo lançamento
      </Link>
    </nav>
  );
}
