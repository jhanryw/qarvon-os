"""Gera STATUS.md a partir das seções 13 e 16 do Plano Diretor. Atualize os dados abaixo e rode de novo."""
import pathlib, re, collections
HERE = pathlib.Path(__file__).resolve().parent
src = (HERE.parent/"00-master/Qarvon_Plano_Diretor_2027_v2.md").read_text()

# (prioridade, tipo, responsável, estado, caminho, pendência) — mesma ordem do Plano Diretor
F, C, J, CT = "Fundador", "Claude", "Jurídico", "Contador"
def i(p,t,r,e,path,pend,dep="—",h=None): return (p,t,r,e,path,pend,dep,h)
V="VALIDADO"; I="IMPLEMENTADO"; P="PRODUZIDO"; Q="PARCIAL"; H="PENDENTE HUMANO"; N="NÃO INICIADO"
cat="02-products/catalogo.md"; brand="01-brand/brandbook.md"; res="04-intelligence/nichos/"; desk="lib/commercial/; app/(app)/crm/[leadId]/comercial/"
deck="06-materials/"; sales="05-sales/"; ctr="07-contracts/"; onb="08-onboarding/"; acq="09-acquisition/"; crm="11-crm-interface/handoff-crm.md"
M = {
"01":[i("P0","Definição",F,V,cat,"—")]*12+[
 i("P0","Documento",F,P,cat+"; "+ctr+"minuta-contrato.md","Aprovar reajuste, adicionais e exceções",h=1),
 i("P0","Definição",F,V,cat+"; lib/commercial/score.ts","—")],
"02":[i("P0","Definição",F,V,"03-methodology/act.md","—")]*7+[
 i("P0","Marca",F,P,brand+"; 03-methodology/act-diagrama.svg; 01-brand/tokens.json","Escolher rota de logo",h=1)],
"03":[i("P0","Definição",F,V,"04-intelligence/README.md","—"),
 i("P0","Pesquisa",C,Q,res+"cirurgia-refrativa/dossie.md","Hipóteses [H] e lacunas [L] a confirmar em entrevistas",h=2),
 i("P0","Pesquisa",C,Q,res+"esquadrias-aluminio/dossie.md","Idem",h=2),
 i("P0","Pesquisa",C,Q,res+"cirurgia-plastica/dossie.md","Idem",h=2),
 i("P0","Pesquisa",F,Q,res,"Economia e capacidade reais só em entrevista/diagnóstico",h=2),
 i("P0","Pesquisa",C,Q,res,"Concorrência local não levantada por amostra",h=3),
 i("P0","Pesquisa",C,P,res,"Testar ângulos com mídia"),
 i("P0","Pesquisa",C,P,res,"Sem dados reais de funil"),
 i("P0","Compliance",J,Q,"04-intelligence/fontes-comuns.md","Revisão jurídica/CRM; políticas Google não verificadas",h=1),
 i("P0","Vendas",C,P,res+"; "+sales+"matriz-objecoes.md","Validar em calls"),
 i("P0","Vendas",C,P,sales+"ficha-pre-call.pdf","Preencher por prospect"),
 i("P2","Pesquisa",F,N,res,"Depois do lançamento",h=6)],
"04":[i("P0","Definição",F,V,desk,"—"),
 i("P0","Auditoria",C,P,"10-roadmap/AUDITORIA_OS.md","—"),
 i("P0","Código",C,I,desk,"Aplicar migration e testar no app hospedado","Migration 20270117100000",1),
 i("P0","Código",C,I,"lib/commercial/score.ts","Homologar","Migration",0.5),
 i("P0","Código",C,I,"lib/commercial/proposal.ts; lib/growth/engine.ts","Homologar","Migration",0.5),
 i("P0","Código",C,I,"crm/[leadId]/comercial/deal-form.tsx","Snapshot grava versão; testar em tela","Migration",0.5),
 i("P0","Código",C,I,"lib/commercial/pricing.ts; catalog.ts","Informar custos, impostos e taxas reais","Gateway e contador",1),
 i("P0","Código",C,I,"supabase/migrations/20270117100000_commercial_records.sql","Aplicação manual pelo proprietário","—",0.5),
 i("P0","Código",C,I,"lib/commercial/proposal-pdf.tsx; app/api/commercial/[id]/pdf","Conferir PDF no app","Migration",0.5),
 i("P1","Código",C,Q,"edit-lead-drawer.tsx (link)","Sem mudança automática de estágio; agenda e documentos usam módulos existentes",h=2),
 i("P0","Teste",F,Q,"lib/commercial/*.test.ts; supabase/tests/database/commercial_records.sql; 06-materials/qarvon-contingencia.xlsx","Fluxo em tela testado localmente (commercial.e2e.js, 21/21); falta homologar no app; fórmulas da planilha não recalculadas",h=2)],
"05":[i("P0","Definição",F,V,brand,"—")]*3+[
 i("P0","Material",F,P,deck+"apresentacao-master-18.pdf","Revisar; logo provisória",h=1),
 i("P0","Material",F,P,deck+"apresentacao-master-18.pptx; canva.md","Abrir no PowerPoint/Canva e conferir fontes",h=1),
 i("P0","Material",C,P,deck+"modulos-nicho-condicao-downsell.pptx","Variantes enxutas: um módulo por nicho",h=1),
 i("P1","Evidência",F,H,"—","Só o fundador tem cases e autorizações",h=3),
 i("P0","Código",C,I,"lib/commercial/proposal-pdf.tsx; "+deck+"proposta-exemplo-sintetico.pdf","Homologar"),
 i("P0","Código",C,I,"crm/[leadId]/comercial (modo apresentação)","Testar em tela","Migration",0.5),
 i("P0","Material",C,P,deck+"modulos-nicho-condicao-downsell.pptx","Aprovar condição decisor",h=0.5),
 i("P0","Teste",F,H,sales+"avaliacao-e-roleplays.md","Simular call completa",h=2)],
"06":[i("P0","Definição",F,V,sales+"playbook-50min.md","—")]*7+[
 i("P0","Vendas",C,P,sales+"ficha-pre-call.pdf","Revisar",h=0.5),
 i("P0","Vendas",C,P,sales+"playbook-50min.md","Ensaiar",h=1),
 i("P0","Vendas",C,P,res+"*/dossie.md (§14)","Ensaiar"),
 i("P0","Vendas",C,P,sales+"matriz-objecoes.md","Revisar",h=0.5),
 i("P0","Vendas",C,P,sales+"cartao-15-movimentos-A4.pdf","Imprimir",h=0.2),
 i("P0","Vendas",C,P,sales+"mensagens.md; pix-na-call.md","Aprovar tom",h=0.5),
 i("P0","Vendas",C,P,sales+"mensagens.md","Envio manual"),
 i("P0","Vendas",C,P,sales+"mensagens.md","Criar lembretes no calendário",h=0.5),
 i("P0","Operação",F,Q,"CRM existente (pipeline, lost_reasons)","Cadastrar etapas e motivos de perda no app",h=1),
 i("P1","Vendas",F,P,sales+"avaliacao-e-roleplays.md","Consentimento e ferramenta de gravação",h=1),
 i("P1","Operação",C,Q,acq+"painel-aquisicao.csv; app CRM dashboard","Sem painel dedicado novo",h=2),
 i("P0","Teste",F,H,sales+"avaliacao-e-roleplays.md","Três roleplays",h=3)],
"07":[i("P0","Definição",F,V,ctr,"—")]*4+[
 i("P0","Contrato",C,P,ctr+"minuta-contrato.md","Minuta não revisada",h=1),
 i("P0","Jurídico",J,H,ctr+"minuta-contrato.md","Contratar revisão",h=2),
 i("P0","Contrato",F,Q,ctr+"minuta-contrato.md","Aprovar hipóteses marcadas",h=0.5),
 i("P0","Pesquisa",C,Q,ctr+"gateway.md","Confirmar tarifas no painel (fontes divergem)",h=0.5),
 i("P0","Decisão",F,H,ctr+"gateway.md","Escolher e criar conta",h=1),
 i("P1","Auditoria",C,P,"10-roadmap/AUDITORIA_OS.md","Assinatura é externa; o OS só registra a referência"),
 i("P1","Código",C,N,ctr+"gateway.md","Contingência manual: link do gateway + lançamento no Financeiro","Conta no gateway",12),
 i("P1","Teste",C,N,ctr+"gateway.md","Sandbox após escolha","Conta no gateway",3),
 i("P0","Operação",C,P,ctr+"checklist-contratacao.md","Ensaiar",h=0.5),
 i("P0","Teste",F,H,ctr+"checklist-contratacao.md","Ensaio com dados sintéticos","Contrato e gateway",2)],
"08":[i("P2","CRM",F,N,crm,"Trilha separada; não bloqueia o lançamento","Acesso ao repositório/VPS do CRM")]*26,
"09":[i("P0","Definição",F,V,onb+"onboarding.md","—")]*3+[
 i("P0","Entrega",C,P,onb+"onboarding.md","Usar no primeiro cliente")]*4+[
 i("P1","Entrega",C,P,res+"; "+acq+"plano-midia.md","Alimentar com testes"),
 i("P1","Entrega",C,P,"03-methodology/act-diagrama.svg; "+deck,"Personalizar datas"),
 i("P1","Entrega",C,P,onb+"relatorios-e-cs.md","—"),
 i("P1","Entrega",C,P,onb+"relatorios-e-cs.md","Treinar"),
 i("P1","Entrega",C,P,onb+"relatorios-e-cs.md","Operação manual; sem automação no OS"),
 i("P1","Entrega",C,P,onb+"relatorios-e-cs.md","—"),
 i("P1","Auditoria",C,Q,"10-roadmap/AUDITORIA_OS.md","Cockpit existente não adaptado",h=3),
 i("P1","Teste",F,H,onb+"onboarding.md","Simulação",h=2)],
"10":[i("P0","Definição",F,V,acq+"plano-midia.md","—")]*4+[
 i("P0","Criativo",C,P,acq+"criativos/; plano-midia.md","Aprovação; clínicas exigem RT",h=1),
 i("P0","LP",C,P,acq+"lp/","Preencher URL do formulário, privacidade e razão social; publicar","Aprovação e domínio",2),
 i("P0","Auditoria",C,Q,"10-roadmap/AUDITORIA_OS.md","Conferir campos do formulário geral no app",h=0.5),
 i("P0","Teste",F,H,"app /f/[slug] e /agendar","Lead sintético no app hospedado","Migrations de 16/01 aplicadas",1),
 i("P0","Operação",F,Q,sales+"mensagens.md","Confirmação por e-mail depende do provedor; régua de no-show manual",h=1),
 i("P0","Operação",F,H,sales+"mensagens.md","Definir e cumprir tempo de resposta",h=0.5),
 i("P0","Teste",F,H,"Meta Events Manager","Validar UTM, CAPI e consentimento",h=1),
 i("P1","Operação",F,Q,acq+"painel-aquisicao.csv","Conciliação manual",h=1),
 i("P1","Operação",C,P,acq+"painel-aquisicao.csv","Preencher diariamente"),
 i("P0","Mídia",F,H,acq+"plano-midia.md","Montar campanhas pausadas","Criativos aprovados",2),
 i("P0","Teste",F,H,acq+"lp/","Ponta a ponta mobile e desktop","LP publicada",1),
 i("P0","Decisão",F,H,"10-roadmap/RELATORIO_FINAL_LANCAMENTO.md","Ativação humana",h=0.5),
 i("P1","Operação",F,N,acq,"Após as rodadas",h=3)],
}
E=[("P0",C,P,"docs/qarvon/; 04-intelligence/_template","—"),
 ("P0",C,Q,"lib/commercial; lib/public-forms/forms/geral.ts","Testado em código com 4º nicho sintético; falta ensaio no app"),
 ("P1",C,N,"04-intelligence/","Central administrável no OS não construída; hoje são arquivos"),
 ("P0",C,Q,"01-brand/","Licença da Aileron e anterioridade da logo não verificadas"),
 ("P1",F,P,"01-brand/logo/","Aprovação do fundador"),
 ("P0",C,P,"01-brand/; 06-materials; 09-acquisition","Aprovação"),
 ("P1",C,P,"01-brand/qarvon-brandbook.pdf; 01-brand/src/","Arquivos editáveis são SVG e scripts; sem Figma"),
 ("P0",F,P,"01-brand/instagram/","Aprovar e publicar manualmente"),
 ("P1",F,P,"01-brand/instagram/ (incl. calendario.md)","Revisar"),
 ("P1",C,N,"app/globals.css","Aguarda aprovação da identidade"),
 ("P1",C,P,crm,"Validação no CRM depende dele"),
 ("P1",F,P,brand,"Aprovação e rollout")]
