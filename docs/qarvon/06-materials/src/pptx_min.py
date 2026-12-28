"""Gravador mínimo de PPTX (OOXML) com caixas de texto e imagens editáveis. Só biblioteca padrão."""
import zipfile
from xml.sax.saxutils import escape
EMU = 9525  # 1 px em 1280x720
NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"'
REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/"
CT = "application/vnd.openxmlformats-officedocument."
def _rels(items):
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + "".join(
        f'<Relationship Id="rId{i}" Type="{REL}{t}" Target="{g}"/>' for i, (t, g) in enumerate(items, 1)) + "</Relationships>"
def _xfrm(x, y, w, h): return f'<a:xfrm><a:off x="{x*EMU}" y="{y*EMU}"/><a:ext cx="{w*EMU}" cy="{h*EMU}"/></a:xfrm>'
def text(i, x, y, w, h, paras, size=20, color="111C2B", bold=False, fill=None):
    ps = "".join(f'<a:p><a:pPr><a:spcAft><a:spcPts val="900"/></a:spcAft></a:pPr><a:r><a:rPr lang="pt-BR" sz="{int(size*75)}" b="{int(bold)}" dirty="0"><a:solidFill><a:srgbClr val="{color}"/></a:solidFill><a:latin typeface="Helvetica Neue"/></a:rPr><a:t>{escape(t)}</a:t></a:r></a:p>' for t in paras)
    f = f'<a:solidFill><a:srgbClr val="{fill}"/></a:solidFill>' if fill else "<a:noFill/>"
    return (f'<p:sp><p:nvSpPr><p:cNvPr id="{i}" name="Texto {i}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr>{_xfrm(x,y,w,h)}<a:prstGeom prst="{"roundRect" if fill else "rect"}"><a:avLst/></a:prstGeom>{f}</p:spPr>'
            f'<p:txBody><a:bodyPr wrap="square" lIns="{14*EMU if fill else 0}" rIns="{14*EMU if fill else 0}" tIns="{10*EMU if fill else 0}" bIns="0"><a:normAutofit/></a:bodyPr><a:lstStyle/>{ps}</p:txBody></p:sp>')
def pic(i, rid, x, y, w, h):
    return f'<p:pic><p:nvPicPr><p:cNvPr id="{i}" name="Imagem {i}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="{rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>{_xfrm(x,y,w,h)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>'
def _tree(body): return f'<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>{body}</p:spTree>'
def _theme():
    c = lambda n, v: f'<a:{n}><a:srgbClr val="{v}"/></a:{n}>'
    colors = "".join(c(n, v) for n, v in [("dk1","111C2B"),("lt1","FFFFFF"),("dk2","23364A"),("lt2","F2F5F9"),("accent1","35598A"),("accent2","6689B8"),("accent3","A3B9D6"),("accent4","81B6E8"),("accent5","B6B5E6"),("accent6","23364A"),("hlink","35598A"),("folHlink","35598A")])
    font = '<a:latin typeface="Helvetica Neue"/><a:ea typeface=""/><a:cs typeface=""/>'
    fill = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'
    ln = f'<a:ln w="6350">{fill}</a:ln>'
    return (f'<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Qarvon"><a:themeElements><a:clrScheme name="Qarvon">{colors}</a:clrScheme>'
            f'<a:fontScheme name="Qarvon"><a:majorFont>{font}</a:majorFont><a:minorFont>{font}</a:minorFont></a:fontScheme>'
            f'<a:fmtScheme name="Q"><a:fillStyleLst>{fill*3}</a:fillStyleLst><a:lnStyleLst>{ln*3}</a:lnStyleLst><a:effectStyleLst>{"<a:effectStyle><a:effectLst/></a:effectStyle>"*3}</a:effectStyleLst><a:bgFillStyleLst>{fill*3}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>')

