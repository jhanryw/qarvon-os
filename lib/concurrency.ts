// Auditoria de performance (fase 4, frente F): o job de sincronização Meta
// Marketing (app/api/jobs/meta-marketing-sync/route.ts) processava TODAS
// as contas de anúncio pendentes de uma vez com Promise.all — sem limite
// de concorrência. Na VPS real (2 vCPUs, compartilhada com ~48
// containers), uma janela horária com várias contas pendentes ao mesmo
// tempo (ex.: logo após importação histórica de várias contas) disparava
// N sincronizações inteiramente em paralelo, cada uma chamando a Marketing
// API e fazendo upserts em lote no Postgres.
//
// Sem Redis, filas ou workers novos (CLAUDE.md, AGENTS.md — não
// introduzir infraestrutura sem necessidade demonstrada): um limitador de
// concorrência simples, em processo, é suficiente para limitar o paralelismo
// real a um número compatível com os núcleos disponíveis, preservando o
// isolamento de falha por conta (cada item continua em seu próprio
// try/catch de quem chama).
export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) return [];
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) return;
      results[index] = await fn(items[index], index);
    }
  }

  const workerCount = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}