ACC={"Definição":"Registrada no Plano Diretor","Código":"Testes passam e fluxo homologado no app","Teste":"Executado com dados sintéticos e evidência","Pesquisa":"Fato com fonte e data; hipótese marcada","Operação":"Em uso com registro"}
rows=[]; 
for n,(g,title,body) in enumerate(re.findall(r"### (\d\d) — ([^\n(]+?) \(\d+\)[^\n]*\n(.*?)(?=\n### |\n## |\n# )",src,re.S)):
    items=re.findall(r"- \[([ x])\] (.+)",body); meta=M[g]
    assert len(items)==len(meta),(g,len(items),len(meta))
    for k,((mark,text),(p,t,r,e,path,pend,dep,h)) in enumerate(zip(items,meta),1):
        if mark=="x": e=V; pend="—"
        rows.append((f"{g}.{k:02d}","Original",p,t,r,dep,p,h,e,path,text.strip(),pend,mark,title.strip()))
ext=re.findall(r"- \[ \] (E\d\d) \((P\d)\) (.+)",src); assert len(ext)==12
for (eid,p,text),(_,r,e,path,pend) in zip(ext,E):
    rows.append((eid,"Extensão",p,"Extensão",r,"—",p,None,e,path,text.strip(),pend," ","Extensão"))
