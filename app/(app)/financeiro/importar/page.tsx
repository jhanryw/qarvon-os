import { getTenantContext } from "@/lib/auth/tenant-context";
import { createClient } from "@/lib/supabase/server";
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
  if (error) {
    // Mostra o código real (ex.: 42P01 tabela ausente, 42501 permissão) em vez de derrubar a página.
    const e = error as { code?: string; message?: string };
    return (
      <div className="mx-auto max-w-5xl">
        <h1 className="mb-4 text-xl font-semibold text-foreground">Importação financeira</h1>
        <p role="alert" className="rounded-md border border-red-300 p-3 text-sm text-red-700">
          Não foi possível consultar os lotes de importação [{e.code ?? "sem código"}] {e.message?.slice(0, 160)}
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-4 text-xl font-semibold text-foreground">Importação financeira</h1>
      <ImportWizard batches={data as Batch[]} />
    </div>
  );
}
