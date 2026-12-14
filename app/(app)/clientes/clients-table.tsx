import Link from "next/link";
import type { Client } from "@/lib/clients/queries";

interface ClientsTableProps {
  clients: Client[];
}

const STATUS_LABEL: Record<Client["status"], string> = {
  ACTIVE: "Ativo",
  PAUSED: "Pausado",
  CHURNED: "Encerrado",
};

const STATUS_CLASS: Record<Client["status"], string> = {
  ACTIVE: "bg-success-subtle text-success",
  PAUSED: "bg-warning-subtle text-warning",
  CHURNED: "bg-danger-subtle text-danger",
};

// Tabela compacta (docs/DESIGN_SYSTEM.md §4): py-2, sem linhas zebradas,
// densidade de informação sobre estética.
export function ClientsTable({ clients }: ClientsTableProps) {
  return (
    <div className="overflow-hidden rounded-md border border-border">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-background-subtle text-left text-xs font-medium uppercase tracking-wide text-foreground-muted">
            <th className="px-3 py-2">Nome fantasia</th>
            <th className="px-3 py-2">Segmento</th>
            <th className="px-3 py-2">Contato</th>
            <th className="px-3 py-2">Status</th>
          </tr>
        </thead>
        <tbody>
          {clients.map((client) => (
            <tr
              key={client.id}
              className="border-b border-border-subtle last:border-0 hover:bg-surface-hover"
            >
              <td className="px-3 py-2">
                <Link
                  href={`/clientes/${client.id}`}
                  className="font-medium text-foreground hover:text-accent"
                >
                  {client.trade_name}
                  {client.is_internal && <span className="ml-2 text-xs text-foreground-muted">interna</span>}
                </Link>
              </td>
              <td className="px-3 py-2 text-foreground-secondary">
                {client.segment ?? "—"}
              </td>
              <td className="px-3 py-2 text-foreground-secondary">
                {client.whatsapp ?? client.email ?? "—"}
              </td>
              <td className="px-3 py-2">
                <span
                  className={`inline-flex rounded-sm px-1.5 py-0.5 text-xs font-medium ${STATUS_CLASS[client.status]}`}
                >
                  {STATUS_LABEL[client.status]}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
