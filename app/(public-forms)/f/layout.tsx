import type { Metadata } from "next";
import { Lato } from "next/font/google";

// Superfície pública: sem sidebar, cabeçalho, sessão ou componentes do OS.
const lato = Lato({ subsets: ["latin"], weight: ["400", "700", "900"], variable: "--font-lato", display: "swap" });

export const metadata: Metadata = { title: "Qarvon", description: "Formulários de qualificação de leads da Qarvon." };

// O Pixel é carregado por formulário (config.tracking.metaPixelId, em [formSlug]/page.tsx):
// nunca há pixel global, para não misturar eventos de clientes com o pixel da agência.
export default function PublicFormsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${lato.variable} min-h-screen bg-white text-neutral-900 antialiased`} style={{ fontFamily: "var(--font-lato), ui-sans-serif, system-ui, sans-serif" }}>
      {children}
    </div>
  );
}
