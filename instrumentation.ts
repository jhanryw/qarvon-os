// Executado uma vez quando o servidor Next inicia (não roda no build).
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // só em produção: `next dev` nunca processa filas sozinho
  if (process.env.NODE_ENV !== "production" || process.env.BACKGROUND_WORKER === "off" || !process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  const { startBackgroundWorker } = await import("@/lib/background-worker");
  startBackgroundWorker();
}
