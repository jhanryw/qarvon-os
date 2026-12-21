import { z } from "zod";
import type { FormConfig } from "@/lib/public-forms/forms";

// Valida a configuração (JSONB) no formato exato que o motor consome (FormConfig).
const option = z.object({
  label: z.string().min(1).max(300),
  value: z.string().min(1).max(100),
  disqualifies: z.boolean().optional(),
  disqualificationReason: z.string().max(100).optional(),
});
const base = { id: z.string().min(1).max(60), question: z.string().min(1).max(500), helperText: z.string().max(1000).optional(), optional: z.boolean().optional() };
const question = z.discriminatedUnion("type", [
  z.object({ ...base, type: z.literal("text"), minLength: z.number().int().min(0), maxLength: z.number().int().max(500) }),
  z.object({ ...base, type: z.literal("instagram") }),
  z.object({ ...base, type: z.literal("phone"), defaultCountry: z.string().length(2) }),
  z.object({ ...base, type: z.literal("choice"), options: z.array(option).min(1).max(30) }),
]);
export const formConfigSchema = z.object({
  id: z.string().min(1).max(100),
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{0,60}$/),
  niche: z.string().min(1).max(100),
  version: z.string().min(1).max(20),
  theme: z.object({ primaryColor: z.string(), primaryColorHover: z.string(), onPrimaryColor: z.string() }),
  cover: z.object({
    headline: z.string(), subtitle: z.string(), bullets: z.array(z.string()),
    qualificationFooter: z.string(), buttonText: z.string(),
  }),
  questions: z.array(question).min(1).max(30),
  disqualifiedScreen: z.object({ title: z.string(), body: z.string(), ctaText: z.string().optional() }),
  privacy: z.object({ noticeVersion: z.string().min(1).max(40), noticeText: z.string().min(1).max(1500), promotionalOption: z.boolean() }).optional(),
  tracking: z.object({
    metaPixelId: z.string().regex(/^\d{8,20}$/, "Pixel ID deve ter só dígitos (8 a 20)").optional(),
    // Eventos enviados também pelo servidor (CAPI), um a um, por formulário. Padrão: todos desligados.
    capiEvents: z.object({ lead: z.boolean().optional(), qualified: z.boolean().optional(), schedule: z.boolean().optional() }).optional(),
  }).optional(),
  crm: z.object({ enabled: z.boolean() }).optional(),
  scheduling: z.object({ mode: z.enum(["external", "native", "none"]), url: z.string().url().max(500).optional(), bookingType: z.string().regex(/^[a-z0-9][a-z0-9-]{1,39}$/).optional() }).optional(),
  qualifiedScreen: z.object({ title: z.string(), body: z.string(), buttonText: z.string() }),
});

export function parseFormConfig(value: unknown): FormConfig | null {
  const parsed = formConfigSchema.safeParse(value);
  return parsed.success ? (parsed.data as FormConfig) : null;
}
