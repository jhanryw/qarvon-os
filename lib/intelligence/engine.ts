// Reconciliador puro: compara o que está acontecendo (sinais) com o que já está aberto e decide
// o que abrir, manter, resolver e avisar. Não lê banco nem relógio.
import { CATALOG, type TypeKey } from "@/lib/intelligence/catalog";
import type { Mode } from "@/lib/intelligence/config";
import { clientTitle, HIDDEN_BODY, type Candidate, type Severity } from "@/lib/notifications/engine";

export const REMINDER_HOUR = 8; // reaviso diário do que continua aberto

const isPositive = (type: TypeKey) => "positive" in CATALOG[type] && CATALOG[type].positive === true;

export interface Signal { clientId: string; type: TypeKey; subject: string; stage: string; severity: Severity; message: string; firstSeenAt: string; details?: string[]; headline?: string }
export interface Occurrence {
  id: string; clientId: string; type: TypeKey; subject: string; stage: string; severity: Severity; title: string; body: string;
  simulated: boolean; notifiedAt: string | null; lastNotifiedOn: string | null;
}
export interface OccurrenceRow extends Occurrence { firstDetectedAt: string; lastDetectedAt: string }
export interface Notify extends Candidate { occurrenceId: string }

export type Action =
  | { op: "create"; row: OccurrenceRow; notify?: Notify }
  | { op: "update"; id: string; patch: Partial<OccurrenceRow>; notify?: Notify; after?: Partial<OccurrenceRow> }
  | { op: "resolve"; id: string; notify?: Notify };

export interface Input {
  signals: Signal[];
  open: Occurrence[];
  modeOf: (clientId: string, type: TypeKey) => Mode;
  activatedAtOf: (clientId: string, type: TypeKey) => string | null;
  /** o que fazer com um aberto sem sinal: "keep" = não foi possível avaliar; "silent" = encerra sem avisar */
  absent?: (o: Occurrence) => "keep" | "silent" | "notify";
  /** os números de agora do que deixou de acontecer, para o aviso de recuperação */
  currentOf?: (o: Occurrence) => string | undefined;
  clients: Map<string, string>; // só clientes elegíveis: id → nome
  today: string;
  hour: number;
  now: Date;
  newId: () => string;
}

const key = (x: { clientId: string; type: string; subject: string }) => `${x.clientId}|${x.type}|${x.subject}`;

function notice(o: Occurrence, clientName: string, kind: "open" | "stage" | "daily" | "resolved", today: string, current?: string): Notify {
  const def = CATALOG[o.type];
  const performance = def.family === "performance";
  const headline = kind === "resolved" ? (performance ? "Desempenho recuperado" : `Resolvido: ${def.label}`) : kind === "daily" ? `${o.title} (continua)` : o.title;
  return {
    occurrenceId: o.id,
    topic: def.topic,
    severity: kind === "resolved" ? "INFO" : o.severity,
    title: clientTitle(clientName, headline),
    publicTitle: headline,
    body: kind !== "resolved" ? o.body : `${current ?? (performance ? `${def.label}: não está mais acontecendo.` : "Não está mais acontecendo.")} Antes: ${o.body}`,
    publicBody: HIDDEN_BODY,
    url: def.url(o.clientId),
    // por assunto e dia (não por ocorrência): abre-e-fecha no mesmo dia não repete o aviso
    dedupeKey: `occ:${key(o)}:${today}:${kind}${kind === "stage" ? `:${o.stage}` : ""}`,
  };
}

export function reconcile(input: Input): Action[] {
  const { today, now, clients } = input;
  const at = now.toISOString();
  const signals = new Map(input.signals.map((s) => [key(s), s]));
  const actions: Action[] = [];
  const handled = new Set<string>();
  const mode = (clientId: string, type: TypeKey): Mode => (clients.has(clientId) ? input.modeOf(clientId, type) : "OFF");

  for (const o of input.open) {
    const k = key(o);
    handled.add(k);
    const m = mode(o.clientId, o.type);
    const s = signals.get(k);
    if (m === "OFF" || !s) {
      const absent = m === "OFF" ? "silent" : (input.absent?.(o) ?? "notify");
      if (absent === "keep") continue;
      // desligado encerra em silêncio; recuperação só é avisada de algo que a pessoa soube que existia
      const tell = absent === "notify" && m === "ON" && !o.simulated && o.notifiedAt !== null && !isPositive(o.type);
      actions.push({ op: "resolve", id: o.id, ...(tell ? { notify: notice(o, clients.get(o.clientId)!, "resolved", today, input.currentOf?.(o)) } : {}) });
      continue;
    }
    const title = s.headline ?? CATALOG[o.type].label;
    const current: Occurrence = { ...o, stage: s.stage, severity: s.severity, body: s.message, title };
    const patch: Partial<OccurrenceRow> = { lastDetectedAt: at, stage: s.stage, severity: s.severity, title, body: s.message, simulated: m === "SIMULATION" };
    const push = (kind: "open" | "stage" | "daily") =>
      actions.push({ op: "update", id: o.id, patch, notify: notice(current, clients.get(o.clientId)!, kind, today), after: { lastNotifiedOn: today, notifiedAt: o.notifiedAt ?? at } });

    if (m === "SIMULATION") actions.push({ op: "update", id: o.id, patch });
    else if (o.simulated) {
      if (CATALOG[o.type].family === "performance") actions.push({ op: "update", id: o.id, patch: { ...patch, lastNotifiedOn: today } });
      else push("open");
    } else if (o.lastNotifiedOn === null) push("open");
    else if (o.stage !== s.stage) push("stage");
    else if (o.lastNotifiedOn < today && !isPositive(o.type) && input.hour >= REMINDER_HOUR) push("daily");
    else actions.push({ op: "update", id: o.id, patch });
  }

  for (const [k, s] of signals) {
    if (handled.has(k)) continue;
    const m = mode(s.clientId, s.type);
    if (m === "OFF") continue;
    const since = input.activatedAtOf(s.clientId, s.type);
    // desempenho que já existia na ativação: linha de base, sem disparo retroativo (entra no reaviso do dia seguinte)
    const baseline = m === "ON" && CATALOG[s.type].family === "performance" && since !== null && Date.parse(s.firstSeenAt) < Date.parse(since);
    const row: OccurrenceRow = {
      id: input.newId(), clientId: s.clientId, type: s.type, subject: s.subject, stage: s.stage, severity: s.severity,
      title: s.headline ?? CATALOG[s.type].label, body: s.message, simulated: m === "SIMULATION", firstDetectedAt: at, lastDetectedAt: at,
      notifiedAt: null, lastNotifiedOn: baseline ? today : null,
    };
    const notify = m === "ON" && !baseline ? notice(row, clients.get(s.clientId)!, "open", today) : undefined;
    actions.push({ op: "create", row, ...(notify ? { notify } : {}) });
  }
  return actions;
}
