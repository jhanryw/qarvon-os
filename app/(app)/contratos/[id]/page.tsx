import { notFound } from "next/navigation";
import { getContractById, listContractVersions } from "@/lib/contracts/queries";
import { listFinancialCategories } from "@/lib/finance/queries";
import { AppError } from "@/lib/errors";
import { applyDueAmendments, listContractAmendments, listContractServiceIds } from "@/lib/contracts/amendments";
import { listClientServices, listServiceTypes } from "@/lib/clients/queries";
import { ContractDetail } from "./contract-detail";

export default async function ContratoDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await applyDueAmendments();

  const [result, revenueCategories] = await Promise.all([
    loadContract(id),
    listFinancialCategories({ kind: "REVENUE" }),
  ]);
  const [amendments, clientServices, serviceTypes] = await Promise.all([
    listContractAmendments(id),
    listClientServices(result.contract.client_id),
    listServiceTypes(),
  ]);
  const inContract = new Set(await listContractServiceIds(id));
  const typeName = new Map(serviceTypes.map((t) => [t.id, t.name]));
  const services = clientServices.map((s) => ({ id: s.id, label: typeName.get(s.service_type_id) ?? "Serviço", amount: Number(s.amount), endsAt: s.ends_at, inContract: inContract.has(s.id) }));
  return (
    <ContractDetail
      amendments={amendments}
      amendableServices={services}
      initialContract={result.contract}
      initialVersions={result.versions}
      revenueCategories={revenueCategories}
    />
  );
}

async function loadContract(id: string) {
  try {
    const contract = await getContractById(id);
    const versions = await listContractVersions(id);
    return { contract, versions };
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") {
      notFound();
    }
    throw error;
  }
}
