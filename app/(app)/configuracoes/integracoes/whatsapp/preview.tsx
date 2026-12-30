export function MessagePreview({ header, body, footer }: { header?: string | null; body: string; footer?: string | null }) {
  return (
    <div className="rounded-lg bg-background-subtle p-4">
      <div className="max-w-sm rounded-lg border border-border bg-surface p-3 shadow-sm">
        {header && <p className="mb-1 text-sm font-semibold text-foreground">{header}</p>}
        <p className="whitespace-pre-wrap break-words text-sm text-foreground">{body || "A prévia aparece aqui."}</p>
        {footer && <p className="mt-2 text-xs text-foreground-muted">{footer}</p>}
      </div>
    </div>
  );
}
