import { describe, expect, it } from "vitest";
import { applyPlaceholders, buildPlaceholders } from "@/lib/contracts/render";
import type { Contract } from "@/lib/contracts/queries";

function baseContract(overrides: Partial<Contract> = {}): Contract {
  return {
    id: "contract-1",
    organization_id: "org-1",
    client_id: "client-1",
    proposal_id: null,
    template_id: "template-1",
    title: "Contrato de teste",
    status: "DRAFT",
    billing_type: "RECURRING",
    monthly_value: "1500.00",
    total_value: null,
    billing_day: 5,
    payment_method: "PIX",
    starts_at: "2026-01-01",
    ends_at: "2026-07-01",
    term_months: 6,
    auto_renew: true,
    renewal_notice_days: 30,
    termination_notice_days: 15,
    termination_fee_percent: null,
    signed_file_url: null,
    signed_at: null,
    terminated_reason: null,
    renewed_from_contract_id: null,
    created_by: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("buildPlaceholders", () => {
  it("prefers legal_name over trade_name for contratante_razao_social", () => {
    const placeholders = buildPlaceholders(baseContract(), {
      trade_name: "Nome fantasia",
      legal_name: "Razão social LTDA",
      tax_id: "00.000.000/0001-00",
    });
    expect(placeholders.contratante_razao_social).toBe("Razão social LTDA");
    expect(placeholders.contratante_cnpj).toBe("00.000.000/0001-00");
  });

  it("falls back to trade_name when legal_name is missing", () => {
    const placeholders = buildPlaceholders(baseContract(), {
      trade_name: "Nome fantasia",
      legal_name: null,
      tax_id: null,
    });
    expect(placeholders.contratante_razao_social).toBe("Nome fantasia");
    expect(placeholders.contratante_cnpj).toBe("(CNPJ não informado)");
  });

  it("includes termination fee clause only when a percentage is set", () => {
    const withFee = buildPlaceholders(baseContract({ termination_fee_percent: "20" }), {
      trade_name: "Cliente",
      legal_name: null,
      tax_id: null,
    });
    expect(withFee.clausula_multa_rescisoria).toContain("20%");

    const withoutFee = buildPlaceholders(baseContract(), {
      trade_name: "Cliente",
      legal_name: null,
      tax_id: null,
    });
    expect(withoutFee.clausula_multa_rescisoria).not.toContain("%");
  });

  it("describes auto-renewal only when auto_renew is true", () => {
    const renewing = buildPlaceholders(baseContract({ auto_renew: true, renewal_notice_days: 45 }), {
      trade_name: "Cliente",
      legal_name: null,
      tax_id: null,
    });
    expect(renewing.clausula_renovacao).toContain("45 dias");

    const notRenewing = buildPlaceholders(baseContract({ auto_renew: false }), {
      trade_name: "Cliente",
      legal_name: null,
      tax_id: null,
    });
    expect(notRenewing.clausula_renovacao).toContain("não se renova automaticamente");
  });
});

describe("buildPlaceholders — dados da CONTRATADA (organização)", () => {
  it("usa legal_name da organização quando informado", () => {
    const placeholders = buildPlaceholders(
      baseContract(),
      { trade_name: "Cliente", legal_name: null, tax_id: null },
      { name: "Qarvon Media", legal_name: "Qarvon Serviços Digitais LTDA", tax_id: "11.111.111/0001-11" },
    );
    expect(placeholders.contratada_razao_social).toBe("Qarvon Serviços Digitais LTDA");
    expect(placeholders.contratada_cnpj).toBe("11.111.111/0001-11");
  });

  it("usa name (nome fantasia) quando legal_name da organização não está preenchido", () => {
    const placeholders = buildPlaceholders(
      baseContract(),
      { trade_name: "Cliente", legal_name: null, tax_id: null },
      { name: "Qarvon Media", legal_name: null, tax_id: null },
    );
    expect(placeholders.contratada_razao_social).toBe("Qarvon Media");
    expect(placeholders.contratada_cnpj).toBe("(CNPJ não informado)");
  });

  it("não quebra quando nenhuma organização é passada (compatibilidade)", () => {
    const placeholders = buildPlaceholders(baseContract(), {
      trade_name: "Cliente",
      legal_name: null,
      tax_id: null,
    });
    expect(placeholders.contratada_razao_social).toContain("não configurad");
    expect(placeholders.contratada_cnpj).toContain("não configurad");
  });
});

describe("applyPlaceholders", () => {
  it("replaces every occurrence of a known placeholder", () => {
    const result = applyPlaceholders("{{a}} e {{a}} de novo, com {{b}}.", { a: "X", b: "Y" });
    expect(result).toBe("X e X de novo, com Y.");
  });

  it("leaves unknown placeholders untouched instead of silently dropping them", () => {
    const result = applyPlaceholders("{{conhecido}} {{desconhecido}}", { conhecido: "ok" });
    expect(result).toBe("ok {{desconhecido}}");
  });
});
