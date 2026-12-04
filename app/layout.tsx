import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Qarvon OS",
  description: "Sistema interno de gestão operacional da Qarvon Media.",
};

// Aplica o tema salvo antes do primeiro paint (evita flash claro→escuro).
// Script inline mínimo, sem dependência — roda uma vez, no <head>.
const THEME_INIT_SCRIPT = `
(function () {
  try {
    var stored = localStorage.getItem("qarvon-theme");
    var theme = stored === "dark" || stored === "light"
      ? stored
      : (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    document.documentElement.setAttribute("data-theme", theme);
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      // O script inline abaixo seta `data-theme` antes do paint para
      // evitar flash — React nunca controla esse atributo, então o
      // mismatch (esperado, sempre nesse único atributo) é suprimido
      // aqui em vez de tentado "corrigir" a causa (não há causa a
      // corrigir: é o comportamento pretendido).
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
