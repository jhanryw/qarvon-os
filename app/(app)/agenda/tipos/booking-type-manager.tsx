"use client";

import { communicationFailureMessage } from "@/lib/observability/stale-deploy";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { checkGoogleForTypeAction, saveBookingTypeAction, type BookingTypeInput } from "@/lib/scheduling/booking-admin-actions";

type Ranges = Record<string, [string, string][]>;
interface Ex { kind: "BLOCK" | "OVERRIDE"; on_date: string; start_time: string | null; end_time: string | null; note?: string | null }
export interface TypeRow {
  id: string; slug: string; name: string; description: string | null; owner_profile_id: string; public_host_name?: string | null; duration_minutes: number; weekly_hours: Ranges;
  buffer_before_minutes: number; buffer_after_minutes: number; min_notice_hours: number; max_days_ahead: number; slot_interval_minutes: number;
  daily_limit: number | null; timezone: string; modality: "ONLINE" | "IN_PERSON"; location: string | null; create_meet: boolean; event_title_template: string; active: boolean; exceptions: Ex[];
}
interface Profile { id: string; name: string; googleConnected: boolean }

const DAYS = [["1", "Segunda"], ["2", "Terça"], ["3", "Quarta"], ["4", "Quinta"], ["5", "Sexta"], ["6", "Sábado"], ["0", "Domingo"]] as const;
const blank = (ownerId: string): TypeRow => ({ id: "", slug: "", name: "", description: "", owner_profile_id: ownerId, duration_minutes: 30, weekly_hours: { "1": [["09:00", "12:00"], ["14:00", "18:00"]], "2": [["09:00", "12:00"], ["14:00", "18:00"]], "3": [["09:00", "12:00"], ["14:00", "18:00"]], "4": [["09:00", "12:00"], ["14:00", "18:00"]], "5": [["09:00", "12:00"], ["14:00", "18:00"]] }, buffer_before_minutes: 0, buffer_after_minutes: 10, min_notice_hours: 12, max_days_ahead: 30, slot_interval_minutes: 30, daily_limit: null, timezone: "America/Sao_Paulo", modality: "ONLINE", location: "", create_meet: true, event_title_template: "Reunião Qarvon — {{invitee_name}}", active: true, exceptions: [] });
// Campo apagado fica vazio (nunca vira 0): o servidor pede o valor em vez de validar um zero inexistente.
const num = (v: string): number => (v === "" ? ("" as unknown as number) : Number(v));

