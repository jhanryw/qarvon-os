import { describe, expect, it } from "vitest";
import {
  normalizeAccountStatus,
  normalizeAdAccount,
  normalizeInsightRow,
  withAccountPrefix,
  withoutAccountPrefix,
} from "@/lib/meta-marketing/normalize";

describe("withAccountPrefix / withoutAccountPrefix", () => {
  it("adiciona o prefixo act_ quando ausente", () => {
    expect(withAccountPrefix("123")).toBe("act_123");
  });

  it("não duplica o prefixo quando já presente", () => {
    expect(withAccountPrefix("act_123")).toBe("act_123");
  });

  it("remove o prefixo act_ quando presente", () => {
    expect(withoutAccountPrefix("act_123")).toBe("123");
  });

  it("mantém o id intacto quando não tem prefixo", () => {
    expect(withoutAccountPrefix("123")).toBe("123");
  });
});

describe("normalizeAccountStatus", () => {
  it.each([
    [1, "ACTIVE"],
    [2, "DISABLED"],
    [101, "CLOSED"],
  ])("mapeia o código %d para %s", (code, expected) => {
    expect(normalizeAccountStatus(code)).toBe(expected);
  });

  it("código não mapeado nunca é descartado nem adivinhado — grava UNKNOWN_<código>", () => {
    expect(normalizeAccountStatus(9999)).toBe("UNKNOWN_9999");
  });
});

describe("normalizeAdAccount", () => {
  it("normaliza o status inteiro e remove o prefixo act_ do id", () => {
    const result = normalizeAdAccount({
      id: "act_123",
      account_id: "act_123",
      name: "Conta Teste",
      currency: "BRL",
      timezone_name: "America/Sao_Paulo",
      account_status: 1,
    });
    expect(result).toEqual({
      metaAccountId: "123",
      name: "Conta Teste",
      currency: "BRL",
      timezone: "America/Sao_Paulo",
      status: "ACTIVE",
    });
  });
});

describe("normalizeInsightRow", () => {
  it("spend/currency sempre presentes; o resto é null quando ausente (nunca 0)", () => {
    const result = normalizeInsightRow({
      date_start: "2026-12-01",
      date_stop: "2026-12-01",
      account_currency: "BRL",
      spend: "10.50",
    });
    expect(result.spend).toBe(10.5);
    expect(result.currency).toBe("BRL");
    expect(result.impressions).toBeNull();
    expect(result.clicks).toBeNull();
    expect(result.reach).toBeNull();
    expect(result.leads).toBeNull();
  });

  it("spend ausente vira 0 (a API sempre retorna spend, mas o normalizador não assume isso às cegas)", () => {
    const result = normalizeInsightRow({ date_start: "2026-12-01", date_stop: "2026-12-01", account_currency: "BRL" });
    expect(result.spend).toBe(0);
  });

  it("soma leads/conversas/compras/carrinho a partir de actions, sem confundir métricas", () => {
    const result = normalizeInsightRow({
      date_start: "2026-12-01",
      date_stop: "2026-12-01",
      account_currency: "BRL",
      spend: "100",
      actions: [
        { action_type: "lead", value: "4" },
        { action_type: "onsite_conversion.messaging_conversation_started_7d", value: "2" },
        { action_type: "purchase", value: "1" },
        { action_type: "add_to_cart", value: "7" },
      ],
      action_values: [{ action_type: "purchase", value: "250.00" }],
    });
    expect(result.leads).toBe(4);
    expect(result.conversationsStarted).toBe(2);
    expect(result.purchases).toBe(1);
    expect(result.addToCart).toBe(7);
    expect(result.conversionValue).toBe(250);
  });
});
