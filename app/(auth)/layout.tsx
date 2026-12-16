import { pwaMetadata, pwaViewport } from "@/lib/notifications/metadata";

export const metadata = pwaMetadata;
export const viewport = pwaViewport;

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return children;
}
