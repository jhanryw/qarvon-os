import { formConfigSchema } from "@/lib/public-forms/config-schema";
import type { FormConfig } from "@/lib/public-forms/forms";

// Regras de publicação sobre o MESMO modelo FormConfig (nada de segundo modelo).
// Sem host fixo da Qarvon: hosts extras de redirecionamento externo vêm de PUBLIC_FORMS_REDIRECT_HOSTS.
const DEFAULT_HOSTS = ["cal.com", "app.cal.com"];
export function allowedRedirectHosts(env: string | undefined = process.env.PUBLIC_FORMS_REDIRECT_HOSTS): string[] {
  const extra = (env ?? "").split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
  return [...DEFAULT_HOSTS, ...extra];
}

const ID = /^[a-z0-9_]{1,60}$/;

export function validateForPublish(input: unknown, hosts = allowedRedirectHosts()): { ok: true; config: FormConfig } | { ok: false; errors: string[] } {
  const parsed = formConfigSchema.safeParse(input);
  if (!parsed.success) return { ok: false, errors: parsed.error.issues.slice(0, 8).map((i) => `${i.path.join(".")}: ${i.message}`) };
  const c = parsed.data as FormConfig;
  const errors: string[] = [];
  const ids = new Set<string>();
  let phones = 0, igs = 0;
  for (const q of c.questions) {
    if (!ID.test(q.id)) errors.push(`Pergunta com identificador inválido: ${q.id}`);
    if (ids.has(q.id)) errors.push(`Identificador repetido: ${q.id}`);
    ids.add(q.id);
    if (!q.question.trim()) errors.push("Há pergunta sem texto.");
    if (q.optional && (q.id === "name" || q.id === "whatsapp")) errors.push("Nome e WhatsApp não podem ser opcionais.");
    if (q.type === "phone") { phones++; if (q.id !== "whatsapp") errors.push("A pergunta de WhatsApp deve ter id 'whatsapp'."); }
    if (q.type === "instagram") { igs++; if (q.id !== "instagram") errors.push("A pergunta de Instagram deve ter id 'instagram'."); }
    if (q.id === "name" && (q.type !== "text" || q.maxLength > 80)) errors.push("A pergunta 'name' deve ser texto com máximo de 80 caracteres.");
    if (q.type === "text" && q.maxLength < Math.max(q.minLength, 1)) errors.push(`Texto "${q.question}": máximo menor que o mínimo.`);
    if (q.type === "choice") {
      const values = new Set<string>();
      for (const o of q.options) {
        if (values.has(o.value)) errors.push(`Alternativa repetida em "${q.question}".`);
        values.add(o.value);
        if (o.disqualifies && !o.disqualificationReason?.trim()) errors.push(`Alternativa desqualificante sem motivo: "${o.label}".`);
      }
      if (q.options.every((o) => o.disqualifies)) errors.push(`Todas as alternativas de "${q.question}" desqualificam.`);
    }
  }
  // Sem estas duas perguntas o lead não é criado no CRM (sessão fica SKIPPED_NO_PHONE) — bloquear antes de publicar.
  const feedsCrm = c.crm?.enabled !== false;
  if (feedsCrm && !c.questions.some((q) => q.id === "name" && q.type === "text")) errors.push("Falta a pergunta de nome (id 'name'): sem ela o lead não é criado no CRM (ou desligue \"Alimenta o CRM\").");
  if (feedsCrm && !c.questions.some((q) => q.id === "whatsapp" && q.type === "phone")) errors.push("Falta a pergunta de WhatsApp (id 'whatsapp', tipo telefone): sem ela o lead não é criado no CRM (ou desligue \"Alimenta o CRM\").");
  if (phones > 1 || igs > 1) errors.push("No máximo uma pergunta de WhatsApp e uma de Instagram.");
  if (c.privacy && !c.privacy.noticeText.trim()) errors.push("Informe o texto do aviso de privacidade.");
  if (c.scheduling?.mode === "external") {
    try {
      const u = new URL(c.scheduling.url ?? "");
      if (u.protocol !== "https:" || !hosts.includes(u.hostname.toLowerCase())) errors.push("Redirecionamento externo fora da lista autorizada (https e host permitido).");
    } catch { errors.push("Informe a URL do agendamento externo."); }
  }
  if (c.scheduling?.mode === "native" && !c.scheduling.bookingType) errors.push("Selecione o tipo de agendamento (destino pós-submissão).");
  return errors.length ? { ok: false, errors } : { ok: true, config: c };
}

// Critérios de qualificação para revisão antes de publicar.
export function qualificationCriteria(c: FormConfig): string[] {
  const out: string[] = [];
  for (const q of c.questions) if (q.type === "choice") for (const o of q.options) if (o.disqualifies) out.push(`${q.question} → "${o.label}" desqualifica (${o.disqualificationReason ?? "sem motivo"})`);
  return out.length ? out : ["Nenhuma alternativa desqualifica: todo preenchimento completo qualifica."];
}

/**
 * Trava dos eventos de servidor: o Pixel do formulário precisa ser o da integração Meta (CAPI) ativa da organização.
 * `integration` vem de get_meta_integration_settings (meta_integrations não tem policy de SELECT: leitura direta
 * volta vazia). null = a consulta falhou. Devolve a mensagem de bloqueio, ou null quando pode publicar.
 */
export function capiPixelError(formPixelId: string, integration: { pixel_id: string | null; active: boolean } | null): string | null {
  if (!integration) return "Não foi possível consultar a integração Meta da organização. Tente publicar novamente; nada foi alterado.";
  const pixel = String(integration.pixel_id ?? "").trim();
  if (!pixel) return "Eventos de servidor (CAPI) ligados, mas não há Pixel em Configurações → Integrações → Meta. Configure a integração ou desligue os eventos de servidor.";
  if (!integration.active) return "A integração Meta (CAPI) está inativa. Ative-a em Configurações → Integrações → Meta ou desligue os eventos de servidor.";
  if (pixel !== formPixelId.trim()) return `O Pixel do formulário (final ${formPixelId.trim().slice(-4)}) é diferente do Pixel da integração Meta (final ${pixel.slice(-4)}). Corrija o Pixel ou desligue os eventos de servidor.`;
  return null;
}
