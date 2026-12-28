import { describe, expect, it } from "vitest";
import { reconcile, type Input, type Occurrence, type OccurrenceRow, type Signal } from "@/lib/intelligence/engine";
import { activatedAt, effectiveMode, parseSettings, withActivation, type Mode } from "@/lib/intelligence/config";
import { payload, defaultPreferences } from "@/lib/notifications/engine";

const NOW = new Date("2027-01-10T12:00:00Z");
const signal = (over: Partial<Signal> = {}): Signal => ({ clientId: "c1", type: "SYNC_FAILED", subject: "SYNC_FAILED", stage: "", severity: "CRITICAL", message: "Loja A: falhou.", firstSeenAt: "2027-01-10T11:00:00Z", ...over });
let seq = 0;
const input = (over: Partial<Input> = {}): Input => ({
  signals: [], open: [], modeOf: () => "ON" as Mode, activatedAtOf: () => null, clients: new Map([["c1", "Loja A"], ["c2", "Loja B"]]),
  today: "2027-01-10", hour: 9, now: NOW, newId: () => `o${++seq}`, ...over,
});
const opened = (over: Partial<Occurrence> = {}): Occurrence => ({ id: "x", clientId: "c1", type: "SYNC_FAILED", subject: "SYNC_FAILED", stage: "", severity: "CRITICAL", title: "t", body: "Loja A: falhou.", simulated: false, notifiedAt: "2027-01-09T12:00:00Z", lastNotifiedOn: "2027-01-10", ...over });
const notices = (i: Input) => reconcile(i).flatMap((a) => (a.notify ? [a.notify] : []));

describe("reconciliador", () => {
  it("um aviso por acontecimento, no mesmo cliente e em clientes diferentes", () => {
    const got = notices(input({ signals: [signal(), signal({ type: "LOW_BALANCE", subject: "acc" }), signal({ clientId: "c2" })] }));
    expect(got).toHaveLength(3);
    expect(new Set(got.map((n) => n.dedupeKey)).size).toBe(3);
    expect(got[0]).toMatchObject({ title: "Loja A · Falha na sincronização da Meta", publicTitle: "Falha na sincronização da Meta", url: "/trafego-pago/c1", topic: "SYNC" });
  });

  it("execução repetida no mesmo dia não reavisa", () => {
    expect(notices(input({ signals: [signal()], open: [opened()] }))).toEqual([]);
  });

  it("reavisa no dia seguinte, só a partir das 8h", () => {
    const open = [opened({ lastNotifiedOn: "2027-01-09" })];
    expect(notices(input({ signals: [signal()], open, hour: 7 }))).toEqual([]);
    expect(notices(input({ signals: [signal()], open }))[0]?.title).toContain("(continua)");
  });

  it("avisa a recuperação uma vez, só do que foi avisado", () => {
    expect(notices(input({ open: [opened()] }))[0]?.title).toBe("Loja A · Resolvido: Falha na sincronização da Meta");
    expect(reconcile(input({ open: [opened({ notifiedAt: null })] }))).toEqual([{ op: "resolve", id: "x" }]);
  });

  it("saldo: mudar de faixa avisa de novo sem abrir outro problema", () => {
    const actions = reconcile(input({ signals: [signal({ type: "LOW_BALANCE", subject: "acc", stage: "LOW_1D" })], open: [opened({ type: "LOW_BALANCE", subject: "acc", stage: "LOW_3D" })] }));
    expect(actions).toHaveLength(1);
    expect(actions[0]).toMatchObject({ op: "update" });
    expect(actions[0]?.notify?.dedupeKey).toContain("stage:LOW_1D");
  });

  it("desligado não abre e encerra em silêncio o que estava aberto", () => {
    expect(reconcile(input({ modeOf: () => "OFF", signals: [signal()] }))).toEqual([]);
    expect(reconcile(input({ modeOf: () => "OFF", signals: [signal()], open: [opened()] }))).toEqual([{ op: "resolve", id: "x" }]);
  });

  it("cliente pausado ou arquivado não recebe avisos", () => {
    expect(reconcile(input({ clients: new Map(), signals: [signal()] }))).toEqual([]);
    expect(notices(input({ clients: new Map(), open: [opened()] }))).toEqual([]);
  });

  it("simulação registra sem avisar", () => {
    const [a] = reconcile(input({ modeOf: () => "SIMULATION", signals: [signal()] }));
    expect(a).toMatchObject({ op: "create", row: { simulated: true } });
    expect(a?.notify).toBeUndefined();
  });

  it("ativação: técnico já aberto avisa; desempenho vira linha de base e entra no reaviso seguinte", () => {
    const activatedAtOf = () => "2027-01-10T11:30:00Z";
    const perf = signal({ type: "PERFORMANCE_CRITICAL", subject: "g" });
    const actions = reconcile(input({ activatedAtOf, signals: [signal(), perf] }));
    expect(actions.filter((a) => a.notify)).toHaveLength(1);
    const base = actions.find((a) => a.op === "create" && a.row.type === "PERFORMANCE_CRITICAL") as { row: OccurrenceRow };
    expect(base.row).toMatchObject({ lastNotifiedOn: "2027-01-10", notifiedAt: null });
    expect(notices(input({ activatedAtOf, signals: [perf], open: [base.row], today: "2027-01-11" }))).toHaveLength(1);
  });

  it("de simulação para ativo: saldo avisa, desempenho fica na linha de base", () => {
    const open = [opened({ simulated: true, notifiedAt: null, lastNotifiedOn: null }), opened({ id: "p", type: "PERFORMANCE_CRITICAL", subject: "g", simulated: true, notifiedAt: null, lastNotifiedOn: null })];
    const got = notices(input({ open, signals: [signal(), signal({ type: "PERFORMANCE_CRITICAL", subject: "g" })] }));
    expect(got.map((n) => n.occurrenceId)).toEqual(["x"]);
  });
});

