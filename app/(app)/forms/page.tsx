import { redirect } from "next/navigation";
import { requirePageAccess } from "@/lib/auth/require-permission";
import { can } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { FormsNav } from "./forms-nav";
import { FormsTable, type FormRow } from "./forms-table";

export default async function FormsPage() {
  const { profile } = await requirePageAccess("forms.responses");
  if (!can(profile.role, "forms.manage")) redirect("/forms/respostas");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas novas fora de types/database.ts
  const db = (await createClient()) as any;
  const { data } = await db.from("public_forms").select("id, slug, name, status, published_version_id, updated_at").order("name");
  const { data: sessions } = await db.from("form_sessions").select("form_id");
  const counts = new Map<string, number>();
  for (const s of (sessions ?? []) as Array<{ form_id: string }>) counts.set(s.form_id, (counts.get(s.form_id) ?? 0) + 1);
  const rows = ((data ?? []) as Array<Omit<FormRow, "sessions">>).map((f) => ({ ...f, sessions: counts.get(f.id) ?? 0 }));
  return (
    <div>
      <FormsNav active="forms" canManage />
      <FormsTable rows={rows} publicHost={process.env.PUBLIC_FORMS_HOST?.trim() || "form.qarvon.com"} />
    </div>
  );
}
