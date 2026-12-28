"""Primeira entrega de identidade. Vidro: coloque A1.png, A2.png, A3.png em ../ativos e rode de novo."""
import json, pathlib, subprocess, tempfile
SRC = pathlib.Path(__file__).resolve().parent; OUT = SRC.parent; ATV = OUT / "ativos"
G = json.loads((SRC / "glifos.json").read_text())
MID, NAVY, STEEL, LIGHT, ICE, WHITE, DEEP = "#111C2B", "#23364A", "#6689B8", "#A3B9D6", "#F2F5F9", "#FFFFFF", "#0A1220"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
PROFILE = tempfile.mkdtemp(prefix="q-e1-")
SLOPE = 231 / 714          # inclinação da perna esquerda do V: o "corte Qarvon"
SX = 1.07                  # leve expansão horizontal

def cut(x, y, w, h):       # paralelogramo no ângulo da marca (borda superior em x)
    return f"M{x} {y}L{x+w} {y}L{x+w+h*SLOPE:.1f} {y+h}L{x+h*SLOPE:.1f} {y+h}Z"
def q_path(c):
    return f'<path fill="{c}" d="{G["O"]["d"]}"/><path fill="{c}" d="{cut(428,-262,168,306)}"/>'
def wordmark(c, width):
    x, parts = 0, []
    for ch, kern in zip("QARVON", (0, -30, -8, -30, -38, -8)):
        x += kern
        body = q_path(c) if ch == "Q" else f'<path fill="{c}" d="{G[ch]["d"]}"/>'
        parts.append(f'<g transform="translate({x} 0)">{body}</g>'); x += G[ch]["adv"] - 6
    vw = x - 38 - 52
    return f'<svg width="{width}" viewBox="38 -735 {vw} 785" style="display:block;overflow:visible"><g transform="translate({38*(1-SX):.1f} 0) scale({SX} 1)" >{"".join(parts)}</g></svg>'.replace(f'0 {vw} 785', f'0 {vw*SX:.0f} 785') if False else \
        f'<svg width="{width}" viewBox="{38*SX:.0f} -735 {vw*SX:.0f} 785" style="display:block"><g transform="scale({SX} 1)">{"".join(parts)}</g></svg>'
def symbol(c, size):
    return f'<svg width="{size}" height="{size}" viewBox="-11 -767 800 850" style="display:block">{q_path(c)}</svg>'

def at(x, y, inner, extra=""): return f'<div style="position:absolute;left:{x}px;top:{y}px;{extra}">{inner}</div>'
def t(x, y, txt, size, color, weight=700, track=-.035, lh=.98, extra=""):
    return at(x, y, txt, f"font-size:{size}px;color:{color};font-weight:{weight};letter-spacing:{track}em;line-height:{lh};white-space:nowrap;{extra}")
def glass(name, x, y, w, h, label=True):
    f = ATV / f"{name}.png"
    if f.exists():
        return at(x, y, "", f"width:{w}px;height:{h}px;background:url('{f.as_uri()}') center/cover;mix-blend-mode:lighten")
    note = f'<div style="position:absolute;right:28px;bottom:24px;font-size:15px;letter-spacing:.14em;color:{STEEL}">VIDRO {name} · AGUARDANDO ATIVO</div>' if label else ""
    return at(x, y, note, f"width:{w}px;height:{h}px;border:1px dashed {NAVY}")

def render(name, w, h, scale, bg, body):
    html = f"<!doctype html><meta charset=utf-8><style>*{{margin:0;padding:0;box-sizing:border-box}}html,body{{width:{w}px;height:{h}px;overflow:hidden;background:{bg}}}body{{position:relative;font-family:'Helvetica Neue';-webkit-font-smoothing:antialiased}}</style>{body}"
    f = pathlib.Path(tempfile.mkstemp(suffix=".html")[1]); f.write_text(html)
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", f"--user-data-dir={PROFILE}", "--allow-file-access-from-files",
        f"--window-size={w},{h}", f"--force-device-scale-factor={scale}", f"--screenshot={OUT/(name+'.png')}", f.as_uri()], check=True, capture_output=True, timeout=90)
    f.unlink(); print(name)

