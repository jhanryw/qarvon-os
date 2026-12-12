import { Document, Page, Text, View, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import { formatBrDate, sanitizeForPdf, type ScriptItem } from "@/lib/production/scripts";

// PDF de roteiros para a equipe de gravação. @react-pdf/renderer já é a
// biblioteca do projeto (contratos). Gerado sob demanda, nunca armazenado.
const ACCENT = "#4f46e5";
const styles = StyleSheet.create({
  page: { paddingTop: 48, paddingBottom: 56, paddingHorizontal: 48, fontSize: 10, fontFamily: "Helvetica", lineHeight: 1.45, color: "#1f2937" },
  brand: { fontSize: 9, letterSpacing: 2, color: ACCENT, fontFamily: "Helvetica-Bold" },
  title: { fontSize: 20, fontFamily: "Helvetica-Bold", marginTop: 4 },
  client: { fontSize: 12, marginTop: 4 },
  meta: { fontSize: 9, color: "#6b7280", marginTop: 2 },
  rule: { borderBottomWidth: 2, borderBottomColor: ACCENT, marginTop: 10, marginBottom: 16 },
  item: { marginBottom: 18, paddingTop: 10, borderTopWidth: 0.75, borderTopColor: "#d1d5db" },
  itemTitle: { fontSize: 12, fontFamily: "Helvetica-Bold" },
  itemMeta: { fontSize: 9, color: "#6b7280", marginTop: 2, marginBottom: 6 },
  label: { fontSize: 8, fontFamily: "Helvetica-Bold", color: ACCENT, marginTop: 6, marginBottom: 2 },
  empty: { fontStyle: "italic", color: "#9ca3af" },
  footer: { position: "absolute", bottom: 24, left: 48, right: 48, flexDirection: "row", justifyContent: "space-between", fontSize: 8, color: "#9ca3af" },
});

function Lines({ text }: { text: string }) {
  return (
    <>
      {sanitizeForPdf(text)
        .split("\n")
        .map((line, i) => (
          <Text key={i}>{line === "" ? " " : line}</Text>
        ))}
    </>
  );
}

export interface ScriptsPdfInput {
  clientName: string;
  from: string;
  to: string;
  items: ScriptItem[];
}

function ScriptsDocument({ clientName, from, to, items }: ScriptsPdfInput) {
  return (
    <Document title={sanitizeForPdf(`Roteiros de Conteúdo - ${clientName}`)} author="Qarvon Media">
      <Page size="A4" style={styles.page}>
        <View>
          <Text style={styles.brand}>QARVON MEDIA</Text>
          <Text style={styles.title}>Roteiros de Conteúdo</Text>
          <Text style={styles.client}>{sanitizeForPdf(clientName)}</Text>
          <Text style={styles.meta}>
            Período: {formatBrDate(from)} a {formatBrDate(to)} · {items.length}{" "}
            {items.length === 1 ? "conteúdo" : "conteúdos"}
          </Text>
          <View style={styles.rule} />
        </View>

        {items.map((item, index) => (
          <View key={item.id} style={styles.item}>
            {/* Cabeçalho + início do corpo nunca ficam isolados no fim da página. */}
            <View wrap={false} minPresenceAhead={90}>
              <Text style={styles.itemTitle}>
                {index + 1}. {sanitizeForPdf(item.title)}
              </Text>
              <Text style={styles.itemMeta}>
                Publicação: {formatBrDate(item.publishDate)}
                {item.contentType ? ` · Formato: ${sanitizeForPdf(item.contentType)}` : ""}
              </Text>
            </View>
            {item.description?.trim() ? (
              <View>
                <Text style={styles.label}>DESCRIÇÃO</Text>
                <Lines text={item.description} />
              </View>
            ) : null}
            <Text style={styles.label}>ROTEIRO</Text>
            {item.script?.trim() ? (
              <Lines text={item.script} />
            ) : (
              <Text style={styles.empty}>Roteiro não informado</Text>
            )}
          </View>
        ))}

        <View style={styles.footer} fixed>
          <Text>Qarvon Media · {sanitizeForPdf(clientName)}</Text>
          <Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function renderScriptsPdf(input: ScriptsPdfInput): Promise<Buffer> {
  return renderToBuffer(<ScriptsDocument {...input} />);
}
