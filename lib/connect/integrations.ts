// Conectores. O sistema de origem (SGA, ERP) continua sendo a fonte oficial: aqui só leitura e ingestão.
import { AppError } from "@/lib/errors";
import { must, run } from "@/lib/connect/db";
import type { Deps } from "@/lib/connect/messaging";
import { recordEvent, upsertContact } from "@/lib/connect/contacts";
import type { Company, Integration } from "@/lib/connect/types";

/** Registro canônico que um conector entrega. O mapeamento dos campos reais fica no adaptador. */
export interface MemberRecord {
  externalId: string; name: string | null; phone: string | null; status: string | null;
  joinedAt: string | null; cancelledAt: string | null; dueAt: string | null;
  consultant: string | null; unit: string | null; region: string | null; vehicles: string[];
  payments: Array<{ externalId: string; dueAt: string; paidAt: string | null; amount: number | null }>;
}
export interface MemberSource {
  /** Página incremental a partir do cursor salvo. */
  fetchPage(cursor: string | null): Promise<{ items: MemberRecord[]; nextCursor: string | null; hasMore: boolean }>;
}

/** Sem documentação nem credenciais da API do SGA, nenhum endpoint é presumido. */
export function sgaSource(): MemberSource {
  return { fetchPage: async () => { throw new AppError("CONFIGURATION_ERROR", "Conector SGA pendente de homologação: falta a documentação da API e as credenciais."); } };
}

export async function syncMembers(deps: Deps, company: Company, integration: Integration, source: MemberSource, maxPages = 50) {
  const totals = { received: 0, created: 0, updated: 0, failed: 0 };
  let cursor = integration.cursor;
  let error: string | null = null;
  try {
    for (let page = 0; page < maxPages; page++) {
      const result = await source.fetchPage(cursor);
      for (const m of result.items) {
        totals.received++;
        try {
          const { contact, created } = await upsertContact(deps, company, {
            source: integration.kind, external_id: m.externalId, name: m.name, phone: m.phone, relationship_status: m.status,
            joined_at: m.joinedAt, cancelled_at: m.cancelledAt, due_at: m.dueAt, consultant: m.consultant, unit: m.unit, region: m.region,
            ...(m.vehicles.length ? { custom_fields: { veiculos: m.vehicles.join(", ") } } : {}),
          });
          if (created) totals.created++; else totals.updated++;
          for (const p of m.payments) if (p.paidAt) await recordEvent(deps, company, contact, { type: "payment.confirmed", external_id: p.externalId, data: { due_at: p.dueAt, amount: p.amount } });
        } catch { totals.failed++; }
      }
      cursor = result.nextCursor;
      await run(deps.db.from("connect_integrations").update({ cursor }).eq("id", integration.id), "cursor");
      if (!result.hasMore) break;
    }
  } catch (e) {
    error = e instanceof Error ? e.message.slice(0, 300) : "erro";
  }
  const status = error ? (totals.received ? "PARTIAL" : "FAILED") : totals.failed ? "PARTIAL" : "SUCCESS";
  await run(deps.db.from("connect_sync_runs").insert({ organization_id: company.organization_id, company_id: company.id, integration_id: integration.id, status, error, ...totals }), "sync.run");
  await run(deps.db.from("connect_integrations").update({ last_run_at: new Date().toISOString(), last_error: error }).eq("id", integration.id), "sync.state");
  return { status, error, ...totals };
}

export async function ensureIntegration(deps: Deps, company: Company, kind: "SGA" | "ERP") {
  await run(deps.db.from("connect_integrations").upsert({ organization_id: company.organization_id, company_id: company.id, kind }, { onConflict: "company_id,kind", ignoreDuplicates: true }), "integration");
  return must(deps.db.from("connect_integrations").select("*").eq("company_id", company.id).eq("kind", kind).single(), "integration.get");
}

// Automações prontas: nascem desativadas e sem template; o operador escolhe o template e revisa antes de ligar.
export const PRESETS = [
  { key: "boas-vindas", name: "Boas-vindas", trigger: { type: "join_date", days: 0 } },
  { key: "vencimento", name: "Vencimento próximo", trigger: { type: "due_date", days: 3 } },
  { key: "pagamento", name: "Confirmação de pagamento", trigger: { type: "payment.confirmed" } },
  { key: "reativacao", name: "Reativação", trigger: { type: "inactivity", days: 90 } },
  { key: "aniversario", name: "Aniversário", trigger: { type: "birthday" } },
  { key: "indicacao", name: "Indicação", trigger: { type: "join_date", days: 30 } },
  { key: "pos-venda", name: "Pós-venda", trigger: { type: "sale.confirmed" } },
] as const;