assert len(rows)==159, len(rows)
BK="artifacts/backup-identidade-v1-2026-12-27/"; E1="01-brand/entrega-1/"
A="Identidade v1 reprovada; refazer após aprovação da 1ª entrega"
OVR={k:("A REFAZER",BK,A) for k in ("05.05","05.06","05.10","10.05","10.06","E06","E07","E09","E12")}
OVR.update({"02.08":("PARCIAL",E1,"Aprovar 1ª entrega"),"05.04":("PARCIAL",E1,"Aprovar 1ª entrega e enviar ativos de vidro"),
 "E04":("PARCIAL",E1,"Uma direção aprovada como referência; licença e anterioridade em aberto"),"E05":("PARCIAL",E1,"Aguarda aprovação do logotipo"),
 "E08":("A REFAZER",E1+"; 01-brand/legendas-fixados.md","Três posts em aprovação; perfil e fixados depois"),
 "05.08":("IMPLEMENTADO","lib/commercial/proposal-pdf.tsx","PDF ainda no visual v1; redesenhar após aprovação"),
 "06.08":("PRODUZIDO","05-sales/ficha-pre-call.md","Diagramar na 2ª entrega"),"06.12":("PRODUZIDO","05-sales/cartao-15-movimentos.md","Diagramar na 2ª entrega")})
