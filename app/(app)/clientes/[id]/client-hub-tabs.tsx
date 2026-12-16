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
export function ClientHubTabs({ tabs, initial }: { tabs: ClientHubTab[]; initial?: string }) {
  const [active, setActive] = useState((tabs.find((t) => t.key === initial) ?? tabs[0])?.key ?? "");

  return (
    <div>
      <div className="mb-6 flex gap-1 overflow-x-auto border-b border-border-subtle md:flex-wrap">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActive(tab.key)}
            ref={active === tab.key ? (el) => el?.scrollIntoView({ block: "nearest", inline: "nearest" }) : undefined}
            className={`shrink-0 whitespace-nowrap px-3 py-2 text-sm font-medium ${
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
