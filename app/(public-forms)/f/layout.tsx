import type { Metadata } from "next";
import { Lato } from "next/font/google";
import { MetaPixelScript } from "@/components/public-forms/tracking/MetaPixelScript";

// Superfície pública: sem sidebar, cabeçalho, sessão ou componentes do OS.
const lato = Lato({ subsets: ["latin"], weight: ["400", "700", "900"], variable: "--font-lato", display: "swap" });

export const metadata: Metadata = { title: "Qarvon", description: "Formulários de qualificação de leads da Qarvon." };

// Pixel só carrega com ID configurado (sem ID padrão embutido, ao contrário do Forms original).
const pixelId = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim();

export default function PublicFormsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${lato.variable} min-h-screen bg-white text-neutral-900 antialiased`} style={{ fontFamily: "var(--font-lato), ui-sans-serif, system-ui, sans-serif" }}>
      {pixelId && <MetaPixelScript pixelId={pixelId} />}
      {children}
    </div>
  );
}
