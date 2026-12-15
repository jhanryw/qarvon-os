import { notFound } from "next/navigation";
import { requirePageAccess } from "@/lib/auth/require-permission";
import { createClient } from "@/lib/supabase/server";
import { parseFormConfig } from "@/lib/public-forms/config-schema";
import { PreviewRunner } from "./preview-runner";

export const dynamic = "force-dynamic";

export default async function PreviewPage(props: { params: Promise<{ id: string }> }) {
  await requirePageAccess("forms.manage");
  const { id } = await props.params;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- RPC fora de types/database.ts
  const { data } = await ((await createClient()) as any).rpc("get_form_for_edit", { p_form_id: id });
  const config = data ? parseFormConfig(data.config) : null;
  if (!config) notFound();
  return <PreviewRunner form={config} />;
}
