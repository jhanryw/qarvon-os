import { ManagerialDashboard } from "./managerial-dashboard";

// Dashboard gerencial (Fase 8, docs/ROADMAP.md) — indicadores financeiros,
// comerciais e operacionais reais, com filtro por período e links para os
// respectivos módulos (lib/dashboard-gerencial/queries.ts).
export default function DashboardPage() {
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-foreground">Dashboard gerencial</h1>
        <p className="text-sm text-foreground-secondary">
          Indicadores reais da operação, por período selecionado.
        </p>
      </div>
      <ManagerialDashboard />
    </div>
  );
}
