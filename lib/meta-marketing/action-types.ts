// Candidatos de `action_type` do Graph API por métrica de negócio, em
// ORDEM DE PRIORIDADE — nunca um único valor fixo, mas também nunca
// somados entre si (ver `pickActionValue` abaixo). O mesmo evento de
// conversão pode aparecer sob `action_types` diferentes dependendo do
// objetivo/posicionamento da campanha (docs/REFERENCES.md itens 2 e 3;
// "lead" confirmado como valor literal em dados reais de exemplo do
// connector Airbyte) — mas essas variantes são facetas/granularidades
// alternativas do MESMO evento, não categorias aditivas independentes
// (achado da auditoria `docs/DECISIONS.md` Etapa D continuação, item
// "correção de dupla contagem"). Lista revisável quando houver dados
// reais de uma conta conectada — nunca reduzida a um valor "mais fácil"
// sem essa confirmação (CLAUDE.md §7).
export const LEAD_ACTION_TYPES = ["lead", "onsite_conversion.lead_grouped"];

// Só o action_type que inequivocamente significa "conversa iniciada".
// `onsite_conversion.messaging_first_reply` é um evento de ciclo de vida
// DIFERENTE (primeira resposta, depois de a conversa já ter iniciado) —
// somá-lo aqui inflaria "conversas iniciadas" com um número que mede
// outra coisa; removido na mesma auditoria.
export const CONVERSATION_ACTION_TYPES = ["onsite_conversion.messaging_conversation_started_7d"];

// Ordem: tipo específico primeiro, rollup `omni_*` (cross-channel) como
// fallback, variante legada de pixel por último — nunca os três juntos
// (podem representar o mesmo conjunto de conversões em granularidades
// diferentes).
export const PURCHASE_ACTION_TYPES = ["purchase", "omni_purchase", "offsite_conversion.fb_pixel_purchase"];

export const ADD_TO_CART_ACTION_TYPES = ["add_to_cart", "omni_add_to_cart", "offsite_conversion.fb_pixel_add_to_cart"];

export interface GraphAction {
  action_type: string;
  value: string;
}

// Usa o valor do PRIMEIRO action_type candidato presente em `actions`
// (na ordem da lista), nunca a soma de vários candidatos — candidatos da
// mesma métrica são facetas alternativas do mesmo evento de conversão, e
// podem aparecer simultaneamente na resposta da API para o mesmo evento;
// somá-los arriscaria contar o mesmo resultado mais de uma vez
// (`docs/DECISIONS.md`, correção de dupla contagem — ainda não validado
// contra uma resposta real da API, `docs/PROGRESS.md`). Retorna `null`
// (ausência, nunca 0) quando o campo `actions` não veio na resposta da
// API — distinto de "veio vazio/nenhum candidato bateu", que é 0
// confirmado (docs/specs/03 §3).
export function pickActionValue(actions: GraphAction[] | null | undefined, candidateTypes: string[]): number | null {
  if (actions == null) return null;
  const valueByType = new Map<string, number>();
  for (const action of actions) {
    valueByType.set(action.action_type, (valueByType.get(action.action_type) ?? 0) + (Number(action.value) || 0));
  }
  for (const candidate of candidateTypes) {
    if (valueByType.has(candidate)) {
      return valueByType.get(candidate)!;
    }
  }
  return 0;
}
