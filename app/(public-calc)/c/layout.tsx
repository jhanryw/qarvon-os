import type { Metadata } from "next";
import { Lato } from "next/font/google";

// Superfície pública da calculadora: sem sidebar, sessão, Pixel ou componentes administrativos.
const lato = Lato({ subsets: ["latin"], weight: ["400", "700", "900"], variable: "--font-lato", display: "swap" });
export const metadata: Metadata = { title: "Calculadora de crescimento · Qarvon", description: "Simule o investimento e o resultado comercial do seu negócio." };

export default function PublicCalculatorLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`${lato.variable} min-h-screen bg-neutral-50 text-neutral-900 antialiased`} style={{ fontFamily: "var(--font-lato), ui-sans-serif, system-ui, sans-serif" }}>
      {children}
    </div>
  );
}
