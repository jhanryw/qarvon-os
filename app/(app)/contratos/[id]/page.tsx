import { notFound } from "next/navigation";
import { getContractById, listContractVersions } from "@/lib/contracts/queries";
import { listFinancialCategories } from "@/lib/finance/queries";
import { AppError } from "@/lib/errors";
import { ContractDetail } from "./contract-detail";

export default async function ContratoDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const [result, revenueCategories] = await Promise.all([
    loadContract(id),
    listFinancialCategories({ kind: "REVENUE" }),
  ]);
  return (
    <ContractDetail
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
