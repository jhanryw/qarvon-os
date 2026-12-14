import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/auth/require-permission";
import { getContractById, listContractVersions } from "@/lib/contracts/queries";
import { renderContractPdf } from "@/lib/contracts/pdf";
import type { RenderedSection } from "@/lib/contracts/render";
import { AppError } from "@/lib/errors";

// Exporta em PDF uma versão já gerada da minuta (contract_versions,
// geração em lib/contracts/mutations.ts:generateContractVersion) — esta
// rota só lê e renderiza, nunca gera uma nova versão (RLS/tenant isolation
// aplicados por getContractById/listContractVersions, mesmo caminho
// usado pela UI).
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const versionParam = new URL(request.url).searchParams.get("version");

  try {
    await requirePermission("contracts.manage");
    const contract = await getContractById(id);
    const versions = await listContractVersions(id);
    if (versions.length === 0) {
      return NextResponse.json({ message: "Nenhuma minuta gerada para este contrato ainda." }, { status: 404 });
    }

    const version = versionParam
      ? versions.find((v) => v.version_number === Number(versionParam))
      : versions[0];
    if (!version) {
      return NextResponse.json({ message: "Versão da minuta não encontrada." }, { status: 404 });
    }

    const sections = JSON.parse(version.rendered_content) as RenderedSection[];
    const pdfBuffer = await renderContractPdf(contract.title, sections);

    return new NextResponse(new Uint8Array(pdfBuffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="contrato-${contract.id}-v${version.version_number}.pdf"`,
      },
    });
  } catch (error) {
    if (error instanceof AppError) {
      const status = error.code === "NOT_FOUND" ? 404 : error.code === "FORBIDDEN" ? 403 : 400;
      return NextResponse.json({ message: error.message }, { status });
    }
    console.error("GET /api/contratos/[id]/pdf: erro inesperado", error);
    return NextResponse.json({ message: "Falha ao gerar o PDF." }, { status: 500 });
  }
}
