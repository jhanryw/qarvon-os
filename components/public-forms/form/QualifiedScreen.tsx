import type { FormConfig } from "@/lib/public-forms/forms";
import type { ScheduleRedirectStatus } from "@/lib/public-forms/hooks/useScheduleRedirect";

// Texto padrão antigo do esqueleto: promete escolher horário mesmo sem agenda configurada.
const LEGACY_DEFAULT_BODY = "Escolha o melhor horário para conversarmos.";
const NO_SCHEDULE_BODY = "Recebemos suas respostas. Entraremos em contato em breve.";

interface QualifiedScreenProps {
  screen: FormConfig["qualifiedScreen"];
  status: ScheduleRedirectStatus;
  onScheduleClick: () => void;
  /** scheduling.mode = none/native: sem botão de agenda externa. */
  hideSchedule?: boolean;
}

/**
 * Tela final para leads qualificados. Só é renderizada depois que o n8n
 * confirma o recebimento do evento "form_qualified" (estado "finished").
 */
export function QualifiedScreen({ screen, status, onScheduleClick, hideSchedule }: QualifiedScreenProps) {
  const isRedirecting = status === "redirecting";

  return (
    <div className="animate-fade-in-up mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center gap-4 px-6 py-16 sm:px-10">
      <h2 className="text-xl leading-snug font-bold text-neutral-900 sm:text-2xl">
        {screen.title}
      </h2>
      <p className="text-neutral-600">{hideSchedule && screen.body === LEGACY_DEFAULT_BODY ? NO_SCHEDULE_BODY : screen.body}</p>
      {!hideSchedule && (<button
        type="button"
        onClick={onScheduleClick}
        disabled={isRedirecting}
        aria-busy={isRedirecting}
        className="w-full rounded-full bg-[var(--form-primary)] px-8 py-4 text-base font-bold tracking-wide text-[var(--form-on-primary)] transition-colors hover:bg-[var(--form-primary-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--form-primary)] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-70 sm:w-auto sm:self-start"
      >
        {isRedirecting ? "Redirecionando..." : screen.buttonText}
      </button>)}
      {status === "error" && (
        <p role="alert" className="text-sm text-red-600">
          Não foi possível abrir a agenda agora. Tente novamente em alguns instantes.
        </p>
      )}
    </div>
  );
}
