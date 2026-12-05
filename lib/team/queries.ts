import { createClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError, logSupabaseError } from "@/lib/errors";
import type { TeamMember } from "@/lib/team/mutations";

export interface TeamMemberWithTaskCount extends TeamMember {
  assignedProductionTaskCount: number;
}

// Lista todos os profiles da organização (RLS normal — authenticated
// enxerga só a própria organização, já garantido por
// profiles_select_same_organization). Inclui inativos: a tela de
// Equipe precisa mostrar quem foi desativado, não só quem está ativo.
export async function listTeamMembers(): Promise<TeamMemberWithTaskCount[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await createClient();

  const { data: profiles, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("organization_id", organizationId)
    .order("active", { ascending: false })
    .order("name", { ascending: true });

  if (error) {
    logSupabaseError("team.listTeamMembers", error);
    throw new AppError("DATABASE_ERROR", "Falha ao consultar a equipe.", error);
  }

  const { data: tasks, error: tasksError } = await supabase
    .from("production_tasks")
    .select("responsible_profile_id")
    .eq("organization_id", organizationId)
    .is("archived_at", null)
    .not("responsible_profile_id", "is", null);

  if (tasksError) {
    logSupabaseError("team.listTeamMembers:production_tasks", tasksError);
    throw new AppError("DATABASE_ERROR", "Falha ao consultar tarefas atribuídas.", tasksError);
  }

  const countByProfile = new Map<string, number>();
  for (const task of tasks ?? []) {
    if (!task.responsible_profile_id) continue;
    countByProfile.set(task.responsible_profile_id, (countByProfile.get(task.responsible_profile_id) ?? 0) + 1);
  }

  return (profiles ?? []).map((profile) => ({
    ...profile,
    assignedProductionTaskCount: countByProfile.get(profile.id) ?? 0,
  }));
}
