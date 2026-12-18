import { notFound } from "next/navigation";
import { requirePageAccess } from "@/lib/auth/require-permission";
import { createClient } from "@/lib/supabase/server";
import { parseFormConfig } from "@/lib/public-forms/config-schema";
import { FormsNav } from "../forms-nav";
import { FormEditor, type VersionRow } from "./editor";

export const dynamic = "force-dynamic";

export default async function EditFormPage(props: { params: Promise<{ id: string }> }) {
  await requirePageAccess("forms.manage");
  const { id } = await props.params;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tabelas/RPCs novas fora de types/database.ts
  const db = (await createClient()) as any;
  const { data } = await db.rpc("get_form_for_edit", { p_form_id: id });
  const config = data ? parseFormConfig(data.config) : null;
  if (!data || !config) notFound();
  const { data: dim } = await db.from("public_forms").select("macro_niche, sub_niche, specialty_question_id").eq("id", id).maybeSingle();
  const { data: versions } = await db.from("public_form_versions").select("id, version_number, label, status, published_at, created_at").eq("form_id", id).order("version_number", { ascending: false });
  const { data: sources } = await db.from("lead_sources").select("id, name").eq("active", true).order("name");
  const { data: types } = await db.from("booking_types").select("slug, name, active").order("name");
  return (
    <div>
      <FormsNav active="forms" canManage />
      <FormEditor
        formId={id} initial={{ name: data.name, slug: data.slug, defaultSource: data.default_lead_source_id, config, macro: dim?.macro_niche ?? "", sub: dim?.sub_niche ?? "", specialty: dim?.specialty_question_id ?? "" }}
        status={data.status} versions={(versions ?? []) as VersionRow[]} sources={(sources ?? []) as Array<{ id: string; name: string }>} bookingTypes={(types ?? []) as Array<{ slug: string; name: string; active: boolean }>}
        publicHost={process.env.PUBLIC_FORMS_HOST?.trim() || "form.qarvon.com"}
      />
    </div>
  );
}
