from docx import Document
from docx.shared import Inches, Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.enum.section import WD_SECTION
from pathlib import Path

OUT = Path(r'C:\Users\Asif\Documents\Codex\2026-11-20\product-proposal-lightweight-customer-relationship-management\outputs\Lightweight_CRM_Product_Proposal.docx')
NAVY = '203B5B'
PALE = 'EEF3F8'
MID = 'D9E0E8'
BLACK = '000000'
DARK = '263238'
GRAY = '5D6872'


def set_cell_shading(cell, fill):
    tcPr = cell._tc.get_or_add_tcPr()
    shd = tcPr.find(qn('w:shd'))
    if shd is None:
        shd = OxmlElement('w:shd')
        tcPr.append(shd)
    shd.set(qn('w:fill'), fill)


def set_cell_margins(cell, top=100, start=120, bottom=100, end=120):
    tc = cell._tc
    tcPr = tc.get_or_add_tcPr()
    tcMar = tcPr.first_child_found_in('w:tcMar')
    if tcMar is None:
        tcMar = OxmlElement('w:tcMar')
        tcPr.append(tcMar)
    for m, v in [('top', top), ('start', start), ('bottom', bottom), ('end', end)]:
        node = tcMar.find(qn('w:' + m))
        if node is None:
            node = OxmlElement('w:' + m)
            tcMar.append(node)
        node.set(qn('w:w'), str(v))
        node.set(qn('w:type'), 'dxa')


def set_table_borders(table, color='D9D9D9', size='6'):
    tbl = table._tbl
    tblPr = tbl.tblPr
    borders = tblPr.first_child_found_in('w:tblBorders')
    if borders is None:
        borders = OxmlElement('w:tblBorders')
        tblPr.append(borders)
    for edge in ('top', 'left', 'bottom', 'right', 'insideH', 'insideV'):
        tag = 'w:' + edge
        element = borders.find(qn(tag))
        if element is None:
            element = OxmlElement(tag)
            borders.append(element)
        element.set(qn('w:val'), 'single')
        element.set(qn('w:sz'), size)
        element.set(qn('w:space'), '0')
        element.set(qn('w:color'), color)


def set_repeat_table_header(row):
    trPr = row._tr.get_or_add_trPr()
    tblHeader = OxmlElement('w:tblHeader')
    tblHeader.set(qn('w:val'), 'true')
    trPr.append(tblHeader)


def set_font(run, name='Aptos', size=10.0, bold=None, color=DARK, italic=None):
    run.font.name = name
    run._element.get_or_add_rPr().rFonts.set(qn('w:ascii'), name)
    run._element.get_or_add_rPr().rFonts.set(qn('w:hAnsi'), name)
    run.font.size = Pt(size)
    run.font.color.rgb = RGBColor.from_string(color)
    if bold is not None:
        run.bold = bold
    if italic is not None:
        run.italic = italic


def style_para(p, before=0, after=6, line=1.08, keep=False):
    fmt = p.paragraph_format
    fmt.space_before = Pt(before)
    fmt.space_after = Pt(after)
    fmt.line_spacing = line
    if keep:
        fmt.keep_together = True


def add_p(doc, text, style=None, bold_lead=None, after=6):
    p = doc.add_paragraph(style=style) if style else doc.add_paragraph()
    if bold_lead and text.startswith(bold_lead):
        r = p.add_run(bold_lead)
        set_font(r, bold=True)
        r = p.add_run(text[len(bold_lead):])
        set_font(r)
    else:
        r = p.add_run(text)
        set_font(r)
    style_para(p, after=after, keep=True)
    return p


def add_bullet(doc, text, level=0):
    p = doc.add_paragraph(style='List Bullet' if level == 0 else 'List Bullet 2')
    r = p.add_run(text)
    set_font(r, size=9.8)
    style_para(p, after=3, line=1.04, keep=True)
    return p


