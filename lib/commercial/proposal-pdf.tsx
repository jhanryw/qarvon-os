import path from "node:path";
import { Document, Page, Text, View, Image, StyleSheet, renderToBuffer } from "@react-pdf/renderer";
import type { ProposalModel } from "@/lib/commercial/proposal";

// Proposta em A4, 7 páginas, com a identidade ATUAL do sistema (app/globals.css e
// public/brand). Superfícies sólidas para imprimir bem. Helvetica é fonte padrão do PDF.
// As chaves descrevem o papel da cor, para a troca de identidade mexer só aqui.
const C = { dark: "#171717", text: "#171717", heading: "#0c6151", accent: "#1fc2a9", line: "#d4d4d8", soft: "#f3f4f6", muted: "#52525b", onDark: "#d4d4d8", white: "#ffffff" };
const LOGO = path.join(process.cwd(), "public/brand/qarvon-logo.png");
const s = StyleSheet.create({
  cover: { backgroundColor: C.dark, color: C.white, padding: 56, fontFamily: "Helvetica", justifyContent: "space-between" },
  page: { padding: 56, paddingBottom: 72, fontSize: 11, fontFamily: "Helvetica", color: C.text, lineHeight: 1.5 },
  logo: { width: 130, height: 65, marginLeft: -10 },
  big: { fontSize: 32, fontFamily: "Helvetica-Bold", lineHeight: 1.15 },
  h: { fontSize: 20, fontFamily: "Helvetica-Bold", lineHeight: 1.2, marginBottom: 10 },
  rule: { width: 40, height: 3, backgroundColor: C.accent, marginBottom: 18 },
  sub: { fontSize: 12, fontFamily: "Helvetica-Bold", marginTop: 14, marginBottom: 4, color: C.heading },
  card: { backgroundColor: C.soft, padding: 12, marginBottom: 8, borderRadius: 6 },
  row: { flexDirection: "row", justifyContent: "space-between", borderBottomWidth: 0.5, borderColor: C.line, paddingVertical: 5 },
  muted: { fontSize: 9, color: C.muted },
  footer: { position: "absolute", bottom: 28, left: 56, right: 56, fontSize: 8, color: C.muted, flexDirection: "row", justifyContent: "space-between" },
});

