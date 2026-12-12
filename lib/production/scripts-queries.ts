import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError, logSupabaseError } from "@/lib/errors";
import { listProductionStages } from "@/lib/production/queries";
import { sortScriptItems, type ScriptItem } from "@/lib/production/scripts";

const COLUMNS = "id, title, description, script, content_type, publish_date, stage_id";

type Row = {
  id: string;
  title: string;
  description: string | null;
  script: string | null;
  content_type: string | null;
  publish_date: string | null;
  stage_id: string;
};

async function toItems(rows: Row[]): Promise<ScriptItem[]> {
  const stages = await listProductionStages({ includeInactive: true });
  const names = new Map(stages.map((s) => [s.id, s.name]));
  return sortScriptItems(
    rows.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      script: r.script,
      contentType: r.content_type,
      publishDate: r.publish_date,
      stageId: r.stage_id,
      stageName: names.get(r.stage_id) ?? null,
    })),
  );
}

// Conteúdos do cliente cuja data planejada de publicação cai no período
// (inclusivo; publish_date é `date`, sem fuso). Sempre filtrado por
// organização + cliente, além do RLS.
export async function listScriptItems(
  clientId: string,
  range: { from: string; to: string },
): Promise<ScriptItem[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();
  const { data, error } = await supabase
    .from("production_tasks")
    .select(COLUMNS)
    .eq("organization_id", organizationId)
    .eq("client_id", clientId)
    .is("archived_at", null)
    .gte("publish_date", range.from)
    .lte("publish_date", range.to);
  if (error) {
    logSupabaseError("production.listScriptItems", error);
    throw new AppError("DATABASE_ERROR", "Falha ao consultar roteiros.", error);
  }
  return toItems(data);
}

// Apenas os ids selecionados, ainda restritos ao cliente/organização
// (ids de outro cliente são ignorados silenciosamente).
export async function listScriptItemsByIds(clientId: string, ids: string[]): Promise<ScriptItem[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await createSupabaseClient();
  const { data, error } = await supabase
    .from("production_tasks")
    .select(COLUMNS)
    .eq("organization_id", organizationId)
    .eq("client_id", clientId)
    .is("archived_at", null)
    .in("id", ids);
  if (error) {
    logSupabaseError("production.listScriptItemsByIds", error);
    throw new AppError("DATABASE_ERROR", "Falha ao consultar roteiros.", error);
  }
  return toItems(data);
}