def add_number(doc, text):
    p = doc.add_paragraph(style='List Number')
    r = p.add_run(text)
    set_font(r, size=9.8)
    style_para(p, after=3, line=1.04, keep=True)
    return p


def add_heading(doc, text, level=1):
    p = doc.add_paragraph(style=f'Heading {level}')
    r = p.add_run(text)
    set_font(r, name='Aptos Display', size=16 if level == 1 else 12, bold=True, color=BLACK)
    style_para(p, before=12 if level == 1 else 8, after=5, line=1.0)
    p.paragraph_format.keep_with_next = True
    return p


def add_table(doc, headers, rows, widths=None, font_size=9.25):
    table = doc.add_table(rows=1, cols=len(headers))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    table.style = 'Table Grid'
    set_table_borders(table)
    if widths:
        for row in table.rows:
            for i, width in enumerate(widths):
                row.cells[i].width = Inches(width)
    header = table.rows[0]
    set_repeat_table_header(header)
    for i, title in enumerate(headers):
        c = header.cells[i]
        c.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
        set_cell_shading(c, NAVY)
        set_cell_margins(c, top=115, bottom=115)
        p = c.paragraphs[0]
        p.alignment = WD_ALIGN_PARAGRAPH.LEFT
        style_para(p, after=0, line=1.0)
        r = p.add_run(title)
        set_font(r, size=9, bold=True, color='FFFFFF')
    for ridx, rowdata in enumerate(rows):
        row = table.add_row()
        for i, value in enumerate(rowdata):
            c = row.cells[i]
            c.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            set_cell_margins(c, top=105, bottom=105)
            if ridx % 2 == 1:
                set_cell_shading(c, PALE)
            if widths:
                c.width = Inches(widths[i])
            p = c.paragraphs[0]
            style_para(p, after=0, line=1.05, keep=True)
            r = p.add_run(str(value))
            set_font(r, size=font_size, color=DARK)
    spacer = doc.add_paragraph()
    style_para(spacer, after=2, line=1.0)
    spacer.paragraph_format.line_spacing = Pt(2)
    spacer.add_run(' ').font.size = Pt(2)
    return table


def add_page_field(paragraph):
    run = paragraph.add_run()
    fldChar1 = OxmlElement('w:fldChar')
    fldChar1.set(qn('w:fldCharType'), 'begin')
    instrText = OxmlElement('w:instrText')
    instrText.set(qn('xml:space'), 'preserve')
    instrText.text = ' PAGE '
    fldChar2 = OxmlElement('w:fldChar')
    fldChar2.set(qn('w:fldCharType'), 'end')
    run._r.append(fldChar1)
    run._r.append(instrText)
    run._r.append(fldChar2)
    set_font(run, size=8, color=GRAY)


doc = Document()
sec = doc.sections[0]
sec.page_width = Cm(21.0)
sec.page_height = Cm(29.7)
sec.top_margin = Cm(1.7)
sec.bottom_margin = Cm(1.65)
sec.left_margin = Cm(2.0)
sec.right_margin = Cm(2.0)
sec.header_distance = Cm(0.75)
sec.footer_distance = Cm(0.75)

styles = doc.styles
normal = styles['Normal']
normal.font.name = 'Aptos'
normal._element.rPr.rFonts.set(qn('w:ascii'), 'Aptos')
normal._element.rPr.rFonts.set(qn('w:hAnsi'), 'Aptos')
normal.font.size = Pt(10)
normal.font.color.rgb = RGBColor.from_string(DARK)
normal.paragraph_format.space_after = Pt(6)
normal.paragraph_format.line_spacing = 1.08
for s_name, sz, before, after in [('Heading 1',16,15,5),('Heading 2',12,9,4)]:
    st = styles[s_name]
    st.font.name = 'Aptos Display'
    st._element.rPr.rFonts.set(qn('w:ascii'), 'Aptos Display')
    st._element.rPr.rFonts.set(qn('w:hAnsi'), 'Aptos Display')
    st.font.size = Pt(sz)
    st.font.bold = True
    st.font.color.rgb = RGBColor.from_string(BLACK)
    st.paragraph_format.space_before = Pt(before)
    st.paragraph_format.space_after = Pt(after)
    st.paragraph_format.keep_with_next = True

