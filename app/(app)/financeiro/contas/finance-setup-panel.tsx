"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  createFinancialAccountAction,
  createFinancialCategoryAction,
  createCostCenterAction,
  setFinancialAccountActiveAction,
  setFinancialCategoryActiveAction,
  setCostCenterActiveAction,
} from "@/lib/finance/actions";
import type { FinancialAccount, FinancialCategory, CostCenter } from "@/lib/finance/queries";

const DRE_GROUP_LABEL: Record<FinancialCategory["dre_group"], string> = {
  GROSS_REVENUE: "Receita Bruta",
  DEDUCTION: "Dedução (reduz a receita)",
  DIRECT_COST: "Custo Direto",
  OPERATING_EXPENSE: "Despesa Operacional",
};

export function FinanceSetupPanel({
  initialAccounts,
  initialCategories,
  initialCostCenters,
}: {
  initialAccounts: FinancialAccount[];
  initialCategories: FinancialCategory[];
  initialCostCenters: CostCenter[];
}) {
  const [accounts, setAccounts] = useState(initialAccounts);
  const [categories, setCategories] = useState(initialCategories);
  const [costCenters, setCostCenters] = useState(initialCostCenters);
  const [error, setError] = useState<string | null>(null);

  const [accountName, setAccountName] = useState("");
  const [accountType, setAccountType] = useState<FinancialAccount["type"]>("BANK");
  const [accountBalance, setAccountBalance] = useState("0");

  const [categoryName, setCategoryName] = useState("");
  const [categoryKind, setCategoryKind] = useState<FinancialCategory["kind"]>("REVENUE");
  const [categoryDreGroup, setCategoryDreGroup] = useState<FinancialCategory["dre_group"]>("GROSS_REVENUE");

  const [costCenterName, setCostCenterName] = useState("");

  async function handleCreateAccount() {
    setError(null);
    const result = await createFinancialAccountAction({
      name: accountName,
      type: accountType,
      initialBalance: Number(accountBalance),
    });
    if (result.status === "success" && result.account) {
      setAccounts((prev) => [...prev, result.account!]);
      setAccountName("");
      setAccountBalance("0");
    } else {
      setError(result.message ?? "Falha ao criar conta.");
    }
  }

  async function handleCreateCategory() {
    setError(null);
    const result = await createFinancialCategoryAction({
      name: categoryName,
      kind: categoryKind,
      dreGroup: categoryDreGroup,
    });
    if (result.status === "success" && result.category) {
      setCategories((prev) => [...prev, result.category!]);
      setCategoryName("");
    } else {
      setError(result.message ?? "Falha ao criar categoria.");
    }
  }

  async function handleCreateCostCenter() {
    setError(null);
    const result = await createCostCenterAction({ name: costCenterName });
    if (result.status === "success" && result.costCenter) {
      setCostCenters((prev) => [...prev, result.costCenter!]);
      setCostCenterName("");
    } else {
      setError(result.message ?? "Falha ao criar centro de custo.");
    }
  }

  // Desativar/reativar nunca apaga o registro (CLAUDE.md §6) — histórico
  // de pagamentos/recebimentos/despesas já lançados com ele permanece
  // intacto; só some dos seletores de cadastro novo quando inativo
  // (listas aqui sempre mostram os dois estados, para poder reativar).
  async function handleToggleAccount(account: FinancialAccount) {
    setError(null);
    const result = await setFinancialAccountActiveAction({ financialAccountId: account.id, active: !account.active });
    if (result.status === "success" && result.account) {
      setAccounts((prev) => prev.map((a) => (a.id === account.id ? result.account! : a)));
    } else {
      setError(result.message ?? "Falha ao atualizar conta financeira.");
    }
  }

  async function handleToggleCategory(category: FinancialCategory) {
    setError(null);
    const result = await setFinancialCategoryActiveAction({ financialCategoryId: category.id, active: !category.active });
    if (result.status === "success" && result.category) {
      setCategories((prev) => prev.map((c) => (c.id === category.id ? result.category! : c)));
    } else {
      setError(result.message ?? "Falha ao atualizar categoria financeira.");
    }
  }

  async function handleToggleCostCenter(costCenter: CostCenter) {
    setError(null);
    const result = await setCostCenterActiveAction({ costCenterId: costCenter.id, active: !costCenter.active });
    if (result.status === "success" && result.costCenter) {
      setCostCenters((prev) => prev.map((c) => (c.id === costCenter.id ? result.costCenter! : c)));
    } else {
      setError(result.message ?? "Falha ao atualizar centro de custo.");
    }
  }

  return (
    <div className="space-y-8">
      {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <section>
        <h2 className="mb-2 text-sm font-semibold text-foreground">Contas financeiras</h2>
        <ul className="mb-3 space-y-1">
          {accounts.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2 text-sm text-foreground">
              <span className={a.active ? undefined : "text-foreground-muted line-through"}>
                {a.name} — {a.type} — saldo inicial {Number(a.initial_balance).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
                {!a.active && " (inativa)"}
              </span>
              <Button type="button" variant="ghost" onClick={() => handleToggleAccount(a)}>
                {a.active ? "Desativar" : "Reativar"}
              </Button>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <Input placeholder="Nome" value={accountName} onChange={(e) => setAccountName(e.target.value)} />
          <Select value={accountType} onChange={(e) => setAccountType(e.target.value as FinancialAccount["type"])}>
            <option value="BANK">Banco</option>
            <option value="CASH">Caixa</option>
            <option value="DIGITAL_WALLET">Conta digital</option>
          </Select>
          <Input inputMode="decimal" placeholder="Saldo inicial" value={accountBalance} onChange={(e) => setAccountBalance(e.target.value)} className="w-32" />
          <Button type="button" onClick={handleCreateAccount}>Adicionar</Button>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-foreground">Categorias financeiras</h2>
        <ul className="mb-3 space-y-1">
          {categories.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 text-sm text-foreground">
              <span className={c.active ? undefined : "text-foreground-muted line-through"}>
                {c.name} — {c.kind === "REVENUE" ? "Receita" : "Despesa"} — {DRE_GROUP_LABEL[c.dre_group]}
                {!c.active && " (inativa)"}
              </span>
              <Button type="button" variant="ghost" onClick={() => handleToggleCategory(c)}>
                {c.active ? "Desativar" : "Reativar"}
              </Button>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <Input placeholder="Nome" value={categoryName} onChange={(e) => setCategoryName(e.target.value)} />
          <Select
            value={categoryKind}
            onChange={(e) => {
              const kind = e.target.value as FinancialCategory["kind"];
              setCategoryKind(kind);
              setCategoryDreGroup(kind === "REVENUE" ? "GROSS_REVENUE" : "OPERATING_EXPENSE");
            }}
          >
            <option value="REVENUE">Receita</option>
            <option value="EXPENSE">Despesa</option>
          </Select>
          <Select value={categoryDreGroup} onChange={(e) => setCategoryDreGroup(e.target.value as FinancialCategory["dre_group"])}>
            {categoryKind === "REVENUE" ? (
              <>
                <option value="GROSS_REVENUE">Receita Bruta</option>
                <option value="DEDUCTION">Dedução</option>
              </>
            ) : (
              <>
                <option value="DIRECT_COST">Custo Direto</option>
                <option value="OPERATING_EXPENSE">Despesa Operacional</option>
              </>
            )}
          </Select>
          <Button type="button" onClick={handleCreateCategory}>Adicionar</Button>
        </div>
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-foreground">Centros de custo</h2>
        <ul className="mb-3 space-y-1">
          {costCenters.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-2 text-sm text-foreground">
              <span className={c.active ? undefined : "text-foreground-muted line-through"}>
                {c.name}
                {!c.active && " (inativo)"}
              </span>
              <Button type="button" variant="ghost" onClick={() => handleToggleCostCenter(c)}>
                {c.active ? "Desativar" : "Reativar"}
              </Button>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <Input placeholder="Nome" value={costCenterName} onChange={(e) => setCostCenterName(e.target.value)} />
          <Button type="button" onClick={handleCreateCostCenter}>Adicionar</Button>
        </div>
      </section>
    </div>
  );
}
