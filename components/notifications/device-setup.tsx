"use client";

import { useEffect, useState, useTransition } from "react";
import { revokePushAction, sendTestPushAction, subscribePushAction } from "@/lib/notifications/actions";

interface InstallPrompt extends Event { prompt: () => Promise<void> }
type Status = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";
export interface Device { id: string; endpoint: string; device_label: string; created_at: string; last_success_at: string | null }

const button = "rounded-md border border-border px-3 py-2 text-sm disabled:opacity-50";

function keyBytes(base64: string) {
  const raw = atob((base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
const label = () => {
  const ua = navigator.userAgent;
  return /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "Computador (Mac)" : /Windows/.test(ua) ? "Computador (Windows)" : "Aparelho";
};

export function DeviceSetup({ publicKey, devices }: { publicKey: string | null; devices: Device[] }) {
  const [status, setStatus] = useState<Status>("loading");
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [install, setInstall] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); setInstall(e as InstallPrompt); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    (async () => {
      const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
      setInstalled(standalone);
      const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      // no iPhone o push só existe no app adicionado à Tela de Início
      if (/iPhone|iPad/.test(navigator.userAgent) && !standalone) return setStatus("ios-install");
      if (!supported) return setStatus("unsupported");
      if (Notification.permission === "denied") return setStatus("denied");
      const registration = await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
      const sub = await registration.pushManager.getSubscription();
      setEndpoint(sub?.endpoint ?? null);
      setStatus(sub && devices.some((d) => d.endpoint === sub.endpoint) ? "on" : "off");
    })().catch(() => setStatus("unsupported"));
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, [devices]);

  const enable = () => start(async () => {
    try {
      if ((await Notification.requestPermission()) !== "granted") return setStatus(Notification.permission === "denied" ? "denied" : "off");
      await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
      const registration = await navigator.serviceWorker.ready;
      const sub = (await registration.pushManager.getSubscription()) ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey!) }));
      const keys = sub.toJSON().keys ?? {};
      const result = await subscribePushAction({ endpoint: sub.endpoint, p256dh: keys.p256dh, auth: keys.auth, label: label() });
      setMessage(result.message ?? null);
      if (result.ok) { setEndpoint(sub.endpoint); setStatus("on"); }
    } catch {
      setMessage("Não foi possível ativar neste aparelho.");
    }
  });

  const remove = (d: Device) => start(async () => {
    await revokePushAction({ id: d.id });
    if (d.endpoint === endpoint) {
      await (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.unsubscribe();
      setStatus("off");
    }
  });

  return (
    <div className="space-y-3 text-sm">
      {!installed && install && <button type="button" className={button} onClick={() => install.prompt().then(() => setInstall(null))}>Instalar o Qarvon OS</button>}
      {status === "ios-install" && (
        <ol className="list-decimal space-y-1 pl-5">
          <li>Abra este endereço no <strong>Safari</strong>.</li>
          <li>Toque em <strong>Compartilhar</strong> e em <strong>Adicionar à Tela de Início</strong>.</li>
          <li>Abra o Qarvon OS pelo novo ícone, entre e volte a esta página para ativar.</li>
        </ol>
      )}
      {!installed && !install && status !== "ios-install" && <p className="text-foreground-secondary">Para instalar no Android: menu do Chrome → “Instalar app” ou “Adicionar à tela inicial”.</p>}
      {!publicKey && <p className="rounded-md bg-warning-subtle px-2 py-1 text-warning">Envio de push ainda não configurado no servidor. A central funciona normalmente.</p>}
      {status === "unsupported" && <p className="text-foreground-secondary">Este navegador não oferece notificações push.</p>}
      {status === "denied" && <p className="text-foreground-secondary">A permissão está bloqueada. Libere as notificações do Qarvon OS nos ajustes do aparelho ou do navegador.</p>}
      {status === "off" && publicKey && <button type="button" className={button} disabled={pending} onClick={enable}>Ativar notificações neste aparelho</button>}
      {status === "on" && <p>Notificações ativas neste aparelho. <button type="button" className={button} disabled={pending} onClick={() => start(async () => setMessage((await sendTestPushAction()).message ?? null))}>Enviar teste</button></p>}
      {message && <p role="status" className="text-xs text-foreground-secondary">{message}</p>}
      {devices.length > 0 && (
        <ul className="space-y-2">
          {devices.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-2">
              <span>{d.device_label}{d.endpoint === endpoint && " (este)"} · desde {new Date(d.created_at).toLocaleDateString("pt-BR")}</span>
              <button type="button" className="text-xs text-danger hover:underline" disabled={pending} onClick={() => remove(d)}>Remover</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
