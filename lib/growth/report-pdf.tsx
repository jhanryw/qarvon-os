import { Document, Page, Text, View, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import type { ReportModel } from "@/lib/growth/report";

const ACCENT = "#1fc2a9";
const s = StyleSheet.create({
  page: { padding: 40, fontSize: 9, fontFamily: "Helvetica", lineHeight: 1.35, color: "#111" },
  band: { backgroundColor: ACCENT, color: "#fff", padding: 10, marginBottom: 12 },
  brand: { fontSize: 9, fontWeight: 700, letterSpacing: 1 },
  title: { fontSize: 15, fontWeight: 700, marginTop: 2 },
  meta: { fontSize: 8, marginTop: 2 },
  h: { fontSize: 11, fontWeight: 700, marginTop: 12, marginBottom: 4, color: "#0b6b5c" },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderColor: "#ccc", paddingVertical: 2 },
  cell: { flex: 1 }, cellWide: { flex: 2 },
  small: { fontSize: 8, color: "#444" },
  footer: { position: "absolute", bottom: 20, left: 40, right: 40, fontSize: 7, color: "#666", textAlign: "center" },
});

function Table({ header, rows }: { header?: string[]; rows: string[][] }) {
  return (
    <View>
      {header && <View style={s.row}>{header.map((h, i) => <Text key={i} style={[i === 0 ? s.cellWide : s.cell, { fontWeight: 700 }]}>{h}</Text>)}</View>}
      {rows.map((r, i) => <View key={i} style={s.row} wrap={false}>{r.map((c, j) => <Text key={j} style={j === 0 ? s.cellWide : s.cell}>{c}</Text>)}</View>)}
    </View>
  );
}

function ReportDocument({ m }: { m: ReportModel }) {
  const list = (items: string[]) => items.map((t, i) => <Text key={i} style={{ marginBottom: 2 }}>• {t}</Text>);
  return (
    <Document title={m.title} author="Qarvon Media">
      <Page size="A4" style={s.page}>
        <View style={s.band}><Text style={s.brand}>QARVON MEDIA</Text><Text style={s.title}>Diagnóstico de crescimento — {m.company}</Text><Text style={s.meta}>{m.title} · {m.date} · revisão {m.revision}</Text></View>
        <Text style={s.h}>Diagnóstico</Text>{list(m.diagnosis)}
        <Text style={s.h}>Resumo</Text><Table rows={m.summary.map(([a, b]) => [a, b])} />
        <Text style={s.h}>Funil projetado (cenário Base)</Text><Table rows={m.funnel.map(([a, b]) => [a, b])} />
        <Text style={s.h}>Cenários</Text><Table header={m.scenarioTable.header} rows={m.scenarioTable.rows} /><Text style={s.small}>{m.differences}</Text>
        <Text style={s.h}>Capacidade operacional</Text>{list(m.capacity.length ? m.capacity : ["Não informada."])}
        <Text style={s.h}>CAC, margem e viabilidade (cenário Base)</Text><Table rows={m.economics.map(([a, b]) => [a, b])} />
        <Text style={s.h}>Premissas utilizadas</Text><Table header={["Premissa", "Conservador", "Base", "Otimista"]} rows={m.assumptions.map((a) => [a.label, ...a.values])} />
        <Text style={s.h}>Gargalos e alavancas</Text>{list(m.levers)}
        <Text style={s.h}>Fontes dos benchmarks</Text>{list(m.sources)}
        <Text style={s.h}>{m.recommendationsTitle}</Text>{m.recommendations.length ? list(m.recommendations) : <Text style={s.small}>Nenhuma recomendação registrada.</Text>}
        <Text style={s.h}>Ressalvas</Text>{list(m.caveats)}
        <Text style={s.footer} fixed render={({ pageNumber, totalPages }) => `Qarvon Media · projeção, não garantia de resultado · motor ${m.engineVersion} · página ${pageNumber}/${totalPages}`} />
      </Page>
    </Document>
  );
}

export async function renderGrowthReportPdf(m: ReportModel): Promise<Buffer> {
  return renderToBuffer(<ReportDocument m={m} />);
}
