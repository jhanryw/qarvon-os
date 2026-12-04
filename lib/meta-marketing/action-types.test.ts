import { describe, expect, it } from "vitest";
import { LEAD_ACTION_TYPES, pickActionValue } from "@/lib/meta-marketing/action-types";

describe("pickActionValue", () => {
  it("retorna null (ausência) quando actions não veio na resposta", () => {
    expect(pickActionValue(undefined, LEAD_ACTION_TYPES)).toBeNull();
    expect(pickActionValue(null, LEAD_ACTION_TYPES)).toBeNull();
  });

  it("retorna 0 (confirmado) quando actions veio vazio", () => {
    expect(pickActionValue([], LEAD_ACTION_TYPES)).toBe(0);
  });

  it("retorna 0 quando nenhum action_type candidato está presente", () => {
    const actions = [{ action_type: "purchase", value: "10" }];
    expect(pickActionValue(actions, LEAD_ACTION_TYPES)).toBe(0);
  });

  it("usa o valor do primeiro candidato presente, nunca soma dois candidatos entre si", () => {
    // "lead" e "onsite_conversion.lead_grouped" são facetas alternativas
    // do MESMO evento de conversão (docs/DECISIONS.md) — somar os dois
    // (3 + 2 = 5) contaria o mesmo lead duas vezes. O resultado correto é
    // o valor do primeiro candidato presente na lista de prioridade (3).
    const actions = [
      { action_type: "lead", value: "3" },
      { action_type: "onsite_conversion.lead_grouped", value: "2" },
      { action_type: "link_click", value: "100" },
    ];
    expect(pickActionValue(actions, LEAD_ACTION_TYPES)).toBe(3);
  });

  it("recorre ao próximo candidato da lista quando o primeiro não está presente", () => {
    const actions = [{ action_type: "onsite_conversion.lead_grouped", value: "4" }];
    expect(pickActionValue(actions, LEAD_ACTION_TYPES)).toBe(4);
  });

  it("nunca confunde action_types de métricas diferentes", () => {
    const actions = [{ action_type: "purchase", value: "10" }];
    expect(pickActionValue(actions, LEAD_ACTION_TYPES)).toBe(0);
  });
});
