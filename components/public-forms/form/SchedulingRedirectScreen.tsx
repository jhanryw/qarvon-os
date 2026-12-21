import type { ScheduleRedirectStatus } from "@/lib/public-forms/hooks/useScheduleRedirect";

/**
 * Passagem direta para os horários disponíveis (agendamento nativo). Sem etapa intermediária de "quase lá":
 * as respostas já foram gravadas antes de chegar aqui. Só aparece enquanto o redirecionamento acontece ou,
 * se a agenda não abrir, para tentar de novo — sem perder o que o visitante informou.
 */
export function SchedulingRedirectScreen({ status, onRetry, fallbackHref }: { status: ScheduleRedirectStatus; onRetry: () => void; fallbackHref?: string }) {
  return (
    <div role="status" aria-live="polite" className="animate-fade-in-up mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center gap-4 px-6 py-16 sm:px-10">
      {status === "error" ? (
        <>
          <h2 className="text-xl leading-snug font-bold text-neutral-900 sm:text-2xl">Recebemos suas respostas</h2>
          <p className="text-neutral-600">Não conseguimos abrir a agenda agora. Suas informações estão salvas — tente abrir os horários novamente.</p>
          <button type="button" onClick={onRetry} className="self-start rounded-full bg-[var(--form-primary)] px-8 py-3 text-base font-bold text-[var(--form-on-primary)] transition-colors hover:bg-[var(--form-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--form-primary)] focus-visible:ring-offset-2">
            Ver horários disponíveis
          </button>
          {fallbackHref && <a href={fallbackHref} className="self-start text-sm font-medium text-neutral-700 underline underline-offset-4">Agendar pela página de horários</a>}
        </>
      ) : (
        <>
          <h2 className="text-xl leading-snug font-bold text-neutral-900 sm:text-2xl">Abrindo os horários disponíveis...</h2>
          <p className="text-neutral-600">Já recebemos suas respostas. Escolha agora o melhor horário.</p>
        </>
      )}
    </div>
  );
}
