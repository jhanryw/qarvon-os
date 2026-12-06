import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

interface PeriodFilterBarProps {
  since: string;
  until: string;
  accounts: { id: string; name: string; clientName: string }[];
  selectedAccountId: string;
}

const ALL_ACCOUNTS_VALUE = "";

// Mesmo padrão de app/(app)/trafego-pago/[clientId]/filters-bar.tsx
// (<form method="get">, sem JavaScript no cliente). Seletor de conta
// aqui é "todas as contas elegíveis" por padrão (visão consolidada,
// briefing §21: ver números gerais ao abrir o módulo) com opção de
// filtrar para uma conta específica (briefing: "permitir alternar entre
// todas as contas e uma conta específica").
export function PeriodFilterBar({ since, until, accounts, selectedAccountId }: PeriodFilterBarProps) {
  return (
    <form method="get" className="flex flex-wrap items-end gap-3">
      <div>
        <Label htmlFor="period-account">Conta</Label>
        <Select id="period-account" name="accountId" defaultValue={selectedAccountId} className="w-56">
          <option value={ALL_ACCOUNTS_VALUE}>Todas as contas</option>
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.clientName} — {account.name}
            </option>
          ))}
        </Select>
      </div>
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
