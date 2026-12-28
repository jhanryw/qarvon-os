"""Planilha de contingência (diagnóstico, score, simulador, preço, registro) com fórmulas."""
import pathlib
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.worksheet.datavalidation import DataValidation
OUT = pathlib.Path(__file__).resolve().parent.parent / "qarvon-contingencia.xlsx"
H = Font(bold=True, color="FFFFFF"); HF = PatternFill("solid", fgColor="23364A"); IN = PatternFill("solid", fgColor="FFF4D6")
wb = Workbook()

def sheet(title, rows, widths=(46, 22, 60)):
    ws = wb.create_sheet(title)
    for i, w in enumerate(widths): ws.column_dimensions["ABCDE"[i]].width = w
    for r, row in enumerate(rows, 1):
        for c, v in enumerate(row, 1):
            cell = ws.cell(r, c, v); cell.alignment = Alignment(wrap_text=True, vertical="top")
    for c in ws[1]: c.font = H; c.fill = HF
    return ws

def inputs(ws, *refs, fmt=None):
    for ref in refs:
        ws[ref].fill = IN
        if fmt: ws[ref].number_format = fmt

wb.remove(wb.active)
d = sheet("Diagnóstico", [["Campo", "Resposta", "Fonte (informado/comprovado/estimado)"]] + [[x] for x in [
    "Empresa / CNPJ", "Segmento (qualquer mercado)", "Nichos ou frentes", "Unidades e região", "Decisores", "Objetivo", "Faturamento (faixa)", "Ticket médio", "Margem",
    "Capacidade de venda/mês", "Verba possível", "Quem atende e em quanto tempo", "Campanhas / LP / CRM atuais", "Origem dos clientes", "Gargalos", "Urgência", "Objeções", "Consentimentos", "Fontes", "Pendências"]])
for r in range(2, 22): inputs(d, f"B{r}")

crit = [("Capacidade financeira", 25), ("Operação comercial", 20), ("Economia unitária", 15), ("Autoridade", 10), ("Urgência", 10), ("Capacidade de entrega", 10), ("Comprometimento", 10)]
s = sheet("Score", [["Critério", "Nota (0 a 3)", "Peso", "Pontos"]] + [[n, None, w, f"=IF(B{i}=\"\",0,C{i}*B{i}/3)"] for i, (n, w) in enumerate(crit, 2)] + [
    ["Impedimento crítico? (S/N)", "N"], ["Decisor ausente? (S/N)", "N"], ["Pontuação", "=ROUND(SUM(D2:D8),1)"],
    ["Classificação", '=IF(B9="S","Impedido",IF(B10="S","Pendente: decisor",IF(B11>=80,"Prioridade",IF(B11>=60,"Qualificado",IF(B11>=40,"Investigar","Baixa prioridade")))))']], (38, 22, 10, 12))
dv = DataValidation(type="whole", operator="between", formula1="0", formula2="3", allow_blank=True, showErrorMessage=True); s.add_data_validation(dv); dv.add("B2:B8")
inputs(s, *[f"B{i}" for i in range(2, 11)])

