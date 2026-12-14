import { cache } from "react";
import { redirect } from "next/navigation";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { homeFor } from "@/lib/auth/permissions";
import { createClient } from "@/lib/supabase/server";
import { AppError } from "@/lib/errors";

// Permissão executiva é do banco (public.has_executive_access), independente
// do papel. Qualquer falha na consulta nega o acesso.
export const hasExecutiveAccess = cache(async (): Promise<boolean> => {
  const supabase = (await createClient()) as unknown as {
    rpc(fn: "has_executive_access"): PromiseLike<{ data: unknown; error: unknown }>;
  };
  const { data, error } = await supabase.rpc("has_executive_access");
  return !error && data === true;
});

export async function requireExecutive() {
  const context = await getTenantContext();
  if (!(await hasExecutiveAccess())) {
    throw new AppError("FORBIDDEN", "Acesso restrito à diretoria.");
  }
  return context;
}

export async function requireExecutivePage() {
  const context = await getTenantContext();
  if (!(await hasExecutiveAccess())) redirect(homeFor(context.profile.role));
  return context;
}
