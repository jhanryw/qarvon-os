import { getTenantContext } from "@/lib/auth/tenant-context";
import { createClient } from "@/lib/supabase/server";
import { AppError } from "@/lib/errors";
import { ImportWizard, type Batch } from "./import-wizard";

export default async function ImportPage() {
  const { organizationId } = await getTenantContext();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabela fora de types/database.ts
  const db = (await createClient()) as any;
  const { data, error } = await db
    .from("import_batches")
    .select("id, kind, file_name, row_count, status, created_at, items:import_batch_items(row_number, outcome)")
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar os lotes.", error);

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-4 text-xl font-semibold text-foreground">Importação financeira</h1>
      <ImportWizard batches={data as Batch[]} />
    </div>
  );
}