def save(path, slides):
    """slides: lista de {bg: 'RRGGBB', shapes: xml, images: [arquivos], notes: str}. Imagens usam rId2.. na ordem."""
    z = zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED)
    w = lambda n, s: z.writestr(n, s)
    X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    over = [("/ppt/presentation.xml","presentationml.presentation.main+xml"),("/ppt/theme/theme1.xml","theme+xml"),("/ppt/theme/theme2.xml","theme+xml"),
            ("/ppt/slideMasters/slideMaster1.xml","presentationml.slideMaster+xml"),("/ppt/slideLayouts/slideLayout1.xml","presentationml.slideLayout+xml"),
            ("/ppt/notesMasters/notesMaster1.xml","presentationml.notesMaster+xml")]
    media = {}
    for n, s in enumerate(slides, 1):
        over += [(f"/ppt/slides/slide{n}.xml","presentationml.slide+xml"),(f"/ppt/notesSlides/notesSlide{n}.xml","presentationml.notesSlide+xml")]
        rels = [("slideLayout","../slideLayouts/slideLayout1.xml")]
        for f in s["images"]:
            if f not in media:
                media[f] = f"image{len(media)+1}.{f.suffix[1:].lower().replace('jpg','jpeg')}"; z.write(f, f"ppt/media/{media[f]}")
            rels.append(("image", f"../media/{media[f]}"))
        rels.append(("notesSlide", f"../notesSlides/notesSlide{n}.xml"))
        w(f"ppt/slides/slide{n}.xml", f'{X}<p:sld {NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="{s["bg"]}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>{_tree(s["shapes"])}</p:cSld></p:sld>')
        w(f"ppt/slides/_rels/slide{n}.xml.rels", _rels(rels))
        note = f'<p:sp><p:nvSpPr><p:cNvPr id="2" name="Notas"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="pt-BR"/><a:t>{escape(s["notes"])}</a:t></a:r></a:p></p:txBody></p:sp>'
        w(f"ppt/notesSlides/notesSlide{n}.xml", f'{X}<p:notes {NS}><p:cSld>{_tree(note)}</p:cSld></p:notes>')
        w(f"ppt/notesSlides/_rels/notesSlide{n}.xml.rels", _rels([("notesMaster","../notesMasters/notesMaster1.xml"),("slide",f"../slides/slide{n}.xml")]))
    w("[Content_Types].xml", X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/>'
      + "".join(f'<Override PartName="{p}" ContentType="{CT}{t}"/>' for p, t in over) + "</Types>")
    w("_rels/.rels", _rels([("officeDocument","ppt/presentation.xml")]))
    n = len(slides)
    w("ppt/presentation.xml", f'{X}<p:presentation {NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst><p:sldIdLst>'
      + "".join(f'<p:sldId id="{256+i}" r:id="rId{3+i}"/>' for i in range(n)) + f'</p:sldIdLst><p:sldSz cx="{1280*EMU}" cy="{720*EMU}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>')
    w("ppt/_rels/presentation.xml.rels", _rels([("slideMaster","slideMasters/slideMaster1.xml"),("notesMaster","notesMasters/notesMaster1.xml"),("theme","theme/theme1.xml")] + [("slide",f"slides/slide{i}.xml") for i in range(1,n+1)]))
    cmap = 'bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"'
    w("ppt/slideMasters/slideMaster1.xml", f'{X}<p:sldMaster {NS}><p:cSld>{_tree("")}</p:cSld><p:clrMap {cmap}/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>')
    w("ppt/slideMasters/_rels/slideMaster1.xml.rels", _rels([("slideLayout","../slideLayouts/slideLayout1.xml"),("theme","../theme/theme1.xml")]))
    w("ppt/slideLayouts/slideLayout1.xml", f'{X}<p:sldLayout {NS} type="blank"><p:cSld name="Em branco">{_tree("")}</p:cSld></p:sldLayout>')
    w("ppt/slideLayouts/_rels/slideLayout1.xml.rels", _rels([("slideMaster","../slideMasters/slideMaster1.xml")]))
    w("ppt/notesMasters/notesMaster1.xml", f'{X}<p:notesMaster {NS}><p:cSld>{_tree("")}</p:cSld><p:clrMap {cmap}/></p:notesMaster>')
    w("ppt/notesMasters/_rels/notesMaster1.xml.rels", _rels([("theme","../theme/theme2.xml")]))
    w("ppt/theme/theme1.xml", X + _theme()); w("ppt/theme/theme2.xml", X + _theme())
    z.close()