describe("configuração", () => {
  it("herda da agência, o cliente sobrepõe e pode desligar tudo", () => {
    const org = parseSettings({ types: { SYNC_FAILED: "ON" } });
    expect(effectiveMode(org, undefined, "SYNC_FAILED")).toBe("ON");
    expect(effectiveMode(org, undefined, "LOW_BALANCE")).toBe("OFF");
    expect(effectiveMode(org, { types: { SYNC_FAILED: "SIMULATION" } }, "SYNC_FAILED")).toBe("SIMULATION");
    expect(effectiveMode(org, { enabled: false }, "SYNC_FAILED")).toBe("OFF");
    expect(parseSettings({ types: { SYNC_FAILED: "SIM" } })).toEqual({});
  });

  it("marca a ativação só quando o tipo passa a ativo", () => {
    const first = withActivation({}, { types: { SYNC_FAILED: "ON" } }, NOW);
    expect(activatedAt(first, undefined, "SYNC_FAILED")).toBe(NOW.toISOString());
    expect(withActivation(first, { types: { SYNC_FAILED: "ON" } }, new Date()).activatedAt).toEqual(first.activatedAt);
    expect(withActivation({ enabled: false }, { enabled: true }, NOW, first).activatedAt?.SYNC_FAILED).toBe(NOW.toISOString());
  });
});

describe("tela bloqueada", () => {
  const n = { id: "1", topic: "BUDGET" as const, title: "Loja A · Saldo", public_title: "Saldo", body: "R$ 10,00", public_body: "Há um aviso.", url: "/x" };
  it("ADMIN vê cliente e valores por padrão; quem pede para ocultar não vê", () => {
    expect(payload(n, defaultPreferences("ADMIN"), 1)).toMatchObject({ title: "Loja A · Saldo", body: "R$ 10,00" });
    expect(payload(n, defaultPreferences("SALES"), 1)).toMatchObject({ title: "Saldo", body: "Há um aviso." });
  });
});
