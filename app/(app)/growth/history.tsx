"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { archiveSimulationAction, deleteSimulationAction, duplicateSimulationAction } from "@/lib/growth/actions";

interface Row { id: string; name: string; mode: string; niche: string | null; updatedAt: string; engine: string; refs: number; leadId: string | null; revision: number; archived: boolean; company: string | null }

export function HistoryTable({ sims, leads, showArchived }: { sims: Row[]; leads: Array<{ id: string; name: string }>; showArchived: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const act = (fn: () => Promise<{ status: string; message?: string }>) => start(async () => { const r = await fn(); setMsg(r.status === "success" ? null : (r.message ?? "Erro")); router.refresh(); });
  return (
    <section>
      <div className="mb-2 flex items-center gap-3"><h2 className="text-sm font-semibold">Histórico de simulações</h2>
        <Link className="text-xs underline" href={showArchived ? "/growth" : "/growth?arquivadas=1"}>{showArchived ? "Ocultar arquivadas" : "Mostrar arquivadas"}</Link>{msg && <span className="text-xs text-danger">{msg}</span>}</div>
      {sims.length === 0 ? <p className="text-sm text-foreground-secondary">Nenhuma simulação.</p> : (
        <div className="overflow-x-auto">
<table className="w-full text-sm"><thead><tr className="border-b border-border text-left text-xs text-foreground-secondary"><th className="py-1">Nome</th><th>Empresa</th><th>Modo</th><th>Lead</th><th>Rev.</th><th>Refs</th><th>Atualizada</th><th /></tr></thead>
          <tbody>{sims.map((s) => (
            <tr key={s.id} className={`border-b border-border ${s.archived ? "opacity-60" : ""}`}><td className="py-1"><Link className="underline" href={`/growth?sim=${s.id}`}>{s.name}</Link>{s.archived && " (arquivada)"}</td><td>{s.company ?? "—"}</td><td>{s.mode === "INVESTMENT" ? "Investimento" : "Meta"}</td>
              <td>{leads.find((l) => l.id === s.leadId)?.name ?? "—"}</td><td>{s.revision}</td><td>{s.refs}</td><td>{new Date(s.updatedAt).toLocaleString("pt-BR")}</td>
              <td className="space-x-2 whitespace-nowrap text-xs"><button disabled={pending} className="underline" onClick={() => act(() => duplicateSimulationAction(s.id))}>Duplicar</button>
                <button disabled={pending} className="underline" onClick={() => act(() => archiveSimulationAction(s.id, !s.archived))}>{s.archived ? "Restaurar" : "Arquivar"}</button>
                {s.archived && <button disabled={pending} className="underline text-danger" onClick={() => { if (confirm(`Excluir definitivamente "${s.name}" e suas revisões? Só é possível sem vínculo com lead, cópias ou relatório exportado.`)) act(() => deleteSimulationAction(s.id)); }}>Excluir</button>}</td></tr>))}</tbody></table>
</div>
      )}
    </section>
  );
}
