import { after } from "next/server";

/** envia os avisos pendentes depois da resposta; nunca atrasa nem derruba a requisição (o worker repete se falhar) */
export function schedulePush(): void {
  try {
    after(async () => {
      try {
        await (await import("@/lib/notifications/outbox")).runPushQueue();
      } catch (error) {
        console.error("avisos:", error instanceof Error ? error.message : "erro");
      }
    });
  } catch {
    // chamado fora de uma requisição (testes)
  }
}
