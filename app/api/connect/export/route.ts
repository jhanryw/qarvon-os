import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth/require-permission";
import { exportContacts } from "@/lib/connect/contacts";
import { audit, connectDb } from "@/lib/connect/db";

// Sessão do OS (não é rota pública). Exportação é só para ADMIN e fica registrada.
export async function GET(request: Request) {
  let context;
  try { context = await requirePermission("connect.manage"); } catch { return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 }); }
  const id = new URL(request.url).searchParams.get("company") ?? "";
  const db = connectDb();
  const { data: company } = await db.from("connect_companies").select("id").eq("id", id).eq("organization_id", context.organizationId).maybeSingle();
  if (!company) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const csv = await exportContacts({ db }, company.id);
  await audit(db, { organization_id: context.organizationId, company_id: company.id, actor_id: context.profile.id, action: "contacts.exported" });
  return new NextResponse(`\uFEFF${csv}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="contatos.csv"', "Cache-Control": "no-store" } });
}
