import { redirect } from "next/navigation";
import { getTenantContext, type TenantContext } from "@/lib/auth/tenant-context";
import { can, homeFor, type Permission } from "@/lib/auth/permissions";
import { AppError } from "@/lib/errors";

// Para server actions e rotas.
export async function requirePermission(permission: Permission): Promise<TenantContext> {
  const context = await getTenantContext();
  if (!can(context.profile.role, permission)) {
    throw new AppError("FORBIDDEN", "Você não tem permissão para esta operação.");
  }
  return context;
}

// Para páginas e layouts: redireciona em vez de lançar.
export async function requirePageAccess(permission: Permission): Promise<TenantContext> {
  const context = await getTenantContext();
  if (!can(context.profile.role, permission)) redirect(homeFor(context.profile.role));
  return context;
}
