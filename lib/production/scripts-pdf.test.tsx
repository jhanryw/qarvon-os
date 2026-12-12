// @vitest-environment node
import { describe, expect, it } from "vitest";
import { renderScriptsPdf } from "@/lib/production/scripts-pdf";
import type { ScriptItem } from "@/lib/production/scripts";

const long = Array.from({ length: 300 }, (_, i) => `Linha ${i + 1}: açaí, coração, ônibus, até à noite.`).join("\n");
const items: ScriptItem[] = [
  { id: "1", title: "Reels de lançamento", description: "Descrição\ncom quebra", script: long, contentType: "Reels", publishDate: "2026-12-10", stageId: "s", stageName: "Ideia" },
  { id: "2", title: "Sem roteiro", description: null, script: null, contentType: null, publishDate: "2026-12-12", stageId: "s", stageName: "Ideia" },
];

function pageCount(buf: Buffer): number {
  return (buf.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length;
}

describe("PDF de roteiros", () => {
  it("gera PDF válido, A4 e multipágina para textos longos", async () => {
    const pdf = await renderScriptsPdf({ clientName: "Clínica São João", from: "2026-12-01", to: "2026-12-31", items });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pageCount(pdf)).toBeGreaterThan(2);
    expect(pdf.toString("latin1")).toContain("595.28"); // A4
  }, 30000);

  it("gera com um único conteúdo sem roteiro", async () => {
    const pdf = await renderScriptsPdf({ clientName: "X", from: "2026-12-01", to: "2026-12-31", items: [items[1]] });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pageCount(pdf)).toBe(1);
  }, 30000);
});
