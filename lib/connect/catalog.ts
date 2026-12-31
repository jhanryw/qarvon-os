// Listas e tipos usados também nas telas (sem dependência de servidor).
export const TRIGGERS = {
  "contact.created": "Novo contato", "sale.created": "Nova venda", "sale.confirmed": "Venda confirmada", "payment.confirmed": "Pagamento confirmado",
  "message.received": "Mensagem recebida", "status.changed": "Alteração de status", "cancellation": "Cancelamento", "webhook": "Evento externo (API)",
  "birthday": "Aniversário", "join_date": "Data de adesão", "due_date": "Vencimento", "inactivity": "Tempo sem comprar", "schedule": "Agendamento recorrente",
} as const;
export const STEP_TYPES = {
  wait: "Aguardar", condition: "Continuar somente se", send_template: "Enviar template", send_text: "Enviar mensagem (janela de 24 h)", add_tag: "Adicionar tag",
  remove_tag: "Remover tag", update_field: "Atualizar campo", notify_team: "Notificar equipe", webhook: "Executar webhook", handoff: "Encaminhar para humano", end: "Encerrar",
} as const;
export const SEGMENT_FIELDS = {
  tags: "Tags", relationship_status: "Status do cliente", source: "Origem", unit: "Unidade", region: "Regional", consultant: "Consultor", name: "Nome",
  birth_date: "Nascimento", joined_at: "Data de adesão", due_at: "Vencimento", cancelled_at: "Cancelamento", created_at: "Cadastro",
  days_since_interaction: "Dias desde a última interação", days_since_purchase: "Dias desde a última compra", days_until_due: "Dias até o vencimento",
  purchase_count: "Frequência de compra", purchase_total: "Valor acumulado", consent_marketing: "Autorizou marketing",
} as const;
export const OPERATORS = {
  eq: "é", neq: "não é", contains: "contém", not_contains: "não contém", gt: "maior que", gte: "maior ou igual", lt: "menor que", lte: "menor ou igual", empty: "está vazio", not_empty: "está preenchido",
} as const;

export type Rule = { field: string; op: keyof typeof OPERATORS; value?: string | number | boolean };
export type Group = { op: "AND" | "OR"; rules: Array<Rule | Group> };
