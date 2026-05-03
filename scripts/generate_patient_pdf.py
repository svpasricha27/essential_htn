#!/usr/bin/env python3
"""Server-side patient PDF generator using reportlab. Usage: python3 generate_patient_pdf.py '<json>' out.pdf"""
import sys, json
from reportlab.lib.pagesizes import letter
from reportlab.lib.units import inch
from reportlab.lib.colors import HexColor
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, HRFlowable
from reportlab.lib.enums import TA_CENTER

NAVY = HexColor("#1a365d"); BLUE_BG = HexColor("#f0f6fa"); BLUE_BD = HexColor("#a0c4de")
GRN_BG = HexColor("#f2f7f1"); GRN_BD = HexColor("#c4d9c0"); GRN_TX = HexColor("#2d5a27")
AMB_BG = HexColor("#fdf6e3"); AMB_BD = HexColor("#e6d49c"); RED_BG = HexColor("#fdf2f2"); RED_BD = HexColor("#e6a0a0"); RED_TX = HexColor("#8b1a1a")
GRAY = HexColor("#86868b"); INK = HexColor("#1d1d1f"); WHITE = HexColor("#ffffff")

def build_pdf(data, out):
    doc = SimpleDocTemplate(out, pagesize=letter, topMargin=0.4*inch, bottomMargin=0.4*inch, leftMargin=0.6*inch, rightMargin=0.6*inch)
    ss = getSampleStyleSheet()
    ts = ParagraphStyle('T', fontName='Helvetica-Bold', fontSize=20, textColor=WHITE, alignment=TA_CENTER, spaceAfter=4)
    ds = ParagraphStyle('D', fontName='Helvetica', fontSize=10, textColor=WHITE, alignment=TA_CENTER)
    hs = ParagraphStyle('H', fontName='Helvetica-Bold', fontSize=13, textColor=NAVY, spaceBefore=10, spaceAfter=4)
    bs = ParagraphStyle('B', fontName='Helvetica', fontSize=10, textColor=INK, leading=14, spaceAfter=4)
    bps = ParagraphStyle('BP', fontName='Helvetica-Bold', fontSize=28, textColor=NAVY, alignment=TA_CENTER)
    bpl = ParagraphStyle('BL', fontName='Helvetica', fontSize=9, textColor=GRAY, alignment=TA_CENTER)
    tps = ParagraphStyle('TP', fontName='Helvetica', fontSize=9, textColor=GRN_TX, leading=12)
    ms = ParagraphStyle('M', fontName='Helvetica', fontSize=10, textColor=INK, leading=13)
    us = ParagraphStyle('U', fontName='Helvetica', fontSize=9, textColor=RED_TX, leading=12)
    fs = ParagraphStyle('F', fontName='Helvetica', fontSize=7, textColor=GRAY, alignment=TA_CENTER)
    story = []
    ht = Table([[Paragraph("Your Blood Pressure Plan", ts)],[Paragraph(data.get("date",""), ds)]], colWidths=[6.8*inch])
    ht.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),NAVY),('TOPPADDING',(0,0),(-1,0),14),('BOTTOMPADDING',(0,-1),(-1,-1),10),('LEFTPADDING',(0,0),(-1,-1),16),('RIGHTPADDING',(0,0),(-1,-1),16)]))
    story.append(ht); story.append(Spacer(1,10))
    bt = Table([[Paragraph(f"{data.get('sbp','—')}/{data.get('dbp','—')} mmHg", bps)],[Paragraph("Your blood pressure | Target: below 130 (top number)", bpl)]], colWidths=[6.8*inch])
    bt.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),BLUE_BG),('BOX',(0,0),(-1,-1),1.5,BLUE_BD),('TOPPADDING',(0,0),(-1,0),8),('BOTTOMPADDING',(0,-1),(-1,-1),8),('ALIGN',(0,0),(-1,-1),'CENTER')]))
    story.append(bt); story.append(Spacer(1,8))
    story.append(Paragraph("What is Hypertension?", hs))
    story.append(Paragraph("High blood pressure means the force of blood against your artery walls is consistently too high. Over time this can damage your heart, brain, kidneys and blood vessels. It is very treatable.", bs))
    story.append(Spacer(1,4)); story.append(Paragraph("What You Can Do", hs))
    tips = [("🧂","Reduce Salt","Aim for less than 2,000 mg/day."),("🥗","Eat Well","More fruits, vegetables, whole grains."),("🏃","Be Active","30 min brisk walking most days."),("🍷","Limit Alcohol","No more than 1–2 drinks per day.")]
    if data.get("obese"): tips.append(("⚖️","Healthy Weight","Losing 5–10 lbs helps."))
    if data.get("smoker")=="current": tips.append(("🚭","Quit Smoking","Ask about quitting support."))
    rows = [tips[i:i+2] for i in range(0,len(tips),2)]
    for row in rows:
        cells = [Paragraph(f"{t[0]} <b>{t[1]}</b> — {t[2]}", tps) for t in row]
        if len(cells)==1: cells.append(Paragraph("",tps))
        t = Table([cells], colWidths=[3.35*inch,3.35*inch])
        t.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),GRN_BG),('BOX',(0,0),(0,0),0.5,GRN_BD),('BOX',(1,0),(1,0),0.5,GRN_BD),('TOPPADDING',(0,0),(-1,-1),6),('BOTTOMPADDING',(0,0),(-1,-1),6),('LEFTPADDING',(0,0),(-1,-1),8),('RIGHTPADDING',(0,0),(-1,-1),8),('VALIGN',(0,0),(-1,-1),'TOP')]))
        story.append(t); story.append(Spacer(1,4))
    dp = data.get("drugPlan","")
    if dp:
        story.append(Paragraph("Your Medication", hs))
        mt = Table([[Paragraph(f"<b>Prescribed:</b> {dp}<br/><br/>✅ Take every day<br/>✅ Do NOT stop without talking to your provider<br/>✅ Report any side effects", ms)]], colWidths=[6.8*inch])
        mt.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),AMB_BG),('BOX',(0,0),(-1,-1),0.5,AMB_BD),('TOPPADDING',(0,0),(-1,-1),8),('BOTTOMPADDING',(0,0),(-1,-1),8),('LEFTPADDING',(0,0),(-1,-1),10)]))
        story.append(mt); story.append(Spacer(1,6))
    story.append(Paragraph("Follow-Up", hs))
    fu = f"Next visit: <b>{data.get('followUpWeeks','______ weeks')}</b>"
    if data.get("needsLabs"): fu += "<br/>Blood test (potassium and kidney function) in <b>1–2 weeks</b>"
    fu += "<br/>Monitor BP at home with a validated device"
    story.append(Paragraph(fu, bs)); story.append(Spacer(1,6))
    story.append(Paragraph("When to Seek Urgent Care", hs))
    ut = Table([[Paragraph("⚠ Severe headache with blurred vision · Chest pain or SOB · Sudden weakness/numbness · BP above 180/120", us)]], colWidths=[6.8*inch])
    ut.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,-1),RED_BG),('BOX',(0,0),(-1,-1),0.5,RED_BD),('TOPPADDING',(0,0),(-1,-1),6),('BOTTOMPADDING',(0,0),(-1,-1),6),('LEFTPADDING',(0,0),(-1,-1),10)]))
    story.append(ut); story.append(Spacer(1,10))
    story.append(HRFlowable(width="100%",thickness=0.5,color=GRAY)); story.append(Spacer(1,4))
    story.append(Paragraph("Based on Hypertension Canada 2025 &amp; AHA/ACC 2025", fs))
    doc.build(story); return out

if __name__ == "__main__":
    if len(sys.argv)<3: print("Usage: python3 generate_patient_pdf.py '<json>' out.pdf"); sys.exit(1)
    print(f"PDF generated: {build_pdf(json.loads(sys.argv[1]), sys.argv[2])}")
