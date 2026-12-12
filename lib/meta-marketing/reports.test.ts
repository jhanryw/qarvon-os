import { describe, expect, it } from "vitest";
import {
  formatBRCurrency,
  formatBRNumber,
  formatBRPercent,
  generateWeeklyReportText,
  type GenerateWeeklyReportInput,
  type ReportMetricValues,
} from "@/lib/meta-marketing/reports";

const METRICS: ReportMetricValues = {
  spend: 1500.5,
  impressions: 100000,
  clicks: 2000,
  leads: 50,
  conversationsStarted: 30,
  purchases: 10,
  conversionValue: 5000,
  addToCart: 80,
  cpm: 15.0,
  cpc: 0.75,
  ctr: 2.0,
  cpl: 30.0,
  cpa: 150.0,
  cpConversation: 50.0,
  roas: 3.33,
};

describe("formatadores BR", () => {
  it("formata número com separador de milhar brasileiro", () => {
    expect(formatBRNumber(100000)).toBe("100.000");
  });

  it("formata moeda brasileira com o código da moeda da conta", () => {
    expect(formatBRCurrency(1500.5, "BRL")).toContain("1.500,50");
  });

  it("formata percentual com vírgula decimal", () => {
    expect(formatBRPercent(2.5)).toBe("2,5%");
  });
});

describe("generateWeeklyReportText", () => {
  it("é determinístico: mesma entrada produz exatamente o mesmo texto", () => {
    const input: GenerateWeeklyReportInput = {
      clientName: "Cliente Teste",
      periodLabel: "01/12 a 07/12/2026",
      currency: "BRL",
      template: { group: "LEAD_GEN", metrics: ["spend", "leads", "cpl"] },
      metrics: METRICS,
    };
    expect(generateWeeklyReportText(input)).toBe(generateWeeklyReportText(input));
  });

  it("mostra — (nunca 0) quando a métrica está ausente", () => {
    const metrics = { ...METRICS, leads: null };
    const text = generateWeeklyReportText({
      clientName: "Cliente Teste",
      periodLabel: "01/12 a 07/12/2026",
      currency: "BRL",
      template: { group: "LEAD_GEN", metrics: ["leads"] },
      metrics,
    });
    expect(text).toContain("Leads: —");
    expect(text).not.toContain("Leads: 0");
  });

  it("inclui variação percentual contra o período anterior quando informado", () => {
    const text = generateWeeklyReportText({
      clientName: "Cliente Teste",
      periodLabel: "01/12 a 07/12/2026",
      currency: "BRL",
      template: { group: "LEAD_GEN", metrics: ["leads"] },
      metrics: { ...METRICS, leads: 60 },
      previousMetrics: { ...METRICS, leads: 50 },
    });
    expect(text).toContain("+20");
    expect(text).toContain("vs. período anterior");
  });

  it("omite a variação quando o período anterior não tem o dado (nunca divide por null)", () => {
    const text = generateWeeklyReportText({
      clientName: "Cliente Teste",
      periodLabel: "01/12 a 07/12/2026",
      currency: "BRL",
      template: { group: "LEAD_GEN", metrics: ["leads"] },
      metrics: { ...METRICS, leads: 60 },
      previousMetrics: { ...METRICS, leads: null },
    });
    expect(text).not.toContain("vs. período anterior");
  });
});
