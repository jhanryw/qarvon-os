// Moldura comum das páginas públicas de agendamento: identidade da organização (logo cadastrado, senão a marca Qarvon).
export function BookingShell({ organizationName, logoUrl, width = "max-w-4xl", children }: {
  organizationName?: string | null; logoUrl?: string | null; width?: string; children: React.ReactNode;
}) {
  const name = organizationName || "Qarvon Media";
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b-2 border-accent bg-graphite">
        <div className={`mx-auto flex h-16 w-full ${width} items-center px-4`}>
          {/* eslint-disable-next-line @next/next/no-img-element -- logo pode ser uma URL externa cadastrada pela organização */}
          <img src={logoUrl || "/brand/qarvon-logo.png"} alt={name} className="h-8 w-auto max-w-[200px] object-contain" />
        </div>
      </header>
      <main className={`mx-auto w-full ${width} flex-1 px-4 py-6 sm:py-10`}>{children}</main>
      <footer className="px-4 pb-6 text-center text-xs text-foreground-muted">{name}</footer>
    </div>
  );
}

export const bookingCard = "w-full rounded-xl border border-border bg-surface shadow-sm";
export const bookingNotice = `${bookingCard} p-6 text-center text-sm text-foreground-secondary`;
export const primaryButton = "inline-flex min-h-11 items-center justify-center rounded-md bg-accent-strong px-5 text-sm font-semibold text-accent-strong-foreground hover:bg-accent-strong-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-strong disabled:cursor-not-allowed disabled:opacity-50";
export const secondaryButton = "inline-flex min-h-11 items-center justify-center rounded-md border border-border bg-surface px-5 text-sm font-medium text-foreground hover:border-accent-strong";
export const field = "min-h-11 w-full rounded-md border border-border bg-surface px-3 text-base text-foreground placeholder:text-foreground-muted focus:border-accent-strong focus:outline-2 focus:outline-accent-strong/30 sm:text-sm";
