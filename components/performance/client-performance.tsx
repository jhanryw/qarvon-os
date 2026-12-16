import Link from "next/link";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { createClient } from "@/lib/supabase/server";
import { evaluate } from "@/lib/performance/engine";
import { loadInput, loadSettings } from "@/lib/performance/load";
import { GroupCard, money } from "@/components/performance/group-card";

// Resultado atual do cliente (calculado agora). Falha aqui não derruba a página.
export async function ClientPerformance({ clientId }: { clientId: string }) {
  const { organizationId } = await getTenantContext();
  let evaluation;
  try {
    const db = await createClient();
    const now = new Date();
    const [settings, input] = await Promise.all([loadSettings(db, organizationId), loadInput(db, organizationId, now, { clientId })]);
    evaluation = evaluate(input, settings, now);
  } catch (error) {
    console.error("performance: falha ao avaliar cliente", error);
    return <p className="text-sm text-foreground-muted">Inteligência de performance indisponível no momento.</p>;
  }
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">Performance</h2>
        <Link href={`/clientes/${clientId}`} className="text-xs text-accent hover:underline">Configurar modelos na ficha do cliente</Link>
      </div>
      {evaluation.accounts.map((a) => <p key={a.id} className="text-xs text-foreground-secondary">{a.name}: {a.fresh ? `ontem (${a.yesterday.split("-").reverse().join("/")}) ${money(a.spendYesterday, a.currency)} investidos` : "sincronização desatualizada — resultados não classificados"}</p>)}
      {evaluation.groups.map((g) => <GroupCard key={g.key} group={g} />)}
      {evaluation.groups.length === 0 && <p className="text-sm text-foreground-muted">Nenhuma campanha com métrica de custo compatível.</p>}
      {evaluation.other.map((o) => <p key={o.currency} className="text-xs text-foreground-secondary">Outros objetivos (alcance, cliques etc.): {money(o.spend7d, o.currency)} em 7 dias, sem custo por resultado.</p>)}
    </section>
  );
}
