import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requirePageAccess } from "@/lib/auth/require-permission";
import { can } from "@/lib/auth/permissions";
import { listCommercialRecords } from "@/lib/commercial/queries";
import { dealSchema, diagnosisSchema } from "@/lib/commercial/schemas";
import { computeScore, BAND_LABELS } from "@/lib/commercial/score";
import { DiagnosisForm } from "./diagnosis-form";
import { DealForm } from "./deal-form";

export default async function Page({ params }: { params: Promise<{ leadId: string }> }) {
  const context = await requirePageAccess("crm");
  const { leadId } = await params;
  if (!z.string().uuid().safeParse(leadId).success) notFound();
  const { lead, records, unavailable } = await listCommercialRecords(leadId);
  if (!lead) notFound();

  const diagnoses = records.filter((r) => r.kind === "DIAGNOSIS");
  const deals = records.filter((r) => r.kind === "DEAL");
  const diagnosis = diagnosisSchema.safeParse(diagnoses[0]?.data).data;
  const deal = dealSchema.safeParse(deals[0]?.data).data;
  const canDeal = can(context.profile.role, "commercial.deals");

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-6">
      <div>
        <Link href={`/crm?leadId=${lead.id}`} className="text-sm text-foreground-secondary underline">Voltar ao CRM</Link>
        <h1 className="mt-1 text-xl font-semibold">Mesa comercial — {lead.company ?? lead.name}</h1>
      </div>
      {unavailable && <p role="alert" className="rounded-md bg-warning-subtle p-3 text-sm text-warning">Registros indisponíveis. A migration 20270117100000 precisa ser aplicada.</p>}

      <section aria-labelledby="diag">
        <h2 id="diag" className="mb-2 text-lg font-semibold">Diagnóstico e score</h2>
        <DiagnosisForm leadId={lead.id} initial={diagnosis} segment={lead.segment ?? ""} company={lead.company ?? lead.name} />
        {diagnoses.length > 0 && (
          <ul className="mt-3 text-sm text-foreground-secondary">
            {diagnoses.map((r) => {
              const d = diagnosisSchema.safeParse(r.data).data;
              const s = d && computeScore(d.grades, d.blockers);
              return <li key={r.id}>Versão {r.version} · {new Date(r.created_at).toLocaleDateString("pt-BR", { timeZone: context.organization.timezone })}{s && ` · ${s.score} pontos · ${BAND_LABELS[s.band]}`}</li>;
            })}
          </ul>
        )}
      </section>

      {canDeal && (
        <section aria-labelledby="deal">
          <h2 id="deal" className="mb-2 text-lg font-semibold">Simulação, preço e proposta</h2>
          <p className="mb-3 text-sm text-foreground-secondary">Uso interno. Custos, margem e preço mínimo não aparecem na proposta.</p>
          <DealForm leadId={lead.id} initial={deal} clientName={lead.company ?? lead.name} niches={diagnosis?.niches?.length ? diagnosis.niches : diagnosis?.segment ? [diagnosis.segment] : lead.segment ? [lead.segment] : []} />
          {deals.length > 0 && (
            <ul className="mt-3 space-y-1 text-sm">
              {deals.map((r) => (
                <li key={r.id}>
                  <a className="text-accent-strong underline" href={`/api/commercial/${r.id}/pdf`} target="_blank" rel="noreferrer">Proposta versão {r.version} (PDF)</a>
                  <span className="text-foreground-muted"> · {new Date(r.created_at).toLocaleDateString("pt-BR", { timeZone: context.organization.timezone })}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
