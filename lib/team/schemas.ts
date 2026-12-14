import { z } from "zod";

const userRoleSchema = z.enum(["ADMIN", "SALES", "PRODUCTION"]);

export const inviteTeamMemberSchema = z.object({
  name: z.string().trim().min(1, "Nome é obrigatório.").max(200),
  email: z.string().trim().email("E-mail inválido."),
  role: userRoleSchema,
});
export type InviteTeamMemberInput = z.infer<typeof inviteTeamMemberSchema>;

export const updateTeamMemberSchema = z.object({
  profileId: z.string().uuid(),
  name: z.string().trim().min(1, "Nome é obrigatório.").max(200),
  role: userRoleSchema,
  active: z.boolean(),
});
export type UpdateTeamMemberInput = z.infer<typeof updateTeamMemberSchema>;
