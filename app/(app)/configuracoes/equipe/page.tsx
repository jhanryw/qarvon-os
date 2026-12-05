import { SettingsSubnav } from "@/app/(app)/configuracoes/settings-subnav";
import { InviteTeamMemberForm } from "@/app/(app)/configuracoes/equipe/invite-team-member-form";
import { TeamMembersTable } from "@/app/(app)/configuracoes/equipe/team-members-table";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { listTeamMembers } from "@/lib/team/queries";

export default async function TeamSettingsPage() {
  const { profile } = await getTenantContext();
  const members = await listTeamMembers();
  const canEdit = profile.role === "ADMIN";

  return (
    <div>
      <SettingsSubnav active="equipe" />
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-neutral-900">Equipe</h1>
        <p className="text-sm text-neutral-500">
          Usuários da organização, suas funções e tarefas de produção atribuídas.
        </p>
      </div>

      {canEdit && <InviteTeamMemberForm />}
      <TeamMembersTable members={members} canEdit={canEdit} currentProfileId={profile.id} />
    </div>
  );
}
