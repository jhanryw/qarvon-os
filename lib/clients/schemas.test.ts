import { describe, expect, it } from "vitest";
import {
  createClientSchema,
  updateClientSchema,
  createClientServiceSchema,
  listClientsSchema,
} from "@/lib/clients/schemas";

describe("createClientSchema", () => {
  it("aceita um cliente válido mínimo (só trade_name)", () => {
    const result = createClientSchema.safeParse({ tradeName: "Cliente Teste" });
    expect(result.success).toBe(true);
  });

  it("rejeita tradeName vazio", () => {
    const result = createClientSchema.safeParse({ tradeName: "   " });
    expect(result.success).toBe(false);
  });

  it("rejeita email com formato inválido", () => {
    const result = createClientSchema.safeParse({
      tradeName: "Cliente Teste",
      email: "não-é-email",
    });
    expect(result.success).toBe(false);
  });

  it("rejeita organization_id (tenant não vem do input)", () => {
    const result = createClientSchema.safeParse({
      tradeName: "Cliente Teste",
      organization_id: "11111111-1111-1111-1111-111111111111",
    });
    expect(result.success).toBe(false);
  });

  it("rejeita id (não pertence ao client)", () => {
    const result = createClientSchema.safeParse({
      tradeName: "Cliente Teste",
      id: "11111111-1111-1111-1111-111111111111",
    });
    expect(result.success).toBe(false);
  });

  it("rejeita status fora do enum", () => {
    const result = createClientSchema.safeParse({
      tradeName: "Cliente Teste",
      status: "DELETED",
    });
    expect(result.success).toBe(false);
  });

  it("rejeita link do Drive que não é uma URL", () => {
    const result = createClientSchema.safeParse({
      tradeName: "Cliente Teste",
      driveLinks: ["não é url"],
    });
    expect(result.success).toBe(false);
  });
});

describe("updateClientSchema", () => {
  it("aceita objeto vazio (nenhum campo alterado)", () => {
    const result = updateClientSchema.safeParse({});
    expect(result.success).toBe(true);
  });

  it("aceita atualização parcial de um único campo", () => {
    const result = updateClientSchema.safeParse({ status: "PAUSED" });
    expect(result.success).toBe(true);
  });
});

describe("listClientsSchema", () => {
  it("aplica defaults de paginação", () => {
    const result = listClientsSchema.parse({});
    expect(result).toMatchObject({ page: 1, pageSize: 20 });
  });

  it("rejeita pageSize acima do máximo", () => {
    const result = listClientsSchema.safeParse({ pageSize: 1000 });
    expect(result.success).toBe(false);
  });
});

describe("createClientServiceSchema", () => {
  const SERVICE_TYPE_ID = "11111111-1111-4111-8111-111111111111";

  it("aceita um serviço recorrente válido", () => {
    const result = createClientServiceSchema.safeParse({
      serviceTypeId: SERVICE_TYPE_ID,
      billingType: "RECURRING",
      amount: 1500,
      recurrence: "Mensal",
      dueDay: 10,
    });
    expect(result.success).toBe(true);
  });

  it("aceita um serviço de pagamento único sem periodicidade", () => {
    const result = createClientServiceSchema.safeParse({
      serviceTypeId: SERVICE_TYPE_ID,
      billingType: "ONE_TIME",
      amount: 500,
    });
    expect(result.success).toBe(true);
  });

  it("rejeita periodicidade em um serviço de pagamento único", () => {
    const result = createClientServiceSchema.safeParse({
      serviceTypeId: SERVICE_TYPE_ID,
      billingType: "ONE_TIME",
      amount: 500,
      recurrence: "Mensal",
    });
    expect(result.success).toBe(false);
  });

  it("rejeita amount negativo", () => {
    const result = createClientServiceSchema.safeParse({
      serviceTypeId: SERVICE_TYPE_ID,
      billingType: "ONE_TIME",
      amount: -1,
    });
    expect(result.success).toBe(false);
  });

  it("rejeita dueDay fora do intervalo 1-31", () => {
    const result = createClientServiceSchema.safeParse({
      serviceTypeId: SERVICE_TYPE_ID,
      billingType: "RECURRING",
      amount: 500,
      dueDay: 32,
    });
    expect(result.success).toBe(false);
  });
});
