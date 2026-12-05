"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { upsertCommercialAvailabilityRulesAction } from "@/lib/scheduling/actions";
import type { ProfileOption } from "@/lib/profiles/queries";
import type { CommercialAvailabilityRules, WeeklyHours } from "@/lib/scheduling/types";

const WEEKDAYS = [
  { value: "1", label: "Segunda" },
  { value: "2", label: "Terça" },
  { value: "3", label: "Quarta" },
  { value: "4", label: "Quinta" },
  { value: "5", label: "Sexta" },
  { value: "6", label: "Sábado" },
  { value: "0", label: "Domingo" },
];

function defaultHours(): WeeklyHours {
  const hours: WeeklyHours = {};
  for (const day of ["1", "2", "3", "4", "5"]) {
    hours[day] = [["09:00", "18:00"]];
  }
  return hours;
}

export function AvailabilityRulesForm({
  profiles,
  rules,
}: {
  profiles: ProfileOption[];
  rules: CommercialAvailabilityRules | null;
}) {
  const [weeklyHours, setWeeklyHours] = useState<WeeklyHours>(rules?.weekly_hours ?? defaultHours());
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function toggleDay(day: string) {
    setWeeklyHours((current) => {
      const next = { ...current };
      if (next[day]) delete next[day];
      else next[day] = [["09:00", "18:00"]];
      return next;
    });
  }

  function updateDayRange(day: string, index: 0 | 1, value: string) {
    setWeeklyHours((current) => {
      const ranges = (current[day] ?? [["09:00", "18:00"]]).map((range, i) => {
        if (i !== 0) return range;
        const copy = [...range] as [string, string];
        copy[index] = value;
        return copy;
      });
      return { ...current, [day]: ranges };
    });
  }

  function handleSubmit(formData: FormData) {
    setMessage(null);
    startTransition(async () => {
      const result = await upsertCommercialAvailabilityRulesAction({
        responsibleProfileId: formData.get("responsibleProfileId"),
        timezone: formData.get("timezone") || "America/Sao_Paulo",
        weeklyHours,
        meetingDurationMinutes: formData.get("meetingDurationMinutes"),
        bufferMinutes: formData.get("bufferMinutes"),
        minNoticeHours: formData.get("minNoticeHours"),
        maxDaysAhead: formData.get("maxDaysAhead"),
        eventTitleTemplate: formData.get("eventTitleTemplate"),
      });
      setMessage(result.status === "success" ? "Disponibilidade salva." : result.message ?? "Erro ao salvar.");
    });
  }

  return (
    <form action={handleSubmit} className="space-y-4">
      <div>
        <Label htmlFor="responsibleProfileId">Responsável comercial</Label>
        <Select id="responsibleProfileId" name="responsibleProfileId" defaultValue={rules?.responsible_profile_id ?? ""} required>
          <option value="">Selecione</option>
          {profiles.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </div>

      <div>
        <Label>Horários de atendimento</Label>
        <div className="space-y-2">
          {WEEKDAYS.map((day) => {
            const active = Boolean(weeklyHours[day.value]);
            const range = weeklyHours[day.value]?.[0] ?? ["09:00", "18:00"];
            return (
              <div key={day.value} className="flex items-center gap-2">
                <label className="flex w-24 items-center gap-1.5 text-sm text-neutral-700">
                  <input type="checkbox" checked={active} onChange={() => toggleDay(day.value)} />
                  {day.label}
                </label>
                {active && (
                  <>
                    <input
                      type="time"
                      value={range[0]}
                      onChange={(e) => updateDayRange(day.value, 0, e.target.value)}
                      className="rounded-md border border-neutral-200 px-2 py-1 text-sm"
                    />
                    <span className="text-neutral-400">às</span>
                    <input
                      type="time"
                      value={range[1]}
                      onChange={(e) => updateDayRange(day.value, 1, e.target.value)}
                      className="rounded-md border border-neutral-200 px-2 py-1 text-sm"
                    />
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="meetingDurationMinutes">Duração da reunião (min)</Label>
          <Input id="meetingDurationMinutes" name="meetingDurationMinutes" type="number" min={5} defaultValue={rules?.meeting_duration_minutes ?? 30} required />
        </div>
        <div>
          <Label htmlFor="bufferMinutes">Intervalo entre reuniões (min)</Label>
          <Input id="bufferMinutes" name="bufferMinutes" type="number" min={0} defaultValue={rules?.buffer_minutes ?? 0} required />
        </div>
        <div>
          <Label htmlFor="minNoticeHours">Antecedência mínima (horas)</Label>
          <Input id="minNoticeHours" name="minNoticeHours" type="number" min={0} defaultValue={rules?.min_notice_hours ?? 12} required />
        </div>
        <div>
          <Label htmlFor="maxDaysAhead">Limite de dias futuros</Label>
          <Input id="maxDaysAhead" name="maxDaysAhead" type="number" min={1} defaultValue={rules?.max_days_ahead ?? 30} required />
        </div>
      </div>

      <div>
        <Label htmlFor="timezone">Timezone</Label>
        <Input id="timezone" name="timezone" defaultValue={rules?.timezone ?? "America/Sao_Paulo"} required />
      </div>

      <div>
        <Label htmlFor="eventTitleTemplate">Nome do evento (use {"{{lead_name}}"})</Label>
        <Input id="eventTitleTemplate" name="eventTitleTemplate" defaultValue={rules?.event_title_template ?? "Reunião com {{lead_name}}"} required />
      </div>

      {message && <p className="text-sm text-neutral-600">{message}</p>}

      <Button type="submit" disabled={pending}>
        {pending ? "Salvando..." : "Salvar disponibilidade"}
      </Button>
    </form>
  );
}
