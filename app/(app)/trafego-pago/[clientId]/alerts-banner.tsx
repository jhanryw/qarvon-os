import type { Alert, AlertSeverity } from "@/lib/meta-marketing/alerts";

interface AlertsBannerProps {
  alerts: Alert[];
}

const SEVERITY_CLASS: Record<AlertSeverity, string> = {
  CRITICAL: "bg-danger-subtle text-danger",
  WARNING: "bg-warning-subtle text-warning",
  INFO: "bg-accent-subtle text-accent",
};

// Exibição dos alertas avaliados em page.tsx (docs/specs/03-meta-marketing.md
// §8) — sem persistência/dedup entre execuções (pendência registrada em
// docs/PROGRESS.md); dedupeAlerts só colapsa duplicatas desta mesma
// renderização.
export function AlertsBanner({ alerts }: AlertsBannerProps) {
  if (alerts.length === 0) return null;

  return (
    <div className="space-y-2">
      {alerts.map((alert) => (
        <div
          key={`${alert.type}:${alert.contextKey}`}
          role="alert"
          className={`rounded-md px-3 py-2 text-sm ${SEVERITY_CLASS[alert.severity]}`}
        >
          {alert.message}
        </div>
      ))}
    </div>
  );
}