# Compact running header and page-number footer for navigation.
header = sec.header.paragraphs[0]
header.alignment = WD_ALIGN_PARAGRAPH.RIGHT
style_para(header, after=0, line=1.0)
r = header.add_run('INTERNAL PRODUCT PROPOSAL')
set_font(r, size=8, bold=True, color=GRAY)
footer = sec.footer.paragraphs[0]
footer.alignment = WD_ALIGN_PARAGRAPH.RIGHT
style_para(footer, after=0, line=1.0)
r = footer.add_run('Lightweight CRM Proposal  |  ')
set_font(r, size=8, color=GRAY)
add_page_field(footer)

# Opening title and proposal metadata.
p = doc.add_paragraph()
p.style = styles['Title']
p.paragraph_format.space_before = Pt(6)
p.paragraph_format.space_after = Pt(1)
p.paragraph_format.keep_with_next = True
r = p.add_run('Lightweight Customer Relationship Management')
set_font(r, name='Aptos Display', size=25, bold=True, color=BLACK)
p = doc.add_paragraph()
p.paragraph_format.space_after = Pt(13)
p.paragraph_format.keep_with_next = True
r = p.add_run('Product Proposal')
set_font(r, name='Aptos Display', size=14, color=GRAY)

add_table(doc, ['Proposal detail', 'Value'], [
    ('Project type', 'Internal CRM development'),
    ('Proposed platform', 'Web application'),
    ('Target users', 'Internal Sales and Business Development team (5–15 users)'),
    ('Version', '1.0'),
    ('Status', 'Proposed'),
], widths=[1.55, 5.75], font_size=9.5)

add_heading(doc, '1 Executive Summary', 1)
add_p(doc, 'This proposal recommends building a lightweight web CRM to give the internal Sales and Business Development team one reliable place to manage customer records, sales stages, follow-ups and collaboration. The system will replace disconnected spreadsheets and informal reminders with a shared customer database, task tracking and Slack notifications.')
add_p(doc, 'The initial release will support manual lead creation and spreadsheet imports, including CSV, XLSX and Google Sheets. Team members will be able to assign leads, record comments and interaction history, update stages and schedule follow-up tasks. Slack will deliver reminders to task owners and direct notifications when colleagues mention them in comments. Supabase will be the system of record; Google Sheets will be an import source rather than a synchronised database.')
add_p(doc, 'The proposed stack is Next.js, React, Tailwind CSS, Supabase, Slack API and Vercel. The release is intentionally limited to essential CRM functions for a team of approximately 5–15 users, with an estimated delivery window of 3–5 weeks subject to UI requirements, integration approvals and testing scope.')

add_heading(doc, '2 Project Objectives', 1)
for item in [
    'Centralise customer and prospect information in one accessible database.',
    'Organise leads through defined sales stages and retain a history of stage changes.',
    'Support team collaboration through comments and user mentions on lead profiles.',
    'Create, assign and monitor follow-up tasks linked to customer records.',
    'Use Slack as the primary channel for scheduled reminders and mention notifications.',
    'Import customer records from Google Sheets and spreadsheet files.',
    'Provide organisation-wide visibility while limiting lead editing to authorised users.',
]:
    add_number(doc, item)

