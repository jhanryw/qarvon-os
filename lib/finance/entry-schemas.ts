import { z } from "zod";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Informe a data.");
const optionalId = z.preprocess((v) => (v === "" ? null : v), z.string().uuid().nullable().optional());
const optionalText = (max: number) => z.preprocess((v) => (v === "" ? null : v), z.string().trim().max(max).nullable().optional());
const money = z.coerce.number().positive("O valor deve ser maior que zero.").multipleOf(0.01).max(999_999_999_999);

export const PAYMENT_METHODS = {
  PIX: "Pix",
  BOLETO: "Boleto",
  TRANSFER: "Transferência",
  CREDIT_CARD: "Cartão de crédito",
  DEBIT_CARD: "Cartão de débito",
  CASH: "Dinheiro",
  OTHER: "Outro",
} as const;
const method = z.preprocess(
  (v) => (v === "" ? null : v),
  z.enum(Object.keys(PAYMENT_METHODS) as [keyof typeof PAYMENT_METHODS]).nullable().optional(),
);

const fields = {
  type: z.enum(["REVENUE", "EXPENSE"]),
  description: z.string().trim().min(1, "Informe a descrição.").max(500),
  categoryId: z.string().uuid("Escolha a categoria."),
  clientId: optionalId,
  counterparty: optionalText(200),
  paymentMethod: method,
  notes: optionalText(2000),
  costCenterId: optionalId,
};

export const createEntrySchema = z
  .object({
    ...fields,
    amount: money,
    competenceDate: date,
    dueDate: date,
    status: z.enum(["PENDING", "SCHEDULED", "PAID"]),
    scheduledFor: z.preprocess((v) => (v === "" ? null : v), date.nullable().optional()),
    accountId: optionalId,
    paidAt: z.preprocess((v) => (v === "" ? null : v), date.nullable().optional()),
    requestId: z.string().uuid(),
  })
  .superRefine((e, ctx) => {
    if (e.status === "PAID" && (!e.accountId || !e.paidAt)) {
      ctx.addIssue({ code: "custom", message: "Para liquidar, informe a conta financeira e a data efetiva." });
    }
    if (e.status === "SCHEDULED" && !e.scheduledFor) {
      ctx.addIssue({ code: "custom", message: "Informe a data agendada." });
    }
  });

const reason = z.string().trim().min(3, "Informe o motivo (mínimo 3 caracteres).").max(500);

export const updateEntrySchema = z.object({
  ...fields,
  id: z.string().uuid(),
  reason,
  amount: money,
  competenceDate: date,
  dueDate: date,
  scheduledFor: z.preprocess((v) => (v === "" ? null : v), date.nullable().optional()),
});

export const recurringEntrySchema = z
  .object({
    ...fields,
    amount: money,
    dueDay: z.coerce.number().int().min(1).max(31),
    startsAt: date,
    endsAt: z.preprocess((v) => (v === "" ? null : v), date.nullable().optional()),
  })
  .refine((e) => !e.endsAt || e.endsAt >= e.startsAt, { message: "O fim deve ser igual ou posterior ao início." });

export const openingBalanceSchema = z.object({
  accountId: z.string().uuid(),
  openingBalance: z.coerce.number().multipleOf(0.01),
  openingDate: date,
});

export const transferSchema = z
  .object({
    fromAccountId: z.string().uuid("Escolha a conta de origem."),
    toAccountId: z.string().uuid("Escolha a conta de destino."),
    amount: money,
    transferredAt: date,
    note: optionalText(500),
  })
  .refine((t) => t.fromAccountId !== t.toAccountId, { message: "Escolha contas diferentes." });

export const updateCategorySchema = z.object({
  categoryId: z.string().uuid(),
  name: z.string().trim().min(1).max(200),
  dreGroup: z.enum(["GROSS_REVENUE", "DEDUCTION", "DIRECT_COST", "OPERATING_EXPENSE", "NON_OPERATING"]),
});

export const editRecurrenceSchema = z.object({
  templateId: z.string().uuid(),
  month: z.string().regex(/^\d{4}-\d{2}$/, "Informe o mês."),
  scope: z.enum(["ONE", "FOLLOWING"]),
  skip: z.boolean().optional(),
  amount: z.preprocess((v) => (v === "" ? undefined : v), money.optional()),
  dueDay: z.preprocess((v) => (v === "" ? undefined : v), z.coerce.number().int().min(1).max(31).optional()),
  categoryId: z.preprocess((v) => (v === "" ? undefined : v), z.string().uuid().optional()),
  description: z.preprocess((v) => (v === "" ? undefined : v), z.string().trim().max(500).optional()),
  endsAt: z.preprocess((v) => (v === "" ? undefined : v), date.optional()),
});

export const ltvRecordSchema = z.object({
  clientId: z.string().uuid(),
  relationshipStartedAt: z.preprocess((v) => (v === "" ? null : v), date.nullable()),
  historicalAmount: z.coerce.number().min(0, "O LTV histórico não pode ser negativo.").multipleOf(0.01),
  cutoffDate: date,
  source: z.string().trim().min(1, "Informe a origem do valor.").max(300),
  acquisitionCost: z.preprocess((v) => (v === "" || v === undefined ? null : v), z.coerce.number().min(0).multipleOf(0.01).nullable()),
  notes: optionalText(2000),
});

export const correctPaymentSchema = z.object({
  type: z.enum(["REVENUE", "EXPENSE"]),
  paymentId: z.string().uuid(),
  accountId: z.string().uuid("Escolha a conta financeira."),
  paidAt: date,
  reason,
});

export const reversePaymentSchema = z.object({
  type: z.enum(["REVENUE", "EXPENSE"]),
  paymentId: z.string().uuid(),
  reason,
});

export const removeEntrySchema = z.object({
  type: z.enum(["REVENUE", "EXPENSE"]),
  id: z.string().uuid(),
  mode: z.enum(["CANCEL", "DELETE"]),
  reason,
});
