"use client";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

export default function CockpitError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <Card className="border-danger/30">
      <p className="text-sm font-medium">Não foi possível montar o Cockpit.</p>
      {error.digest && <p className="mt-1 text-xs text-foreground-secondary">Identificador: {error.digest}</p>}
      <Button variant="secondary" className="mt-3" onClick={reset}>Tentar novamente</Button>
    </Card>
  );
}
