from docx import Document
from pathlib import Path
from html import escape
from docx.oxml.ns import qn

src = Path(r'outputs\Lightweight_CRM_Product_Proposal.docx')
out = Path(r'work\proposal_preview.html')
doc = Document(src)

def paragraph_html(p):
    text = ''.join(escape(run.text).replace('\n', '<br>') for run in p.runs)
    if not text:
        return ''
    name = p.style.name if p.style else 'Normal'
    if name == 'Title': return f'<h1 class="title">{text}</h1>'
    if name == 'Heading 1': return f'<h2>{text}</h2>'
    if name == 'Heading 2': return f'<h3>{text}</h3>'
    if name.startswith('List Bullet'):
        return f'<li class="bullet">{text}</li>'
    if name.startswith('List Number'):
        return f'<li class="number">{text}</li>'
    if not text.strip(): return ''
    return f'<p>{text}</p>'

def table_html(table):
    out = ['<table>']
    for ri, row in enumerate(table.rows):
        tag = 'th' if ri == 0 else 'td'
        out.append('<tr>')
        for c in row.cells:
            value = '<br>'.join(escape(p.text) for p in c.paragraphs if p.text)
            out.append(f'<{tag}>{value}</{tag}>')
        out.append('</tr>')
    out.append('</table>')
    return ''.join(out)

blocks = []
body = doc.element.body
for child in body.iterchildren():
    if child.tag == qn('w:p'):
        from docx.text.paragraph import Paragraph
        p = Paragraph(child, doc)
        item = paragraph_html(p)
        if item:
            blocks.append(item)
    elif child.tag == qn('w:tbl'):
        from docx.table import Table
        t = Table(child, doc)
        blocks.append(table_html(t))

html = '''<!doctype html><html><head><meta charset="utf-8"><title>Proposal preview</title><style>
@page { size: A4; margin: 17mm 20mm 17mm 20mm; }
* { box-sizing: border-box; }
body { font-family: Aptos, Calibri, Arial, sans-serif; color:#263238; font-size:10.5pt; line-height:1.12; margin:0; }
h1.title { font-family: Aptos Display, Calibri, Arial, sans-serif; font-size:25pt; line-height:1.08; color:#000; margin:6pt 0 1pt; font-weight:700; }
h2 { font-family:Aptos Display,Calibri,Arial,sans-serif; font-size:16pt; line-height:1; color:#000; margin:15pt 0 5pt; page-break-after:avoid; break-after:avoid; }
h3 { font-family:Aptos Display,Calibri,Arial,sans-serif; font-size:12pt; line-height:1; color:#000; margin:9pt 0 4pt; page-break-after:avoid; break-after:avoid; }
p { margin:0 0 6pt; page-break-inside:avoid; break-inside:avoid; }
li { margin:0 0 3pt; padding-left:1mm; page-break-inside:avoid; break-inside:avoid; }
li.bullet { list-style-type:disc; margin-left:4mm; }
li.number { list-style-type:decimal; margin-left:5mm; }
table { width:100%; border-collapse:collapse; margin:2pt 0 7pt; table-layout:fixed; page-break-inside:auto; break-inside:auto; font-size:9.1pt; }
tr { page-break-inside:avoid; break-inside:avoid; }
th,td { border:0.5pt solid #D9D9D9; padding:5.5pt 6.5pt; vertical-align:middle; text-align:left; overflow-wrap:anywhere; }
th { background:#203B5B; color:#fff; font-size:9pt; font-weight:700; }
tr:nth-child(even) td { background:#EEF3F8; }
</style></head><body>'''+''.join(blocks)+'''</body></html>'''
out.write_text(html, encoding='utf-8')
print(out.resolve())
