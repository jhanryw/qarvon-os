"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import {
  discoverAdAccountsAction,
  getLatestSyncLogAction,
  linkAdAccountToClientAction,
  runHistoricalImportAction,
  unlinkAdAccountFromClientAction,
  triggerManualSyncAction,
} from "@/app/(app)/configuracoes/integracoes/meta-marketing/actions";
import type { AdAccount } from "@/lib/meta-marketing/types";

const IMPORT_PROGRESS_POLL_MS = 2000;

interface ImportProgress {
  completed: number;
  total: number;
}

interface ClientOption {
  id: string;
  tradeName: string;
}

export interface AdAccountsPanelProps {
  adAccounts: AdAccount[];
  clients: ClientOption[];
  integrationActive: boolean;
}

function formatLastSync(value: string | null): string {
  return value ? new Date(value).toLocaleString("pt-BR") : "Nunca";
}

// Painel de configuração de contas de anúncio (docs/specs/03-meta-marketing.md
// §10): descobrir contas na Meta, vincular/desvincular a um cliente, e
// disparar uma sincronização manual — tudo via server actions que chamam
// diretamente lib/meta-marketing/{integration,mutations,sync}.ts. Nunca
// expõe o token: esta tela só manipula metadados das contas.
export function AdAccountsPanel({ adAccounts, clients, integrationActive }: AdAccountsPanelProps) {
  const router = useRouter();
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [selectedClientByAccount, setSelectedClientByAccount] = useState<Record<string, string>>({});
  const [isPending, startTransition] = useTransition();
  const [pendingAccountId, setPendingAccountId] = useState<string | null>(null);
  const [importingAccountId, setImportingAccountId] = useState<string | null>(null);
  const [importProgressByAccount, setImportProgressByAccount] = useState<Record<string, ImportProgress>>({});
  const [importMonthsByAccount, setImportMonthsByAccount] = useState<Record<string, number>>({});
  const importPollRef = useRef<Record<string, ReturnType<typeof setInterval>>>({});

  // Nunca deixa um polling de progresso rodando depois que o componente
  // desmonta (ex.: navegação para outra tela no meio de uma importação
  // histórica longa) — cada handleHistoricalImport registra seu próprio
  // intervalo aqui para que este cleanup os encontre.
  useEffect(() => {
    const activePolls = importPollRef.current;
    return () => {
      Object.values(activePolls).forEach(clearInterval);
    };
  }, []);

  const clientNameById = new Map(clients.map((client) => [client.id, client.tradeName]));

  function runAction(accountId: string | null, task: () => Promise<{ success: boolean; message?: string }>) {
    setPendingAccountId(accountId);
    setMessage(null);
    startTransition(async () => {
      const result = await task();
      setMessage(
        result.success
          ? { kind: "success", text: result.message ?? "Operação concluída." }
          : { kind: "error", text: result.message ?? "Falha na operação." },
      );
      setPendingAccountId(null);
      router.refresh();
    });
  }

  function handleDiscover() {
    runAction(null, async () => {
      const result = await discoverAdAccountsAction();
      if (!result.success) return result;
      return { success: true, message: `${result.data?.discoveredCount ?? 0} conta(s) encontradas na Meta.` };
    });
  }

  function handleLink(accountId: string) {
    const clientId = selectedClientByAccount[accountId];
    if (!clientId) {
      setMessage({ kind: "error", text: "Selecione um cliente antes de vincular." });
      return;
    }
    runAction(accountId, async () => {
      const result = await linkAdAccountToClientAction({ adAccountId: accountId, clientId });
      return result.success ? { success: true, message: "Conta vinculada ao cliente." } : result;
    });
  }

  function handleUnlink(accountId: string) {
    runAction(accountId, async () => {
      const result = await unlinkAdAccountFromClientAction(accountId);
      return result.success ? { success: true, message: "Conta desvinculada." } : result;
    });
  }

  function handleSync(accountId: string) {
    runAction(accountId, async () => {
      const result = await triggerManualSyncAction(accountId);
      return result.success ? { success: true, message: "Sincronização concluída." } : result;
    });
  }

  // Importação histórica roda inteira dentro de uma única Server Action
  // (sem fila/job assíncrono — CLAUDE.md §13/§17), então o progresso
  // (chunks_completed/chunks_total) é acompanhado por polling da linha
  // mais recente de sync_log desta conta ENQUANTO a action está em voo —
  // nunca precisa conhecer o id da sincronização de antemão.
  function handleHistoricalImport(accountId: string) {
    setMessage(null);
    setPendingAccountId(accountId);
    setImportingAccountId(accountId);
    setImportProgressByAccount((current) => {
      return Object.fromEntries(Object.entries(current).filter(([key]) => key !== accountId));
    });

    importPollRef.current[accountId] = setInterval(() => {
      void getLatestSyncLogAction(accountId).then((result) => {
        if (!result.success || !result.data) return;
        const { status, chunks_completed, chunks_total } = result.data;
        if (status === "RUNNING" && chunks_total != null && chunks_completed != null) {
          setImportProgressByAccount((current) => ({
            ...current,
            [accountId]: { completed: chunks_completed, total: chunks_total },
          }));
        }
      });
    }, IMPORT_PROGRESS_POLL_MS);

    const months = importMonthsByAccount[accountId] ?? 12;
    startTransition(async () => {
      const result = await runHistoricalImportAction(accountId, { months });
      clearInterval(importPollRef.current[accountId]);
      delete importPollRef.current[accountId];
      setImportProgressByAccount((current) => {
        return Object.fromEntries(Object.entries(current).filter(([key]) => key !== accountId));
      });
      setMessage(
        result.success
          ? { kind: "success", text: result.message ?? "Importação histórica concluída." }
          : { kind: "error", text: result.message ?? "Falha na importação histórica." },
      );
      setPendingAccountId(null);
      setImportingAccountId(null);
      router.refresh();
    });
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-base font-semibold text-foreground">Contas de anúncio</h2>
        <Button
          type="button"
          variant="secondary"
          onClick={handleDiscover}
          disabled={isPending || !integrationActive}
          title={integrationActive ? undefined : "Configure e ative a integração primeiro"}
        >
          {isPending && pendingAccountId === null ? "Buscando..." : "Buscar contas na Meta"}
        </Button>
      </div>

      {message && (
        <p
          role={message.kind === "error" ? "alert" : "status"}
          className={`mb-4 rounded-md px-3 py-2 text-sm ${
            message.kind === "error" ? "bg-danger-subtle text-danger" : "bg-success-subtle text-success"
          }`}
        >
          {message.text}
        </p>
      )}

      {adAccounts.length === 0 ? (
        <p className="text-sm text-foreground-secondary">
          Nenhuma conta de anúncio importada ainda. Use &quot;Buscar contas na Meta&quot; após configurar o token.
        </p>
      ) : (
        <div className="overflow-hidden rounded-md border border-border">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-background-subtle text-left text-xs font-medium uppercase tracking-wide text-foreground-muted">
                <th className="px-3 py-2">Conta</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Cliente</th>
                <th className="px-3 py-2">Última sync</th>
                <th className="px-3 py-2">Ações</th>
              </tr>
            </thead>
            <tbody>
              {adAccounts.map((account) => {
                const rowPending = isPending && pendingAccountId === account.id;
                return (
                  <tr key={account.id} className="border-b border-border-subtle last:border-0">
                    <td className="px-3 py-2">
                      {account.client_id ? (
                        <Link
                          href={`/trafego-pago/${account.client_id}`}
                          className="font-medium text-foreground hover:text-accent"
                        >
                          {account.name}
                        </Link>
                      ) : (
                        <span className="font-medium text-foreground">{account.name}</span>
                      )}
                      <p className="text-xs text-foreground-muted">{account.meta_account_id}</p>
                    </td>
                    <td className="px-3 py-2 text-foreground-secondary">{account.status}</td>
                    <td className="px-3 py-2 text-foreground-secondary">
                      {account.client_id ? (
                        clientNameById.get(account.client_id) ?? "Cliente removido"
                      ) : (
                        <div className="flex items-center gap-2">
                          <Select
                            className="w-40"
                            value={selectedClientByAccount[account.id] ?? ""}
                            onChange={(event) =>
                              setSelectedClientByAccount((current) => ({
                                ...current,
                                [account.id]: event.target.value,
                              }))
                            }
                          >
                            <option value="">Selecione...</option>
                            {clients.map((client) => (
                              <option key={client.id} value={client.id}>
                                {client.tradeName}
                              </option>
                            ))}
                          </Select>
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => handleLink(account.id)}
                            disabled={isPending}
                          >
                            {rowPending ? "..." : "Vincular"}
                          </Button>
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-foreground-secondary">{formatLastSync(account.last_synced_at)}</td>
                    <td className="px-3 py-2">
                      {account.client_id && (
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => handleSync(account.id)}
                            disabled={isPending || !integrationActive}
                          >
                            {rowPending ? "Sincronizando..." : "Sincronizar agora"}
                          </Button>
                          <Select
                            value={String(importMonthsByAccount[account.id] ?? 12)}
                            onChange={(e) =>
                              setImportMonthsByAccount((current) => ({
                                ...current,
                                [account.id]: Number(e.target.value),
                              }))
                            }
                            disabled={isPending || !integrationActive}
                            className="w-36"
                            title="Período da importação histórica"
                          >
                            <option value="1">30 dias</option>
                            <option value="3">90 dias</option>
                            <option value="6">180 dias</option>
                            <option value="12">365 dias</option>
                          </Select>
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => handleHistoricalImport(account.id)}
                            disabled={isPending || !integrationActive}
                            title="Importa o histórico de métricas desta conta no período selecionado (aproximado por mês, limitado à retenção da Meta)"
                          >
                            {importingAccountId === account.id
                              ? importProgressByAccount[account.id]
                                ? `Importando ${importProgressByAccount[account.id].completed} de ${importProgressByAccount[account.id].total}...`
                                : "Importando..."
                              : "Importar histórico"}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => handleUnlink(account.id)}
                            disabled={isPending}
                          >
                            Desvincular
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
