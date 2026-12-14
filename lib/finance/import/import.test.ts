import { describe, expect, it } from "vitest";
import { parseCsv, parseDate, parseMoney, toCsv } from "@/lib/finance/import/csv";
import { guessMapping, validateImport, type Lookups } from "@/lib/finance/import/validate";

const lookups: Lookups = {
  today: "2026-12-14",
  categories: [{ id: "cat", name: "Softwares e assinaturas", kind: "EXPENSE", active: true }, { id: "rec", name: "Consultoria", kind: "REVENUE", active: true }],
  clients: [{ id: "cli", name: "Açaí Bom", internal: false }, { id: "int", name: "Santtorini", internal: true }],
  accounts: [{ id: "acc", name: "Banco", active: true, hasOpening: false }],
  titles: [{ type: "EXPENSE", amount: 10, dueDate: "2026-12-10", description: "Já existe" }],
  contracts: [{ clientId: "cli", starts_at: "2026-01-01", ends_at: null }],
  ltv: [],
};
const run = (kind: Parameters<typeof validateImport>[0], csv: string, fixes = {}) => {
  const table = parseCsv(csv);
  return validateImport(kind, table, guessMapping(kind, table.headers), lookups, fixes);
};

describe("CSV e formatos brasileiros", () => {
  it("lê ; ou , com aspas e BOM", () => {
    expect(parseCsv('﻿a;b\r\n"x;y";"z""w"\r\n').rows).toEqual([["x;y", 'z"w']]);
    expect(parseCsv("a,b\n1,2\n").rows).toEqual([["1", "2"]]);
    expect(() => parseCsv('a\n"sem fim')).toThrow();
  });
  it("moeda", () => {
    expect(["1.234,56", "R$ 1.234,56", "1234,5", "1234.56", "1.234", "-50,00"].map(parseMoney)).toEqual([1234.56, 1234.56, 1234.5, 1234.56, 1234, -50]);
    expect(["1,234.56", "abc", "1.23.4", "10,999"].map(parseMoney)).toEqual([null, null, null, null]);
  });
  it("data", () => {
    expect([parseDate("31/01/2027"), parseDate("2027-02-28"), parseDate("30/02/2027"), parseDate("01/13/2027")]).toEqual(["2027-01-31", "2027-02-28", null, null]);
  });
  it("neutraliza fórmulas na exportação", () => {
    expect(toCsv([["=1+1", "@x", "+2", -5]])).toBe("﻿'=1+1;'@x;'+2;-5\r\n");
  });
});

describe("validação", () => {
  const head = "tipo;descricao;valor;competencia;vencimento;categoria;cliente;conta;data_pagamento\n";
  it("separa válidos, inválidos e duplicados", () => {
    const { rows, unknown } = run("ENTRIES", head +
      "despesa;Novo;10,00;01/12/2026;10/12/2026;softwares e assinaturas;;Banco;10/12/2026\n" +
      "despesa;já existe;10,00;01/12/2026;10/12/2026;Softwares e assinaturas\n" +
      "despesa;Novo;10,00;01/12/2026;10/12/2026;Softwares e assinaturas\n" +
      "despesa;X;abc;01/12/2026;10/12/2026;Inexistente\n" +
      "receita;Y;5,00;01/12/2026;10/12/2026;Consultoria;Santtorini\n" +
      "receita;Z;5,00;01/12/2026;10/12/2026;Consultoria;acai bom\n" +
      "despesa;W;5,00;01/12/2026;10/12/2026;Softwares e assinaturas;;Banco\n");
    expect(rows.map((r) => r.status)).toEqual(["VALID", "DUPLICATE", "DUPLICATE", "INVALID", "INVALID", "DUPLICATE", "INVALID"]);
    expect(rows[0].payload).toMatchObject({ row: 2, account_id: "acc", paid_at: "2026-12-10" });
    expect(unknown.category).toEqual(["Inexistente"]);
  });
  it("aceita correção de vínculo sem criar cadastro", () => {
    const csv = head + "despesa;A;1,00;01/12/2026;10/12/2026;Sistemas\n";
    expect(run("ENTRIES", csv).rows[0].status).toBe("INVALID");
    expect(run("ENTRIES", csv, { category: { Sistemas: "cat" } }).rows[0].status).toBe("VALID");
  });
  it("antigos exigem competência anterior a 2027", () => {
    expect(run("OLD_TITLES", head + "despesa;A;1,00;01/01/2027;10/01/2027;Softwares e assinaturas\n").rows[0].status).toBe("INVALID");
  });
  it("LTV e abertura não repetem cliente nem conta", () => {
    expect(run("LTV", "cliente;valor;origem\nAçaí Bom;100;x\nAçaí Bom;200;x\nSanttorini;1;x\n").rows.map((r) => r.status)).toEqual(["VALID", "INVALID", "INVALID"]);
    expect(run("OPENING_BALANCES", "conta;saldo\nBanco;-10,00\nBanco;5\n").rows.map((r) => r.status)).toEqual(["VALID", "INVALID"]);
  });
});
