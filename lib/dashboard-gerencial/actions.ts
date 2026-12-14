"use server";

import { requirePermission } from "@/lib/auth/require-permission";
import { AppError } from "@/lib/errors";
import { getManagerialDashboard, type ManagerialDashboardData } from "@/lib/dashboard-gerencial/queries";
import type { PeriodRange } from "@/lib/finance/metrics";

export interface ManagerialDashboardResult {
  status: "success" | "error";
  message?: string;
  data?: ManagerialDashboardData;
}

export async function getManagerialDashboardAction(period: PeriodRange): Promise<ManagerialDashboardResult> {
  try {
    await requirePermission("dashboard");
    const data = await getManagerialDashboard(period);
    return { status: "success", data };
  } catch (error) {
    if (error instanceof AppError) {
      return { status: "error", message: error.message };
    }
    console.error("getManagerialDashboardAction: erro inesperado", error);
    return { status: "error", message: "Não foi possível carregar o dashboard gerencial." };
  }
}
