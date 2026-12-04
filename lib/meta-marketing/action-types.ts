// Candidatos de `action_type` do Graph API por métrica de negócio —
// nunca um único valor fixo. O mesmo resultado (ex.: "lead") pode
// aparecer sob action_types diferentes dependendo do objetivo/
// posicionamento da campanha (docs/REFERENCES.md itens 2 e 3; "lead"
// confirmado como valor literal em dados reais de exemplo do connector
// Airbyte). Lista revisável quando houver dados reais de uma conta
// conectada (docs/DECISIONS.md Etapa D continuação, item 6) — nunca
// reduzida a um valor "mais fácil" sem essa confirmação (CLAUDE.md §7).
export const LEAD_ACTION_TYPES = ["lead", "onsite_conversion.lead_grouped"];

export const CONVERSATION_ACTION_TYPES = [
  "onsite_conversion.messaging_conversation_started_7d",
  "onsite_conversion.messaging_first_reply",
];

export const PURCHASE_ACTION_TYPES = ["purchase", "omni_purchase", "offsite_conversion.fb_pixel_purchase"];

export const ADD_TO_CART_ACTION_TYPES = ["add_to_cart", "omni_add_to_cart", "offsite_conversion.fb_pixel_add_to_cart"];

export interface GraphAction {
  action_type: string;
  value: string;
}

// Soma os valores de `actions`/`action_values` cujo action_type está na
// lista de candidatos. Retorna `null` (ausência, nunca 0) quando o campo
// `actions` não veio na resposta da API — distinto de "veio vazio porque
// nenhum candidato bateu", que é 0 confirmado (docs/specs/03 §3).
export function sumActionValue(actions: GraphAction[] | null | undefined, candidateTypes: string[]): number | null {
  if (actions == null) return null;
  let total = 0;
  for (const action of actions) {
    if (candidateTypes.includes(action.action_type)) {
      total += Number(action.value) || 0;
    }
  }
  return total;
}
