"use client";

import { useEffect } from "react";

/** registra o service worker só no domínio administrativo (este layout) e atualiza o contador do ícone */
export function Pwa({ unread }: { unread: number }) {
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
  }, []);
  useEffect(() => {
    const n = navigator as Navigator & { setAppBadge?: (v: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    (unread ? n.setAppBadge?.(unread) : n.clearAppBadge?.())?.catch(() => {});
  }, [unread]);
  return null;
}
