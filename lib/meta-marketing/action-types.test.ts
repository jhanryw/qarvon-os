import { describe, expect, it } from "vitest";
import { LEAD_ACTION_TYPES, sumActionValue } from "@/lib/meta-marketing/action-types";

describe("sumActionValue", () => {
  it("retorna null (ausência) quando actions não veio na resposta", () => {
    expect(sumActionValue(undefined, LEAD_ACTION_TYPES)).toBeNull();
    expect(sumActionValue(null, LEAD_ACTION_TYPES)).toBeNull();
  });

  it("retorna 0 (confirmado) quando actions veio vazio", () => {
    expect(sumActionValue([], LEAD_ACTION_TYPES)).toBe(0);
  });

  it("soma só os action_types candidatos, ignorando os demais", () => {
    const actions = [
      { action_type: "lead", value: "3" },
      { action_type: "onsite_conversion.lead_grouped", value: "2" },
      { action_type: "link_click", value: "100" },
    ];
    expect(sumActionValue(actions, LEAD_ACTION_TYPES)).toBe(5);
  });

  it("nunca confunde action_types de métricas diferentes", () => {
    const actions = [{ action_type: "purchase", value: "10" }];
    expect(sumActionValue(actions, LEAD_ACTION_TYPES)).toBe(0);
  });
});