add_heading(doc, '3 Core Functional Requirements', 1)
add_heading(doc, '3.1 Customer and Lead Management', 2)
add_p(doc, 'The CRM will maintain a centralised database of customer and prospect records. Users will be able to add records manually, import data, view the customer list, search and filter records, edit information according to their permissions, assign leads and maintain notes and interaction history.')
add_p(doc, 'Each customer record will include the following fields:', after=4)
add_table(doc, ['Field', 'Description'], [
    ('Customer name', 'Full name of the prospect'),
    ('Phone number', 'Primary contact number'),
    ('Email address', 'Customer email address'),
    ('Company', 'Organisation or business name'),
    ('Lead source', 'Website, referral, manual entry or another source'),
    ('Lead stage', 'Current sales status'),
    ('Assigned to', 'Team member responsible for the lead'),
    ('Description', 'Additional customer information'),
    ('Created date', 'Date the record was created'),
    ('Updated date', 'Date the record was last modified'),
], widths=[1.65, 5.65], font_size=9.1)

add_heading(doc, '3.2 Lead Stage Management', 2)
add_p(doc, 'Every customer record will have a designated lead stage. Team members with editing permission can update the stage. The CRM will retain a history containing the previous stage, new stage, responsible user and modification date.')
add_table(doc, ['Stage', 'Description'], [
    ('Prospects', 'Newly added potential customers'),
    ('Qualified', 'Leads that meet the initial qualification criteria'),
    ('Not Interested', 'Customers who have declined or shown no interest'),
    ('Interested', 'Customers who have expressed interest'),
    ('Demo Booked', 'Customers with a scheduled product demonstration'),
    ('Won', 'Successfully converted customers'),
], widths=[1.65, 5.65], font_size=9.1)

add_heading(doc, '3.3 Tasks and Follow-ups', 2)
add_p(doc, 'Each lead profile will include a task area. Users can create multiple tasks for a customer and assign them to team members. Tasks will track:', after=4)
add_table(doc, ['Task information', 'Details'], [
    ('Title and description', 'The action to complete and any supporting context'),
    ('Associated customer', 'The lead or customer record linked to the task'),
    ('Assigned team member', 'The person responsible for completing the task'),
    ('Follow-up date and time', 'The scheduled reminder date and time'),
    ('Status', 'Pending, completed or cancelled'),
    ('Completion timestamp', 'The date and time the task was completed'),
], widths=[1.9, 5.4], font_size=9.1)
add_p(doc, 'The task interface will identify upcoming and overdue tasks and provide visibility into team tasks. A Slack reminder will be sent to the assigned user at the scheduled time when the task remains pending or otherwise eligible for a reminder.')

add_heading(doc, '4 Slack Integration and Notifications', 1)
add_p(doc, 'Slack will be the CRM’s primary notification channel. The initial integration covers scheduled follow-up reminders and comment mentions.')
add_heading(doc, '4.1 Follow-up Notifications', 2)
add_p(doc, 'When a user creates a follow-up task, the CRM will schedule a direct Slack message for the assigned team member. At the scheduled time, the system will check that the task is still eligible for a reminder before sending it.')
add_p(doc, 'The notification will include the customer name, task description, scheduled date and time, and a link to the customer profile. For example, a task to call Rahul Sharma, scheduled for 11:00 AM on 20 November 2026 and assigned to Asif, will prompt a direct Slack reminder at the scheduled time if it remains pending.')
add_heading(doc, '4.2 User Mentions', 2)
add_p(doc, 'Comments on customer profiles will support @username mentions. When a user is mentioned, the CRM will identify the account and send that person an individual Slack notification containing the commenter’s name, customer name, comment content and a link to the relevant profile.')
add_heading(doc, '4.3 Technical Requirements', 2)
for item in [
    'Use a custom Slack application and Slack API.',
    'Link individual Slack accounts through OAuth and maintain a mapping between CRM users and Slack user IDs.',
    'Send direct messages through the CRM’s Slack bot integration.',
    'Track notification delivery status and log failed deliveries.',
    'Retry eligible failed notifications to reduce missed reminders.',
    'Design for use with Slack Free, subject to applicable API limits and workspace policies.',
]:
    add_bullet(doc, item)

