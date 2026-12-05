import { notFound } from "next/navigation";
import { getContractTemplateWithSections, listContractTemplateVersions } from "@/lib/contracts/queries";
import { AppError } from "@/lib/errors";
import { TemplateEditor } from "./template-editor";

export default async function ContractTemplateEditorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const data = await loadTemplate(id);
  return <TemplateEditor initialTemplate={data.template} initialVersions={data.versions} />;
}

async function loadTemplate(id: string) {
  try {
    const template = await getContractTemplateWithSections(id);
    const versions = await listContractTemplateVersions(id);
    return { template, versions };
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") {
      notFound();
    }
    throw error;
  }
}
