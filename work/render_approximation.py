from pathlib import Path
from xml.etree import ElementTree as ET
from docx import Document
from docx.oxml.ns import qn
from docx.text.paragraph import Paragraph as DocxParagraph
from docx.table import Table as DocxTable
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.enums import TA_LEFT
from reportlab.lib.units import mm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, LongTable, TableStyle, KeepTogether
from reportlab.pdfbase.pdfmetrics import stringWidth
from html import escape

src = Path(r'outputs\Lightweight_CRM_Product_Proposal.docx')
out = Path(r'work\proposal_approximation.pdf')
doc = Document(src)
PAGE_W, PAGE_H = A4
CONTENT_W = PAGE_W - 40*mm
NAVY = colors.HexColor('#203B5B')
PALE = colors.HexColor('#EEF3F8')
BORDER = colors.HexColor('#D9D9D9')
DARK = colors.HexColor('#263238')
GRAY = colors.HexColor('#5D6872')

styles = {
    'title': ParagraphStyle('Title', fontName='Helvetica-Bold', fontSize=22, leading=24.5, textColor=colors.black, spaceBefore=4, spaceAfter=1, keepWithNext=True),
    'subtitle': ParagraphStyle('Subtitle', fontName='Helvetica', fontSize=13, leading=16, textColor=GRAY, spaceAfter=11, keepWithNext=True),
    'h1': ParagraphStyle('H1', fontName='Helvetica-Bold', fontSize=15, leading=17, textColor=colors.black, spaceBefore=11, spaceAfter=4, keepWithNext=True),
    'h2': ParagraphStyle('H2', fontName='Helvetica-Bold', fontSize=11.5, leading=13.5, textColor=colors.black, spaceBefore=7, spaceAfter=3.5, keepWithNext=True),
    'body': ParagraphStyle('Body', fontName='Helvetica', fontSize=9.1, leading=10.6, textColor=DARK, spaceAfter=5),
    'list': ParagraphStyle('List', fontName='Helvetica', fontSize=8.9, leading=10.2, textColor=DARK, leftIndent=12, firstLineIndent=-8, spaceAfter=2.5),
    'cell': ParagraphStyle('Cell', fontName='Helvetica', fontSize=8.2, leading=9.8, textColor=DARK, spaceAfter=0),
    'cell_header': ParagraphStyle('CellHeader', fontName='Helvetica-Bold', fontSize=8.1, leading=9.5, textColor=colors.white, spaceAfter=0),
}

story = []
blocks = []
for child in doc.element.body.iterchildren():
    if child.tag == qn('w:p'):
        p = DocxParagraph(child, doc)
        blocks.append(('p', p))
    elif child.tag == qn('w:tbl'):
        blocks.append(('table', DocxTable(child, doc)))

list_nums = 0
list_bullets = 0
previous_list_type = None
for kind, obj in blocks:
    if kind == 'p':
        p = obj
        text = p.text.strip()
        if not text:
            continue
        name = p.style.name if p.style else 'Normal'
        safe = escape(text).replace('\n', '<br/>')
        if name == 'Title':
            story.append(Paragraph(safe, styles['title']))
            continue
        if text == 'Product Proposal' and not any(isinstance(x, Paragraph) and x.style.name == 'Subtitle' for x in story):
            story.append(Paragraph(safe, styles['subtitle']))
            continue
        if name == 'Heading 1':
            story.append(Paragraph(safe, styles['h1']))
            previous_list_type = None
            continue
        if name == 'Heading 2':
            story.append(Paragraph(safe, styles['h2']))
            previous_list_type = None
            continue
        if name.startswith('List Number'):
            if previous_list_type != 'number': list_nums = 0
            list_nums += 1
            previous_list_type = 'number'
            story.append(Paragraph(f'{list_nums}.&nbsp;&nbsp;{safe}', styles['list']))
            continue
        if name.startswith('List Bullet'):
            if previous_list_type != 'bullet': list_bullets = 0
            list_bullets += 1
            previous_list_type = 'bullet'
            story.append(Paragraph(f'-&nbsp;&nbsp;{safe}', styles['list']))
            continue
        previous_list_type = None
        story.append(Paragraph(safe, styles['body']))
    else:
        table = obj
        previous_list_type = None
        grid = table._tbl.tblGrid.gridCol_lst
        widths = [int(col.get(qn('w:w'))) / 20.0 * (72/25.4) for col in grid] if grid else []
        if not widths or len(widths) != len(table.columns):
            widths = [CONTENT_W / len(table.columns)] * len(table.columns)
        scale = CONTENT_W / sum(widths)
        widths = [w*scale for w in widths]
        data = []
        for ri, row in enumerate(table.rows):
            cells = []
            for c in row.cells:
                cell_text = escape(c.text).replace('\n', '<br/>')
                cells.append(Paragraph(cell_text, styles['cell_header'] if ri == 0 else styles['cell']))
            data.append(cells)
        t = LongTable(data, colWidths=widths, repeatRows=1, hAlign='LEFT', splitByRow=1)
        cmds = [
            ('BACKGROUND', (0,0), (-1,0), NAVY),
            ('GRID', (0,0), (-1,-1), 0.5, BORDER),
            ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
            ('LEFTPADDING', (0,0), (-1,-1), 6),
            ('RIGHTPADDING', (0,0), (-1,-1), 6),
            ('TOPPADDING', (0,0), (-1,-1), 5.3),
            ('BOTTOMPADDING', (0,0), (-1,-1), 5.3),
        ]
        for ri in range(2, len(data), 2):
            cmds.append(('BACKGROUND', (0,ri), (-1,ri), PALE))
        t.setStyle(TableStyle(cmds))
        story.extend([Spacer(1, 2), t, Spacer(1, 5)])


def page_decor(canvas, doc_template):
    page = canvas.getPageNumber()
    canvas.saveState()
    canvas.setFont('Helvetica-Bold', 7.5)
    canvas.setFillColor(GRAY)
    canvas.drawRightString(PAGE_W - 20*mm, PAGE_H - 10*mm, 'INTERNAL PRODUCT PROPOSAL')
    canvas.setFont('Helvetica', 7.5)
    canvas.drawRightString(PAGE_W - 20*mm, 8*mm, f'Lightweight CRM Proposal  |  {page}')
    canvas.restoreState()

pdf = SimpleDocTemplate(str(out), pagesize=A4, leftMargin=20*mm, rightMargin=20*mm, topMargin=17*mm, bottomMargin=17*mm, title='Layout approximation for internal review')
pdf.build(story, onFirstPage=page_decor, onLaterPages=page_decor)
print(out.resolve())

