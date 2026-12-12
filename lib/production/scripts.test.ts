import { describe, expect, it } from "vitest";
import {
  buildScriptsFileName,
  filterScriptItems,
  hasScript,
  monthRange,
  pickDefaultStageIds,
  sanitizeForPdf,
  sortScriptItems,
  type ScriptItem,
} from "@/lib/production/scripts";

const item = (over: Partial<ScriptItem>): ScriptItem => ({
  id: "1", title: "T", description: null, script: null, contentType: null,
  publishDate: "2026-12-10", stageId: "s1", stageName: "Ideia", ...over,
});

describe("roteiros: helpers", () => {
  it("status padrão: Ideia e A fazer (sem acento/caixa); sem elas, TODOS os status (fallback sinalizado)", () => {
    const stages = [
      { id: "a", name: "IDEIA", position: 1 },
      { id: "b", name: "À fazer", position: 2 },
      { id: "c", name: "Publicado", position: 3 },
    ];
    expect(pickDefaultStageIds(stages)).toEqual({ ids: ["a", "b"], isFallback: false });
    const other = [{ id: "z", name: "Roteirização", position: 2 }, { id: "y", name: "Planejamento", position: 1 }];
    expect(pickDefaultStageIds(other)).toEqual({ ids: ["z", "y"], isFallback: true });
    expect(pickDefaultStageIds([])).toEqual({ ids: [], isFallback: true });
  });

  it("mês atual e próximo mês, inclusivos (virada de ano e bissexto)", () => {
    expect(monthRange("2026-12-11", 0)).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(monthRange("2026-12-11", 1)).toEqual({ from: "2027-01-01", to: "2027-01-31" });
    expect(monthRange("2027-12-31", 1)).toEqual({ from: "2028-01-01", to: "2028-01-31" });
    expect(monthRange("2028-01-15", 1)).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });

  it("ordena cronologicamente; sem data por último", () => {
    const sorted = sortScriptItems([
      item({ id: "c", publishDate: null, title: "C" }),
      item({ id: "b", publishDate: "2026-12-20", title: "B" }),
      item({ id: "a", publishDate: "2026-12-02", title: "A" }),
    ]);
    expect(sorted.map((i) => i.id)).toEqual(["a", "b", "c"]);
  });

  it("filtra por status e tipo", () => {
    const items = [
      item({ id: "1", stageId: "s1", contentType: "Reels" }),
      item({ id: "2", stageId: "s2", contentType: "Reels" }),
      item({ id: "3", stageId: "s1", contentType: "Carrossel" }),
    ];
    expect(filterScriptItems(items, { stageIds: ["s1"], contentType: "" }).map((i) => i.id)).toEqual(["1", "3"]);
    expect(filterScriptItems(items, { stageIds: ["s1", "s2"], contentType: "Reels" }).map((i) => i.id)).toEqual(["1", "2"]);
  });

  it("detecta ausência de roteiro (vazio ou só espaços)", () => {
    expect(hasScript(item({ script: "  \n " }))).toBe(false);
    expect(hasScript(item({ script: "Cena 1" }))).toBe(true);
  });

  it("nome do arquivo", () => {
    expect(buildScriptsFileName("Clínica São João & Filhos", "2026-12-01", "2026-12-31")).toBe(
      "roteiros-clinica-sao-joao-filhos-2026-12-01-2026-12-31.pdf",
    );
  });

  it("sanitiza para a fonte do PDF preservando acentos e quebras de linha", () => {
    expect(sanitizeForPdf("Ação — “olá”\r\nlinha 2 🎬")).toBe("Ação — “olá”\nlinha 2 ");
  });
});
