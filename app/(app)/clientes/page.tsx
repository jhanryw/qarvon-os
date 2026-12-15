import { Card } from "@/components/ui/card";
import { listClients } from "@/lib/clients/queries";
import { parseClientListSearchParams } from "@/lib/clients/search-params";
import { AppError } from "@/lib/errors";
import { NewClientButton } from "@/app/(app)/clientes/new-client-button";
import { ClientsFilterBar } from "@/app/(app)/clientes/clients-filter-bar";
import { ClientsTable } from "@/app/(app)/clientes/clients-table";
import { ClientsPagination } from "@/app/(app)/clientes/clients-pagination";
import type { ListClientsResult } from "@/lib/clients/queries";

const PAGE_SIZE = 20;

interface ClientesPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function ClientesPage({
  searchParams,
}: ClientesPageProps) {
  const params = parseClientListSearchParams(await searchParams);

  // Erro real de infraestrutura não pode parecer "nenhum cliente cadastrado"
  // — mesmo padrão de app/(app)/crm/page.tsx.
  let result: ListClientsResult | null = null;
  try {
    result = await listClients({
      page: params.page,
      pageSize: PAGE_SIZE,
      search: params.search,
      status: params.status,
      archived: params.archived,
    });
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
  }

  const hasFilters = Boolean(params.search || params.status || params.archived);
  const total = result?.total ?? 0;

  return (
    <div>
      <div className="mb-6 flex items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Clientes</h1>
          <p className="text-sm text-foreground-secondary">
            {result === null
              ? " "
              : total === 0
                ? "Nenhum cliente cadastrado ainda."
                : `${total} cliente${total === 1 ? "" : "s"} cadastrado${total === 1 ? "" : "s"}.`}
          </p>
        </div>
        <NewClientButton />
      </div>

      {result === null ? (
        <Card>
          <p className="text-sm text-danger">
            Não foi possível carregar os clientes agora. Tente novamente em
            instantes.
          </p>
        </Card>
      ) : total === 0 && !hasFilters ? (
        <Card>
          <p className="text-sm text-foreground-secondary">
            Cadastre seu primeiro cliente para começar a organizar a operação.
          </p>
        </Card>
      ) : (
        <>
          <ClientsFilterBar />
          {total === 0 ? (
            <Card>
              <p className="text-sm text-foreground-secondary">
                Nenhum cliente encontrado com os filtros atuais.
              </p>
            </Card>
          ) : (
            <>
              <ClientsTable clients={result.clients} />
              <ClientsPagination
                page={result.page}
                pageSize={result.pageSize}
                total={result.total}
              />
            </>
          )}
        </>
      )}
    </div>
  );
}
