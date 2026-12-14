import { requirePageAccess } from "@/lib/auth/require-permission";

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requirePageAccess("contracts.manage");
  return children;
}