add_heading(doc, '5 Team Management and Access Permissions', 1)
add_p(doc, 'The initial system will support approximately 5–15 team members, with two primary roles. All team members can view customer records; lead editing is restricted according to role and ownership.')
add_table(doc, ['Role', 'Access and responsibilities'], [
    ('Administrator', 'View all customer records; create and edit leads; change lead ownership and reassign customers; manage team members; view all tasks and comments; manage integrations and system settings.'),
    ('Team member', 'View all customer records; create customer records; edit and update stages for assigned leads; create comments and mention colleagues; create and manage follow-up tasks; view team tasks and customer activity.'),
], widths=[1.45, 5.85], font_size=9.0)
add_p(doc, 'Lead editing permissions will be enforced through database-level row security so that API requests cannot bypass the access rules.')

add_heading(doc, '6 Customer Import and Google Sheets', 1)
add_p(doc, 'The CRM will support one-time imports from CSV and XLSX files and Google Sheets connected through Google OAuth. The import workflow will allow users to:')
for item in [
    'Upload a CSV or XLSX file, or connect to a Google Sheet.',
    'Map spreadsheet columns to CRM fields.',
    'Preview records before importing.',
    'Identify potential duplicate customer records.',
    'Assign imported leads to team members.',
    'Set a default lead stage when a stage is not supplied.',
]:
    add_number(doc, item)
add_p(doc, 'Google Sheets will be an import source, not a continuously synchronised database. Supabase will remain the primary source of truth for customer information. Basic spreadsheet export may also be included as a utility.')

add_heading(doc, '7 Proposed Application Interface', 1)
add_p(doc, 'The application will use a minimal interface designed for quick navigation and routine use. It will contain four primary sections:')
add_table(doc, ['Section', 'Key content'], [
    ('Dashboard', 'Total customer records; leads by stage; recently added customers; upcoming follow-ups; overdue tasks; basic team-level lead statistics.'),
    ('All Leads', 'Searchable customer database; stage and assigned-user filters; customer profile pages; manual lead creation; spreadsheet imports.'),
    ('Tasks', 'Upcoming, overdue and completed tasks; tasks assigned to individual users; task status and due dates.'),
    ('Settings', 'Team member management; user permissions; Slack account connections; Google Sheets integration; basic account settings.'),
], widths=[1.35, 5.95], font_size=9.0)

add_heading(doc, '8 Proposed Technology Stack', 1)
add_p(doc, 'The proposed stack prioritises maintainability, performance and low operational overhead.')
add_table(doc, ['Component', 'Proposed technology'], [
    ('Frontend', 'Next.js and React'),
    ('UI framework', 'Tailwind CSS'),
    ('Database', 'Supabase PostgreSQL'),
    ('Authentication', 'Supabase Auth'),
    ('Access control', 'Supabase Row Level Security'),
    ('Backend functions', 'Next.js Server Functions and/or Supabase Edge Functions'),
    ('Spreadsheet integration', 'Google Sheets API'),
    ('Notifications', 'Slack API'),
    ('Scheduled tasks', 'Supabase Cron'),
    ('Hosting', 'Vercel'),
    ('Version control', 'GitHub'),
], widths=[2.05, 5.25], font_size=9.15)
add_heading(doc, '8.1 Core Database Tables', 2)
add_table(doc, ['Table', 'Purpose'], [
    ('Profiles', 'User information and team roles'),
    ('Leads', 'Customer and prospect information'),
    ('Lead comments', 'Internal discussions linked to customers'),
    ('Comment mentions', 'Users identified in comments'),
    ('Lead tasks', 'Follow-up actions, assignments and statuses'),
    ('Lead stage history', 'Previous and updated stages, user and date'),
    ('Notification outbox', 'Slack notification queue and delivery status'),
    ('Integrations', 'Connected external services'),
], widths=[2.05, 5.25], font_size=9.0)
add_p(doc, 'This structure provides a foundation for the initial release and allows the application to expand as requirements grow.')

