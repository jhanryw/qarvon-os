"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { disconnectGoogleCalendarAction } from "@/lib/scheduling/actions";
import type { GoogleCalendarConnection } from "@/lib/scheduling/types";

export function GoogleConnectionCard({ connection }: { connection: GoogleCalendarConnection | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const connected = connection && !connection.revoked_at;

  if (connected) {
    return (
      <div className="space-y-2">
        <p className="text-sm text-neutral-700">
          Conectado como <strong>{connection.google_email ?? "—"}</strong>
          {connection.last_auth_error_at && (
            <span className="ml-2 text-red-600">(autorização revogada pelo Google — reconecte)</span>
          )}
        </p>
        <Button
          type="button"
          variant="secondary"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              await disconnectGoogleCalendarAction();
              router.refresh();
            })
          }
        >
          {pending ? "Desconectando..." : "Desconectar"}
        </Button>
        {connection.last_auth_error_at && (
          <a href="/api/google/oauth/start">
            <Button type="button" className="ml-2">
              Reconectar
            </Button>
          </a>
        )}
      </div>
    );
  }

  return (
    <a href="/api/google/oauth/start">
      <Button type="button">Conectar Google Calendar</Button>
    </a>
  );
}
