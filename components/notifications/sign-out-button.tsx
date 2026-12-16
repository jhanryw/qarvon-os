"use client";

import { useTransition, type ReactNode } from "react";
import { signOut } from "@/lib/auth/actions";
import { revokePushAction } from "@/lib/notifications/actions";

/** ao sair, este aparelho deixa de receber push da pessoa que saiu */
export function SignOutButton({ className, children }: { className?: string; children: ReactNode }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" aria-label="Sair" disabled={pending} className={className} onClick={() => start(async () => {
      try {
        const registration = await navigator.serviceWorker?.getRegistration();
        const sub = await registration?.pushManager.getSubscription();
        if (sub) { await revokePushAction({ endpoint: sub.endpoint }).catch(() => {}); await sub.unsubscribe(); }
        await (navigator as { clearAppBadge?: () => Promise<void> }).clearAppBadge?.();
      } catch { /* sair nunca depende do push */ }
      await signOut();
    })}>{children}</button>
  );
}