export function BookingTypeManager({ types, profiles, publicHost }: { types: TypeRow[]; profiles: Profile[]; publicHost: string }) {
  const [editing, setEditing] = useState<TypeRow | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  const set = <K extends keyof TypeRow>(k: K, v: TypeRow[K]) => setEditing((e) => (e ? { ...e, [k]: v } : e));
  const owner = profiles.find((p) => p.id === editing?.owner_profile_id);

  function save() {
    if (!editing) return;
    const e = editing;
    const input: BookingTypeInput = {
      id: e.id || null, slug: e.slug, name: e.name, description: e.description, ownerProfileId: e.owner_profile_id, publicHostName: e.public_host_name ?? "", durationMinutes: e.duration_minutes, weeklyHours: e.weekly_hours,
      bufferBeforeMinutes: e.buffer_before_minutes, bufferAfterMinutes: e.buffer_after_minutes, minNoticeHours: e.min_notice_hours, maxDaysAhead: e.max_days_ahead,
      slotIntervalMinutes: e.slot_interval_minutes, dailyLimit: e.daily_limit, timezone: e.timezone, modality: e.modality, location: e.location, createMeet: e.create_meet,
      eventTitleTemplate: e.event_title_template, active: e.active,
      exceptions: e.exceptions.map((x) => ({ kind: x.kind, onDate: x.on_date.slice(0, 10), startTime: x.start_time?.slice(0, 5) ?? null, endTime: x.end_time?.slice(0, 5) ?? null, note: x.note ?? null })),
    };
    start(async () => {
      try {
        const r = await saveBookingTypeAction(input);
        setMsg({ ok: r.status === "success", text: r.status === "success" ? "Tipo de agendamento salvo." : r.message ?? "Erro ao salvar." });
        if (r.status === "success") { setEditing(null); router.refresh(); }
      } catch (error) {
        // falha de comunicação com o servidor (rede, deploy novo, sessão): mantém o formulário preenchido e permite repetir
        console.error("saveBookingTypeAction: falha de comunicação", error);
        setMsg({ ok: false, text: communicationFailureMessage(error, "Não foi possível falar com o servidor (conexão instável). Seus dados foram mantidos: tente de novo.") });
      }
    });
  }
  function copyLink(slug: string) {
    const url = `https://${publicHost}/agendar/${slug}`;
    navigator.clipboard.writeText(url).then(() => setMsg({ ok: true, text: `Link copiado: ${url}` }), () => setMsg({ ok: false, text: `Não foi possível copiar automaticamente. Copie manualmente: ${url}` }));
  }
  function check(id: string) { start(async () => { const r = await checkGoogleForTypeAction(id); setMsg({ ok: r.status === "success", text: r.message ?? "" }); }); }

  const setRange = (day: string, i: number, j: 0 | 1, v: string) => setEditing((e) => e && ({ ...e, weekly_hours: { ...e.weekly_hours, [day]: e.weekly_hours[day].map((r, k) => (k === i ? (j === 0 ? [v, r[1]] : [r[0], v]) : r) as [string, string]) } }));
  const toggleDay = (day: string) => setEditing((e) => { if (!e) return e; const w = { ...e.weekly_hours }; if (w[day]) delete w[day]; else w[day] = [["09:00", "18:00"]]; return { ...e, weekly_hours: w }; });
  const addRange = (day: string) => setEditing((e) => e && ({ ...e, weekly_hours: { ...e.weekly_hours, [day]: [...e.weekly_hours[day], ["14:00", "18:00"] as [string, string]] } }));
  const delRange = (day: string, i: number) => setEditing((e) => { if (!e) return e; const r = e.weekly_hours[day].filter((_, k) => k !== i); const w = { ...e.weekly_hours }; if (r.length) w[day] = r; else delete w[day]; return { ...e, weekly_hours: w }; });

  return (
    <div className="space-y-4">
      {msg && <p role="status" className={`text-sm ${msg.ok ? "text-green-700" : "text-red-700"}`}>{msg.text}</p>}
      {!editing && (
        <>
          <Button onClick={() => { setMsg(null); setEditing(blank(profiles[0]?.id ?? "")); }}>Novo tipo de agendamento</Button>
          {types.length === 0 && <Card><p className="text-sm text-neutral-600">Nenhum tipo criado ainda.</p></Card>}
          {types.map((t) => (
            <Card key={t.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-neutral-900">{t.name} {!t.active && <span className="text-xs text-neutral-500">(inativo)</span>}</p>
                  <p className="text-xs text-neutral-500">{t.duration_minutes} min · {t.modality === "ONLINE" ? "Online" : "Presencial"} · responsável: {profiles.find((p) => p.id === t.owner_profile_id)?.name ?? "—"}</p>
                  <p className="text-xs text-neutral-500">Link: https://{publicHost}/agendar/{t.slug}</p>
                  {!profiles.find((p) => p.id === t.owner_profile_id)?.googleConnected && <p className="text-xs text-amber-700">O responsável não conectou o Google Calendar: reservas ficam só no OS e o convite não é enviado.</p>}
                </div>
                <div className="flex gap-2">
                  <Button variant="secondary" onClick={() => copyLink(t.slug)}>Copiar link</Button>
                  <Button variant="secondary" disabled={pending} onClick={() => check(t.id)}>Verificar Google</Button>
                  <Button variant="secondary" onClick={() => { setMsg(null); setEditing({ ...t, exceptions: t.exceptions ?? [] }); }}>Editar</Button>
                </div>
              </div>
            </Card>
          ))}
        </>
      )}

      {editing && (
        <Card>
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div><Label htmlFor="bt-name">Nome da reunião</Label><Input id="bt-name" value={editing.name} onChange={(e) => set("name", e.target.value)} /></div>
              <div><Label htmlFor="bt-slug">Endereço público (/agendar/…)</Label><Input id="bt-slug" value={editing.slug} onChange={(e) => set("slug", e.target.value.toLowerCase())} placeholder="reuniao-comercial" /></div>
            </div>
            <div><Label htmlFor="bt-desc">Descrição</Label><Input id="bt-desc" value={editing.description ?? ""} onChange={(e) => set("description", e.target.value)} /></div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div><Label htmlFor="bt-owner">Responsável</Label><Select id="bt-owner" value={editing.owner_profile_id} onChange={(e) => set("owner_profile_id", e.target.value)}>{profiles.map((p) => <option key={p.id} value={p.id}>{p.name}{p.googleConnected ? "" : " (sem Google)"}</option>)}</Select></div>
              <div><Label htmlFor="bt-dur">Duração (min)</Label><Input id="bt-dur" type="number" value={editing.duration_minutes} onChange={(e) => set("duration_minutes", num(e.target.value))} /></div>
              <div><Label htmlFor="bt-tz">Fuso horário</Label><Input id="bt-tz" value={editing.timezone} onChange={(e) => set("timezone", e.target.value)} /></div>
            </div>
            <div><Label htmlFor="bt-host">Nome exibido ao visitante (opcional)</Label><Input id="bt-host" value={editing.public_host_name ?? ""} onChange={(e) => set("public_host_name", e.target.value)} placeholder="Ex.: Equipe Qarvon" /></div>
            {owner && !owner.googleConnected && <p className="text-xs text-amber-700">Este responsável não conectou o Google Calendar (Configurações → Agenda). Sem isso não há convite por e-mail nem leitura de ocupação do Google.</p>}

            <div>
              <Label>Dias e horários de atendimento (use dois intervalos para o almoço)</Label>
              <div className="space-y-2">
                {DAYS.map(([d, label]) => (
                  <div key={d} className="flex flex-wrap items-center gap-2">
                    <label className="flex w-24 items-center gap-1.5 text-sm"><input type="checkbox" checked={Boolean(editing.weekly_hours[d])} onChange={() => toggleDay(d)} />{label}</label>
                    {(editing.weekly_hours[d] ?? []).map((r, i) => (
                      <span key={i} className="flex items-center gap-1">
                        <input type="time" value={r[0]} onChange={(e) => setRange(d, i, 0, e.target.value)} className="rounded-md border border-neutral-200 px-2 py-1 text-sm" />
                        <span className="text-neutral-400">–</span>
                        <input type="time" value={r[1]} onChange={(e) => setRange(d, i, 1, e.target.value)} className="rounded-md border border-neutral-200 px-2 py-1 text-sm" />
                        <button type="button" aria-label="Remover intervalo" onClick={() => delRange(d, i)} className="text-neutral-400 hover:text-red-600">×</button>
                      </span>
                    ))}
                    {editing.weekly_hours[d] && <button type="button" onClick={() => addRange(d)} className="text-xs text-neutral-600 underline">+ intervalo</button>}
                  </div>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div><Label htmlFor="bt-bb">Intervalo antes (min)</Label><Input id="bt-bb" type="number" value={editing.buffer_before_minutes} onChange={(e) => set("buffer_before_minutes", num(e.target.value))} /></div>
              <div><Label htmlFor="bt-ba">Intervalo depois (min)</Label><Input id="bt-ba" type="number" value={editing.buffer_after_minutes} onChange={(e) => set("buffer_after_minutes", num(e.target.value))} /></div>
              <div><Label htmlFor="bt-si">Intervalo entre horários (min)</Label><Input id="bt-si" type="number" value={editing.slot_interval_minutes} onChange={(e) => set("slot_interval_minutes", num(e.target.value))} /></div>
              <div><Label htmlFor="bt-mn">Antecedência mínima (h)</Label><Input id="bt-mn" type="number" value={editing.min_notice_hours} onChange={(e) => set("min_notice_hours", num(e.target.value))} /></div>
              <div><Label htmlFor="bt-md">Limite de dias futuros</Label><Input id="bt-md" type="number" value={editing.max_days_ahead} onChange={(e) => set("max_days_ahead", num(e.target.value))} /></div>
              <div><Label htmlFor="bt-dl">Limite diário (opcional)</Label><Input id="bt-dl" type="number" value={editing.daily_limit ?? ""} onChange={(e) => set("daily_limit", e.target.value === "" ? null : Number(e.target.value))} /></div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div><Label htmlFor="bt-mod">Modalidade</Label><Select id="bt-mod" value={editing.modality} onChange={(e) => set("modality", e.target.value as "ONLINE" | "IN_PERSON")}><option value="ONLINE">Online</option><option value="IN_PERSON">Presencial</option></Select></div>
              <div><Label htmlFor="bt-loc">{editing.modality === "ONLINE" ? "Link da reunião (opcional — vazio usa o Google Meet)" : "Local"}</Label><Input id="bt-loc" value={editing.location ?? ""} onChange={(e) => set("location", e.target.value)} /></div>
            </div>
            <div><Label htmlFor="bt-title">Título do evento (use {"{{invitee_name}}"})</Label><Input id="bt-title" value={editing.event_title_template} onChange={(e) => set("event_title_template", e.target.value)} /></div>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={editing.create_meet} onChange={(e) => set("create_meet", e.target.checked)} />Gerar Google Meet (online)</label>
              <label className="flex items-center gap-1.5"><input type="checkbox" checked={editing.active} onChange={(e) => set("active", e.target.checked)} />Ativo</label>
            </div>

            <div>
              <Label>Datas indisponíveis e exceções</Label>
              <div className="space-y-2">
                {editing.exceptions.map((x, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
                    <Select value={x.kind} onChange={(e) => setEditing((s) => s && ({ ...s, exceptions: s.exceptions.map((y, k) => (k === i ? { ...y, kind: e.target.value as Ex["kind"] } : y)) }))}><option value="BLOCK">Bloquear</option><option value="OVERRIDE">Horário próprio</option></Select>
                    <input type="date" value={x.on_date.slice(0, 10)} onChange={(e) => setEditing((s) => s && ({ ...s, exceptions: s.exceptions.map((y, k) => (k === i ? { ...y, on_date: e.target.value } : y)) }))} className="rounded-md border border-neutral-200 px-2 py-1" />
                    <input type="time" value={x.start_time?.slice(0, 5) ?? ""} onChange={(e) => setEditing((s) => s && ({ ...s, exceptions: s.exceptions.map((y, k) => (k === i ? { ...y, start_time: e.target.value || null, end_time: e.target.value ? y.end_time : null } : y)) }))} className="rounded-md border border-neutral-200 px-2 py-1" aria-label="Início (vazio = dia inteiro)" />
                    <input type="time" value={x.end_time?.slice(0, 5) ?? ""} onChange={(e) => setEditing((s) => s && ({ ...s, exceptions: s.exceptions.map((y, k) => (k === i ? { ...y, end_time: e.target.value || null } : y)) }))} className="rounded-md border border-neutral-200 px-2 py-1" aria-label="Fim" />
                    <button type="button" onClick={() => setEditing((s) => s && ({ ...s, exceptions: s.exceptions.filter((_, k) => k !== i) }))} className="text-neutral-400 hover:text-red-600" aria-label="Remover exceção">×</button>
                  </div>
                ))}
                <button type="button" onClick={() => setEditing((s) => s && ({ ...s, exceptions: [...s.exceptions, { kind: "BLOCK", on_date: new Date().toISOString().slice(0, 10), start_time: null, end_time: null }] }))} className="text-xs text-neutral-600 underline">+ data</button>
                <p className="text-xs text-neutral-500">Sem horário = dia inteiro. “Horário próprio” substitui os horários da semana naquela data (feriados: bloqueie a data).</p>
              </div>
            </div>

            <div className="flex gap-2">
              <Button onClick={save} disabled={pending}>{pending ? "Salvando…" : "Salvar"}</Button>
              <Button variant="secondary" onClick={() => setEditing(null)} disabled={pending}>Cancelar</Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
