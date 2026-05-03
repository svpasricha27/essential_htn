'use client';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { calcEGFR, isHighRisk, assessBP, treatmentDecision, getDrugOptions, getSecondaryAlerts, getFollowUpInterval, getSideEffectsByMeds } from '../lib/clinical-logic';
import { saveEncounter } from '../lib/supabase';
import { generatePatientPDF } from '../lib/generate-pdf';

// ─── Initial state factory ───
function makeState() {
  return {
    sex: '', age: '', bmi: '', pregnant: '', desirePreg: '', smoking: '',
    cm: {}, cvdRisk: '', calcRisk: null,
    bpMethod: '', sbp: '', dbp: '', oobChoice: '', oobType: '',
    labMode: 'egfr', egfr: '', cr: '', crUnit: 'umol', k: '', acr: '',
    sec: {}, workup: {},
    selDrugs: [],
    // Module B extras
    currentMeds: [], medText: '', adherence: '', sideEffects: {},
    showStopBang: false, sbData: {},
  };
}

export default function HTNApp() {
  const [co, setCo] = useState('ca');
  const [mod, setMod] = useState('a');
  const [step, setStep] = useState(0);
  const [s, setS] = useState(makeState());
  const [valErr, setValErr] = useState('');
  const [saved, setSaved] = useState(false);

  // Reset pregnancy fields when sex changes
  useEffect(() => { if (s.sex !== 'female') setS(p => ({ ...p, pregnant: '', desirePreg: '' })); }, [s.sex]);

  // Derived values
  const bmiN = parseFloat(s.bmi) || 0;
  const isObese = bmiN >= 30;
  const sbpN = parseFloat(s.sbp) || 0;
  const dbpN = parseFloat(s.dbp) || 0;
  const kN = parseFloat(s.k) || 4.0;
  const avoidRASi = s.pregnant === 'yes' || s.desirePreg === 'yes' || s.desirePreg === 'unknown';
  const showPregDesire = s.sex === 'female' && ['18-39', '40-54'].includes(s.age) && s.pregnant !== 'yes';

  const egfrN = useMemo(() => {
    if (s.labMode === 'egfr') return parseFloat(s.egfr) || 999;
    return calcEGFR(s.cr, s.crUnit, s.sex, s.age) || 999;
  }, [s.labMode, s.egfr, s.cr, s.crUnit, s.sex, s.age]);

  const acrT = co === 'ca' ? 3 : 30;
  const hasAlb = (parseFloat(s.acr) || 0) >= acrT;
  const isOffice = s.bpMethod === 'aobp' || s.bpMethod === 'office';
  const isOOB = s.bpMethod === 'hbpm' || s.bpMethod === 'abpm';
  const arranging = isOffice && s.oobChoice === 'arrange';

  const highRisk = useMemo(() => isHighRisk(s.cm, egfrN, hasAlb, s.age, s.cvdRisk, s.calcRisk, co), [s.cm, egfrN, hasAlb, s.age, s.cvdRisk, s.calcRisk, co]);
  const bpResult = useMemo(() => assessBP(s.sbp, s.dbp, s.bpMethod, s.cm, isObese), [s.sbp, s.dbp, s.bpMethod, s.cm, isObese]);
  const confirmedHTN = bpResult.category === 'confirmed' || (isOffice && s.oobChoice === 'accept' && (sbpN >= 130 || dbpN >= 80));
  const treatment = useMemo(() => treatmentDecision(s.sbp, s.dbp, highRisk, confirmedHTN), [s.sbp, s.dbp, highRisk, confirmedHTN]);
  const drugOpts = useMemo(() => getDrugOptions(s.cm, co, avoidRASi, s.k, egfrN, hasAlb), [s.cm, co, avoidRASi, s.k, egfrN, hasAlb]);
  const secondaryResult = useMemo(() => getSecondaryAlerts(s.sec, s.k, s.sbp, s.cm, s.sex, s.age, s.smoking), [s.sec, s.k, s.sbp, s.cm, s.sex, s.age, s.smoking]);
  const followUp = useMemo(() => {
    const startingRASi = s.selDrugs.some(d => d.includes('ACE') || d.includes('ARB') || d.includes('sartan') || d.includes('pril') || d.includes('ARNi'));
    return getFollowUpInterval(treatment.needsPharmaco, startingRASi);
  }, [treatment.needsPharmaco, s.selDrugs]);

  // Module B specific
  const bSideEffects = useMemo(() => {
    const meds = s.currentMeds.map(m => ({ name: m.name, class: m.class }));
    return getSideEffectsByMeds(meds);
  }, [s.currentMeds]);

  const bHasR = s.currentMeds.some(m => ['ACEi', 'ARB', 'ARNi'].includes(m.class));
  const bHasT = s.currentMeds.some(m => ['Thiazide', 'TZ'].includes(m.class));
  const bHasC = s.currentMeds.some(m => ['CCB'].includes(m.class));
  const bHasM = s.currentMeds.some(m => ['MRA'].includes(m.class));
  const bFirstLineCount = [bHasR, bHasT, bHasC].filter(Boolean).length;
  const bAtTarget = parseFloat(s.sbp) > 0 && parseFloat(s.sbp) < 130;

  // Helpers
  const set = (key, val) => { setS(p => ({ ...p, [key]: val })); setValErr(''); };
  const setCm = (key, val) => setS(p => ({ ...p, cm: { ...p.cm, [key]: val } }));
  const setSec = (key, val) => setS(p => ({ ...p, sec: { ...p.sec, [key]: val } }));
  const setWU = (key, val) => setS(p => ({ ...p, workup: { ...p.workup, [key]: val } }));

  // ─── Validation ───
  const validateProfile = () => {
    if (!s.sex) return 'Sex is required';
    if (!s.age) return 'Age range is required';
    if (!s.bmi) return 'BMI is required';
    if (s.pregnant === 'yes') return 'This tool does not manage pregnancy-related hypertension';
    if (!s.smoking) return 'Smoking status is required';
    const needsRisk = !s.cm.cad && !s.cm.hfref && !s.cm.hfpef && !s.cm.stroke && !s.cm.pad && !s.cm.dm1 && !s.cm.dm2 && s.age !== '75+';
    if (needsRisk && !s.cvdRisk) return `Cardiovascular risk assessment (${co === 'ca' ? 'Framingham' : 'PREVENT'}) is required`;
    return '';
  };
  const validateBP = () => {
    if (!s.bpMethod) return 'Measurement method is required';
    if (!s.sbp || !s.dbp) return 'Blood pressure values are required';
    return '';
  };

  // ─── Clinical Note Generator ───
  const clinicalNote = useMemo(() => {
    const L = [];
    L.push('HYPERTENSION MANAGEMENT — CLINICAL NOTE');
    L.push(`Date: ${new Date().toLocaleDateString()}`);
    L.push(`Module: ${mod === 'a' ? 'Initial Diagnosis and Management' : 'Medication Titration and Follow-Up'}`);
    L.push(`Guideline: ${co === 'ca' ? 'Hypertension Canada 2025' : 'AHA/ACC 2025'}`);
    L.push('');
    L.push(`PATIENT: Sex: ${s.sex || '—'} | Age: ${s.age || '—'} | BMI: ${s.bmi || '—'}${isObese ? ' (obesity)' : ''} | Smoking: ${s.smoking || '—'}`);
    if (s.desirePreg === 'yes' || s.desirePreg === 'unknown') L.push('** Childbearing potential identified — ACE inhibitors and ARBs avoided **');
    L.push('');
    L.push(`BLOOD PRESSURE: ${({ aobp: 'Automated office BP (average)', office: 'Non-standardized office BP', hbpm: 'Home BP monitoring (average)', abpm: '24-hour ambulatory BP (mean)' })[s.bpMethod] || '—'}`);
    L.push(`Reading: ${s.sbp || '—'}/${s.dbp || '—'} mmHg`);
    L.push(`Assessment: ${bpResult.diagnosis || '—'}`);
    if (isOffice && s.oobChoice === 'accept') L.push('Out-of-office confirmation not performed — accepted with acknowledged limitations.');
    if (arranging) L.push(`Arranged: ${s.oobType === 'hbpm' ? 'Home blood pressure monitoring (7-day protocol)' : '24-hour ambulatory blood pressure monitoring'}`);
    L.push('');
    const comList = [];
    if (s.cm.cad) comList.push('CAD'); if (s.cm.hfref) comList.push('HFrEF'); if (s.cm.hfpef) comList.push('HFpEF');
    if (s.cm.stroke) comList.push('Prior stroke/TIA'); if (s.cm.pad) comList.push('PAD'); if (s.cm.afib) comList.push('AF');
    if (s.cm.dm1) comList.push('Type 1 DM'); if (s.cm.dm2) comList.push('Type 2 DM'); if (isObese) comList.push('Obesity');
    if (s.cm.ckd) comList.push('CKD'); if (s.cm.osa) comList.push('OSA'); if (s.cm.dyslipidemia) comList.push('Dyslipidemia');
    L.push(`COMORBIDITIES: ${comList.join(', ') || 'None identified'}`);
    L.push(`CARDIOVASCULAR RISK: ${highRisk ? 'HIGH' : 'Lower'}`);
    L.push('');
    L.push(`LABS: eGFR: ${egfrN === 999 ? '—' : egfrN} mL/min/1.73m² | K⁺: ${s.k || '—'} mmol/L | ACR: ${s.acr || '—'} ${co === 'ca' ? 'mg/mmol' : 'mg/g'}`);
    L.push('');
    const sFlags = secondaryResult.alerts.filter(a => a.type === 'warning').map(a => a.title);
    L.push(`SECONDARY HYPERTENSION SCREEN: ${sFlags.length ? sFlags.join('; ') : 'No red flags identified'}`);
    const planned = Object.entries(s.workup).filter(([, v]) => v).map(([k]) => k);
    if (planned.length) L.push(`WORKUP ORDERED: ${planned.join(', ')}`);
    L.push('');

    if (mod === 'b') {
      L.push(`CURRENT MEDICATIONS: ${s.currentMeds.map(m => `${m.name} ${m.dose || ''}`).join(', ') || 'None'}`);
      L.push(`ADHERENCE: ${s.adherence || '—'}`);
      const seList = Object.entries(s.sideEffects).filter(([, v]) => v).map(([k]) => k);
      L.push(`SIDE EFFECTS: ${seList.length ? seList.join(', ') : 'None reported'}`);
      L.push(`TARGET STATUS: ${bAtTarget ? 'AT TARGET (SBP < 130)' : 'NOT AT TARGET'}`);
      L.push('');
    }

    L.push('PLAN:');
    if (arranging) {
      L.push(`1. Arrange ${s.oobType === 'hbpm' ? 'home blood pressure monitoring (7-day protocol)' : '24-hour ambulatory blood pressure monitoring'}`);
      L.push('2. Return with results for further assessment');
      L.push('3. Lifestyle counselling provided');
    } else {
      L.push(`Treatment decision: ${treatment.decision || '—'}`);
      if (s.selDrugs.length) L.push(`Medication: ${s.selDrugs.join('; ')}`);
      L.push('Target: Systolic BP < 130 mmHg (standardized measurement)');
      L.push('Lifestyle: sodium < 2 g/day, DASH diet, exercise ≥ 150 min/week, weight management, alcohol moderation, smoking cessation');
      L.push(`Follow-up: ${followUp.weeks}`);
      if (followUp.needsLabs) L.push(`Labs: ${followUp.labText}`);
    }
    return L.join('\n');
  }, [mod, co, s, isObese, bpResult, isOffice, arranging, highRisk, egfrN, secondaryResult, treatment, followUp, bAtTarget]);

  // ─── Save to Supabase ───
  const doSave = async () => {
    const data = {
      module: mod === 'a' ? 'initial' : 'titration',
      country: co,
      sex: s.sex, age_range: s.age, bmi: parseFloat(s.bmi) || null,
      smoking: s.smoking, pregnant: s.pregnant, desires_pregnancy: s.desirePreg,
      comorbidities: s.cm, high_cvd_risk: highRisk, cvd_risk_score: s.calcRisk,
      bp_method: s.bpMethod, sbp: parseInt(s.sbp) || null, dbp: parseInt(s.dbp) || null,
      diagnosis: bpResult.diagnosis,
      out_of_office_arranged: arranging ? s.oobType : null,
      egfr: egfrN === 999 ? null : egfrN,
      potassium: parseFloat(s.k) || null, acr: parseFloat(s.acr) || null,
      secondary_checks: s.sec,
      secondary_alerts: secondaryResult.alerts.map(a => a.title),
      workup_planned: Object.entries(s.workup).filter(([, v]) => v).map(([k]) => k),
      treatment_decision: treatment.decision,
      needs_pharmacotherapy: treatment.needsPharmaco,
      selected_medications: s.selDrugs,
      current_medications: mod === 'b' ? s.currentMeds : [],
      adherence: s.adherence || null,
      side_effects: Object.entries(s.sideEffects).filter(([, v]) => v).map(([k]) => k),
      at_target: mod === 'b' ? bAtTarget : null,
      clinical_note: clinicalNote,
      follow_up_weeks: followUp.weeks,
    };
    const result = await saveEncounter(data);
    if (result) setSaved(true);
  };

  // ─── PDF ───
  const doPDF = () => {
    generatePatientPDF({
      sbp: s.sbp, dbp: s.dbp,
      drugPlan: s.selDrugs.join('; ') || '',
      obese: isObese,
      smoker: s.smoking,
      followUpWeeks: followUp.weeks,
      needsLabs: followUp.needsLabs,
    });
  };

  // ─── Steps ───
  const stepsA = arranging
    ? ['Profile', 'Blood Pressure', 'Summary']
    : ['Profile', 'Blood Pressure', 'Labs', 'Secondary', 'Treatment', 'Summary'];
  const stepsB = ['Profile', 'Blood Pressure', 'Medications', 'Labs & Side Effects', 'Titration', 'Summary'];
  const steps = mod === 'a' ? stepsA : stepsB;
  const maxStep = steps.length - 1;

  const nextStep = () => {
    let err = '';
    if (step === 0) err = validateProfile();
    if (step === 1) err = validateBP();
    if (err) { setValErr(err); return; }
    setValErr('');
    setStep(Math.min(step + 1, maxStep));
  };

  // ─── Common medication list for Module B ───
  const MED_OPTIONS = [
    { name: 'Ramipril', class: 'ACEi', doses: ['2.5 mg', '5 mg', '10 mg'] },
    { name: 'Perindopril', class: 'ACEi', doses: ['2 mg', '4 mg', '8 mg'] },
    { name: 'Lisinopril', class: 'ACEi', doses: ['5 mg', '10 mg', '20 mg', '40 mg'] },
    { name: 'Irbesartan', class: 'ARB', doses: ['75 mg', '150 mg', '300 mg'] },
    { name: 'Telmisartan', class: 'ARB', doses: ['20 mg', '40 mg', '80 mg'] },
    { name: 'Candesartan', class: 'ARB', doses: ['8 mg', '16 mg', '32 mg'] },
    { name: 'Valsartan', class: 'ARB', doses: ['80 mg', '160 mg', '320 mg'] },
    { name: 'Losartan', class: 'ARB', doses: ['25 mg', '50 mg', '100 mg'] },
    { name: 'Amlodipine', class: 'CCB', doses: ['2.5 mg', '5 mg', '10 mg'] },
    { name: 'Nifedipine XL', class: 'CCB', doses: ['30 mg', '60 mg', '90 mg'] },
    { name: 'HCTZ', class: 'Thiazide', doses: ['12.5 mg', '25 mg'] },
    { name: 'Chlorthalidone', class: 'Thiazide', doses: ['12.5 mg', '25 mg'] },
    { name: 'Indapamide', class: 'Thiazide', doses: ['1.25 mg', '2.5 mg'] },
    { name: 'Bisoprolol', class: 'BB', doses: ['2.5 mg', '5 mg', '10 mg'] },
    { name: 'Carvedilol', class: 'BB', doses: ['6.25 mg', '12.5 mg', '25 mg'] },
    { name: 'Metoprolol succinate', class: 'BB', doses: ['25 mg', '50 mg', '100 mg', '200 mg'] },
    { name: 'Spironolactone', class: 'MRA', doses: ['12.5 mg', '25 mg', '50 mg'] },
    { name: 'Eplerenone', class: 'MRA', doses: ['25 mg', '50 mg'] },
    { name: 'Sacubitril/Valsartan', class: 'ARNi', doses: ['24/26 mg', '49/51 mg', '97/103 mg'] },
    { name: 'Dapagliflozin', class: 'SGLT2i', doses: ['10 mg'] },
    { name: 'Empagliflozin', class: 'SGLT2i', doses: ['10 mg', '25 mg'] },
  ];

  // ─── RENDER ───
  return (
    <div>
      {/* Header */}
      <header className="app-header">
        <div className="app-header-inner">
          <div>
            <div className="app-title">Hypertension Management Tool</div>
            <div className="app-subtitle">Hypertension Canada 2025 &amp; AHA/ACC 2025</div>
          </div>
          <div className="country-toggle">
            <button className={`country-btn ${co === 'ca' ? 'active' : ''}`} onClick={() => setCo('ca')}>Canada</button>
            <button className={`country-btn ${co === 'us' ? 'active' : ''}`} onClick={() => setCo('us')}>United States</button>
          </div>
        </div>
      </header>
      <div className="app-disclaimer">
        This tool provides clinical decision support only. It does not replace clinical judgment and is not intended for use in pregnancy or pediatrics.
      </div>

      <div className="app-container">
        {/* Module tabs */}
        <div className="module-tabs">
          <button className={`module-tab ${mod === 'a' ? 'active' : ''}`} onClick={() => { setMod('a'); setStep(0); }}>
            Initial Diagnosis and Management
          </button>
          <button className={`module-tab ${mod === 'b' ? 'active' : ''}`} onClick={() => { setMod('b'); setStep(0); }}>
            Medication Titration and Follow-Up
          </button>
        </div>

        {/* Step nav */}
        <div className="step-nav">
          {steps.map((label, i) => (
            <div className="step-item" key={i}>
              <div className={`step-dot ${i < step ? 'done' : i === step ? 'active' : ''}`}>{i < step ? '✓' : i + 1}</div>
              <span className={`step-label ${i === step ? 'active' : ''}`}>{label}</span>
              {i < steps.length - 1 && <span className="step-sep">→</span>}
            </div>
          ))}
        </div>

        {valErr && <div className="validation-error">Required: {valErr}</div>}

        {/* ═══════════════════════════════════════ */}
        {/* STEP 0: Patient Profile (both modules) */}
        {/* ═══════════════════════════════════════ */}
        {step === 0 && (
          <div>
            <div className="section">
              <h2 className="section-title">Patient Profile and Comorbidities</h2>

              <div className="field-row-3">
                <div className="field">
                  <label className="field-label">Sex <span className="required">*</span></label>
                  <select className="select-input" value={s.sex} onChange={e => set('sex', e.target.value)}>
                    <option value="">Select</option>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div className="field">
                  <label className="field-label">Age range <span className="required">*</span></label>
                  <select className="select-input" value={s.age} onChange={e => set('age', e.target.value)}>
                    <option value="">Select</option>
                    {[['18-39', '18–39'], ['40-54', '40–54'], ['55-64', '55–64'], ['65-74', '65–74'], ['75+', '≥ 75']].map(([v, l]) =>
                      <option key={v} value={v}>{l}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label className="field-label">BMI <span className="required">*</span></label>
                  <input className="input" type="number" value={s.bmi} onChange={e => set('bmi', e.target.value)} placeholder="28" step="0.1" />
                  {isObese && <div className="field-hint" style={{ color: 'var(--color-caution)', fontWeight: 600 }}>Obesity (BMI ≥ 30)</div>}
                </div>
              </div>

              {s.sex === 'female' && (
                <div className="field">
                  <label className="field-label">Pregnant or planning pregnancy?</label>
                  <div className="radio-group">
                    {[['yes', 'Yes'], ['no', 'No']].map(([v, l]) =>
                      <label key={v} className="radio-item"><input type="radio" name="preg" checked={s.pregnant === v} onChange={() => set('pregnant', v)} />{l}</label>)}
                  </div>
                </div>
              )}
              {s.pregnant === 'yes' && <div className="clinical-alert danger"><div className="alert-title">This tool does not manage pregnancy-related hypertension. ACE inhibitors and ARBs are contraindicated.</div></div>}
              {showPregDesire && s.pregnant === 'no' && (
                <div className="field">
                  <label className="field-label">May desire pregnancy in the future?</label>
                  <div className="radio-group">
                    {[['yes', 'Yes'], ['no', 'No / Not applicable'], ['unknown', 'Unknown — will discuss']].map(([v, l]) =>
                      <label key={v} className="radio-item"><input type="radio" name="dp" checked={s.desirePreg === v} onChange={() => set('desirePreg', v)} />{l}</label>)}
                  </div>
                </div>
              )}
              {s.sex === 'female' && (s.desirePreg === 'yes' || s.desirePreg === 'unknown') &&
                <div className="clinical-alert caution"><div className="alert-title">ACE inhibitors and ARBs are teratogenic — these will be excluded from medication options.</div></div>}

              {s.pregnant !== 'yes' && (
                <>
                  <div className="field">
                    <label className="field-label">Smoking status <span className="required">*</span></label>
                    <select className="select-input" value={s.smoking} onChange={e => set('smoking', e.target.value)}>
                      <option value="">Select</option>
                      <option value="current">Current smoker</option>
                      <option value="ex">Ex-smoker</option>
                      <option value="never">Never smoked</option>
                    </select>
                  </div>

                  <div className="section-subtitle">Cardiovascular conditions</div>
                  <div className="check-grid">
                    {[['cad', 'Coronary artery disease'], ['hfref', 'Heart failure, reduced EF (≤ 40%)'], ['hfpef', 'Heart failure, preserved EF (> 40%)'],
                      ['stroke', 'Prior stroke or TIA'], ['pad', 'Peripheral artery disease'], ['afib', 'Atrial fibrillation'], ['aortic', 'Aortic disease']].map(([k, l]) =>
                      <label key={k} className="check-item"><input type="checkbox" checked={!!s.cm[k]} onChange={e => setCm(k, e.target.checked)} />{l}</label>)}
                  </div>
                  <div className="section-subtitle">Metabolic and other conditions</div>
                  <div className="check-grid">
                    {[['dm1', 'Type 1 diabetes'], ['dm2', 'Type 2 diabetes'], ['ckd', 'Chronic kidney disease'], ['osa', 'Obstructive sleep apnea'], ['dyslipidemia', 'Dyslipidemia']].map(([k, l]) =>
                      <label key={k} className="check-item"><input type="checkbox" checked={!!s.cm[k]} onChange={e => setCm(k, e.target.checked)} />{l}</label>)}
                  </div>

                  {/* CVD Risk question — only if no established high-risk condition */}
                  {!s.cm.cad && !s.cm.hfref && !s.cm.hfpef && !s.cm.stroke && !s.cm.pad && !s.cm.dm1 && !s.cm.dm2 && s.age !== '75+' && (
                    <div className="field" style={{ marginTop: 12 }}>
                      <label className="field-label">{co === 'ca' ? 'Framingham 10-year risk ≥ 20%?' : 'PREVENT 10-year CVD risk ≥ 7.5%?'} <span className="required">*</span></label>
                      <div className="radio-group">
                        {[['yes', 'Yes — high risk'], ['no', 'No'], ['calc', 'Calculate']].map(([v, l]) =>
                          <label key={v} className="radio-item"><input type="radio" name="cvdr" checked={s.cvdRisk === v} onChange={() => set('cvdRisk', v)} />{l}</label>)}
                      </div>
                    </div>
                  )}

                  <div className={`risk-box ${highRisk ? 'high' : 'low'}`}>
                    <span className={`risk-tag ${highRisk ? 'high' : 'low'}`}>{highRisk ? 'HIGH RISK' : 'LOWER RISK'}</span>
                    {highRisk ? 'Pharmacotherapy recommended at systolic BP ≥ 130 mmHg.' : 'If systolic 130–139 mmHg, trial lifestyle changes for 3–6 months.'}
                  </div>
                </>
              )}
            </div>
            <div className="btn-row">
              <div />
              <button className="btn btn-primary" onClick={nextStep} disabled={s.pregnant === 'yes'}>Next → Blood Pressure</button>
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════ */}
        {/* STEP 1: Blood Pressure (both modules)  */}
        {/* ═══════════════════════════════════════ */}
        {step === 1 && (
          <div>
            <div className="section">
              <h2 className="section-title">Blood Pressure Measurement</h2>
              <div className="field">
                <label className="field-label">How was blood pressure measured? <span className="required">*</span></label>
                <select className="select-input" value={s.bpMethod} onChange={e => { set('bpMethod', e.target.value); set('oobChoice', ''); }}>
                  <option value="">Select method</option>
                  <option value="hbpm">Home blood pressure average (preferred for confirmation)</option>
                  <option value="abpm">24-hour ambulatory blood pressure mean (gold standard)</option>
                  <option value="aobp">Automated office blood pressure average</option>
                  <option value="office">Non-standardized office blood pressure</option>
                </select>
              </div>
              {s.bpMethod === 'office' && (
                <div className="clinical-alert caution"><div className="alert-title">Non-standardized readings may be 5–10 mmHg higher than true blood pressure. Use a validated automated device with 3 readings averaged after 1–5 minutes of seated rest.</div></div>
              )}
              {s.bpMethod && (
                <div className="field-row">
                  <div className="field">
                    <label className="field-label">{s.bpMethod === 'abpm' ? 'ABPM mean systolic' : s.bpMethod === 'hbpm' ? 'Home average systolic' : 'Office average systolic'} <span className="required">*</span></label>
                    <input className="input" type="number" value={s.sbp} onChange={e => set('sbp', e.target.value)} placeholder="132" />
                  </div>
                  <div className="field">
                    <label className="field-label">{s.bpMethod === 'abpm' ? 'ABPM mean diastolic' : s.bpMethod === 'hbpm' ? 'Home average diastolic' : 'Office average diastolic'} <span className="required">*</span></label>
                    <input className="input" type="number" value={s.dbp} onChange={e => set('dbp', e.target.value)} placeholder="82" />
                  </div>
                </div>
              )}
              {bpResult.diagnosis && (
                <div className={`dx-box ${bpResult.category === 'confirmed' ? 'confirmed' : bpResult.category === 'normal' ? 'normal' : 'elevated'}`}>
                  {bpResult.diagnosis}
                </div>
              )}
              {isOffice && sbpN >= 120 && (
                <div style={{ marginTop: 12 }}>
                  <div className="section-subtitle">Office blood pressure requires out-of-office confirmation</div>
                  <div className="radio-group">
                    <label className="radio-item"><input type="radio" name="oob" checked={s.oobChoice === 'accept'} onChange={() => set('oobChoice', 'accept')} />Accept and continue (acknowledging limitations of office-only measurement)</label>
                    <label className="radio-item"><input type="radio" name="oob" checked={s.oobChoice === 'arrange'} onChange={() => set('oobChoice', 'arrange')} />Arrange out-of-office blood pressure first (recommended)</label>
                  </div>
                  {s.oobChoice === 'arrange' && (
                    <div style={{ marginLeft: 20, borderLeft: '2px solid var(--color-rule)', paddingLeft: 16, marginTop: 8 }}>
                      <div className="radio-group">
                        <label className="radio-item"><input type="radio" name="oobt" checked={s.oobType === 'hbpm'} onChange={() => set('oobType', 'hbpm')} />Home blood pressure monitoring (7-day protocol, duplicate morning and evening)</label>
                        <label className="radio-item"><input type="radio" name="oobt" checked={s.oobType === 'abpm'} onChange={() => set('oobType', 'abpm')} />24-hour ambulatory blood pressure monitoring</label>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="btn-row">
              <button className="btn btn-secondary" onClick={() => setStep(0)}>← Back</button>
              {(arranging && s.oobType) || (s.oobChoice === 'accept') || isOOB ? (
                <button className="btn btn-primary" onClick={nextStep}>
                  {arranging ? 'Next → Summary' : mod === 'b' ? 'Next → Medications' : 'Next → Labs'}
                </button>
              ) : null}
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════ */}
        {/* MODULE A: Steps 2–5                        */}
        {/* ═══════════════════════════════════════════ */}

        {/* Arranging summary (Module A only) */}
        {mod === 'a' && step === 2 && arranging && (
          <div>
            <div className="section">
              <h2 className="section-title">Out-of-Office Blood Pressure Arranged</h2>
              <div className="clinical-alert note">
                <div className="alert-title">Patient to complete {s.oobType === 'hbpm' ? 'home blood pressure monitoring' : '24-hour ambulatory monitoring'} and return with results.</div>
              </div>
              <textarea className="note-textarea" readOnly value={clinicalNote} rows={16} />
              <button className="btn btn-copy" onClick={() => navigator.clipboard?.writeText(clinicalNote)}>Copy clinical note</button>
              <div style={{ marginTop: 16 }}>
                <button className="btn btn-pdf" onClick={doPDF}>Generate patient handout (PDF)</button>
              </div>
              <button className="btn btn-primary" onClick={doSave} style={{ marginTop: 8, width: '100%' }}>{saved ? '✓ Saved' : 'Save to database'}</button>
            </div>
            <div className="btn-row"><button className="btn btn-secondary" onClick={() => setStep(1)}>← Back</button><div /></div>
          </div>
        )}

        {/* Module A Step 2: Labs */}
        {mod === 'a' && step === 2 && !arranging && (
          <div>
            <div className="section">
              <h2 className="section-title">Baseline Laboratory Values</h2>
              <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
                <button className={`btn ${s.labMode === 'egfr' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => set('labMode', 'egfr')}>Enter eGFR directly</button>
                <button className={`btn ${s.labMode === 'cr' ? 'btn-primary' : 'btn-secondary'}`} onClick={() => set('labMode', 'cr')}>Calculate from creatinine</button>
              </div>
              <div className="field-row-3">
                {s.labMode === 'egfr' ? (
                  <div className="field"><label className="field-label">eGFR (mL/min/1.73m²)</label><input className="input" type="number" value={s.egfr} onChange={e => set('egfr', e.target.value)} placeholder="90" /></div>
                ) : (
                  <div className="field">
                    <label className="field-label">Creatinine</label>
                    <div className="input-group">
                      <input className="input" type="number" value={s.cr} onChange={e => set('cr', e.target.value)} placeholder={s.crUnit === 'umol' ? '88' : '1.0'} step={s.crUnit === 'umol' ? 1 : 0.1} />
                      <select className="select-input" value={s.crUnit} onChange={e => set('crUnit', e.target.value)}><option value="umol">µmol/L</option><option value="mgdl">mg/dL</option></select>
                    </div>
                    {s.cr && s.sex && s.age && <div style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--color-note)', marginTop: 4 }}>Calculated eGFR: {calcEGFR(s.cr, s.crUnit, s.sex, s.age) || '—'} mL/min/1.73m²</div>}
                  </div>
                )}
                <div className="field"><label className="field-label">Potassium (mmol/L)</label><input className="input" type="number" value={s.k} onChange={e => set('k', e.target.value)} placeholder="4.2" step="0.1" /></div>
                <div className="field"><label className="field-label">Urine ACR ({co === 'ca' ? 'mg/mmol' : 'mg/g'})</label><input className="input" type="number" value={s.acr} onChange={e => set('acr', e.target.value)} placeholder={co === 'ca' ? '3' : '30'} /></div>
              </div>
              {egfrN < 30 && <div className="clinical-alert danger"><div className="alert-title">eGFR &lt; 30 — nephrology referral required for co-management</div></div>}
              {egfrN >= 30 && egfrN < 60 && <div className="clinical-alert caution"><div className="alert-title">CKD stage 3 (eGFR 30–59). RAS inhibitor preferred if albuminuria present. Monitor potassium closely.</div></div>}
              {kN > 5.5 && <div className="clinical-alert danger"><div className="alert-title">Potassium &gt; 5.5 mmol/L — do not start ACE inhibitor, ARB, ARNi, or MRA. Use CCB and/or thiazide only.</div></div>}
              {kN > 5.0 && kN <= 5.5 && <div className="clinical-alert caution"><div className="alert-title">Potassium 5.0–5.5 mmol/L — caution with RAS inhibitors. Consider CCB or thiazide first. Recheck in 1–2 weeks if RASi started.</div></div>}
              {kN > 0 && kN < 3.5 && <div className="clinical-alert caution"><div className="alert-title">Potassium &lt; 3.5 mmol/L — screen for primary aldosteronism (aldosterone and renin). Thiazide diuretics may worsen hypokalemia.</div></div>}
              {hasAlb && <div className="clinical-alert note"><div className="alert-title">Albuminuria detected — ACE inhibitor or ARB is recommended as part of the antihypertensive regimen.</div></div>}
            </div>
            <div className="btn-row"><button className="btn btn-secondary" onClick={() => setStep(1)}>← Back</button><button className="btn btn-primary" onClick={nextStep}>Next → Secondary Screening</button></div>
          </div>
        )}

        {/* Module A Step 3: Secondary HTN */}
        {mod === 'a' && step === 3 && (
          <div>
            <div className="section">
              <h2 className="section-title">Secondary Hypertension Screening</h2>
              {secondaryResult.alerts.map((alert, i) => (
                <div key={i} className={`clinical-alert ${alert.type === 'warning' ? 'caution' : 'note'}`}>
                  <div className="alert-title">{alert.title}</div>
                  <div className="alert-body">
                    <p><strong>Reason:</strong> {alert.reason}</p>
                    {alert.triggers.length > 0 && <ul>{alert.triggers.map((t, j) => <li key={j}>{t}</li>)}</ul>}
                    <p style={{ marginTop: 4 }}><strong>Recommended action:</strong> {alert.action}</p>
                  </div>
                </div>
              ))}

              <div className="section-subtitle">Check if present</div>
              <div className="check-grid">
                {[['resistantHTN', 'Resistant hypertension (uncontrolled on 3+ drugs including diuretic)'],
                  ['hypoKDiuretic', 'Diuretic-induced hypokalemia'], ['adrenalMass', 'Adrenal incidentaloma'],
                  ['familyEarlyHTN', 'Family history of early-onset hypertension or stroke before 40'],
                  ['abruptOnset', 'Abrupt onset or sudden worsening of hypertension'],
                  ['flashPulm', 'Flash pulmonary edema'], ['crRiseRASi', 'Creatinine rise > 30% after starting ACE inhibitor or ARB'],
                  ['youngFemaleFMD', 'Young female — fibromuscular dysplasia suspected'],
                  ['spells', 'Paroxysmal episodes (headache, sweating, palpitations)'],
                  ['cushingFeatures', 'Cushing features (moon facies, truncal obesity, purple striae, proximal weakness)'],
                  ['osaDiagnosed', 'Diagnosed obstructive sleep apnea']].map(([k, l]) =>
                  <label key={k} className="check-item"><input type="checkbox" checked={!!s.sec[k]} onChange={e => setSec(k, e.target.checked)} />{l}</label>)}
              </div>

              {/* Curated workup based on alerts */}
              {secondaryResult.workupOptions.length > 0 && (
                <>
                  <div className="section-subtitle" style={{ marginTop: 16 }}>Which investigations do you plan to order?</div>
                  <p style={{ fontSize: '0.75rem', color: 'var(--color-ink-muted)', marginBottom: 8 }}>Options shown are based on the clinical findings above.</p>
                  {secondaryResult.workupOptions.map(wo => (
                    <label key={wo.id} className="check-item" style={{ padding: '6px 0' }}>
                      <input type="checkbox" checked={!!s.workup[wo.id]} onChange={e => setWU(wo.id, e.target.checked)} />
                      <span><strong>{wo.label}</strong><br/><span style={{ fontSize: '0.7rem', color: 'var(--color-ink-muted)' }}>{wo.reason}</span></span>
                    </label>
                  ))}
                </>
              )}
            </div>
            <div className="btn-row"><button className="btn btn-secondary" onClick={() => setStep(2)}>← Back</button><button className="btn btn-primary" onClick={nextStep}>Next → Treatment</button></div>
          </div>
        )}

        {/* Module A Step 4: Treatment */}
        {mod === 'a' && step === 4 && (
          <div>
            <div className="section">
              <h2 className="section-title">Treatment Decision</h2>
              <div className={`dx-box ${treatment.needsPharmaco ? 'confirmed' : 'normal'}`} style={{ fontSize: '0.85rem' }}>
                {treatment.decision}
              </div>
              <div className="clinical-alert success">
                <div className="alert-title">Lifestyle recommendations (all patients)</div>
                <div className="alert-body">Sodium restriction (&lt; 2 g/day) · DASH eating pattern · Aerobic exercise (≥ 150 min/week) · Weight management · Alcohol moderation · Smoking cessation</div>
              </div>

              {treatment.needsPharmaco && (
                <>
                  {drugOpts.warnings.map((w, i) => (
                    <div key={i} className={`clinical-alert ${w.type}`}><div className="alert-title">{w.text}</div></div>
                  ))}
                  <div className="section-subtitle">{drugOpts.label}</div>
                  <p style={{ fontSize: '0.75rem', color: 'var(--color-ink-muted)', marginBottom: 8 }}>{drugOpts.note}</p>
                  <p style={{ fontSize: '0.78rem', fontWeight: 600, marginBottom: 8 }}>{drugOpts.framing}</p>

                  {drugOpts.agents.map(a => (
                    <label key={a.id} className={`drug-option ${s.selDrugs.includes(a.name) ? 'selected' : ''}`}>
                      <input
                        type={drugOpts.multiSelect ? 'checkbox' : 'radio'}
                        name="drugsel"
                        checked={s.selDrugs.includes(a.name)}
                        onChange={() => {
                          if (drugOpts.multiSelect) {
                            setS(p => ({ ...p, selDrugs: p.selDrugs.includes(a.name) ? p.selDrugs.filter(d => d !== a.name) : [...p.selDrugs, a.name] }));
                          } else {
                            set('selDrugs', [a.name]);
                          }
                        }}
                      />
                      <div className="drug-name">
                        <strong>{a.name}</strong>
                        {a.note && <div className="drug-note">{a.note}</div>}
                      </div>
                      <span className="drug-class">{a.class}</span>
                      {a.pref && <span className="badge-preferred">Preferred</span>}
                    </label>
                  ))}
                </>
              )}
            </div>
            <div className="btn-row"><button className="btn btn-secondary" onClick={() => setStep(3)}>← Back</button><button className="btn btn-primary" onClick={nextStep}>Next → Summary</button></div>
          </div>
        )}

        {/* Module A Step 5: Summary */}
        {mod === 'a' && step === 5 && (
          <div>
            <div className="section">
              <h2 className="section-title">Clinical Note</h2>
              <textarea className="note-textarea" readOnly value={clinicalNote} rows={20} />
              <button className="btn btn-copy" onClick={() => navigator.clipboard?.writeText(clinicalNote)}>Copy clinical note</button>
            </div>
            <div className="section">
              <h2 className="section-title">Patient Summary</h2>
              <p style={{ fontSize: '0.78rem', color: 'var(--color-ink-muted)', marginBottom: 10 }}>
                Generates a one-page handout specific to this patient. Content is tailored: only relevant lifestyle tips,
                medications, and follow-up instructions are included.
              </p>
              <button className="btn btn-pdf" onClick={doPDF}>Generate patient handout (opens print view)</button>
            </div>
            <div className="section">
              <button className="btn btn-primary" onClick={doSave} style={{ width: '100%' }}>{saved ? '✓ Saved to database' : 'Save encounter to database'}</button>
            </div>
            <div className="btn-row">
              <button className="btn btn-secondary" onClick={() => setStep(4)}>← Back</button>
              <button className="btn btn-primary" onClick={() => { setMod('b'); setStep(0); }}>Continue to Titration Module →</button>
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════ */}
        {/* MODULE B: Steps 2–5                        */}
        {/* ═══════════════════════════════════════════ */}

        {/* Module B Step 2: Current Medications */}
        {mod === 'b' && step === 2 && (
          <div>
            <div className="section">
              <h2 className="section-title">Current Antihypertensive Medications</h2>
              <p style={{ fontSize: '0.78rem', color: 'var(--color-ink-muted)', marginBottom: 12 }}>
                Select each current medication and its dose. This determines which classes are covered and whether uptitration or additional agents are needed.
              </p>
              {MED_OPTIONS.map(med => {
                const current = s.currentMeds.find(m => m.name === med.name);
                const isOn = !!current;
                return (
                  <div key={med.name} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderBottom: '1px solid var(--color-rule-light)' }}>
                    <input type="checkbox" checked={isOn}
                      onChange={e => {
                        if (e.target.checked) {
                          setS(p => ({ ...p, currentMeds: [...p.currentMeds, { name: med.name, class: med.class, dose: med.doses[0] }] }));
                        } else {
                          setS(p => ({ ...p, currentMeds: p.currentMeds.filter(m => m.name !== med.name) }));
                        }
                      }}
                      style={{ accentColor: 'var(--color-ink)' }}
                    />
                    <span style={{ flex: 1, fontSize: '0.8rem' }}>
                      <strong>{med.name}</strong> <span style={{ color: 'var(--color-ink-muted)', fontSize: '0.7rem' }}>{med.class}</span>
                    </span>
                    {isOn && (
                      <select className="select-input" style={{ width: 120 }} value={current.dose}
                        onChange={e => setS(p => ({
                          ...p, currentMeds: p.currentMeds.map(m => m.name === med.name ? { ...m, dose: e.target.value } : m)
                        }))}>
                        {med.doses.map(d => <option key={d} value={d}>{d}</option>)}
                      </select>
                    )}
                    {isOn && med.doses.indexOf(current.dose) < med.doses.length - 1 && (
                      <span style={{ fontSize: '0.65rem', color: 'var(--color-note)', fontWeight: 600 }}>↑ room to uptitrate</span>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="section">
              <h2 className="section-title">Medication Adherence</h2>
              <div className="radio-group">
                {[['full', 'Full — takes all medications as prescribed, rarely misses'],
                  ['mostly', 'Mostly — misses 1–2 doses per week'],
                  ['sometimes', 'Sometimes — misses several doses per week'],
                  ['rarely', 'Rarely — takes medications infrequently or has stopped']].map(([v, l]) =>
                  <label key={v} className="radio-item"><input type="radio" name="adh" checked={s.adherence === v} onChange={() => set('adherence', v)} />{l}</label>)}
              </div>
              {(s.adherence === 'sometimes' || s.adherence === 'rarely') && (
                <div className="clinical-alert caution"><div className="alert-title">Address adherence barriers before uptitrating</div>
                  <div className="alert-body">Explore: cost, side effects, complexity, forgetfulness. Consider single-pill combination, once-daily dosing, pill organizer, pharmacy refill synchronization.</div></div>
              )}
            </div>
            <div className="btn-row"><button className="btn btn-secondary" onClick={() => setStep(1)}>← Back</button><button className="btn btn-primary" onClick={nextStep}>Next → Labs and Side Effects</button></div>
          </div>
        )}

        {/* Module B Step 3: Labs & Side Effects */}
        {mod === 'b' && step === 3 && (
          <div>
            <div className="section">
              <h2 className="section-title">Current Laboratory Values</h2>
              <div className="field-row-3">
                <div className="field"><label className="field-label">eGFR (mL/min/1.73m²)</label><input className="input" type="number" value={s.egfr} onChange={e => set('egfr', e.target.value)} placeholder="75" /></div>
                <div className="field"><label className="field-label">Potassium (mmol/L)</label><input className="input" type="number" value={s.k} onChange={e => set('k', e.target.value)} placeholder="4.3" step="0.1" /></div>
                <div className="field"><label className="field-label">Urine ACR ({co === 'ca' ? 'mg/mmol' : 'mg/g'})</label><input className="input" type="number" value={s.acr} onChange={e => set('acr', e.target.value)} placeholder={co === 'ca' ? '3' : '30'} /></div>
              </div>
              {egfrN < 30 && <div className="clinical-alert danger"><div className="alert-title">eGFR &lt; 30 — nephrology co-management required</div></div>}
              {kN > 5.5 && <div className="clinical-alert danger"><div className="alert-title">Potassium &gt; 5.5 — hold or reduce RAS inhibitor and MRA. Investigate cause.</div></div>}
            </div>

            <div className="section">
              <h2 className="section-title">Side Effects</h2>
              <p style={{ fontSize: '0.75rem', color: 'var(--color-ink-muted)', marginBottom: 10 }}>
                Only side effects relevant to current medications are shown.
              </p>
              {bSideEffects.length === 0 && <p style={{ fontSize: '0.8rem', color: 'var(--color-ink-muted)', fontStyle: 'italic' }}>No medications selected — go back to add current medications.</p>}
              {bSideEffects.map((group, i) => (
                <div key={i} style={{ marginBottom: 12 }}>
                  <div className="section-subtitle">{group.med}</div>
                  {group.effects.map((eff, j) => (
                    <label key={j} className="check-item">
                      <input type="checkbox" checked={!!s.sideEffects[eff]} onChange={e => setS(p => ({ ...p, sideEffects: { ...p.sideEffects, [eff]: e.target.checked } }))} />
                      {eff}
                    </label>
                  ))}
                </div>
              ))}
              {s.sideEffects['Persistent dry cough'] && (
                <div className="clinical-alert note"><div className="alert-title">ACE inhibitor cough — consider switching to an ARB. Cough occurs in 5–20% and resolves with switching.</div></div>
              )}
            </div>
            <div className="btn-row"><button className="btn btn-secondary" onClick={() => setStep(2)}>← Back</button><button className="btn btn-primary" onClick={nextStep}>Next → Titration</button></div>
          </div>
        )}

        {/* Module B Step 4: Titration */}
        {mod === 'b' && step === 4 && (
          <div>
            <div className="section">
              <h2 className="section-title">Titration Assessment</h2>

              <div className={`bp-display ${bAtTarget ? 'at-target' : 'above-target'}`}>
                <div className="bp-value">{s.sbp}/{s.dbp} mmHg</div>
                <div style={{ marginTop: 4 }}>
                  <span className={`risk-tag ${bAtTarget ? 'low' : 'high'}`}>{bAtTarget ? '✓ AT TARGET' : '✗ NOT AT TARGET'}</span>
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--color-ink-light)', marginTop: 6 }}>Target: systolic BP &lt; 130 mmHg</div>
              </div>

              {bAtTarget ? (
                <div className="clinical-alert success"><div className="alert-title">Blood pressure is at target. Continue current regimen. Reassess every 6–12 months.</div></div>
              ) : (
                <>
                  <div style={{ padding: '10px 14px', background: 'var(--color-note-bg)', border: '1px solid var(--color-note-rule)', marginBottom: 12, fontSize: '0.8rem' }}>
                    <strong>Current regimen:</strong> {s.currentMeds.map(m => `${m.name} ${m.dose}`).join(', ') || 'None'}<br/>
                    <strong>First-line classes covered:</strong> {bFirstLineCount}/3 (RASi: {bHasR ? '✓' : '—'} | Thiazide: {bHasT ? '✓' : '—'} | CCB: {bHasC ? '✓' : '—'})
                  </div>

                  {/* Check for uptitration before adding */}
                  {s.currentMeds.some(m => {
                    const ref = MED_OPTIONS.find(r => r.name === m.name);
                    return ref && ref.doses.indexOf(m.dose) < ref.doses.length - 1;
                  }) && (
                    <div className="clinical-alert note">
                      <div className="alert-title">Consider uptitrating current medications before adding a new agent</div>
                      <div className="alert-body">
                        {s.currentMeds.filter(m => {
                          const ref = MED_OPTIONS.find(r => r.name === m.name);
                          return ref && ref.doses.indexOf(m.dose) < ref.doses.length - 1;
                        }).map(m => {
                          const ref = MED_OPTIONS.find(r => r.name === m.name);
                          const nextDose = ref.doses[ref.doses.indexOf(m.dose) + 1];
                          return <p key={m.name}>{m.name}: currently {m.dose} → can increase to {nextDose}</p>;
                        })}
                      </div>
                    </div>
                  )}

                  {bFirstLineCount >= 3 && !bHasM && (
                    <div className="clinical-alert caution">
                      <div className="alert-title">Resistant hypertension — on triple therapy. Consider specialist referral.</div>
                      <div className="alert-body">
                        <p>Before adding a fourth agent: (1) verify adherence, (2) confirm with ambulatory BP monitoring, (3) screen for secondary causes, (4) check for interfering substances (NSAIDs, decongestants).</p>
                        <p style={{ marginTop: 6 }}><strong>Screen for primary aldosteronism</strong> (aldosterone and PRA/DRC) before adding spironolactone. No need to stop MRAs for initial screening.</p>
                        <p style={{ marginTop: 6 }}><strong>Refer to hypertension specialist</strong> for evaluation of secondary causes, advanced diagnostics, and renal denervation trial eligibility.</p>
                      </div>
                    </div>
                  )}

                  {/* Drug selection — same curated logic as Module A */}
                  <div className="section-subtitle">Select next medication to add</div>
                  <p style={{ fontSize: '0.75rem', color: 'var(--color-ink-muted)', marginBottom: 8 }}>{drugOpts.note}</p>
                  {drugOpts.warnings.map((w, i) => <div key={i} className={`clinical-alert ${w.type}`}><div className="alert-title">{w.text}</div></div>)}
                  {drugOpts.agents.map(a => (
                    <label key={a.id} className={`drug-option ${s.selDrugs.includes(a.name) ? 'selected' : ''}`}>
                      <input type="radio" name="bdrugsel" checked={s.selDrugs.includes(a.name)} onChange={() => set('selDrugs', [a.name])} />
                      <div className="drug-name"><strong>{a.name}</strong>{a.note && <div className="drug-note">{a.note}</div>}</div>
                      <span className="drug-class">{a.class}</span>
                    </label>
                  ))}
                </>
              )}
            </div>
            <div className="btn-row"><button className="btn btn-secondary" onClick={() => setStep(3)}>← Back</button><button className="btn btn-primary" onClick={nextStep}>Next → Summary</button></div>
          </div>
        )}

        {/* Module B Step 5: Summary */}
        {mod === 'b' && step === 5 && (
          <div>
            <div className="section">
              <h2 className="section-title">Clinical Note</h2>
              <textarea className="note-textarea" readOnly value={clinicalNote} rows={22} />
              <button className="btn btn-copy" onClick={() => navigator.clipboard?.writeText(clinicalNote)}>Copy clinical note</button>
            </div>
            <div className="section">
              <h2 className="section-title">Patient Summary</h2>
              <button className="btn btn-pdf" onClick={doPDF}>Generate patient handout (opens print view)</button>
            </div>
            <div className="section">
              <button className="btn btn-primary" onClick={doSave} style={{ width: '100%' }}>{saved ? '✓ Saved to database' : 'Save encounter to database'}</button>
            </div>
            <div className="btn-row"><button className="btn btn-secondary" onClick={() => setStep(4)}>← Back</button><div /></div>
          </div>
        )}
      </div>

      <footer className="app-footer">
        Hypertension Canada 2025 (CMAJ 2025;197:Exxx-x) · AHA/ACC 2025 (Hypertension 2025;82:e212–e316)<br/>
        Clinical decision support only. Consider patient-specific factors including goals of care, frailty, tolerability, and preferences.
      </footer>
    </div>
  );
}
