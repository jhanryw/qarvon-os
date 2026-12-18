"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import type { FormConfig } from "@/lib/public-forms/forms";
import type { AttributionData } from "@/lib/public-forms/tracking/attribution";
import { buildScheduleUrl } from "@/lib/public-forms/scheduling/calcomUrl";

export type ScheduleRedirectStatus = "idle" | "redirecting" | "error";

// Nenhum endereço de agenda fixo no código: o destino vem da configuração do formulário (tipo de agendamento
// nativo ou URL externa autorizada) ou, no legado, de NEXT_PUBLIC_CALCOM_URL. Sem destino, não há botão.
const configuredCalcomUrl = process.env.NEXT_PUBLIC_CALCOM_URL?.trim() || null;

export function hasExternalScheduleTarget(form: Pick<FormConfig, "scheduling">): boolean {
  return Boolean((form.scheduling?.mode === "external" && form.scheduling.url) || configuredCalcomUrl);
}

interface UseScheduleRedirectParams {
  form: FormConfig;
  sessionId: string;
  tracking: AttributionData;
  trackScheduleIntent: () => void;
  sendCalendarRedirect: () => Promise<void>;
}

/**
 * Orquestra o clique em "Escolher meu horário": trava contra clique duplo,
 * dispara ScheduleIntent, tenta o evento calendar_redirect (com espera
 * curta e limitada) e só então redireciona — nessa ordem exata. Se a URL
 * do Cal.com estiver ausente/inválida, nada disso acontece: nem
 * ScheduleIntent, nem calendar_redirect, nem redirecionamento.
 *
 * A trava usa um ref (não o state `status`): o state só atualiza no próximo
 * render, então dois cliques na mesma tarefa síncrona veriam o mesmo `status`
 * "idle" e passariam pela checagem — o ref é lido/escrito imediatamente e
 * fecha essa brecha.
 */
export function useScheduleRedirect({
  form,
  sessionId,
  tracking,
  trackScheduleIntent,
  sendCalendarRedirect,
}: UseScheduleRedirectParams) {
  const [status, setStatus] = useState<ScheduleRedirectStatus>("idle");
  const hasClickedRef = useRef(false);

  const scheduleUrl = useMemo(() => {
    if (!sessionId) return null;
    const baseUrl = form.scheduling?.mode === "external" && form.scheduling.url ? form.scheduling.url : configuredCalcomUrl;
    if (!baseUrl) return null;

    return buildScheduleUrl({
      baseUrl,
      formId: form.id,
      formSlug: form.slug,
      formVersion: form.version,
      sessionId,
      attribution: tracking,
    });
  }, [form.id, form.slug, form.version, form.scheduling, sessionId, tracking]);

  const handleClick = useCallback(async () => {
    if (hasClickedRef.current) return;

    if (form.scheduling?.mode === "native") {
      // Agenda nativa do OS: o servidor emite o link do PRÓPRIO lead desta sessão.
      hasClickedRef.current = true;
      setStatus("redirecting");
      trackScheduleIntent();
      try {
        await sendCalendarRedirect();
        const res = await fetch("/api/forms/schedule", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: form.slug, session_id: sessionId }) });
        const body: { url?: string } | null = res.ok ? await res.json().catch(() => null) : null;
        if (!body?.url) throw new Error("schedule_unavailable");
        window.location.href = body.url;
      } catch {
        hasClickedRef.current = false;
        setStatus("error");
      }
      return;
    }

    if (!scheduleUrl) {
      setStatus("error");
      return;
    }

    hasClickedRef.current = true;
    setStatus("redirecting");
    trackScheduleIntent();

    try {
      await sendCalendarRedirect();
    } finally {
      window.location.href = scheduleUrl.toString();
    }
  }, [scheduleUrl, form.scheduling, form.slug, sessionId, trackScheduleIntent, sendCalendarRedirect]);

  return { status, handleClick };
}
