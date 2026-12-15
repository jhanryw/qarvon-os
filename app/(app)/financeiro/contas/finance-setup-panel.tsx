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
import { setOpeningBalanceAction, updateCategoryAction } from "@/lib/finance/entry-actions";
import type { FinancialAccount, FinancialCategory, CostCenter } from "@/lib/finance/queries";

const DRE_GROUP_LABEL: Record<FinancialCategory["dre_group"], string> = {
  GROSS_REVENUE: "Receita Bruta",
  DEDUCTION: "Dedução (reduz a receita)",
  DIRECT_COST: "Custo Direto",
  OPERATING_EXPENSE: "Despesa Operacional",
  NON_OPERATING: "Fora da DRE (aporte, empréstimo, lucros)",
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
  const [openingId, setOpeningId] = useState("");
  const [openingValue, setOpeningValue] = useState("");
  const [openingDate, setOpeningDate] = useState("2027-01-01");
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<FinancialCategory | null>(null);

  async function handleOpening() {
    setError(null);
    setNotice(null);
    const result = await setOpeningBalanceAction({ accountId: openingId, openingBalance: openingValue, openingDate });
    if (result.status === "error") return setError(result.message ?? "Falha ao salvar o saldo de abertura.");
    setAccounts((prev) =>
      prev.map((a) => (a.id === openingId ? { ...a, opening_balance: openingValue, opening_date: openingDate } : a)),
    );
    setNotice("Saldo de abertura salvo.");
  }

  async function handleSaveCategory() {
    if (!editing) return;
    setError(null);
    const result = await updateCategoryAction({ categoryId: editing.id, name: editing.name, dreGroup: editing.dre_group });
    if (result.status === "error") return setError(result.message ?? "Falha ao atualizar categoria.");
    setCategories((prev) => prev.map((c) => (c.id === editing.id ? editing : c)));
    setEditing(null);
  }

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
                {a.opening_date &&
                  ` · abertura ${Number(a.opening_balance).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} em ${a.opening_date.split("-").reverse().join("/")}`}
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
            <option value="RESERVE">Reserva financeira</option>
          </Select>
          <Input inputMode="decimal" placeholder="Saldo inicial" value={accountBalance} onChange={(e) => setAccountBalance(e.target.value)} className="w-32" />
          <Button type="button" onClick={handleCreateAccount}>Adicionar</Button>
        </div>

        <h3 className="mt-4 mb-1 text-sm font-medium text-foreground">Saldo de abertura</h3>
        <p className="mb-2 text-xs text-foreground-muted">
          Saldo gerencial no início do dia informado. Não é receita; liquidações anteriores a essa data não são somadas a ele.
          O histórico não é alterado.
        </p>
        <div className="flex flex-wrap gap-2">
          <Select aria-label="Conta" value={openingId} onChange={(e) => setOpeningId(e.target.value)}>
            <option value="">Conta</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </Select>
          <Input aria-label="Saldo de abertura" type="number" step="0.01" placeholder="Saldo" value={openingValue} onChange={(e) => setOpeningValue(e.target.value)} className="w-32" />
          <Input aria-label="Data de referência" type="date" value={openingDate} onChange={(e) => setOpeningDate(e.target.value)} className="w-40" />
          <Button type="button" disabled={!openingId || openingValue === ""} onClick={handleOpening}>Salvar abertura</Button>
        </div>
        {notice && <p role="status" className="mt-2 text-xs text-foreground-muted">{notice}</p>}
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
              {editing?.id === c.id ? (
                <span className="flex gap-2">
                  <Input aria-label="Nome da categoria" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                  <Select aria-label="Grupo da DRE" value={editing.dre_group} onChange={(e) => setEditing({ ...editing, dre_group: e.target.value as FinancialCategory["dre_group"] })}>
                    {(c.kind === "REVENUE"
                      ? (["GROSS_REVENUE", "DEDUCTION", "NON_OPERATING"] as const)
                      : (["DIRECT_COST", "OPERATING_EXPENSE", "NON_OPERATING"] as const)
                    ).map((g) => (
                      <option key={g} value={g}>{DRE_GROUP_LABEL[g]}</option>
                    ))}
                  </Select>
                  <Button type="button" onClick={handleSaveCategory}>Salvar</Button>
                </span>
              ) : (
                <Button type="button" variant="ghost" className="ml-auto" onClick={() => setEditing(c)}>Editar</Button>
              )}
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
                <option value="NON_OPERATING">{DRE_GROUP_LABEL.NON_OPERATING}</option>
              </>
            ) : (
              <>
                <option value="DIRECT_COST">Custo Direto</option>
                <option value="OPERATING_EXPENSE">Despesa Operacional</option>
                <option value="NON_OPERATING">{DRE_GROUP_LABEL.NON_OPERATING}</option>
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
