"use client";

import { DeleteRecordButton } from "@/components/ui/delete-record-button";

interface DeleteLeadButtonProps {
  leadId: string;
  leadName: string;
  onDeleted: () => void;
}

// Exclusão padronizada (prévia de impacto + confirmação + execução atômica): ver components/ui/delete-record-button.tsx.
export function DeleteLeadButton({ leadId, onDeleted }: DeleteLeadButtonProps) {
  return <DeleteRecordButton entity="lead" id={leadId} label="Excluir lead" onDeleted={onDeleted} />;
}