m = sheet("Simulador", [["Entrada ou resultado", "Valor", "Observação"],
    ["Mídia por mês (M)"], ["Gestão por mês (A)"], ["Custos extras (E)", 0], ["Custo por lead (CPL)"], ["Conversão lead→venda (0 a 1)"], ["Capacidade de vendas (K)", None, "vazio = desconhecida"],
    ["Ticket médio (T)"], ["Margem por venda (0 a 1)"], ["Meta de vendas (opcional)"],
    ["Leads", '=IF(AND(ISNUMBER(B2),N(B5)>0),B2/B5,"N/D")'],
    ["Vendas potenciais", '=IF(AND(ISNUMBER(B11),ISNUMBER(B6)),B11*B6,"N/D")'],
    ["Vendas esperadas (limitadas)", '=IF(ISNUMBER(B12),IF(ISNUMBER(B7),MIN(B12,B7),B12),"N/D")', "sem capacidade informada: sinalizar"],
    ["Receita projetada", '=IF(AND(ISNUMBER(B13),ISNUMBER(B8)),B13*B8,"N/D")'],
    ["Investimento total", '=IF(AND(ISNUMBER(B2),ISNUMBER(B3)),B2+B3+N(B4),"N/D")'],
    ["Contribuição incremental", '=IF(AND(ISNUMBER(B14),ISNUMBER(B9),ISNUMBER(B15)),B14*B9-B15,"N/D")'],
    ["CAC de mídia", '=IF(N(B13)>0,B2/B13,"N/D")'], ["CAC total", '=IF(AND(N(B13)>0,ISNUMBER(B15)),B15/B13,"N/D")'],
    ["ROAS de mídia", '=IF(AND(N(B2)>0,ISNUMBER(B14)),B14/B2,"N/D")'], ["ROI de contribuição", '=IF(AND(N(B15)>0,ISNUMBER(B16)),B16/B15,"N/D")'],
    ["Vendas mínimas para empatar", '=IF(AND(ISNUMBER(B15),N(B8)*N(B9)>0),ROUNDUP(B15/(B8*B9)-0.000000001,0),"N/D")'],
    ["Viável na capacidade?", '=IF(AND(ISNUMBER(B21),ISNUMBER(B7)),IF(B21<=B7,"Sim","NÃO"),"N/D")'],
    ["Mídia teórica para a meta", '=IF(AND(ISNUMBER(B10),N(B6)>0,ISNUMBER(B5)),IF(AND(ISNUMBER(B7),B10>B7),"Acima da capacidade",B10/B6*B5),"N/D")'],
    ["CPL limite", '=IF(AND(N(B11)>0,ISNUMBER(B16)),(B13*B8*B9-B3-N(B4))/B11,"N/D")', "vale com volume, conversão e capacidade mantidos"],
    ["Aviso", "Projeção, não é garantia."]])
inputs(m, "B2","B3","B4","B5","B7","B8","B10"); inputs(m, "B6", "B9", fmt="0%")

p = sheet("Preço", [["Item (interno — não enviar)", "Valor", "Observação"],
    ["Mensalidade regular"], ["Meses", 6], ["Implantação", 0], ["Desconto", 0, "exige contrapartida"], ["Crédito de Setup", 0], ["Sinal", 0],
    ["Impostos (0 a 1)"], ["Gateway (0 a 1)"], ["Custos diretos por mês"], ["Horas do fundador/mês"], ["Valor da hora"], ["Custo da implantação"], ["Margem-alvo", 0.7],
    ["Preço regular total", "=B2*B3+B4"], ["Contrato (TCV)", "=B15-B5-B6"], ["Mensal equivalente", "=(B16-B4)/B3"],
    ["Custo direto total", '=IF(COUNT(B8:B13)=6,(B10+B11*B12)*B3+B13,"N/D: preencher custos")'],
    ["Margem de contribuição", '=IF(AND(ISNUMBER(B18),B16>0),(B16*(1-B8-B9)-B18)/B16,"N/D")'],
    ["Preço mínimo", '=IF(ISNUMBER(B18),IF(1-B8-B9-B14>0,B18/(1-B8-B9-B14),"Sem preço possível"),"N/D")'],
    ["Desconto máximo", '=IF(ISNUMBER(B20),MAX(0,B15-B20),"N/D")'],
    ["Situação", '=IF(NOT(ISNUMBER(B19)),"Incompleto",IF(OR(B19<B14,B17<1500),"BLOQUEADO: revisar ou registrar exceção","OK"))', "piso de 1.500 vale para o Performance"]])
inputs(p, "B2","B3","B4","B5","B6","B7","B10","B11","B12","B13"); inputs(p, "B8","B9","B14", fmt="0%")
for r in (19,): p[f"B{r}"].number_format = "0.0%"
reg = sheet("Condições", [["Data", "Cliente", "Versão", "Total", "Forma", "Condição e contrapartida", "Validade", "Exceção aprovada", "Status", "Motivo de perda"]], (14, 30, 8, 14, 16))
for i, w in enumerate([14, 30, 8, 14, 16, 36, 14, 24, 14, 24]): reg.column_dimensions["ABCDEFGHIJ"[i]].width = w
wb.save(OUT)
