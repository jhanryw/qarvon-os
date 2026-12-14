import { DEFAULT_TIMEZONE } from "@/lib/utils/periods";
import { dateInTimezone } from "@/lib/meta-marketing/dates";
import { createClient as createSupabaseClient } from "@/lib/supabase/server";
import { getTenantContext } from "@/lib/auth/tenant-context";
import { AppError } from "@/lib/errors";
import { z } from "zod";

// Reuniões de alinhamento por cliente (Fase 8 — Central do cliente):
// feedback, solicitações, decisões, responsável, próximos passos e
// pendências. Base do alerta de "acompanhamento atrasado" — nunca um
// health score nem previsão de churn por IA (instrução explícita do
// usuário).

export interface ClientAlignmentMeeting {
  id: string;
  clientId: string;
  occurredAt: string;
  summary: string | null;
  feedback: string | null;
  requests: string | null;
  decisions: string | null;
  responsibleProfileId: string | null;
  responsibleName: string | null;
  nextSteps: string | null;
  pendingItems: string | null;
  createdAt: string;
}

interface GenericClient {
  from(table: string): {
    select(columns: string): {
      eq(column: string, value: string): {
        eq(column: string, value: string): {
          order(column: string, opts: { ascending: boolean }): Promise<{
            data: unknown[] | null;
            error: { message: string } | null;
          }>;
        };
        in(column: string, values: string[]): Promise<{ data: unknown[] | null; error: { message: string } | null }>;
      };
    };
    insert(payload: Record<string, unknown>): {
      select(columns: string): {
        single(): Promise<{ data: unknown | null; error: { message: string } | null }>;
      };
    };
    update(payload: Record<string, unknown>): {
      eq(column: string, value: string): {
        eq(column: string, value: string): Promise<{ error: { message: string } | null }>;
      };
    };
  };
}

async function genericClient(): Promise<GenericClient> {
  return (await createSupabaseClient()) as unknown as GenericClient;
}

interface ProfileNameResolver {
  from(table: "profiles"): {
    select(columns: string): {
      in(column: string, values: string[]): Promise<{ data: unknown[] | null; error: { message: string } | null }>;
    };
  };
}

async function resolveProfileNames(profileIds: string[]): Promise<Map<string, string>> {
  if (profileIds.length === 0) return new Map();
  const supabase = (await createSupabaseClient()) as unknown as ProfileNameResolver;
  const { data, error } = await supabase.from("profiles").select("id, name").in("id", profileIds);
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar responsáveis.", error);
  return new Map(
    ((data ?? []) as unknown as Array<{ id: string; name: string }>).map((row) => [row.id, row.name]),
  );
}

export async function listClientAlignmentMeetings(clientId: string): Promise<ClientAlignmentMeeting[]> {
  const { organizationId } = await getTenantContext();
  const supabase = await genericClient();

  const { data, error } = await supabase
    .from("client_alignment_meetings")
    .select(
      "id, client_id, occurred_at, summary, feedback, requests, decisions, responsible_profile_id, next_steps, pending_items, created_at",
    )
    .eq("organization_id", organizationId)
    .eq("client_id", clientId)
    .order("occurred_at", { ascending: false });
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao consultar reuniões de alinhamento.", error);

  const rows = (data ?? []) as unknown as Array<{
    id: string;
    client_id: string;
    occurred_at: string;
    summary: string | null;
    feedback: string | null;
    requests: string | null;
    decisions: string | null;
    responsible_profile_id: string | null;
    next_steps: string | null;
    pending_items: string | null;
    created_at: string;
  }>;

  const responsibleIds = [...new Set(rows.map((r) => r.responsible_profile_id).filter((id): id is string => id !== null))];
  const namesByProfileId = await resolveProfileNames(responsibleIds);

  return rows.map((row) => ({
    id: row.id,
    clientId: row.client_id,
    occurredAt: row.occurred_at,
    summary: row.summary,
    feedback: row.feedback,
    requests: row.requests,
    decisions: row.decisions,
    responsibleProfileId: row.responsible_profile_id,
    responsibleName: row.responsible_profile_id ? namesByProfileId.get(row.responsible_profile_id) ?? null : null,
    nextSteps: row.next_steps,
    pendingItems: row.pending_items,
    createdAt: row.created_at,
  }));
}

export const createClientAlignmentMeetingSchema = z.object({
  clientId: z.string().uuid(),
  occurredAt: z.string().min(1),
  summary: z.string().trim().max(5000).nullable().optional(),
  feedback: z.string().trim().max(5000).nullable().optional(),
  requests: z.string().trim().max(5000).nullable().optional(),
  decisions: z.string().trim().max(5000).nullable().optional(),
  responsibleProfileId: z.string().uuid().nullable().optional(),
  nextSteps: z.string().trim().max(5000).nullable().optional(),
  pendingItems: z.string().trim().max(5000).nullable().optional(),
});
export type CreateClientAlignmentMeetingInput = z.infer<typeof createClientAlignmentMeetingSchema>;

