import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { IntegrationStatus } from "@/lib/integrations-status/queries";

const LEVEL_LABEL: Record<IntegrationStatus["level"], string> = {
  not_configured: "Não configurada",
  configured_inactive: "Configurada, inativa",
  active_untested: "Ativa, sem execução registrada",
  ok: "Funcionando",
  error: "Última execução falhou",
};

const LEVEL_CLASS: Record<IntegrationStatus["level"], string> = {
  not_configured: "bg-surface-hover text-foreground-muted",
  configured_inactive: "bg-warning-subtle text-warning",
  active_untested: "bg-surface-hover text-foreground-secondary",
  ok: "bg-success-subtle text-success",
  error: "bg-danger-subtle text-danger",
};

function formatDate(value: string | null): string {
  return value ? new Date(value).toLocaleString("pt-BR") : "Nunca";
}

export function IntegrationStatusCard({ status }: { status: IntegrationStatus }) {
  return (
    <Card>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-foreground">{status.name}</h3>
          <p className="text-xs text-foreground-muted">{status.detail}</p>
        </div>
        <span className={`whitespace-nowrap rounded-full px-2 py-1 text-xs font-medium ${LEVEL_CLASS[status.level]}`}>
          {LEVEL_LABEL[status.level]}
        </span>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-2 text-xs text-foreground-secondary">
        <div>
          <dt className="text-foreground-muted">Última execução com sucesso</dt>
          <dd>{formatDate(status.lastSuccessAt)}</dd>
        </div>
        <div>
          <dt className="text-foreground-muted">Última falha</dt>
          <dd>{formatDate(status.lastFailureAt)}</dd>
        </div>
      </dl>
      {status.lastFailureMessage && (
        <p className="mt-2 rounded-md bg-danger-subtle px-2 py-1 text-xs text-danger">{status.lastFailureMessage}</p>
      )}

      <div className="mt-3">
        <Link href={status.configHref}>
          <Button type="button" variant="secondary">
            {status.configured ? "Ver configuração" : "Configurar"}
          </Button>
        </Link>
      </div>
    </Card>
  );
}
