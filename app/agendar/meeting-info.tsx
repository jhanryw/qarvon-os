import { Clock, Globe, MapPin, Video } from "lucide-react";
import { timeZoneLabel } from "@/app/agendar/date-labels";

export function MeetingInfo({ name, hostName, durationMinutes, modality, location, timeZone, description }: {
  name: string; hostName: string; durationMinutes: number; modality: string; location: string | null; timeZone: string; description?: string | null;
}) {
  const Mode = modality === "IN_PERSON" ? MapPin : Video;
  const icon = "mt-0.5 size-4 shrink-0 text-accent-strong";
  return (
    <div>
      <p className="text-sm text-foreground-muted">com {hostName}</p>
      <h1 className="mt-1 text-xl font-semibold leading-tight tracking-tight text-foreground sm:text-2xl">{name}</h1>
      <ul className="mt-4 space-y-2 text-sm text-foreground-secondary">
        <li className="flex gap-2"><Clock className={icon} aria-hidden />{durationMinutes} minutos</li>
        <li className="flex gap-2"><Mode className={icon} aria-hidden />{modality === "IN_PERSON" ? `Presencial${location ? ` — ${location}` : ""}` : "Online"}</li>
        <li className="flex gap-2"><Globe className={icon} aria-hidden /><span suppressHydrationWarning>{timeZoneLabel(timeZone)}</span></li>
      </ul>
      {description && <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-foreground-secondary">{description}</p>}
    </div>
  );
}
