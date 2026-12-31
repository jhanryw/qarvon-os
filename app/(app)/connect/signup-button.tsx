"use client";
// Embedded Signup: SDK do Facebook + evento WA_EMBEDDED_SIGNUP. O código trocado no servidor expira em 5 min.
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { abortSignupAction, completeSignupAction, openSignupAction } from "./actions";

type SignupEvent = { type?: string; event?: string; data?: Record<string, unknown> };
interface FbSdk {
  init(o: Record<string, unknown>): void;
  login(cb: (r: { authResponse?: { code?: string } | null }) => void, o: Record<string, unknown>): void;
}
declare global { interface Window { FB?: FbSdk; fbAsyncInit?: () => void } }

function loadSdk(appId: string, version: string) {
  return new Promise<FbSdk>((resolve, reject) => {
    const init = () => { window.FB!.init({ appId, autoLogAppEvents: true, xfbml: true, version }); resolve(window.FB!); };
    if (window.FB) return init();
    window.fbAsyncInit = init;
    const s = document.createElement("script");
    s.src = "https://connect.facebook.net/en_US/sdk.js";
    s.async = true; s.defer = true; s.crossOrigin = "anonymous";
    s.onerror = () => { s.remove(); reject(new Error("sdk")); };
    document.body.appendChild(s);
  });
}

export function SignupButton({ companyId, appId, configId, version, label }: { companyId: string; appId: string; configId: string; version: string; label: string }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  const sdk = useRef<FbSdk | null>(null);

  async function start() {
    setBusy(true); setMessage(null);
    const fail = (text: string) => { setBusy(false); setMessage({ ok: false, text }); };
    try { sdk.current ??= await loadSdk(appId, version); } catch { return fail("Não foi possível carregar o SDK da Meta. Desative bloqueadores e tente novamente."); }
    const session = await openSignupAction(companyId);
    if (!session.ok) return fail(session.message);

    let event: SignupEvent | null = null;
    let code: string | null = null;
    let finished = false;
    const cleanup = () => window.removeEventListener("message", onMessage);
    const finish = async () => {
      if (finished || !code || !event?.event?.startsWith("FINISH")) return;
      finished = true; cleanup();
      const r = await completeSignupAction(companyId, { state: session.state, code, event: event.event, data: event.data ?? {} });
      setBusy(false); setMessage({ ok: r.ok, text: r.message });
      router.refresh();
    };
    function onMessage(e: MessageEvent) {
      let host: string;
      try { host = new URL(e.origin).hostname; } catch { return; }
      if (host !== "facebook.com" && !host.endsWith(".facebook.com")) return;
      let data: SignupEvent;
      try { data = JSON.parse(e.data as string); } catch { return; }
      if (data?.type !== "WA_EMBEDDED_SIGNUP") return;
      if (data.event === "CANCEL" || data.event === "ERROR") {
        finished = true; cleanup();
        const step = String(data.data?.current_step ?? "");
        const error = String(data.data?.error_message ?? "");
        void abortSignupAction(companyId, session.ok ? session.state : "", { status: data.event === "ERROR" ? "FAILED" : "CANCELLED", step, error });
        return fail(error || (step ? `Cadastro cancelado na etapa ${step}.` : "Cadastro cancelado."));
      }
      event = data; void finish();
    }
    window.addEventListener("message", onMessage);
    sdk.current.login((response) => {
      code = response.authResponse?.code ?? null;
      if (!code) {
        if (!finished) { finished = true; cleanup(); void abortSignupAction(companyId, session.state, { status: "CANCELLED" }); fail("Janela fechada antes de concluir."); }
        return;
      }
      void finish();
    }, { config_id: configId, response_type: "code", override_default_response_type: true, extras: { setup: {} } });
  }

  return (
    <div className="space-y-2">
      <Button type="button" onClick={start} disabled={busy || !appId || !configId}>{busy ? "Aguardando a Meta…" : label}</Button>
      {message && <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-success" : "text-danger"}`}>{message.text}</p>}
    </div>
  );
}
