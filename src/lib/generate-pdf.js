// Client-side patient handout PDF generator
// Opens a styled print view that can be saved as PDF via browser print

export function generatePatientPDF(data) {
  const { sbp, dbp, drugPlan, obese, smoker, followUpWeeks, needsLabs } = data;

  // Build lifestyle tips specific to patient
  const tips = [
    { icon: '🧂', title: 'Reduce Salt', body: 'Aim for less than 2,000 mg per day. Most salt is hidden in processed and restaurant food — not the shaker.' },
    { icon: '🥗', title: 'Eat Well', body: 'Eat more fruits, vegetables, whole grains, and low-fat dairy. The DASH eating pattern is proven to lower blood pressure.' },
    { icon: '🏃', title: 'Be Active', body: 'Aim for 30 minutes of brisk walking or other exercise on most days — at least 150 minutes per week.' },
    { icon: '🍷', title: 'Limit Alcohol', body: 'No more than 1–2 standard drinks per day. Reducing alcohol lowers blood pressure.' },
  ];
  if (obese) tips.push({ icon: '⚖️', title: 'Healthy Weight', body: 'Losing even 5–10 pounds can meaningfully lower your blood pressure. Every kilogram lost reduces BP by about 1 mmHg.' });
  if (smoker === 'current') tips.push({ icon: '🚭', title: 'Quit Smoking', body: 'Smoking significantly increases your risk of heart attack and stroke. Ask your provider about quitting support and resources.' });
  else if (smoker === 'ex') tips.push({ icon: '✅', title: 'Stay Smoke-Free', body: 'Well done on quitting. Staying smoke-free continues to improve your cardiovascular health over time.' });

  const tipsHTML = tips.map(t =>
    `<div class="tip"><span class="tip-icon">${t.icon}</span><div><strong>${t.title}</strong><br/>${t.body}</div></div>`
  ).join('');

  const medSection = drugPlan ? `
    <div class="section">
      <h2>Your Medication</h2>
      <div class="med-box">
        <p class="med-name">${drugPlan}</p>
        <ul>
          <li>Take every day, even when you feel fine</li>
          <li>High blood pressure usually has <strong>no symptoms</strong> — medication works silently to protect you</li>
          <li>Do not stop without talking to your provider first</li>
          <li>If you notice side effects, tell your provider — many alternative medications exist</li>
        </ul>
      </div>
    </div>` : '';

  const labLine = needsLabs
    ? `<li>You will need a <strong>blood test</strong> (potassium and kidney function) in <strong>1–2 weeks</strong></li>`
    : '';

  const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Your Blood Pressure Plan</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Source+Serif+4:wght@400;600;700&family=Inter:wght@400;500;600&display=swap');
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: 'Inter', sans-serif; color: #1d1d1f; background: #fff; }
  .page { max-width: 700px; margin: 0 auto; padding: 24px 36px; }
  .header { border-bottom: 3px solid #8b2332; padding-bottom: 12px; margin-bottom: 16px; text-align: center; }
  .header h1 { font-family: 'Source Serif 4', Georgia, serif; font-size: 22px; font-weight: 700; color: #1d1d1f; }
  .header .date { font-size: 11px; color: #86868b; margin-top: 4px; }
  .bp-box { text-align: center; padding: 14px; margin-bottom: 16px; border: 2px solid #a0c4de; background: #f0f6fa; }
  .bp-value { font-family: 'Source Serif 4', serif; font-size: 28px; font-weight: 700; color: #1d1d1f; }
  .bp-label { font-size: 10px; color: #515154; margin-top: 2px; }
  .section { margin-bottom: 14px; }
  .section h2 { font-family: 'Source Serif 4', serif; font-size: 14px; font-weight: 700; color: #1d1d1f; border-bottom: 1px solid #d2d2d7; padding-bottom: 4px; margin-bottom: 8px; }
  .section p { font-size: 11px; line-height: 1.6; }
  .tips-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  .tip { display: flex; gap: 8px; padding: 8px 10px; background: #f2f7f1; border: 1px solid #c4d9c0; font-size: 10px; line-height: 1.5; }
  .tip-icon { font-size: 16px; flex-shrink: 0; }
  .med-box { padding: 12px; background: #fdf6e3; border: 1px solid #e6d49c; font-size: 11px; line-height: 1.6; }
  .med-name { font-weight: 700; font-size: 12px; margin-bottom: 8px; }
  .med-box ul { padding-left: 18px; margin: 0; }
  .med-box li { margin-bottom: 3px; }
  .fu-list { font-size: 11px; line-height: 1.8; padding-left: 18px; }
  .urgent { padding: 10px 12px; background: #fdf2f2; border: 1px solid #e6a0a0; font-size: 10px; line-height: 1.5; color: #8b1a1a; }
  .urgent strong { display: block; margin-bottom: 4px; }
  .footer { text-align: center; font-size: 8px; color: #86868b; margin-top: 14px; border-top: 1px solid #d2d2d7; padding-top: 8px; line-height: 1.6; }
  @media print { .page { padding: 16px 24px; } }
</style></head>
<body><div class="page">
  <div class="header">
    <h1>Your Blood Pressure Plan</h1>
    <div class="date">${new Date().toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' })}</div>
  </div>
  <div class="bp-box">
    <div class="bp-value">${sbp || '—'}/${dbp || '—'} mmHg</div>
    <div class="bp-label">Your blood pressure reading&ensp;|&ensp;Target: below 130 (top number)</div>
  </div>
  <div class="section">
    <h2>What is Hypertension?</h2>
    <p>High blood pressure means the force of blood against your artery walls is consistently too high. Over time, this can damage your heart, brain, kidneys, and blood vessels. It is very treatable with lifestyle changes and, when needed, medications.</p>
  </div>
  <div class="section">
    <h2>What You Can Do</h2>
    <div class="tips-grid">${tipsHTML}</div>
  </div>
  ${medSection}
  <div class="section">
    <h2>Follow-Up</h2>
    <ul class="fu-list">
      <li>Your next appointment is in <strong>${followUpWeeks || '______ weeks'}</strong></li>
      ${labLine}
      <li>Monitor your blood pressure at home if you have a validated device</li>
    </ul>
  </div>
  <div class="section">
    <h2>When to Seek Urgent Care</h2>
    <div class="urgent">
      <strong>Go to your nearest emergency department if you experience:</strong>
      Sudden severe headache with blurred vision &bull;
      Chest pain or shortness of breath &bull;
      Sudden weakness, numbness, or difficulty speaking &bull;
      Blood pressure consistently above 180/120 at home
    </div>
  </div>
  <div class="footer">
    Based on Hypertension Canada 2025 and AHA/ACC 2025 guidelines.<br/>
    For informational purposes only — always follow your healthcare provider's advice.
  </div>
</div></body></html>`;

  const w = window.open('', '_blank');
  if (w) {
    w.document.write(html);
    w.document.close();
    setTimeout(() => w.print(), 500);
  }
}
