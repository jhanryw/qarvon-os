import type { Metadata, Viewport } from "next";

// Só o domínio administrativo anuncia o app instalável (usado nos layouts do OS e do login).
export const pwaMetadata: Metadata = {
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Qarvon OS", statusBarStyle: "black" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};
export const pwaViewport: Viewport = { themeColor: "#111111", viewportFit: "cover" };