const brl = (n: number | null) => (n === null ? "N/D" : `R$ ${n.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`);
const num = (n: number | null) => (n === null ? "N/D" : String(Math.round(n * 10) / 10).replace(".", ","));
const pct = (n: number | null) => (n === null ? "N/D" : `${num(n * 100)}%`);
const date = (iso: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Fortaleza", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

function Sheet({ title, m, children }: { title: string; m: ProposalModel; children: React.ReactNode }) {
  return (
    <Page size="A4" style={s.page}>
      <Text style={s.h}>{title}</Text>
      <View style={s.rule} />
      {children}
      <View style={s.footer} fixed>
        <Text>Qarvon · {m.clientName} · versão {m.version}</Text>
        <Text render={({ pageNumber }) => `${pageNumber}`} />
      </View>
    </Page>
  );
}
const Row = ({ k, v }: { k: string; v: string }) => <View style={s.row} wrap={false}><Text>{k}</Text><Text style={{ fontFamily: "Helvetica-Bold" }}>{v}</Text></View>;
const Bullets = ({ items }: { items: string[] }) => <>{items.map((t) => <Text key={t} style={{ marginBottom: 3 }}>• {t}</Text>)}</>;

function Proposal({ m }: { m: ProposalModel }) {
  const sim = m.simulation;
  return (
    <Document title={`Proposta Qarvon — ${m.clientName}`} author="Qarvon">
      <Page size="A4" style={s.cover}>
        {/* eslint-disable-next-line jsx-a11y/alt-text -- Image do react-pdf, não é <img> */}
        <Image src={LOGO} style={s.logo} />
        <View>
          <Text style={{ fontSize: 12, color: C.onDark, marginBottom: 10 }}>Proposta personalizada · {m.solution}</Text>
          <Text style={s.big}>{m.clientName}</Text>
          <Text style={{ fontSize: 13, color: C.onDark, marginTop: 14 }}>{m.objective}</Text>
        </View>
        <Text style={{ fontSize: 9, color: C.onDark }}>Emitida em {date(m.issuedAt)} · válida até {date(m.validUntil)} · versão {m.version}</Text>
      </Page>

      <Sheet title="Onde estamos e a oportunidade" m={m}>
        {m.niches.length > 0 && <Text style={s.muted}>Mercado: {m.niches.join(", ")}</Text>}
        <Text style={s.sub}>Objetivo</Text><Text>{m.objective}</Text>
        <Text style={s.sub}>Diagnóstico resumido</Text><Text>{m.diagnosisSummary}</Text>
      </Sheet>

      <Sheet title="Estratégia e escopo" m={m}>
        <Text style={{ marginBottom: 10 }}>Atrair oportunidades (Acquire), converter em negócios (Convert) e mensurar para evoluir (Track).</Text>
        {m.scope.map((i) => (
          <View key={i.name} style={s.card} wrap={false}>
            <Text style={{ fontFamily: "Helvetica-Bold" }}>{i.name}</Text>
            <Text>{i.description}</Text>
            <Text style={s.muted}>{i.limit}</Text>
          </View>
        ))}
      </Sheet>

      <Sheet title="Cronograma e entregas" m={m}>
        {m.recurring ? (
          <>
            <Text style={s.sub}>Primeiros 7 dias úteis</Text><Text>Briefing e reunião de início, plano, rastreamento, página e criativos, revisão e ativação. O prazo depende de acessos, materiais, aprovações e regras do setor.</Text>
            <Text style={s.sub}>Dias 1 a 30 — estruturação</Text><Text>Base de medição, primeiros testes e ajuste do atendimento.</Text>
            <Text style={s.sub}>Dias 31 a 60 — otimização</Text><Text>Testes de público, mensagem e funil; qualidade dos contatos.</Text>
            <Text style={s.sub}>Dias 61 a 90 — evolução</Text><Text>Consolidação do aprendizado e avaliação de expansão conforme caixa e capacidade.</Text>
            <Text style={[s.muted, { marginTop: 10 }]}>Os ciclos descrevem o trabalho, não prometem resultado em um prazo. Acompanhamento semanal, reunião mensal conforme escopo, atendimento em horário comercial com primeira resposta em até 4 horas úteis.</Text>
          </>
        ) : <Text>Projeto com escopo e entregas descritos na página anterior. Datas definidas no início, após acessos e materiais.</Text>}
      </Sheet>

      <Sheet title="Simulação de cenário" m={m}>
        {sim.available ? (
          <>
            <Row k="Mídia por mês (paga direto à plataforma)" v={brl(sim.mediaInvestment)} />
            <Row k="Custo por lead" v={brl(sim.cpl)} />
            <Row k="Conversão de lead em venda" v={pct(sim.conversionRate)} />
            <Row k="Ticket médio" v={brl(sim.avgTicket)} />
            <Row k="Margem por venda" v={pct(sim.contributionMargin)} />
            <Row k="Capacidade de vendas por mês" v={num(sim.capacitySales)} />
            <Text style={s.sub}>Projeção mensal</Text>
            <Row k="Leads" v={num(sim.leads)} />
            <Row k="Vendas" v={num(sim.sales)} />
            <Row k="Receita" v={brl(sim.revenue)} />
            <Row k="Investimento total" v={brl(sim.investment)} />
            <Row k="Contribuição após aquisição" v={brl(sim.netContribution)} />
            <Row k="Vendas para empatar" v={num(sim.breakEvenSales)} />
            {sim.overCapacity && <Text style={[s.muted, { marginTop: 8 }]}>A demanda projetada supera a capacidade informada; os valores respeitam o limite.</Text>}
          </>
        ) : <Text>Os dados necessários para simular ainda não foram confirmados. Faremos a leitura após o início, com números reais.</Text>}
        <Text style={[s.muted, { marginTop: 12 }]}>Premissas: {sim.source || "a confirmar"}. Projeção matemática, não é garantia de vendas, receita ou retorno.</Text>
      </Sheet>

      <Sheet title="Investimento" m={m}>
        <Text style={{ fontSize: 10, color: C.heading }}>{m.recurring ? `Investimento total em ${m.months} meses` : "Investimento total do projeto"}</Text>
        <Text style={[s.big, { marginBottom: 14 }]}>{brl(m.total)}</Text>
        {m.recurring && <Row k="Equivalente mensal" v={brl(m.mrr)} />}
        {m.setupFee > 0 && <Row k="Implantação (incluída no total)" v={brl(m.setupFee)} />}
        {m.condition && <><Row k="Valor regular" v={brl(m.condition.regularTotal)} /><Row k="Condição acordada" v={`- ${brl(m.condition.discount)}`} /><Text style={s.muted}>Contrapartida: {m.condition.reason}</Text></>}
        {m.credit > 0 && <Row k="Crédito de projeto anterior" v={`- ${brl(m.credit)}`} />}
        {m.signal > 0 && <Row k="Sinal (abatido do total)" v={brl(m.signal)} />}
        <Row k={`Parcelas${m.signal > 0 ? " após o sinal" : ""}`} v={`${m.schedule.length}x de ${brl(m.schedule[0])}`} />
        <Text style={s.sub}>Forma de pagamento</Text><Text>{m.paymentMethod || "A combinar."}</Text>
        <Text style={s.sub}>Validade</Text><Text>Até {date(m.validUntil)}.</Text>
        <Text style={s.sub}>Não está incluído</Text>
        <Bullets items={["Verba de mídia, paga pelo cliente às plataformas", "Domínio, hospedagem e ferramentas de terceiros, salvo se descritos no escopo", "Captação presencial, social media e design sob demanda", "Atendimento e fechamento de vendas pela Qarvon"]} />
      </Sheet>

      <Sheet title="Responsabilidades e próximos passos" m={m}>
        <Text style={s.sub}>Qarvon</Text><Bullets items={["Executar o escopo contratado e relatar o que foi feito", "Explicar resultados, limitações e próximos testes", "Proteger acessos e dados recebidos"]} />
        <Text style={s.sub}>Cliente</Text><Bullets items={["Fornecer acessos, materiais e aprovações no prazo", "Atender os contatos e registrar o andamento das vendas", "Responder pela prestação do serviço e pelas regras do próprio setor"]} />
        <Text style={s.sub}>Próximos passos</Text><Bullets items={["Confirmar a proposta", "Assinar o contrato, documento separado desta proposta", "Confirmar o pagamento", "Reunião de início"]} />
        <Text style={[s.muted, { marginTop: 14 }]}>Contas de anúncio e dados continuam sendo do cliente. As condições completas, inclusive prazo, rescisão e tratamento de dados, estão no contrato.</Text>
      </Sheet>
    </Document>
  );
}

export function renderProposalPdf(m: ProposalModel): Promise<Buffer> {
  return renderToBuffer(<Proposal m={m} />);
}