def svg_layer(w, h, inner): return at(0, 0, f'<svg width="{w}" height="{h}" viewBox="0 0 {w} {h}">{inner}</svg>')

# 01 — logotipo
render("01-logotipo", 1600, 1200, 2, ICE,
    at(120, 250, wordmark(MID, 1360))
  + t(120, 110, "Logotipo", 22, STEEL, 500, 0)
  + at(0, 720, "", f"width:1600px;height:480px;background:{MID}")
  + at(120, 860, wordmark(WHITE, 620))
  + t(960, 858, "O corte do Q repete<br>a inclinação do V.<br><span style='color:#6689B8'>Um ângulo, toda a marca.</span>", 44, WHITE, 500, -.02, 1.18)
  + t(120, 1100, "Desenho sobre Helvetica Neue Bold · expansão de 7% · espaçamento ajustado par a par", 18, STEEL, 400, 0))
# 02 — símbolo
render("02-simbolo", 1600, 1200, 2, ICE,
    at(0, 0, "", f"width:900px;height:1200px;background:{MID}") + at(172, 290, symbol(WHITE, 560))
  + t(1020, 110, "Símbolo complementar", 22, STEEL, 500, 0)
  + t(1020, 200, "O mesmo Q<br>do nome.", 76, MID)
  + t(1020, 400, "Só entra onde o nome não cabe:<br>avatar, favicon e assinatura<br>de peça.", 26, NAVY, 400, -.005, 1.4)
  + at(1020, 650, "", f"width:250px;height:250px;border-radius:50%;background:{MID}") + at(1065, 697, symbol(WHITE, 162))
  + at(1310, 650, symbol(MID, 112)) + at(1450, 672, symbol(MID, 64)) + at(1530, 690, symbol(MID, 32))
  + at(1020, 980, wordmark(MID, 330)))
# 03 — composição institucional
render("03-composicao-institucional", 1600, 900, 2, DEEP,
    glass("A1", 620, 0, 980, 640)
  + at(96, 88, wordmark(WHITE, 230))
  + t(90, 476, "Aquisição<br>com inteligência.", 140, WHITE)
  + t(96, 806, "Demanda. Conversão. Receita.", 30, LIGHT, 500, -.01, 1))
# 04 — post: funil tipográfico
rows = [("100","contatos",300,LIGHT,505),("31","conversas",218,STEEL,780),("12","propostas",160,"#35598A",988),("4","vendas",118,MID,1140)]
body = at(80, 76, wordmark(MID, 180)) + t(74, 180, "O problema<br>não termina<br>no lead.", 104, MID)
x = 80
for n, lab, size, col, y in rows:
    body += t(x, y, n, size, col, 700, -.022, .9) + t(x + int(len(n)*size*.545) + 34, int(y + size*.9) - 52, lab, 34, col if col != LIGHT else STEEL, 500, -.01, 1)
    x += 96
body += t(80, 1282, "Exemplo ilustrativo. Não é resultado de cliente.", 20, STEEL, 400, 0)
render("04-post-funil", 1080, 1350, 2, ICE, body)
# 05 — post: vidro
render("05-post-clareza", 1080, 1350, 2, DEEP,
    glass("A2", 0, 500, 1080, 850) + t(76, 92, "Clareza<br>para decidir.", 158, WHITE) + at(80, 1262, wordmark(WHITE, 180), "z-index:2"))
# 06 — post: o corte
render("06-post-demanda-receita", 1080, 1350, 2, NAVY,
    svg_layer(1080, 1350, f'<path fill="{STEEL}" d="{cut(560,830,250,520)}"/><path fill="{LIGHT}" d="{cut(830,830,70,520)}"/>')
  + at(80, 80, wordmark(WHITE, 180))
  + t(74, 250, "Da", 190, LIGHT) + t(74, 430, "demanda", 232, WHITE, 700, -.05) + t(74, 650, "à receita.", 190, WHITE)
  + t(80, 1190, "Anúncio, atendimento<br>e venda na mesma conta.", 34, ICE, 400, -.01, 1.3))
