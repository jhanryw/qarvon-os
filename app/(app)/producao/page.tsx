import Link from "next/link";
import { Card } from "@/components/ui/card";
import { listClients } from "@/lib/clients/queries";
import { AppError } from "@/lib/errors";
import { ProducaoSubnav } from "@/app/(app)/producao/producao-subnav";

// Cada cliente tem seu próprio Kanban (docs/specs/04-production.md §1) —
// esta página só escolhe o cliente, o board em si vive em
// /producao/[clientId].
export default async function ProducaoPage() {
  let clients: Awaited<ReturnType<typeof listClients>>["clients"] | null = null;
  try {
    ({ clients } = await listClients({ status: "ACTIVE", pageSize: 100 }));
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
  }

  return (
    <div className="space-y-6">
      <ProducaoSubnav active="clientes" />
      <div>
        <h1 className="text-xl font-semibold text-foreground">Produção</h1>
        <p className="text-sm text-foreground-secondary">
          Escolha um cliente para ver o Kanban de produção de conteúdo.
        </p>
      </div>

      {clients === null ? (
        <Card>
          <p className="text-sm text-danger">
            Não foi possível carregar os clientes agora. Tente novamente em
            instantes.
          </p>
        </Card>
      ) : clients.length === 0 ? (
        <Card>
          <p className="text-sm text-foreground-muted">
            Nenhum cliente ativo cadastrado ainda.{" "}
            <Link href="/clientes" className="text-accent">
              Cadastrar cliente
            </Link>
            .
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {clients.map((client) => (
            <Link key={client.id} href={`/producao/${client.id}`}>
              <Card className="transition-colors hover:border-accent">
                <p className="text-sm font-medium text-foreground">{client.trade_name}</p>
                {client.segment && (
                  <p className="text-xs text-foreground-muted">{client.segment}</p>
                )}
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
