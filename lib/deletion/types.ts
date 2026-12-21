// Contrato da prévia de exclusão (retornada por deletion_preview). Nomes/rótulos vêm do banco já em português.
export interface DeletionItem {
  key: string;
  label: string;
  count: number;
  amount?: number;
}

export interface DeletionPreview {
  entity: string;
  id: string;
  name: string | null;
  mode?: "DELETE" | "CANCEL";
  amount?: number;
  blocked?: string;
  delete: DeletionItem[];
  unlink: DeletionItem[];
  preserve: DeletionItem[];
  consequences: string[];
  external: Array<{ kind: "google_calendar"; owner_profile_id: string | null; event_id: string }>;
  fingerprint: string;
}

export type DeletionEntity =
  | "lead" | "form" | "client" | "receivable" | "payable" | "appointment" | "contract"
  | "client_service" | "production_task" | "ad_account" | "amendment" | "proposal";

export interface DeletionResult {
  status: "success" | "error" | "changed" | "external_failed";
  message?: string;
  preview?: DeletionPreview; // nova prévia quando o impacto mudou
  mode?: "DELETE" | "CANCEL";
}
