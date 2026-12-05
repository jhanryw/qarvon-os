import { Document, Page, Text, View, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import type { RenderedSection } from "@/lib/contracts/render";

// Geração de PDF da minuta (Fase 6). @react-pdf/renderer escolhido por ser
// puro JS (sem Chromium/headless browser — mais simples de manter num
// Supabase self-hosted) e adequado a documento de texto estruturado como
// um contrato (CLAUDE.md §13/§17).
const styles = StyleSheet.create({
  page: { padding: 48, fontSize: 10, fontFamily: "Helvetica", lineHeight: 1.4 },
  title: { fontSize: 14, fontWeight: 700, marginBottom: 16, textAlign: "center" },
  heading: { fontSize: 11, fontWeight: 700, marginTop: 14, marginBottom: 4 },
  body: { fontSize: 10, textAlign: "justify" },
});

function ContractDocument({ title, sections }: { title: string; sections: RenderedSection[] }) {
  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <Text style={styles.title}>{title}</Text>
        {sections.map((section, index) => (
          <View key={index}>
            <Text style={styles.heading}>{section.heading}</Text>
            {section.body.split("\n").map((line, lineIndex) => (
              <Text key={lineIndex} style={styles.body}>
                {line || " "}
              </Text>
            ))}
          </View>
        ))}
      </Page>
    </Document>
  );
}

export async function renderContractPdf(title: string, sections: RenderedSection[]): Promise<Buffer> {
  return renderToBuffer(<ContractDocument title={title} sections={sections} />);
}
