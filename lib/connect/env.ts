// Configuração do servidor. Nenhuma variável é NEXT_PUBLIC_; valores nunca são logados.
export const CONNECT_ENV = [
  "CONNECT_META_APP_ID", "CONNECT_META_APP_SECRET", "CONNECT_ES_CONFIG_ID", "CONNECT_WEBHOOK_VERIFY_TOKEN",
  "CONNECT_ENCRYPTION_KEY", "CONNECT_SENDING_ENABLED", "CONNECT_JOBS_SECRET", "CONNECT_GRAPH_VERSION",
] as const;

type Env = Record<string, string | undefined>;
export function connectEnv(env: Env = process.env) {
  const read = (n: (typeof CONNECT_ENV)[number]) => env[n]?.trim() || "";
  const version = read("CONNECT_GRAPH_VERSION");
  const base = env.META_GRAPH_API_BASE?.trim() ?? "";
  return {
    appId: read("CONNECT_META_APP_ID"),
    appSecret: read("CONNECT_META_APP_SECRET"),
    configId: read("CONNECT_ES_CONFIG_ID"),
    verifyToken: read("CONNECT_WEBHOOK_VERIFY_TOKEN"),
    encryptionKey: read("CONNECT_ENCRYPTION_KEY"),
    jobsSecret: read("CONNECT_JOBS_SECRET"),
    sendingEnabled: read("CONNECT_SENDING_ENABLED") === "true",
    graphVersion: /^v\d+\.\d+$/.test(version) ? version : "v27.0",
    // Desvio só para servidor falso local (testes); qualquer outro host é ignorado.
    graphBase: /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base) ? base : "https://graph.facebook.com",
    missing: (["CONNECT_META_APP_ID", "CONNECT_META_APP_SECRET", "CONNECT_ES_CONFIG_ID", "CONNECT_WEBHOOK_VERIFY_TOKEN", "CONNECT_ENCRYPTION_KEY", "CONNECT_JOBS_SECRET"] as const).filter((n) => !read(n)),
  };
}
