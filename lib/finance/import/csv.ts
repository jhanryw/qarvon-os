// Leitura de CSV e formatos brasileiros. Puro. Um futuro leitor de extrato
// (CSV bancário ou OFX) só precisa devolver o mesmo { headers, rows }.
export const MAX_FILE_CHARS = 512_000;
export const MAX_ROWS = 1000;

export interface Table {
  headers: string[];
  rows: string[][];
}

export function parseCsv(text: string): Table {
  const source = text.replace(/^﻿/, "");
  const first = source.slice(0, source.indexOf("\n") + 1 || source.length);
  const delimiter = first.split(";").length >= first.split(",").length ? ";" : ",";
  const records: string[][] = [];
  let record: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (source[i + 1] === '"') cell += source[++i];
      else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === delimiter) {
      record.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && source[i + 1] === "\n") i++;
      record.push(cell);
      records.push(record);
      record = [];
      cell = "";
    } else cell += c;
  }
  if (quoted) throw new Error("Aspas sem fechamento no arquivo.");
  if (cell !== "" || record.length) records.push([...record, cell]);
  const filled = records.map((r) => r.map((v) => v.trim())).filter((r) => r.some(Boolean));
  return { headers: filled[0] ?? [], rows: filled.slice(1) };
}

// "1.234,56", "R$ 1.234,56", "-50,00", "1234.56". "1.234" é milhar.
export function parseMoney(value: string): number | null {
  const v = value.replace(/R\$|\s/g, "");
  let normalized: string;
  if (/^-?(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(v)) normalized = v.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d+\.\d{1,2}$/.test(v)) normalized = v;
  else return null;
  const n = Number(normalized);
  return Math.abs(n) <= 999_999_999_999 ? n : null;
}

// dd/mm/aaaa ou aaaa-mm-dd, só datas que existem
export function parseDate(value: string): string | null {
  const br = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!br && !iso) return null;
  const [y, m, d] = br ? [br[3], br[2], br[1]] : [iso![1], iso![2], iso![3]];
  const result = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const date = new Date(`${result}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(result) && +y >= 2000 && +y <= 2100 ? result : null;
}

// Célula que começaria uma fórmula no Excel/Sheets ganha apóstrofo.
export function csvCell(value: string | number): string {
  const text = String(value);
  const safe = typeof value === "string" && /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return /[";\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(rows: Array<Array<string | number>>): string {
  return "﻿" + rows.map((r) => r.map(csvCell).join(";")).join("\r\n") + "\r\n";
}
