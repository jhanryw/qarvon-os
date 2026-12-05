"use client";

import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  createContractAction,
  updateContractAction,
  listClientsForContractAction,
  listClientServicesForContractAction,
  listContractTemplatesAction,
} from "@/lib/contracts/actions";
import type { Client, ClientService } from "@/lib/clients/queries";
import type { ContractTemplate, ContractWithClient } from "@/lib/contracts/queries";

interface ContractFormProps {
  existingContract?: ContractWithClient;
  existingClientServiceIds?: string[];
  onSaved: (contract: ContractWithClient) => void;
  onCancel: () => void;
}

export function ContractForm({ existingContract, existingClientServiceIds, onSaved, onCancel }: ContractFormProps) {
  const [clients, setClients] = useState<Client[]>([]);
  const [templates, setTemplates] = useState<ContractTemplate[]>([]);
  const [clientServices, setClientServices] = useState<ClientService[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const [clientId, setClientId] = useState(existingContract?.client_id ?? "");
  const [templateId, setTemplateId] = useState(existingContract?.template_id ?? "");
  const [title, setTitle] = useState(existingContract?.title ?? "");
  const [billingType, setBillingType] = useState(existingContract?.billing_type ?? "RECURRING");
  const [monthlyValue, setMonthlyValue] = useState(existingContract?.monthly_value ?? "");
  const [totalValue, setTotalValue] = useState(existingContract?.total_value ?? "");
  const [billingDay, setBillingDay] = useState(existingContract?.billing_day?.toString() ?? "");
  const [paymentMethod, setPaymentMethod] = useState(existingContract?.payment_method ?? "");
  const [startsAt, setStartsAt] = useState(existingContract?.starts_at ?? "");
  const [endsAt, setEndsAt] = useState(existingContract?.ends_at ?? "");
  const [termMonths, setTermMonths] = useState(existingContract?.term_months?.toString() ?? "");
  const [autoRenew, setAutoRenew] = useState(existingContract?.auto_renew ?? false);
  const [renewalNoticeDays, setRenewalNoticeDays] = useState(
    existingContract?.renewal_notice_days?.toString() ?? "",
  );
  const [terminationNoticeDays, setTerminationNoticeDays] = useState(
    existingContract?.termination_notice_days?.toString() ?? "",
  );
  const [terminationFeePercent, setTerminationFeePercent] = useState(
    existingContract?.termination_fee_percent ?? "",
  );
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>(existingClientServiceIds ?? []);

  useEffect(() => {
    void listClientsForContractAction().then((result) => {
      if (result.status === "success") setClients(result.clients ?? []);
    });
    void listContractTemplatesAction().then((result) => {
      if (result.status === "success") setTemplates(result.templates ?? []);
    });
  }, []);

  useEffect(() => {
    if (!clientId) return;
    void listClientServicesForContractAction(clientId).then((result) => {
      if (result.status === "success") setClientServices(result.clientServices ?? []);
    });
  }, [clientId]);

  function toggleService(serviceId: string) {
    setSelectedServiceIds((prev) =>
      prev.includes(serviceId) ? prev.filter((id) => id !== serviceId) : [...prev, serviceId],
    );
  }

  function handleSave() {
    setError(null);
    if (!clientId || !title.trim()) {
      setError("Selecione um cliente e informe o título do contrato.");
      return;
    }

    const payload = {
      clientId,
      templateId: templateId || null,
      title: title.trim(),
      billingType,
      monthlyValue: monthlyValue === "" ? null : Number(monthlyValue),
      totalValue: totalValue === "" ? null : Number(totalValue),
      billingDay: billingDay === "" ? null : Number(billingDay),
      paymentMethod: paymentMethod.trim() || null,
      startsAt: startsAt || null,
      endsAt: endsAt || null,
      termMonths: termMonths === "" ? null : Number(termMonths),
      autoRenew,
      renewalNoticeDays: renewalNoticeDays === "" ? null : Number(renewalNoticeDays),
      terminationNoticeDays: terminationNoticeDays === "" ? null : Number(terminationNoticeDays),
      terminationFeePercent: terminationFeePercent === "" ? null : Number(terminationFeePercent),
      clientServiceIds: selectedServiceIds,
    };

    startTransition(async () => {
      const result = existingContract
        ? await updateContractAction({ ...payload, contractId: existingContract.id })
        : await createContractAction(payload);

      if (result.status === "success" && result.contractId) {
        const client = clients.find((c) => c.id === clientId) ?? existingContract?.client ?? null;
        onSaved({
          id: result.contractId,
          organization_id: existingContract?.organization_id ?? "",
          client_id: clientId,
          proposal_id: existingContract?.proposal_id ?? null,
          template_id: templateId || null,
          title: title.trim(),
          status: existingContract?.status ?? "DRAFT",
          billing_type: billingType,
          monthly_value: payload.monthlyValue?.toString() ?? null,
          total_value: payload.totalValue?.toString() ?? null,
          billing_day: payload.billingDay,
          payment_method: payload.paymentMethod,
          starts_at: payload.startsAt,
          ends_at: payload.endsAt,
          term_months: payload.termMonths,
          auto_renew: autoRenew,
          renewal_notice_days: payload.renewalNoticeDays,
          termination_notice_days: payload.terminationNoticeDays,
          termination_fee_percent: payload.terminationFeePercent?.toString() ?? null,
          signed_file_url: existingContract?.signed_file_url ?? null,
          signed_at: existingContract?.signed_at ?? null,
          terminated_reason: existingContract?.terminated_reason ?? null,
          renewed_from_contract_id: existingContract?.renewed_from_contract_id ?? null,
          created_by: existingContract?.created_by ?? null,
          created_at: existingContract?.created_at ?? new Date().toISOString(),
          updated_at: new Date().toISOString(),
          client: client ? { id: client.id, trade_name: client.trade_name } : null,
        });
      } else {
        setError(result.message ?? "Falha ao salvar contrato.");
      }
    });
  }

  return (
    <div>
      <p className="mb-3 text-xs font-medium text-neutral-500">
        {existingContract ? "Editando contrato (minuta)" : "Novo contrato"}
      </p>

      {error && (
        <p role="alert" className="mb-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="grid grid-cols-2 gap-2">
        <Select value={clientId} onChange={(e) => setClientId(e.target.value)}>
          <option value="">Selecione o cliente</option>
          {clients.map((client) => (
            <option key={client.id} value={client.id}>
              {client.trade_name}
            </option>
          ))}
        </Select>
        <Select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
          <option value="">Sem modelo (preencher manualmente)</option>
          {templates.map((template) => (
            <option key={template.id} value={template.id}>
              {template.name}
            </option>
          ))}
        </Select>
      </div>

      <Input
        placeholder="Título do contrato (ex.: Contrato de gestão de tráfego pago)"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        className="mt-2"
      />

      {clientId && clientServices.length > 0 && (
        <div className="mt-2 rounded-md border border-neutral-200 p-2">
          <p className="mb-1 text-xs font-medium text-neutral-500">Serviços contratados vinculados</p>
          <div className="space-y-1">
            {clientServices.map((service) => (
              <label key={service.id} className="flex items-center gap-2 text-xs text-neutral-700">
                <input
                  type="checkbox"
                  checked={selectedServiceIds.includes(service.id)}
                  onChange={() => toggleService(service.id)}
                />
                {service.contracting_model || service.id}
              </label>
            ))}
          </div>
        </div>
      )}

      <div className="mt-2 grid grid-cols-3 gap-2">
        <Select value={billingType} onChange={(e) => setBillingType(e.target.value as typeof billingType)}>
          <option value="RECURRING">Recorrente</option>
          <option value="ONE_TIME">Avulso</option>
        </Select>
        {billingType === "RECURRING" ? (
          <>
            <Input
              inputMode="decimal"
              placeholder="Valor mensal"
              value={monthlyValue ?? ""}
              onChange={(e) => setMonthlyValue(e.target.value)}
            />
            <Input
              inputMode="numeric"
              placeholder="Dia de vencimento"
              value={billingDay}
              onChange={(e) => setBillingDay(e.target.value)}
            />
          </>
        ) : (
          <Input
            inputMode="decimal"
            placeholder="Valor total"
            value={totalValue ?? ""}
            onChange={(e) => setTotalValue(e.target.value)}
            className="col-span-2"
          />
        )}
      </div>

      <Input
        placeholder="Forma de pagamento (ex.: PIX, transferência)"
        value={paymentMethod ?? ""}
        onChange={(e) => setPaymentMethod(e.target.value)}
        className="mt-2"
      />

      <div className="mt-2 grid grid-cols-3 gap-2">
        <Input type="date" value={startsAt ?? ""} onChange={(e) => setStartsAt(e.target.value)} />
        <Input type="date" value={endsAt ?? ""} onChange={(e) => setEndsAt(e.target.value)} />
        <Input
          inputMode="numeric"
          placeholder="Prazo (meses)"
          value={termMonths}
          onChange={(e) => setTermMonths(e.target.value)}
        />
      </div>

      <div className="mt-2 grid grid-cols-3 gap-2">
        <label className="flex items-center gap-2 text-xs text-neutral-700">
          <input type="checkbox" checked={autoRenew} onChange={(e) => setAutoRenew(e.target.checked)} />
          Renovação automática
        </label>
        <Input
          inputMode="numeric"
          placeholder="Aviso de renovação (dias)"
          value={renewalNoticeDays}
          onChange={(e) => setRenewalNoticeDays(e.target.value)}
        />
        <Input
          inputMode="numeric"
          placeholder="Aviso de rescisão (dias)"
          value={terminationNoticeDays}
          onChange={(e) => setTerminationNoticeDays(e.target.value)}
        />
      </div>

      <Input
        inputMode="decimal"
        placeholder="Multa rescisória (%)"
        value={terminationFeePercent ?? ""}
        onChange={(e) => setTerminationFeePercent(e.target.value)}
        className="mt-2 w-40"
      />

      <div className="mt-3 flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onCancel} disabled={isPending}>
          Cancelar
        </Button>
        <Button type="button" onClick={handleSave} disabled={isPending}>
          Salvar contrato
        </Button>
      </div>
    </div>
  );
}
