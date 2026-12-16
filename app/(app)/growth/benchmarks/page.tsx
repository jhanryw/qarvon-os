import Link from "next/link";
import { requirePageAccess } from "@/lib/auth/require-permission";
import { createClient } from "@/lib/supabase/server";
import { listBenchmarks, listNiches } from "@/lib/growth/queries";
import { BenchmarkAdmin } from "./admin";

export const dynamic = "force-dynamic";

export default async function BenchmarksPage() {
  await requirePageAccess("growth.benchmarks");
  const [items, niches] = await Promise.all([listBenchmarks(true), listNiches()]);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- coluna nova fora de types/database.ts
  const { data: forms } = await ((await createClient()) as any).from("public_forms").select("id, name, slug, campaign_class").order("name");
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-lg font-semibold">Inteligência de mercado</h1><Link href="/growth" className="text-sm underline">Voltar à calculadora</Link></div>
      <p className="text-xs text-foreground-secondary">Cadastre apenas dados com fonte rastreável. A biblioteca não vem preenchida com médias de mercado. Dados de teste devem ser marcados como fictícios.</p>
      <BenchmarkAdmin items={items} niches={niches} forms={(forms ?? []) as Array<{ id: string; name: string; slug: string; campaign_class: string | null }>} />
    </div>
  );
}