export async function createClientAlignmentMeeting(input: unknown): Promise<void> {
  const parsed = createClientAlignmentMeetingSchema.parse(input);
  const { organizationId, profile } = await getTenantContext();
  const supabase = await genericClient();

  const { error } = await supabase
    .from("client_alignment_meetings")
    .insert({
      organization_id: organizationId,
      client_id: parsed.clientId,
      occurred_at: parsed.occurredAt,
      summary: parsed.summary ?? null,
      feedback: parsed.feedback ?? null,
      requests: parsed.requests ?? null,
      decisions: parsed.decisions ?? null,
      responsible_profile_id: parsed.responsibleProfileId ?? null,
      next_steps: parsed.nextSteps ?? null,
      pending_items: parsed.pendingItems ?? null,
      created_by: profile.id,
    })
    .select("id")
    .single();
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao registrar reunião de alinhamento.", error);
}

export const setClientFollowUpFrequencySchema = z.object({
  clientId: z.string().uuid(),
  followUpFrequencyDays: z.coerce.number().int().positive().nullable(),
});

export async function setClientFollowUpFrequency(input: unknown): Promise<void> {
  const parsed = setClientFollowUpFrequencySchema.parse(input);
  const { organizationId } = await getTenantContext();
  const supabase = await genericClient();

  const { error } = await supabase
    .from("clients")
    .update({ follow_up_frequency_days: parsed.followUpFrequencyDays })
    .eq("id", parsed.clientId)
    .eq("organization_id", organizationId);
  if (error) throw new AppError("DATABASE_ERROR", "Falha ao salvar frequência de acompanhamento.", error);
}

export interface FollowUpStatus {
  frequencyDays: number | null;
  lastMeetingAt: string | null;
  isOverdue: boolean;
  dueAt: string | null;
}

// Acompanhamento atrasado = frequência configurada E (nunca houve
// reunião OU a última reunião + frequência já passou). Sem frequência
// configurada, não há como estar "atrasado" — não aproxima.
export function computeFollowUpStatus(
  frequencyDays: number | null,
  lastMeetingAt: string | null,
  timezone: string = DEFAULT_TIMEZONE,
): FollowUpStatus {
  if (frequencyDays === null) {
    return { frequencyDays: null, lastMeetingAt, isOverdue: false, dueAt: null };
  }
  if (lastMeetingAt === null) {
    return { frequencyDays, lastMeetingAt, isOverdue: true, dueAt: null };
  }
  const due = new Date(lastMeetingAt);
  due.setDate(due.getDate() + frequencyDays);
  return {
    frequencyDays,
    lastMeetingAt,
    // vence no dia: só atrasa a partir do dia local seguinte
    isOverdue: dateInTimezone(timezone, due) < dateInTimezone(timezone),
    dueAt: due.toISOString(),
  };
}

export interface OverdueFollowUpClient {
  clientId: string;
  clientName: string;
  lastMeetingAt: string | null;
}

interface FollowUpQueryClient {
  from(table: "clients"): {
    select(columns: string): {
      eq(column: string, value: string): {
        eq(column: string, value: string): {
          not(column: string, operator: string, value: null): Promise<{
            data: unknown[] | null;
            error: { message: string } | null;
          }>;
        };
      };
    };
  };
  from(table: "client_alignment_meetings"): {
    select(columns: string): {
      eq(column: string, value: string): {
        order(column: string, opts: { ascending: boolean }): Promise<{
          data: unknown[] | null;
          error: { message: string } | null;
        }>;
      };
    };
  };
}

// Clientes ativos com frequência de acompanhamento configurada cuja
// última reunião de alinhamento (ou ausência de qualquer reunião) já
// está atrasada — usado pelo dashboard gerencial (Fase 8), sem consulta
// paralela: reaproveita client_alignment_meetings já usado na Central do
// cliente.
export async function listClientsOverdueForFollowUp(): Promise<OverdueFollowUpClient[]> {
  const { organizationId, organization } = await getTenantContext();
  const supabase = (await createSupabaseClient()) as unknown as FollowUpQueryClient;

  const { data: clientsData, error: clientsError } = await supabase
    .from("clients")
    .select("id, trade_name, follow_up_frequency_days")
    .eq("organization_id", organizationId)
    .eq("status", "ACTIVE")
    .not("follow_up_frequency_days", "is", null);
  if (clientsError) throw new AppError("DATABASE_ERROR", "Falha ao consultar clientes.", clientsError);

  const clients = (clientsData ?? []) as unknown as Array<{
    id: string;
    trade_name: string;
    follow_up_frequency_days: number;
  }>;
  if (clients.length === 0) return [];

  const { data: meetingsData, error: meetingsError } = await supabase
    .from("client_alignment_meetings")
    .select("client_id, occurred_at")
    .eq("organization_id", organizationId)
    .order("occurred_at", { ascending: false });
  if (meetingsError) throw new AppError("DATABASE_ERROR", "Falha ao consultar reuniões de alinhamento.", meetingsError);

  const lastMeetingByClient = new Map<string, string>();
  for (const row of (meetingsData ?? []) as unknown as Array<{ client_id: string; occurred_at: string }>) {
    if (!lastMeetingByClient.has(row.client_id)) lastMeetingByClient.set(row.client_id, row.occurred_at);
  }

  return clients
    .map((client) => {
      const lastMeetingAt = lastMeetingByClient.get(client.id) ?? null;
      const status = computeFollowUpStatus(client.follow_up_frequency_days, lastMeetingAt, organization.timezone);
      return status.isOverdue ? { clientId: client.id, clientName: client.trade_name, lastMeetingAt } : null;
    })
    .filter((row): row is OverdueFollowUpClient => row !== null);
}
