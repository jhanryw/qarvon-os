import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface PeriodFilterBarProps {
  since: string;
  until: string;
}

// Mesmo padrão de app/(app)/trafego-pago/[clientId]/filters-bar.tsx
// (<form method="get">, sem JavaScript no cliente) — aqui sem seletor de
// conta, porque esta página é a visão consolidada de todas as contas
// (briefing §21: ver números gerais de tráfego ao abrir o módulo, sem
// precisar escolher uma conta primeiro).
export function PeriodFilterBar({ since, until }: PeriodFilterBarProps) {
  return (
    <form method="get" className="flex flex-wrap items-end gap-3">
      <div>
        <Label htmlFor="period-since">De</Label>
        <Input id="period-since" type="date" name="since" defaultValue={since} />
      </div>
      <div>
        <Label htmlFor="period-until">Até</Label>
        <Input id="period-until" type="date" name="until" defaultValue={until} />
      </div>
      <Button type="submit" variant="secondary">
        Aplicar
      </Button>
    </form>
  );
}
