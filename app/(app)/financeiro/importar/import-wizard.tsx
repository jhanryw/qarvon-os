"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { MAX_FILE_CHARS, parseCsv, toCsv, type Table } from "@/lib/finance/import/csv";
import { guessMapping, IMPORT_KINDS, type Fixes, type FixKind, type ImportKind } from "@/lib/finance/import/validate";
import { confirmImportAction, previewImportAction, revertImportAction, type PreviewResult } from "@/lib/finance/import/actions";

export interface Batch {
  id: string;
  kind: ImportKind;
  file_name: string;
  row_count: number;
  status: "APPLIED" | "REVERTED";
  created_at: string;
  items: Array<{ row_number: number; outcome: string | null }>;
}

type Preview = Extract<PreviewResult, { status: "success" }>;
const FIX_LABEL: Record<FixKind, string> = { category: "Categoria", client: "Cliente", account: "Conta" };
const STATUS_LABEL = { VALID: "Válido", INVALID: "Inválido", DUPLICATE: "Possível duplicidade" } as const;

function download(name: string, rows: Array<Array<string | number>>) {
  const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  link.click();
  URL.revokeObjectURL(url);
}

export function ImportWizard({ batches }: { batches: Batch[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [kind, setKind] = useState<ImportKind>("ENTRIES");
  const [file, setFile] = useState<{ name: string; content: string; table: Table } | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [fixes, setFixes] = useState<Fixes>({});
  const [preview, setPreview] = useState<Preview | null>(null);
  const [include, setInclude] = useState<number[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<string | null>(null);
  const [reverting, setReverting] = useState<Batch | null>(null);
  const spec = IMPORT_KINDS[kind];

  function reset() {
    setPreview(null);
    setInclude([]);
    setConfirmed(false);
    setError(null);
  }

  async function readFile(input: File | undefined) {
    reset();
    setReport(null);
    setFile(null);
    setFixes({});
    if (!input) return;
    if (input.size > MAX_FILE_CHARS) return setError("Arquivo acima do limite de 500 KB.");
    const bytes = await input.arrayBuffer();
    let content: string;
    try {
      content = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      content = new TextDecoder("windows-1252").decode(bytes); // CSV salvo pelo Excel
    }
    try {
      const table = parseCsv(content);
      setFile({ name: input.name, content, table });
      setMapping(guessMapping(kind, table.headers));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const request = () => ({ kind, fileName: file!.name, content: file!.content, mapping, fixes, includeDuplicates: include });

  function validate() {
    reset();
    startTransition(async () => {
      const result = await previewImportAction(request());
      if (result.status === "error") setError(result.message);
      else setPreview(result);
    });
  }

  function confirm() {
    startTransition(async () => {
      const result = await confirmImportAction(request());
      if (result.status === "error") return setError(result.message);
      setReport(`Lote ${result.batchId.slice(0, 8)} concluído: ${result.imported} linha(s) importada(s), ${result.skipped} ignorada(s).`);
      reset();
      setFile(null);
      router.refresh();
    });
  }

  const count = (status: keyof typeof STATUS_LABEL) => preview?.rows.filter((r) => r.status === status).length ?? 0;
  const toImport = count("VALID") + include.length;
  const missing = spec.fields.filter((f) => f.required && !mapping[f.key]);

  return (
    <div className="space-y-6 text-sm">
      {error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">{error}</p>}
      {report && <p role="status" className="rounded-md border border-border px-3 py-2 text-foreground">{report}</p>}

      <section className="space-y-2">
        <h2 className="font-semibold text-foreground">1. Tipo de importação</h2>
        <Select aria-label="Tipo de importação" value={kind} onChange={(e) => { setKind(e.target.value as ImportKind); setFile(null); reset(); }}>
          {Object.entries(IMPORT_KINDS).map(([value, k]) => (
            <option key={value} value={value}>{k.label}</option>
          ))}
        </Select>
        <p className="text-foreground-muted">{spec.help}</p>
        <Button type="button" variant="secondary" onClick={() => download(`modelo-${kind.toLowerCase()}.csv`, [spec.fields.map((f) => f.key), spec.fields.map((f) => f.example)])}>
          Baixar modelo CSV
        </Button>
      </section>

      <section className="space-y-2">
        <h2 className="font-semibold text-foreground">2. Arquivo</h2>
        <input key={kind} type="file" accept=".csv,text/csv" aria-label="Arquivo CSV" onChange={(e) => void readFile(e.target.files?.[0])} />
        <p className="text-foreground-muted">Até 1.000 linhas e 500 KB. Datas dd/mm/aaaa; valores 1.234,56. Apague a linha de exemplo do modelo.</p>
      </section>

      {file && (
        <section className="space-y-2">
          <h2 className="font-semibold text-foreground">3. Colunas e pré-visualização</h2>
          <div className="grid gap-2 sm:grid-cols-3">
            {spec.fields.map((f) => (
              <label key={f.key} className="text-foreground-secondary">
                {f.label}{f.required && " *"}
                <Select value={mapping[f.key] ?? ""} onChange={(e) => { setMapping({ ...mapping, [f.key]: e.target.value }); reset(); }}>
                  <option value="">Não importar</option>
                  {file.table.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                </Select>
              </label>
            ))}
          </div>
          <div className="overflow-x-auto rounded-md border border-border">
            <table className="w-full text-xs">
              <thead>
                <tr>{file.table.headers.map((h, i) => <th key={i} className="px-2 py-1 text-left">{h}</th>)}</tr>
              </thead>
              <tbody>
                {file.table.rows.slice(0, 5).map((row, i) => (
                  <tr key={i} className="border-t border-border-subtle">{row.map((c, j) => <td key={j} className="px-2 py-1">{c}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-foreground-muted">{file.table.rows.length} linha(s) no arquivo.</p>
          <Button type="button" disabled={pending || missing.length > 0} onClick={validate}>Validar</Button>
        </section>
      )}

      {preview && (
        <section className="space-y-3">
          <h2 className="font-semibold text-foreground">4. Validação e duplicidades</h2>
          <p className="text-foreground">
            {count("VALID")} válido(s) · {count("INVALID")} inválido(s) · {count("DUPLICATE")} possível(is) duplicidade(s)
          </p>
          {preview.alreadyImported && <p role="alert" className="text-red-700">Este arquivo já foi importado.</p>}

          {(Object.keys(FIX_LABEL) as FixKind[]).flatMap((fix) =>
            preview.unknown[fix].map((name) => (
              <label key={fix + name} className="flex flex-wrap items-center gap-2 text-foreground">
                {FIX_LABEL[fix]} &quot;{name}&quot; →
                <Select className="w-auto" value={fixes[fix]?.[name] ?? ""} onChange={(e) => {
                  const next = { ...fixes[fix] };
                  if (e.target.value) next[name] = e.target.value;
                  else delete next[name];
                  setFixes({ ...fixes, [fix]: next });
                }}>
                  <option value="">Escolha um cadastro existente</option>
                  {preview.options[fix].map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </Select>
              </label>
            )),
          )}
          {Object.values(preview.unknown).some((l) => l.length) && (
            <Button type="button" variant="secondary" disabled={pending} onClick={validate}>Aplicar correções e validar</Button>
          )}

          <ul className="max-h-80 space-y-1 overflow-y-auto rounded-md border border-border p-2">
            {preview.rows.filter((r) => r.status !== "VALID").map((r) => (
              <li key={r.row} className="flex items-start gap-2">
                {r.status === "DUPLICATE" && (
                  <input type="checkbox" aria-label={`Importar a linha ${r.row} mesmo assim`} checked={include.includes(r.row)}
                    onChange={(e) => { setInclude(e.target.checked ? [...include, r.row] : include.filter((n) => n !== r.row)); setConfirmed(false); }} />
                )}
                <span className={r.status === "INVALID" ? "text-red-700" : "text-amber-800"}>
                  Linha {r.row} · {STATUS_LABEL[r.status]} · {r.summary}: {r.messages.join(" ")}
                </span>
              </li>
            ))}
          </ul>
          {count("INVALID") + count("DUPLICATE") > 0 && (
            <Button type="button" variant="ghost" onClick={() => download("erros-importacao.csv", [["linha", "situacao", "registro", "mensagem"], ...preview.rows.filter((r) => r.status !== "VALID").map((r) => [r.row, STATUS_LABEL[r.status], r.summary, r.messages.join(" ")])])}>
              Baixar relatório de erros
            </Button>
          )}

          <h2 className="font-semibold text-foreground">5. Confirmação</h2>
          <label className="flex items-center gap-2 text-foreground">
            <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
            Confirmo a importação de {toImport} linha(s). Inválidas e duplicidades não marcadas serão ignoradas.
          </label>
          <Button type="button" disabled={pending || !confirmed || toImport === 0 || preview.alreadyImported} onClick={confirm}>
            {pending ? "Processando..." : "Importar"}
          </Button>
        </section>
      )}

      <section>
        <h2 className="mb-2 font-semibold text-foreground">Lotes</h2>
        {batches.length === 0 && <p className="text-foreground-muted">Nenhuma importação ainda.</p>}
        <ul className="space-y-1">
          {batches.map((b) => {
            const kept = b.items.filter((i) => i.outcome?.startsWith("KEPT"));
            return (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle py-1">
                <span className="text-foreground">
                  {b.id.slice(0, 8)} · {new Date(b.created_at).toLocaleDateString("pt-BR")} · {IMPORT_KINDS[b.kind].label} · {b.file_name} · {b.row_count} linha(s)
                  {b.status === "REVERTED" && ` · revertido${kept.length ? `; mantidas as linhas ${kept.map((i) => i.row_number).join(", ")} (liquidadas ou alteradas)` : ""}`}
                </span>
                {b.status === "APPLIED" && <Button type="button" variant="ghost" onClick={() => setReverting(b)}>Reverter</Button>}
              </li>
            );
          })}
        </ul>
      </section>

      <ConfirmDialog
        open={reverting !== null}
        title="Reverter lote"
        description="Lançamentos sem liquidação são cancelados (nada é apagado). Liquidados ou alterados depois da importação são mantidos."
        confirmLabel="Reverter"
        pending={pending}
        onClose={() => setReverting(null)}
        onConfirm={() =>
          startTransition(async () => {
            const result = await revertImportAction(reverting!.id);
            setReverting(null);
            if (result.status === "error") return setError(result.message);
            setReport(`Reversão: ${result.reverted} revertida(s), ${result.kept} mantida(s).`);
            router.refresh();
          })
        }
      />
    </div>
  );
}
