import { z } from "zod";

export const proposalItemInputSchema = z.object({
  serviceTypeId: z.string().uuid(),
  description: z.string().trim().max(500).optional().nullable(),
  amount: z.coerce.number().min(0),
});
export type ProposalItemInput = z.infer<typeof proposalItemInputSchema>;

export const createProposalSchema = z.object({
  leadId: z.string().uuid(),
  title: z.string().trim().min(1).max(200),
  note: z.string().trim().max(2000).optional().nullable(),
  items: z.array(proposalItemInputSchema).min(1, "Adicione pelo menos um serviço."),
});
export type CreateProposalInput = z.infer<typeof createProposalSchema>;

export const updateProposalSchema = z.object({
  proposalId: z.string().uuid(),
  title: z.string().trim().min(1).max(200),
  note: z.string().trim().max(2000).optional().nullable(),
  items: z.array(proposalItemInputSchema).min(1, "Adicione pelo menos um serviço."),
});
export type UpdateProposalInput = z.infer<typeof updateProposalSchema>;

export const updateProposalStatusSchema = z.object({
  proposalId: z.string().uuid(),
  status: z.enum(["SENT", "ACCEPTED", "REJECTED"]),
});
export type UpdateProposalStatusInput = z.infer<typeof updateProposalStatusSchema>;
