import { z } from "zod";

export const createFinancialAccountSchema = z.object({
  name: z.string().trim().min(1).max(200),
  type: z.enum(["BANK", "CASH", "DIGITAL_WALLET", "RESERVE"]),
  initialBalance: z.coerce.number().default(0),
});
export type CreateFinancialAccountInput = z.infer<typeof createFinancialAccountSchema>;

export const createFinancialCategorySchema = z.object({
  name: z.string().trim().min(1).max(200),
  kind: z.enum(["REVENUE", "EXPENSE"]),
  dreGroup: z.enum(["GROSS_REVENUE", "DEDUCTION", "DIRECT_COST", "OPERATING_EXPENSE", "NON_OPERATING"]),
});
export type CreateFinancialCategoryInput = z.infer<typeof createFinancialCategorySchema>;

export const createCostCenterSchema = z.object({
  name: z.string().trim().min(1).max(200),
});
export type CreateCostCenterInput = z.infer<typeof createCostCenterSchema>;

export const createReceivableSchema = z.object({
  clientId: z.string().uuid(),
  contractId: z.string().uuid().optional().nullable(),
  categoryId: z.string().uuid().optional().nullable(),
  description: z.string().trim().min(1).max(500),
  competenceDate: z.string(),
  dueDate: z.string(),
  amount: z.coerce.number().positive(),
});
export type CreateReceivableInput = z.infer<typeof createReceivableSchema>;

export const registerReceivablePaymentSchema = z.object({
  receivableId: z.string().uuid(),
  financialAccountId: z.string().uuid(),
  amount: z.coerce.number().positive(),
  paidAt: z.string(),
  note: z.string().trim().max(500).optional().nullable(),
});
export type RegisterReceivablePaymentInput = z.infer<typeof registerReceivablePaymentSchema>;

export const cancelReceivableSchema = z.object({
  receivableId: z.string().uuid(),
});
export type CancelReceivableInput = z.infer<typeof cancelReceivableSchema>;

export const reverseReceivablePaymentSchema = z.object({
  paymentId: z.string().uuid(),
});
export type ReverseReceivablePaymentInput = z.infer<typeof reverseReceivablePaymentSchema>;

export const createPayableSchema = z.object({
  supplierName: z.string().trim().min(1).max(200),
  clientId: z.string().uuid().optional().nullable(),
  categoryId: z.string().uuid().optional().nullable(),
  costCenterId: z.string().uuid().optional().nullable(),
  description: z.string().trim().min(1).max(500),
  competenceDate: z.string(),
  dueDate: z.string(),
  amount: z.coerce.number().positive(),
});
export type CreatePayableInput = z.infer<typeof createPayableSchema>;

export const registerPayablePaymentSchema = z.object({
  payableId: z.string().uuid(),
  financialAccountId: z.string().uuid(),
  amount: z.coerce.number().positive(),
  paidAt: z.string(),
  note: z.string().trim().max(500).optional().nullable(),
});
export type RegisterPayablePaymentInput = z.infer<typeof registerPayablePaymentSchema>;

export const cancelPayableSchema = z.object({
  payableId: z.string().uuid(),
});
export type CancelPayableInput = z.infer<typeof cancelPayableSchema>;

export const reversePayablePaymentSchema = z.object({
  paymentId: z.string().uuid(),
});
export type ReversePayablePaymentInput = z.infer<typeof reversePayablePaymentSchema>;

export const setRecurringExpenseTemplateActiveSchema = z.object({
  templateId: z.string().uuid(),
  active: z.boolean(),
});
export type SetRecurringExpenseTemplateActiveInput = z.infer<
  typeof setRecurringExpenseTemplateActiveSchema
>;

export const createRecurringExpenseTemplateSchema = z.object({
  supplierName: z.string().trim().min(1).max(200),
  categoryId: z.string().uuid().optional().nullable(),
  costCenterId: z.string().uuid().optional().nullable(),
  amount: z.coerce.number().positive(),
  dueDay: z.coerce.number().int().min(1).max(31),
  startsAt: z.string(),
  endsAt: z.string().optional().nullable(),
});
export type CreateRecurringExpenseTemplateInput = z.infer<typeof createRecurringExpenseTemplateSchema>;

export const setFinancialAccountActiveSchema = z.object({
  financialAccountId: z.string().uuid(),
  active: z.boolean(),
});
export type SetFinancialAccountActiveInput = z.infer<typeof setFinancialAccountActiveSchema>;

export const setFinancialCategoryActiveSchema = z.object({
  financialCategoryId: z.string().uuid(),
  active: z.boolean(),
});
export type SetFinancialCategoryActiveInput = z.infer<typeof setFinancialCategoryActiveSchema>;

export const setCostCenterActiveSchema = z.object({
  costCenterId: z.string().uuid(),
  active: z.boolean(),
});
export type SetCostCenterActiveInput = z.infer<typeof setCostCenterActiveSchema>;

export const periodSchema = z.object({
  from: z.string(),
  to: z.string(),
});
export type PeriodInput = z.infer<typeof periodSchema>;