add_heading(doc, '9 Security and Data Management', 1)
add_p(doc, 'Customer information is business-critical. The proposed system will implement the following safeguards:')
for item in [
    'Secure user authentication and role-based access control.',
    'Database-level row security for lead editing permissions.',
    'Secure storage of Slack and Google integration credentials.',
    'Server-side communication with external APIs.',
    'Validation of imported customer records.',
    'Protection against unauthorised data modification.',
    'Notification delivery logs and regular database backups.',
]:
    add_bullet(doc, item)
add_p(doc, 'Application timestamps will be stored in UTC and displayed in the Asia/Kolkata timezone.')

add_heading(doc, '10 Development Roadmap', 1)
add_table(doc, ['Phase', 'Scope', 'Key deliverables'], [
    ('1 Foundation', 'Authentication, database, user roles and permissions', 'Secure sign-in, initial schema and access rules'),
    ('2 CRM development', 'Customer database, lead stages, search and spreadsheet import', 'Lead workflows and import tools'),
    ('3 Collaboration', 'Comments, mentions, tasks and Slack integration', 'Team collaboration and notifications'),
    ('4 Testing and deployment', 'Dashboard, security testing, bug fixes and production deployment', 'Release-ready application'),
], widths=[1.4, 3.0, 2.9], font_size=8.8)
add_p(doc, 'The estimated development duration is approximately 3–5 weeks. The schedule depends on final UI requirements, integration approvals and the scope of testing.')

add_heading(doc, '11 Initial Release Exclusions', 1)
add_p(doc, 'The first release will focus on core customer management and team follow-ups. It will exclude:')
for item in [
    'WhatsApp integration and email marketing automation.',
    'Automated calling systems and AI-based lead scoring.',
    'Complex sales forecasting and payment processing.',
    'Multi-organisation SaaS functionality and advanced workflow automation.',
    'Dedicated Android or iOS applications.',
]:
    add_bullet(doc, item)
add_p(doc, 'These items can be considered in later phases based on actual usage and business requirements.')

add_heading(doc, '12 Expected Outcomes', 1)
for item in [
    'A centralised and organised customer database.',
    'Better visibility into the sales pipeline and clear ownership of customer relationships.',
    'Fewer missed follow-ups and improved coordination between team members.',
    'Faster access to customer information and reduced dependence on manually maintained spreadsheets.',
    'Better accountability through task and activity tracking.',
]:
    add_bullet(doc, item)
add_p(doc, 'The primary success measure is whether the team can consistently manage customer records, update lead stages, complete follow-ups and collaborate without depending on multiple disconnected tools.')

add_heading(doc, '13 Future Scope', 1)
add_p(doc, 'Once the initial system is stable, enhancements can be prioritised based on team feedback and operational requirements. Potential additions include:')
for item in [
    'WhatsApp Business API integration and email communication history.',
    'Advanced reporting and conversion analytics.',
    'Bulk lead assignment and automated lead distribution.',
    'Lead import synchronisation and customisable sales pipelines.',
    'Further mobile-responsive enhancements and integrations with additional business applications.',
]:
    add_bullet(doc, item)

add_heading(doc, '14 Conclusion', 1)
add_p(doc, 'This proposal addresses the operational need to keep customer information organised and ensure every lead receives timely attention. The initial CRM will focus on customer management, lead-stage tracking, follow-up scheduling and team collaboration, with Slack delivering the reminders and mentions the team needs to act. The proposed Next.js, Supabase and Slack foundation is designed to meet the current needs of a small internal team while leaving room for future development. The operating principle is one shared place to manage customers and follow-ups, with Slack keeping the team informed.')

# Set document metadata and ensure output directory exists.
doc.core_properties.title = 'Lightweight Customer Relationship Management Product Proposal'
doc.core_properties.subject = 'Internal CRM development proposal'
doc.core_properties.author = ' '
doc.core_properties.keywords = 'CRM, product proposal, customer relationship management'
OUT.parent.mkdir(parents=True, exist_ok=True)
doc.save(OUT)
print(str(OUT))


