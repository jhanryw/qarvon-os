import { requirePageAccess } from "@/lib/auth/require-permission";
import { FinanceNav } from "./finance-nav";

export default async function Layout({ children }: { children: React.ReactNode }) {
  await requirePageAccess("finance");
  return (
    <>
      <FinanceNav />
      {children}
    </>
  );
}
