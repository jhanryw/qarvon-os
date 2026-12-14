import { redirect } from "next/navigation";

export default function Page() {
  redirect("/financeiro/lancamentos?type=REVENUE&status=OPEN&from=&to=");
}
