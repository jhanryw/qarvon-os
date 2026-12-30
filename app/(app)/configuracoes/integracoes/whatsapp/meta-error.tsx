import type { WhatsAppErrorInfo } from "@/lib/whatsapp/errors";

export function MetaError({ message, meta }: { message: string; meta?: WhatsAppErrorInfo }) {
  return (
    <div role="alert" className="rounded-md bg-danger-subtle px-3 py-2 text-sm text-danger">
      <p className="break-words font-medium">{message}</p>
      {meta?.hint && <p className="mt-1">{meta.hint}</p>}
      {meta && (meta.code !== null || meta.fbtraceId) && (
        <p className="mt-1 break-all text-xs">
          HTTP {meta.httpStatus ?? "—"} · código {meta.code ?? "—"}
          {meta.subcode ? ` / ${meta.subcode}` : ""} · fbtrace_id {meta.fbtraceId ?? "—"}
        </p>
      )}
    </div>
  );
}
