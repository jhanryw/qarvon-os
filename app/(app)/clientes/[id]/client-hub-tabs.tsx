"use client";

import { useState, type ReactNode } from "react";

export interface ClientHubTab {
  key: string;
  label: string;
  content: ReactNode;
}

// Central do cliente (Fase 8) — tabs em vez de rolagem única; só recebe
// as abas relevantes para este cliente (decidido no server component,
// a partir de dados reais ligados ao cliente, não do nome do serviço).
export function ClientHubTabs({ tabs }: { tabs: ClientHubTab[] }) {
  const [active, setActive] = useState(tabs[0]?.key ?? "");

  return (
    <div>
      <div className="mb-6 flex flex-wrap gap-1 border-b border-border-subtle">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActive(tab.key)}
            className={`px-3 py-2 text-sm font-medium ${
              active === tab.key
                ? "border-b-2 border-accent text-foreground"
                : "text-foreground-secondary hover:text-foreground"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.find((tab) => tab.key === active)?.content}
    </div>
  );
}
