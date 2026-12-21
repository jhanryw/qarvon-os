// @vitest-environment node
//
// Tipos de agendamento (/agenda/tipos) contra Postgres/PostgREST descartáveis: criar, editar, desativar/ativar, campos vazios/zerados
// com mensagem em português e vínculo com a publicação de Forms. Pula sem E2E_PROXY_URL (use `bash supabase/tests/e2e/run.sh`).
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const URL_ = process.env.E2E_PROXY_URL, AK = process.env.E2E_ANON_KEY, UK = process.env.E2E_USER_KEY, SK = process.env.E2E_SERVICE_KEY;
const live = Boolean(URL_ && AK && UK && SK);
const h = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => h.user }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => h.user }));
const OWNER = "00000000-0000-4000-8000-0000000000a1";
vi.mock("@/lib/auth/tenant-context", () => ({ getTenantContext: async () => ({ organizationId: "00000000-0000-0000-0000-000000000001", profile: { id: OWNER, role: "ADMIN" } }) }));

const base = {
  id: null, slug: "reuniao-teste", name: "Reunião de teste", description: "", ownerProfileId: OWNER, durationMinutes: 30,
  weeklyHours: { "1": [["09:00", "12:00"]] }, bufferBeforeMinutes: 0, bufferAfterMinutes: 10, minNoticeHours: 12, maxDaysAhead: 30,
  slotIntervalMinutes: 30, dailyLimit: null, timezone: "America/Sao_Paulo", modality: "ONLINE", location: "", createMeet: false,
  eventTitleTemplate: "Reunião — {{invitee_name}}", active: true, exceptions: [],
};

describe.skipIf(!live)("/agenda/tipos (banco real descartável)", () => {
  let user: SupabaseClient; let admin: SupabaseClient;
  let save: typeof import("@/lib/scheduling/booking-admin-actions").saveBookingTypeAction;
  const row = async (slug: string) => (await user.from("booking_types").select("*").eq("slug", slug).maybeSingle()).data;

  beforeAll(async () => {
    user = createClient(URL_!, AK!, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${UK}` } } });
    admin = createClient(URL_!, SK!, { auth: { persistSession: false } });
    h.user = user;
    save = (await import("@/lib/scheduling/booking-admin-actions")).saveBookingTypeAction;
  });

  it("sem tipos cadastrados a listagem da página funciona (vazia)", async () => {
    await admin.from("booking_types").delete().eq("slug", "reuniao-teste");
    const { data, error } = await user.from("booking_types").select("*").eq("slug", "reuniao-teste");
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("campo apagado/zerado: mensagem em português com campo e valor esperado — nunca o texto bruto do Zod", async () => {
    for (const [patch, expected] of [
      [{ durationMinutes: "" }, "Duração (min): preenchimento obrigatório."],
      [{ durationMinutes: 0 }, "Duração (min): o valor mínimo é 5."],
      [{ slotIntervalMinutes: "" }, "Intervalo entre horários (min): preenchimento obrigatório."],
      [{ slotIntervalMinutes: 3 }, "Intervalo entre horários (min): o valor mínimo é 5."],
      [{ maxDaysAhead: 0 }, "Limite de dias futuros: o valor mínimo é 1."],
      [{ minNoticeHours: "" }, "Antecedência mínima (h): preenchimento obrigatório."],
      [{ name: "" }, "Nome da reunião: informe ao menos 2 caracteres."],
      [{ ownerProfileId: "" }, "Responsável: selecione uma opção válida."],
    ] as Array<[Record<string, unknown>, string]>) {
      const r = await save({ ...base, ...patch });
      expect(r).toEqual({ status: "error", message: expected });
    }
    expect(await row("reuniao-teste")).toBeNull();
  });

  it("criar → editar → desativar → ativar, preservando o que não mudou", async () => {
    expect((await save(base)).status).toBe("success");
    const created = (await row("reuniao-teste"))!;
    expect(created).toMatchObject({ duration_minutes: 30, slot_interval_minutes: 30, buffer_after_minutes: 10, active: true });

    expect((await save({ ...base, id: created.id, durationMinutes: 45, slotIntervalMinutes: 15, minNoticeHours: 0, name: "Reunião editada" })).status).toBe("success");
    expect(await row("reuniao-teste")).toMatchObject({ id: created.id, name: "Reunião editada", duration_minutes: 45, slot_interval_minutes: 15, min_notice_hours: 0 });

    expect((await save({ ...base, id: created.id, active: false })).status).toBe("success");
    expect((await row("reuniao-teste"))!.active).toBe(false);
    expect((await save({ ...base, id: created.id, active: true })).status).toBe("success");
    expect((await row("reuniao-teste"))!.active).toBe(true);
  });

  it("registro existente com limite diário e buffers reabre e salva (null/vazio não viram zero)", async () => {
    const created = (await row("reuniao-teste"))!;
    expect((await save({ ...base, id: created.id, dailyLimit: 5 })).status).toBe("success");
    expect((await row("reuniao-teste"))!.daily_limit).toBe(5);
    expect((await save({ ...base, id: created.id, dailyLimit: "" as unknown as null })).status).toBe("success");
    expect((await row("reuniao-teste"))!.daily_limit).toBeNull();
  });

  it("vínculo com o Forms: a publicação enxerga o tipo ativo e recusa o inativo (mesma consulta do publishFormAction)", async () => {
    const created = (await row("reuniao-teste"))!;
    const lookup = async () => (await user.from("booking_types").select("slug, active").eq("slug", "reuniao-teste").maybeSingle()).data;
    expect(await lookup()).toEqual({ slug: "reuniao-teste", active: true });
    await save({ ...base, id: created.id, active: false });
    expect(await lookup()).toEqual({ slug: "reuniao-teste", active: false });
    await save({ ...base, id: created.id, active: true });
  });
});
