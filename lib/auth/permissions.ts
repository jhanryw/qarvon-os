// B13 — matriz de permissões. Pura (usada no servidor e no menu). A barreira
// real é o banco (migration 20261214100100); manter as duas em sincronia.
// Acesso executivo NÃO é um papel: ver public.has_executive_access().
export type UserRole = "ADMIN" | "SALES" | "PRODUCTION";

const MATRIX = {
  dashboard: ["ADMIN"], // inclui indicadores financeiros
  finance: ["ADMIN"],
  "clients.classify": ["ADMIN"],
  "contracts.manage": ["ADMIN"],
  "contracts.summary": ["ADMIN", "SALES"],
  crm: ["ADMIN", "SALES"],
  "commercial.deals": ["ADMIN"], // custos e margem internos
  "clients.write": ["ADMIN", "SALES"],
  "forms.manage": ["ADMIN"],
  "forms.responses": ["ADMIN", "SALES"],
  "booking.manage": ["ADMIN"], // tipos de agendamento (RPC upsert_booking_type exige ADMIN)
  "booking.view": ["ADMIN", "SALES"], // reservas públicas e reenvio ao Google
  growth: ["ADMIN", "SALES"],
  "growth.benchmarks": ["ADMIN"],
  "traffic.write": ["ADMIN", "SALES"],
  "performance.manage": ["ADMIN"], // parâmetros globais e reavaliação de relatórios
  "notifications.manage": ["ADMIN"], // motor de avisos: configuração global e por cliente
  "connect.manage": ["ADMIN"], // Qarvon Connect: conexões, templates, campanhas, automações, integrações
  "connect.use": ["ADMIN", "SALES"], // contatos e atendimento
} as const satisfies Record<string, readonly UserRole[]>;

export type Permission = keyof typeof MATRIX;

export function can(role: UserRole, permission: Permission): boolean {
  return (MATRIX[permission] as readonly UserRole[]).includes(role);
}

export function homeFor(role: UserRole): string {
  if (role === "ADMIN") return "/dashboard";
  return role === "SALES" ? "/crm/pipeline" : "/producao";
}
