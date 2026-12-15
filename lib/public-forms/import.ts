import { listStaticForms } from "@/lib/public-forms/forms";
import type { RpcClient } from "@/lib/public-forms/repository";

export interface ImportResult { slug: string; result: "IMPORTED" | "UNCHANGED" | "SKIPPED_EXISTS_DIFFERENT" }

// Importação idempotente das configurações em código para a organização
// informada pelo servidor. Conteúdo é gravado exatamente como está (sem IA).
export async function importStaticForms(client: RpcClient, organizationId: string): Promise<ImportResult[]> {
  const out: ImportResult[] = [];
  for (const config of listStaticForms()) {
    const { data, error } = await client.rpc("import_public_form", { p_organization_id: organizationId, p_config: config });
    if (error) throw new Error(`import_failed:${config.slug}`);
    out.push({ slug: config.slug, result: (data as { result: ImportResult["result"] }).result });
  }
  return out;
}
