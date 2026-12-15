import { z } from "zod";

export const clientStatusSchema = z.enum(["ACTIVE", "PAUSED", "CHURNED"]);
export const clientServiceBillingTypeSchema = z.enum([
  "ONE_TIME",
  "RECURRING",
]);

// Campos que o client pode enviar. id/organization_id/created_at/updated_at
// não existem aqui de propósito — mesmo padrão de lib/leads/schemas.ts.
// Só trade_name é obrigatório (docs/VISION.md §4 — cadastro rápido).
const clientFields = {
  tradeName: z.string().trim().min(1, "Nome fantasia é obrigatório"),
  legalName: z.string().trim().min(1).optional().nullable(),
  taxId: z.string().trim().min(1).optional().nullable(),
  segment: z.string().trim().min(1).optional().nullable(),
  address: z.string().trim().min(1).optional().nullable(),
  whatsapp: z.string().trim().min(1).optional().nullable(),
  email: z.string().trim().email().optional().nullable(),
  instagram: z.string().trim().min(1).optional().nullable(),
  website: z.string().trim().min(1).optional().nullable(),
  status: clientStatusSchema.optional(),
  relationshipStartedAt: z
    .string()
    .refine((value) => !Number.isNaN(Date.parse(value)), {
      message: "Data de início inválida",
    })
    .optional()
    .nullable(),
  driveLinks: z.array(z.string().trim().url()).optional(),
  briefing: z.string().trim().min(1).optional().nullable(),
  notes: z.string().trim().min(1).optional().nullable(),
};

export const createClientSchema = z.object(clientFields).strict();
export type CreateClientInput = z.infer<typeof createClientSchema>;

export const updateClientSchema = z.object(clientFields).partial().strict();
export type UpdateClientInput = z.infer<typeof updateClientSchema>;

const MAX_PAGE_SIZE = 100;
const DEFAULT_PAGE_SIZE = 20;

export const listClientsSchema = z
  .object({
    page: z.number().int().positive().default(1),
    pageSize: z.number().int().positive().max(MAX_PAGE_SIZE).default(DEFAULT_PAGE_SIZE),
    search: z.string().trim().min(1).optional(),
    status: clientStatusSchema.optional(),
    archived: z.boolean().optional(), // true = só arquivados; padrão oculta arquivados
  })
  .strict();
export type ListClientsInput = z.input<typeof listClientsSchema>;

// Serviço contratado — client_id entra separadamente (bind na chamada,
// nunca no corpo que o client controla), mesmo padrão de updateLeadAction.
const clientServiceFields = {
  serviceTypeId: z.string().uuid(),
  contractingModel: z.string().trim().min(1).optional().nullable(),
  billingType: clientServiceBillingTypeSchema,
  amount: z.number().finite().nonnegative(),
  recurrence: z.string().trim().min(1).optional().nullable(),
  dueDay: z.number().int().min(1).max(31).optional().nullable(),
  startsAt: z
    .string()
    .refine((value) => !Number.isNaN(Date.parse(value)), {
      message: "Data de início inválida",
    })
    .optional()
    .nullable(),
  endsAt: z
    .string()
    .refine((value) => !Number.isNaN(Date.parse(value)), {
      message: "Data de término inválida",
    })
    .optional()
    .nullable(),
};

export const createClientServiceSchema = z
  .object(clientServiceFields)
  .strict()
  .refine(
    (value) =>
      value.billingType === "RECURRING" ||
      (value.recurrence == null && value.dueDay == null),
    {
      message: "Periodicidade e vencimento só se aplicam a cobrança recorrente",
      path: ["recurrence"],
    },
  );
export type CreateClientServiceInput = z.infer<
  typeof createClientServiceSchema
>;
