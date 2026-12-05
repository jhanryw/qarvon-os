import { z } from "zod";

export const createContractSchema = z.object({
  clientId: z.string().uuid(),
  proposalId: z.string().uuid().optional().nullable(),
  templateId: z.string().uuid().optional().nullable(),
  title: z.string().trim().min(1).max(200),
  billingType: z.enum(["ONE_TIME", "RECURRING"]),
  monthlyValue: z.coerce.number().min(0).optional().nullable(),
  totalValue: z.coerce.number().min(0).optional().nullable(),
  billingDay: z.coerce.number().int().min(1).max(31).optional().nullable(),
  paymentMethod: z.string().trim().max(200).optional().nullable(),
  startsAt: z.string().optional().nullable(),
  endsAt: z.string().optional().nullable(),
  termMonths: z.coerce.number().int().min(1).optional().nullable(),
  autoRenew: z.boolean().default(false),
  renewalNoticeDays: z.coerce.number().int().min(0).optional().nullable(),
  terminationNoticeDays: z.coerce.number().int().min(0).optional().nullable(),
  terminationFeePercent: z.coerce.number().min(0).max(100).optional().nullable(),
  clientServiceIds: z.array(z.string().uuid()).default([]),
});
export type CreateContractInput = z.infer<typeof createContractSchema>;

export const updateContractSchema = createContractSchema.extend({
  contractId: z.string().uuid(),
});
export type UpdateContractInput = z.infer<typeof updateContractSchema>;

// EXPIRED/TERMINATED não passam por aqui — exigem motivo, ver
// terminateContractSchema (terminateContract grava o motivo e o
// histórico; esta transição simples só cobre a ativação).
export const updateContractStatusSchema = z.object({
  contractId: z.string().uuid(),
  status: z.literal("ACTIVE"),
});
export type UpdateContractStatusInput = z.infer<typeof updateContractStatusSchema>;

export const generateContractVersionSchema = z.object({
  contractId: z.string().uuid(),
});
export type GenerateContractVersionInput = z.infer<typeof generateContractVersionSchema>;

export const terminateContractSchema = z.object({
  contractId: z.string().uuid(),
  status: z.enum(["EXPIRED", "TERMINATED"]),
  reason: z.string().trim().max(1000).optional().nullable(),
});
export type TerminateContractInput = z.infer<typeof terminateContractSchema>;

export const recordContractSignatureSchema = z.object({
  contractId: z.string().uuid(),
  signedFileUrl: z.string().trim().url().max(2000),
  signedAt: z.string(),
});
export type RecordContractSignatureInput = z.infer<typeof recordContractSignatureSchema>;

export const renewContractSchema = z.object({
  contractId: z.string().uuid(),
});
export type RenewContractInput = z.infer<typeof renewContractSchema>;

export const createContractTemplateSchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(500).optional().nullable(),
});
export type CreateContractTemplateInput = z.infer<typeof createContractTemplateSchema>;

export const updateContractTemplateSchema = z.object({
  templateId: z.string().uuid(),
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(500).optional().nullable(),
  active: z.boolean(),
});
export type UpdateContractTemplateInput = z.infer<typeof updateContractTemplateSchema>;

export const duplicateContractTemplateSchema = z.object({
  templateId: z.string().uuid(),
  newName: z.string().trim().min(1).max(200),
});
export type DuplicateContractTemplateInput = z.infer<typeof duplicateContractTemplateSchema>;

export const templateSectionInputSchema = z.object({
  position: z.coerce.number().int().min(0),
  heading: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1),
});

export const saveTemplateSectionsSchema = z.object({
  templateId: z.string().uuid(),
  sections: z.array(templateSectionInputSchema).min(1, "Adicione pelo menos uma cláusula."),
});
export type SaveTemplateSectionsInput = z.infer<typeof saveTemplateSectionsSchema>;
