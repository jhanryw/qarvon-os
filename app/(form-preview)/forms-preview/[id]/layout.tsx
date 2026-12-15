import { Lato } from "next/font/google";

const lato = Lato({ subsets: ["latin"], weight: ["400", "700", "900"], variable: "--font-lato", display: "swap" });

// Preview administrativo: sem sidebar, sem Pixel, sem rede. O acesso é barrado
// pelo proxy (sessão do OS) e de novo na página (permissão forms.manage).
export default function PreviewLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${lato.variable} min-h-screen bg-white text-neutral-900`} style={{ fontFamily: "var(--font-lato), ui-sans-serif, system-ui, sans-serif" }}>{children}</div>;
}