# 07 — capa comercial
render("07-capa-apresentacao", 1920, 1080, 2, DEEP,
    glass("A3", 940, 0, 980, 1080)
  + at(112, 100, wordmark(WHITE, 260))
  + t(104, 420, "Da demanda<br>à receita.", 168, WHITE)
  + t(112, 880, "Proposta de aquisição comercial", 32, LIGHT, 500, -.005)
  + t(112, 928, "Empresa Exemplo · janeiro de 2027", 32, STEEL, 400, -.005))
# 08 — página interna
stages = [("Demanda","Quantas pessoas certas<br>chegam por mês?",LIGHT,MID),("Atendimento","Em quanto tempo<br>alguém responde?",STEEL,WHITE),("Proposta","Quantas conversas<br>viram orçamento?",NAVY,WHITE),("Venda","O que faz o cliente<br>dizer não?",MID,WHITE)]
body = t(112, 96, "Onde a oportunidade<br>se perde?", 104, MID) + t(1330, 112, "Antes de falar em verba,<br>olhamos o caminho inteiro<br>e marcamos com você<br>onde ele trava.", 30, NAVY, 400, -.005, 1.42)
shapes = ""; x, H, top = 112, 520, 456
for k,(nm, q, fill, ink) in enumerate(stages):
    y = top + k*52
    shapes += f'<path fill="{fill}" d="{cut(x, y, 392, 1080-y)}"/>'
    body_x = x + int((1080-y)*SLOPE*.45) + 30
    stages[k] = (nm, q, fill, ink, body_x, y); x += 405
body += svg_layer(1920, 1080, shapes)
for k,(nm, q, fill, ink, bx, y) in enumerate(stages):
    body += t(bx, y+36, f"0{k+1}", 24, ink, 500, 0) + t(bx+18, y+84, nm, 42, ink, 700, -.025) + t(bx+38, y+150, q, 23, ink, 400, 0, 1.38)
render("08-pagina-diagnostico", 1920, 1080, 2, ICE, body)
# 09 — página de proposta (A4)
body = at(64, 58, wordmark(MID, 132)) + t(560, 62, "Proposta · Empresa Exemplo", 12, STEEL, 500, 0)
body += t(60, 140, "O que vamos<br>resolver.", 66, MID)
items = [("Atrair","Campanhas e criativos voltados ao cliente que<br>a sua equipe consegue atender bem."),
         ("Converter","Página, WhatsApp e roteiro para o contato<br>virar conversa, e a conversa virar proposta."),
         ("Medir","Custo por cliente e margem à vista,<br>revisados com você todo mês.")]
for k,(a,b) in enumerate(items):
    y = 336 + k*122
    body += at(64, y-22, "", f"width:666px;height:1px;background:{LIGHT}") + t(64, y, a, 30, MID, 700, -.025) + t(300, y+3, b, 14.5, NAVY, 400, 0, 1.55)
body += svg_layer(794, 1123, f'<path fill="{MID}" d="M0 730L794 730L794 1123L0 1123Z"/><path fill="{STEEL}" d="{cut(560,730,96,393)}"/><path fill="{LIGHT}" d="{cut(668,730,26,393)}"/>')
body += t(64, 778, "Investimento mensal", 14, LIGHT, 500, 0) + t(60, 806, "R$ 2.000", 92, WHITE, 700, -.045) \
      + t(64, 922, "Contrato de 6 meses.<br>Verba de anúncios paga à parte,<br>direto na plataforma.", 15, ICE, 400, 0, 1.55) \
      + t(64, 1066, "Valores ilustrativos · validade de 7 dias", 11, STEEL, 400, 0)
render("09-pagina-proposta", 794, 1123, 3, ICE, body)

import re
(OUT/"vetores").mkdir(exist_ok=True)
for nome, svg in (("logotipo-midnight", wordmark(MID, 1200)), ("logotipo-branco", wordmark(WHITE, 1200)), ("simbolo-midnight", symbol(MID, 800)), ("simbolo-branco", symbol(WHITE, 800))):
    (OUT/"vetores"/(nome+".svg")).write_text(svg.replace("<svg ", '<svg xmlns="http://www.w3.org/2000/svg" ', 1).replace(' style="display:block"', ''))
