import { z } from "zod";

// accessToken nulo/omitido = "não alterar o token atual" (mesmo contrato
// de lib/integrations/meta/schemas.ts) — nunca reenviamos o token real de
// volta para o client para preencher o form.
export const metaMarketingIntegrationSettingsSchema = z.object({
  apiVersion: z
    .string()
    .trim()
    .regex(/^v\d+\.\d+$/, "Versão inválida (formato esperado: vNN.N).")
    .optional()
    .nullable(),
  accessToken: z
    .string()
    .trim()
    .min(1, "Informe um Access Token válido.")
    .max(2048, "Access Token excede o tamanho máximo permitido (2048 caracteres).")
    .optional()
    .nullable(),
  active: z.boolean().optional().nullable(),
});
export type MetaMarketingIntegrationSettingsInput = z.infer<typeof metaMarketingIntegrationSettingsSchema>;

export const linkAdAccountSchema = z.object({
  adAccountId: z.string().uuid(),
  clientId: z.string().uuid(),
});

// Etapa 4 (gestão de contas de anúncio) do pedido do proprietário —
// ações administrativas distintas umas das outras, cada uma com sua
// própria confirmação na UI (nunca combinadas num botão só):
export const setAdAccountAutoSyncEnabledSchema = z.object({
  adAccountId: z.string().uuid(),
  autoSyncEnabled: z.boolean(),
});
export type SetAdAccountAutoSyncEnabledInput = z.infer<typeof setAdAccountAutoSyncEnabledSchema>;

export const removeAdAccountLocallySchema = z.object({
  adAccountId: z.string().uuid(),
});
export type RemoveAdAccountLocallyInput = z.infer<typeof removeAdAccountLocallySchema>;

export const deleteAdAccountMetricsSchema = z.object({
  adAccountId: z.string().uuid(),
});
export type DeleteAdAccountMetricsInput = z.infer<typeof deleteAdAccountMetricsSchema>;

export const createBudgetPeriodSchema = z
  .object({
    clientId: z.string().uuid(),
    adAccountIds: z.array(z.string().uuid()).min(1, "Selecione ao menos uma conta de anúncio."),
    startsAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
    endsAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
    plannedAmount: z.number().positive("A verba planejada deve ser maior que zero."),
  })
  .refine((input) => input.endsAt >= input.startsAt, {
    message: "A data final não pode ser anterior à data inicial.",
    path: ["endsAt"],
  });
export type CreateBudgetPeriodInput = z.infer<typeof createBudgetPeriodSchema>;

export const addBudgetAdjustmentSchema = z.object({
  budgetPeriodId: z.string().uuid(),
  amount: z.number(),
});

export const closeBudgetPeriodSchema = z.object({
  budgetPeriodId: z.string().uuid(),
});

export const createOptimizationLogSchema = z.object({
  clientId: z.string().uuid(),
  campaignId: z.string().uuid().optional().nullable(),
  occurredAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida."),
  changeDescription: z.string().trim().min(1).max(2000),
  reason: z.string().trim().max(2000).optional().nullable(),
  expectedResult: z.string().trim().max(2000).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});
export type CreateOptimizationLogInput = z.infer<typeof createOptimizationLogSchema>;

export const updateOptimizationLogNotesSchema = z.object({
  optimizationLogId: z.string().uuid(),
  notes: z.string().trim().max(2000),
});
