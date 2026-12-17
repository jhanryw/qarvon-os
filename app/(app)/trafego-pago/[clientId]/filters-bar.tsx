import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";

interface FiltersBarProps {
  adAccounts: { id: string; name: string }[];
  selectedAccountId: string;
  since: string;
  until: string;
  hidden?: Record<string, string>;
}

// Filtros via <form method="get"> simples — navega a própria rota com
// query params, sem JavaScript no cliente (CLAUDE.md §17: menos
// complexidade sempre que uma solução mais simples resolve igual).
export function FiltersBar({ adAccounts, selectedAccountId, since, until, hidden }: FiltersBarProps) {
  return (
    <form method="get" className="flex flex-wrap items-end gap-3">
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <div>
        <Label htmlFor="filter-account">Conta de anúncio</Label>
        <Select id="filter-account" name="accountId" defaultValue={selectedAccountId} className="w-56">
          {adAccounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.name}
            </option>
          ))}
        </Select>
      </div>
      <div>
        <Label htmlFor="filter-since">De</Label>
        <Input id="filter-since" type="date" name="since" defaultValue={since} />
      </div>
      <div>
        <Label htmlFor="filter-until">Até</Label>
        <Input id="filter-until" type="date" name="until" defaultValue={until} />
      </div>
      <Button type="submit" variant="secondary">
        Aplicar
      </Button>
    </form>
  );
}
