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

export const updateContractStatusSchema = z.object({
  contractId: z.string().uuid(),
  status: z.enum(["ACTIVE", "EXPIRED", "TERMINATED"]),
});
export type UpdateContractStatusInput = z.infer<typeof updateContractStatusSchema>;

export const generateContractVersionSchema = z.object({
  contractId: z.string().uuid(),
});
export type GenerateContractVersionInput = z.infer<typeof generateContractVersionSchema>;
