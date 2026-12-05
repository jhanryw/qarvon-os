import { z } from "zod";

// Mesmo padrão de lib/clients/schemas.ts: campos opcionais de cadastro
// livre (CNPJ/telefone não validados por formato, como em clients).
export const updateOrganizationSettingsSchema = z.object({
  legalName: z.string().trim().min(1).max(200).optional().nullable(),
  taxId: z.string().trim().min(1).max(30).optional().nullable(),
  address: z.string().trim().min(1).max(500).optional().nullable(),
  phone: z.string().trim().min(1).max(30).optional().nullable(),
  email: z.string().trim().email("E-mail inválido.").optional().nullable(),
  logoUrl: z.string().trim().url("URL do logo inválida.").optional().nullable(),
  timezone: z.string().trim().min(1, "Fuso horário é obrigatório.").max(100),
});
export type UpdateOrganizationSettingsInput = z.infer<typeof updateOrganizationSettingsSchema>;
