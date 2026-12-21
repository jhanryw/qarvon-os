import type { ZodError, ZodIssue } from "zod";

// Mensagens de validação do módulo de agendamento em português: sempre dizem QUAL campo e QUAL valor é esperado.
// Nunca devolvem o texto bruto do Zod ("Too small: expected number to be >=5").
const LABELS: Record<string, string> = {
  title: "Título", description: "Descrição", startsAt: "Início", endsAt: "Fim", location: "Local", ownerProfileId: "Responsável",
  clientId: "Cliente", attendeeProfileIds: "Participantes", appointmentId: "Compromisso", reason: "Motivo", leadId: "Lead",
  slug: "Endereço público", name: "Nome da reunião", durationMinutes: "Duração (min)", bufferBeforeMinutes: "Intervalo antes (min)",
  bufferAfterMinutes: "Intervalo depois (min)", minNoticeHours: "Antecedência mínima (h)", maxDaysAhead: "Limite de dias futuros",
  slotIntervalMinutes: "Intervalo entre horários (min)", dailyLimit: "Limite diário", timezone: "Fuso horário", modality: "Modalidade",
  createMeet: "Criar Google Meet", eventTitleTemplate: "Título do evento", active: "Ativo", weeklyHours: "Horários de atendimento",
  exceptions: "Exceções", onDate: "Data da exceção", startTime: "Horário inicial", endTime: "Horário final", note: "Observação", kind: "Tipo da exceção",
  responsibleProfileId: "Responsável", meetingDurationMinutes: "Duração da reunião (min)", bufferMinutes: "Intervalo entre reuniões (min)",
};
const FORMAT_HINT: Record<string, string> = {
  slug: "use de 2 a 40 caracteres: letras minúsculas, números e hífen, começando por letra ou número",
  startTime: "use o formato HH:MM", endTime: "use o formato HH:MM", onDate: "use o formato AAAA-MM-DD",
};

function labelOf(issue: ZodIssue): { key: string; label: string } {
  const key = [...issue.path].reverse().find((p): p is string => typeof p === "string" && p in LABELS) ?? "";
  return { key, label: LABELS[key] ?? "Dados informados" };
}

export function schedulingIssueMessage(issue: ZodIssue): string {
  const { key, label } = labelOf(issue);
  const i = issue as ZodIssue & { origin?: string; minimum?: number | bigint; maximum?: number | bigint; inclusive?: boolean; format?: string; expected?: string; input?: unknown };
  switch (issue.code) {
    case "too_small": {
      const min = Number(i.minimum);
      if (i.origin === "string") return min <= 1 ? `${label}: preenchimento obrigatório.` : `${label}: informe ao menos ${min} caracteres.`;
      if (i.origin === "array") return `${label}: informe ao menos ${min} item(ns).`;
      return i.inclusive === false ? `${label}: o valor deve ser maior que ${min}.` : `${label}: o valor mínimo é ${min}.`;
    }
    case "too_big": {
      const max = Number(i.maximum);
      if (i.origin === "string") return `${label}: no máximo ${max} caracteres.`;
      if (i.origin === "array") return `${label}: no máximo ${max} item(ns).`;
      return `${label}: o valor máximo é ${max}.`;
    }
    case "invalid_type":
      // o Zod 4 não anexa o valor recebido ao issue; o texto padrão diz "received undefined/null"
      if (/received (undefined|null)\b/.test(issue.message)) return `${label}: preenchimento obrigatório.`;
      return i.expected === "number" ? `${label}: informe um número válido.` : `${label}: valor inválido.`;
    case "invalid_format":
      if (i.format === "uuid") return `${label}: selecione uma opção válida.`;
      if (i.format === "datetime") return `${label}: data/hora inválida.`;
      return `${label}: formato inválido${FORMAT_HINT[key] ? ` (${FORMAT_HINT[key]})` : ""}.`;
    case "invalid_value":
      return `${label}: selecione uma opção válida.`;
    case "custom":
      // mensagens próprias do módulo já estão em português
      return issue.message && !/^(Too |Invalid |Expected )/.test(issue.message) ? issue.message : `${label}: valor inválido.`;
    default:
      return `${label}: valor inválido.`;
  }
}

/** Primeira mensagem amigável de um ZodError do módulo de agendamento. */
export function schedulingErrorMessage(error: ZodError): string {
  const first = error.issues[0];
  return first ? schedulingIssueMessage(first) : "Dados inválidos.";
}
