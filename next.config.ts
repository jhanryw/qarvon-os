import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  output: "standalone",
  turbopack: {
    root: path.resolve(import.meta.dirname),
  },
  // O módulo experimental de WhatsApp foi substituído pelo Connect.
  redirects: async () => [{ source: "/configuracoes/integracoes/whatsapp/:path*", destination: "/connect", permanent: false }],
};

export default nextConfig;
