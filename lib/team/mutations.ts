import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError, mapQarvonError, logSupabaseError } from "@/lib/errors";
import { inviteTeamMemberSchema, updateTeamMemberSchema } from "@/lib/team/schemas";
import type { Database } from "@/types/database";

export type TeamMember = Database["public"]["Tables"]["profiles"]["Row"];

export interface InviteTeamMemberResult {
  profile: TeamMember;
  // Link de convite de uso único gerado pelo Supabase Auth (expira
  // conforme a config da instância) — não depende de SMTP configurado
  // no Supabase self-hosted (CLAUDE.md §13: evitar dependência de infra
  // externa nova sem necessidade comprovada). O ADMIN copia e envia por
  // WhatsApp/e-mail manualmente; nunca é logado nem persistido.
  inviteLink: string;
}

// ADMIN é checado aqui ANTES de criar o usuário no Auth — efeito
// colateral real (cria auth.users), que não pode ser verificado só pela
// RPC (ela só existe depois que o usuário já existe). A RPC
// admin_create_team_member_profile valida ADMIN de novo, de forma
// autoritativa, antes de gravar o profile — esta checagem em TS é só
// uma guarda adicional para não criar um auth.users órfão por engano.
export async function inviteTeamMember(input: unknown): Promise<InviteTeamMemberResult> {
  const parsed = inviteTeamMemberSchema.parse(input);
  const { profile: caller } = await getTenantContext();
  if (caller.role !== "ADMIN") {
    throw new AppError("NO_ACCESS", "Só administradores podem convidar novos usuários.");
  }

  const admin = createAdminClient();
  const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
    type: "invite",
    email: parsed.email,
    options: { data: { name: parsed.name } },
  });
  if (linkError || !linkData?.user) {
    logSupabaseError("inviteTeamMember.generateLink", linkError);
    throw new AppError(
      "VALIDATION_ERROR",
      "Não foi possível convidar este e-mail — verifique se já não está cadastrado.",
      linkError,
    );
  }

  const supabase = await createClient();
  const { data: createdProfile, error: rpcError } = await supabase.rpc(
    "admin_create_team_member_profile",
    {
      p_user_id: linkData.user.id,
      p_name: parsed.name,
      p_email: parsed.email,
      p_role: parsed.role,
    },
  );

  if (rpcError) {
    // O usuário já existe em auth.users mas ficou sem profile — mesma
    // situação de recuperação manual já documentada em
    // supabase/BOOTSTRAP.md (vínculo explícito via service role).
    logSupabaseError("inviteTeamMember.admin_create_team_member_profile", rpcError);
    throw mapQarvonError(
      rpcError,
      "Usuário criado no Auth, mas falhou ao vincular à organização — ver supabase/BOOTSTRAP.md para vincular manualmente.",
    );
  }
  if (!createdProfile) {
    throw new AppError("DATABASE_ERROR", "Falha ao criar o vínculo do novo usuário.");
  }

  return { profile: createdProfile, inviteLink: linkData.properties.action_link };
}

// ~100 anos: o Auth não tem banimento permanente, só por duração.
const AUTH_BAN_DURATION = "876000h";

export async function updateTeamMember(input: unknown): Promise<TeamMember> {
  const parsed = updateTeamMemberSchema.parse(input);
  const supabase = await createClient();

  const { data, error } = await supabase.rpc("admin_update_team_member", {
    p_profile_id: parsed.profileId,
    p_name: parsed.name,
    p_role: parsed.role,
    p_active: parsed.active,
  });

  if (error) {
    logSupabaseError("updateTeamMember", error);
    throw mapQarvonError(error, "Falha ao salvar as alterações deste usuário.");
  }
  if (!data) {
    throw new AppError("DATABASE_ERROR", "Falha ao salvar as alterações deste usuário.");
  }

  // Segunda barreira (a primeira é o RLS): bloqueia login e renovação de
  // sessão no Supabase Auth. Idempotente — salvar de novo refaz a operação.
  const { error: banError } = await createAdminClient().auth.admin.updateUserById(data.id, {
    ban_duration: data.active ? "none" : AUTH_BAN_DURATION,
  });
  if (banError) {
    logSupabaseError("updateTeamMember.updateUserById", banError);
    throw new AppError(
      "DATABASE_ERROR",
      "Alterações salvas, mas não foi possível atualizar o bloqueio de login. Salve novamente.",
      banError,
    );
  }
  return data;
}
