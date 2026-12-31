import "server-only";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requirePageAccess, requirePermission } from "@/lib/auth/require-permission";
import type { Permission } from "@/lib/auth/permissions";
import { connectDb } from "@/lib/connect/db";
import type { Deps } from "@/lib/connect/messaging";
import { AppError } from "@/lib/errors";
import type { Company } from "@/lib/connect/types";

/** Empresa sempre conferida contra a organização da sessão — o ID da URL/formulário não é confiável. */
async function findCompany(deps: Deps, organizationId: string, companyId: string): Promise<Company | null> {
  if (!/^[0-9a-f-]{36}$/i.test(companyId)) return null;
  return (await deps.db.from("connect_companies").select("*").eq("id", companyId).eq("organization_id", organizationId).maybeSingle()).data;
}

export async function loadCompany(companyId: string, permission: Permission = "connect.manage") {
  const context = await requirePageAccess(permission);
  const deps: Deps = { db: connectDb() };
  const company = await findCompany(deps, context.organizationId, companyId);
  if (!company) notFound();
  return { ...context, deps, company };
}

export type ActionContext = Awaited<ReturnType<typeof loadCompany>>;

const backTo = (form: FormData) => {
  const back = String(form.get("back") ?? "");
  return /^\/connect(\/[\w-]+)*(\?[\w=&-]*)?$/.test(back) ? back : "/connect";
};
function message(error: unknown) {
  if (error instanceof AppError) return error.message;
  console.error("[connect:action]", error instanceof Error ? error.message : "erro");
  return "Não foi possível completar a operação.";
}

/** Envoltório das ações de formulário: autoriza, executa e volta à tela com o resultado. */
export async function formAction(form: FormData, permission: Permission, work: (c: ActionContext) => Promise<string | void>): Promise<never> {
  const back = backTo(form);
  let query: string;
  try {
    const context = await requirePermission(permission);
    const deps: Deps = { db: connectDb() };
    const company = await findCompany(deps, context.organizationId, String(form.get("company") ?? ""));
    if (!company) throw new AppError("NOT_FOUND", "Empresa não encontrada.");
    query = `ok=${encodeURIComponent((await work({ ...context, deps, company })) || "Salvo.")}`;
  } catch (error) {
    query = `erro=${encodeURIComponent(message(error))}`;
  }
  revalidatePath("/connect", "layout");
  redirect(`${back}${back.includes("?") ? "&" : "?"}${query}`);
}
export { message as actionMessage };
