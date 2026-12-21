import { describe, expect, it } from "vitest";
import { z } from "zod";
import { schedulingErrorMessage } from "@/lib/scheduling/validation-messages";

const msg = (schema: z.ZodType, input: unknown) => { const r = schema.safeParse(input); return r.success ? null : schedulingErrorMessage(r.error); };

describe("mensagens de validação do agendamento (pt-BR, sem texto bruto do Zod)", () => {
  it("número abaixo do mínimo cita o campo e o valor esperado", () => {
    expect(msg(z.object({ durationMinutes: z.number().min(5) }), { durationMinutes: 0 })).toBe("Duração (min): o valor mínimo é 5.");
  });
  it("acima do máximo, texto curto/longo, ausente e formato", () => {
    expect(msg(z.object({ slotIntervalMinutes: z.number().max(480) }), { slotIntervalMinutes: 999 })).toBe("Intervalo entre horários (min): o valor máximo é 480.");
    expect(msg(z.object({ name: z.string().min(2) }), { name: "a" })).toBe("Nome da reunião: informe ao menos 2 caracteres.");
    expect(msg(z.object({ name: z.string().min(1) }), { name: "" })).toBe("Nome da reunião: preenchimento obrigatório.");
    expect(msg(z.object({ ownerProfileId: z.string().uuid() }), {})).toBe("Responsável: preenchimento obrigatório.");
    expect(msg(z.object({ ownerProfileId: z.string().uuid() }), { ownerProfileId: "x" })).toBe("Responsável: selecione uma opção válida.");
    expect(msg(z.object({ slug: z.string().regex(/^[a-z]+$/) }), { slug: "A B" })).toMatch(/^Endereço público: formato inválido \(use de 2 a 40/);
    expect(msg(z.object({ durationMinutes: z.coerce.number() }), { durationMinutes: "abc" })).toBe("Duração (min): informe um número válido.");
  });
  it("nunca devolve o texto em inglês do Zod", () => {
    for (const s of [z.number().min(5), z.string().min(3), z.enum(["A", "B"]), z.string().datetime()]) {
      expect(msg(z.object({ x: s }), { x: s instanceof z.ZodNumber ? 1 : 0 })).not.toMatch(/Too small|Invalid|Expected/i);
    }
  });
});