# Identidade visual suspensa pelo fundador em 27/12: direção artística feita por ele, fora do OS.
SUSP=("02.08","05.01","05.04","05.05","05.06","05.10","10.05","10.06","E04","E05","E06","E07","E08","E09","E10","E12")
NOTA={"02.08":"Diagrama e textos do método seguem; arte suspensa","05.06":"Conteúdo dos módulos segue em 06-materials/roteiro-apresentacao.md",
 "10.05":"Copys seguem em 09-acquisition/plano-midia.md; arte suspensa","10.06":"Copy segue em 09-acquisition/lp-copy.md; layout suspenso","E08":"Bio e legendas seguem em 01-brand/*.md; arte suspensa"}
for k in SUSP:
    if k!="05.01": OVR[k]=("SUSPENSO",OVR.get(k,("",BK))[1],NOTA.get(k,"Aguarda identidade consolidada do fundador"))
for n,r in enumerate(rows):
    if r[0] in OVR:
        e,path,pend=OVR[r[0]]; rows[n]=r[:4]+(("Fundador",) if e=="SUSPENSO" else r[4:5])+r[5:7]+((None,) if e=="SUSPENSO" else r[7:8])+(e,path,r[10],pend)+r[12:]
due={"P0":"03/01","P1":"31/01","P2":"a definir"}
out=["# STATUS — 159 itens (147 originais + 12 da extensão)","","Atualizado em 27/12/2026. Gerado por `gerar_status.py`. A caixa só é marcada quando o Plano Diretor já a marcava (decisão estratégica).","",
"**Estados:** VALIDADO = decisão aprovada (não significa implementado) · IMPLEMENTADO = código com testes locais, **não homologado** · PRODUZIDO = material pronto, aguarda revisão · PARCIAL · SUSPENSO = identidade visual, sob responsabilidade do fundador · PENDENTE HUMANO · NÃO INICIADO. **Nada está homologado no app hospedado** (roteiro em `HOMOLOGACAO.md`).","",
"Caminhos relativos a `docs/qarvon/`, salvo os que começam por `lib/`, `app/`, `supabase/`. Esforço = horas humanas restantes estimadas (vazio = sem estimativa).",""]
c=collections.Counter(r[8] for r in rows)
out+=["| Estado | Itens |","|---|---|"]+[f"| {k} | {v} |" for k,v in c.most_common()]+[""]
p0=collections.Counter(r[8] for r in rows if r[2]=="P0")
out+=["**Somente P0:** "+", ".join(f"{k} {v}" for k,v in p0.most_common()),""]
last=None
for (id_,orig,p,t,r,dep,_,h,e,path,text,pend,mark,title) in rows:
    if title!=last:
        out+=["",f"## {title}","","| ID | ✓ | Item | P | Tipo | Resp. | Depende | Prazo | h | Estado | Caminho | Aceite | Pendência |","|"+"---|"*13]; last=title
    acc=ACC.get(t,"Revisado e aprovado pelo responsável")
    out.append(f"| {id_} | {'x' if mark=='x' else ''} | {text} | {p} | {t} | {r} | {dep} | {'—' if e==V else due[p]} | {'' if h is None else h} | {e} | {path} | {acc} | {pend} |")
(HERE/"STATUS.md").write_text("\n".join(out)+"\n")
print(c, "\nP0", p0, sum(h for *_,h,e,a,b,c2,d,f in rows if h) if False else "")
print("horas P0:", sum((r[7] or 0) for r in rows if r[2]=="P0" and r[4]!=C), "humanas;", sum((r[7] or 0) for r in rows if r[2]=="P0"), "total")
