// Cliente HTTP da Graph API para o Connect. Token só no header; nada é logado. Sem retry aqui: quem chama decide,
// porque repetir um POST de envio pode duplicar mensagem.
import { connectEnv } from "@/lib/connect/env";

export class GraphError extends Error {
  constructor(message: string, readonly info: { httpStatus: number | null; code: number | null; subcode: number | null; fbtraceId: string | null }) {
    super(message);
    this.name = "GraphError";
  }
  /** A Meta recusou de forma explícita e temporária: seguro repetir. */
  get retryable() { return [4, 80007, 130429, 131056, 131057].includes(this.info.code ?? -1); }
  /** Não dá para saber se a operação aconteceu. */
  get ambiguous() {
    const { httpStatus, code } = this.info;
    return httpStatus === null || code === 1 || code === 2 || code === 131000 || (code === null && (httpStatus >= 500 || httpStatus < 300));
  }
  get authFailed() { return this.info.code === 190 || this.info.httpStatus === 401; }
}

export function redact(text: string, secrets: string[] = []): string {
  let out = text;
  for (const s of secrets) if (s) out = out.split(s).join("***");
  return out.replace(/EAA[A-Za-z0-9]{20,}/g, "***").slice(0, 600);
}

export type Graph = <T>(path: string, options?: { method?: "GET" | "POST" | "DELETE"; body?: unknown; query?: Record<string, string>; token?: string; raw?: BodyInit; headers?: Record<string, string> }) => Promise<T>;

export function createGraph(token: string, fetchImpl: typeof fetch = fetch, env = connectEnv()): Graph {
  return async <T,>(path: string, options: Parameters<Graph>[1] = {}) => {
    const url = new URL(`${env.graphBase}/${env.graphVersion}/${path}`);
    for (const [k, v] of Object.entries(options.query ?? {})) url.searchParams.set(k, v);
    const bearer = options.token ?? token;
    const secrets = [bearer, env.appSecret, url.searchParams.get("code") ?? "", url.searchParams.get("input_token") ?? ""];
    let response: Response;
    let payload: { error?: { message?: string; code?: number; error_subcode?: number; error_user_msg?: string; error_data?: { details?: string }; fbtrace_id?: string } } | null;
    try {
      response = await fetchImpl(url, {
        method: options.method ?? "GET",
        headers: { ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}), ...(options.body ? { "Content-Type": "application/json" } : {}), ...options.headers },
        body: options.raw ?? (options.body ? JSON.stringify(options.body) : undefined),
        signal: AbortSignal.timeout(20_000),
        cache: "no-store",
      });
      payload = await response.json().catch(() => null);
    } catch {
      throw new GraphError("Sem resposta da Meta (rede ou tempo esgotado).", { httpStatus: null, code: null, subcode: null, fbtraceId: null });
    }
    if (!response.ok || payload === null || payload.error) {
      const e = payload?.error;
      const message = [...new Set([e?.message, e?.error_user_msg, e?.error_data?.details].filter(Boolean))].join(" — ") || `A Meta respondeu HTTP ${response.status} sem detalhes.`;
      throw new GraphError(redact(message, secrets), { httpStatus: response.status, code: e?.code ?? null, subcode: e?.error_subcode ?? null, fbtraceId: e?.fbtrace_id ?? null });
    }
    return payload as T;
  };
}
