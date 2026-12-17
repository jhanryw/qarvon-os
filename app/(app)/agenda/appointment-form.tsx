"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Sheet } from "@/components/ui/sheet";
import { createAppointmentAction } from "@/lib/scheduling/actions";
import type { ProfileOption } from "@/lib/profiles/queries";
import type { Client } from "@/lib/clients/queries";

interface NewAppointmentButtonProps {
  profiles: ProfileOption[];
  clients: Client[];
}

// Compromisso interno simples: título, horário, local, responsável
// (dono do Google Calendar onde o evento é criado) e cliente opcional.
// Convite de múltiplos participantes existe no banco
// (appointment_attendees) mas não tem campo próprio aqui ainda — este
// formulário cobre o caso comum (CLAUDE.md §17); adicionar quando o uso
// real mostrar necessidade.
export function NewAppointmentButton({ profiles, clients }: NewAppointmentButtonProps) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  function handleSubmit(formData: FormData) {
    setError(null);
    const date = formData.get("date") as string;
    const startTime = formData.get("startTime") as string;
    const endTime = formData.get("endTime") as string;
    const startsAt = new Date(`${date}T${startTime}:00-03:00`).toISOString();
    const endsAt = new Date(`${date}T${endTime}:00-03:00`).toISOString();

    startTransition(async () => {
      const result = await createAppointmentAction({
        title: formData.get("title"),
        description: formData.get("description") || null,
        startsAt,
        endsAt,
        location: formData.get("location") || null,
        ownerProfileId: formData.get("ownerProfileId") || null,
        clientId: formData.get("clientId") || null,
      });
      if (result.status === "error") {
        setError(result.message ?? "Erro ao criar o compromisso.");
        return;
      }
      if (result.notice) window.alert(result.notice);
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <Button type="button" onClick={() => setOpen(true)}>
        Novo compromisso
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Novo compromisso">
        <form
          action={handleSubmit}
          className="space-y-4"
        >
          <div>
            <Label htmlFor="title">Título</Label>
            <Input id="title" name="title" required autoFocus />
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <Label htmlFor="date">Data</Label>
              <Input id="date" name="date" type="date" required />
            </div>
            <div>
              <Label htmlFor="startTime">Início</Label>
              <Input id="startTime" name="startTime" type="time" required />
            </div>
            <div>
              <Label htmlFor="endTime">Fim</Label>
              <Input id="endTime" name="endTime" type="time" required />
            </div>
          </div>
          <div>
            <Label htmlFor="ownerProfileId">Responsável (calendário)</Label>
            <Select id="ownerProfileId" name="ownerProfileId" defaultValue="">
              <option value="">Nenhum</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="clientId">Cliente</Label>
            <Select id="clientId" name="clientId" defaultValue="">
              <option value="">Nenhum</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.trade_name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="location">Local / link</Label>
            <Input id="location" name="location" />
          </div>
          <div>
            <Label htmlFor="description">Descrição</Label>
            <Textarea id="description" name="description" rows={3} />
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <Button type="submit" disabled={pending} className="w-full">
            {pending ? "Salvando..." : "Criar compromisso"}
          </Button>
        </form>
      </Sheet>
    </>
  );
}
