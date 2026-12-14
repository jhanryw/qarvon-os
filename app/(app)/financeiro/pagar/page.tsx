import { redirect } from "next/navigation";

export default function Page() {
  redirect("/financeiro/lancamentos?type=EXPENSE&status=OPEN&from=&to=");
}
