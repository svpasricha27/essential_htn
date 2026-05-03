'use client';
import { useState } from 'react';

export default function PatientProfile({ state, setState, country, onValidate }) {
  const { sex, age, bmi, pregnant, desirePreg, smoking, cm, cvdRisk, calcRisk } = state;
  const [riskChol, setRC] = useState('');
  const [riskHdl, setRH] = useState('');
  const [riskUnit, setRU] = useState('mg');
  const [riskTr, setRT] = useState(false);

  const bmiN = parseFloat(bmi) || 0;
  const isObese = bmiN >= 30;
  const showPD = sex === 'female' && ['18-39', '40-54'].includes(age) && pregnant !== 'yes';
  const needsRiskQ = !cm.cad && !cm.hfref && !cm.hfpef && !cm.stroke && !cm.pad && !cm.dm1 && !cm.dm2 && age !== '75+';

  const highRisk = cm.cad || cm.hfref || cm.hfpef || cm.stroke || cm.pad ||
    cm.dm1 || cm.dm2 || age === '75+' || cvdRisk === 'yes' ||
    (calcRisk !== null && calcRisk >= (country === 'ca' ? 20 : 7.5));

  const set = (key, val) => setState(prev => ({ ...prev, [key]: val }));
  const setCm = (key, val) => setState(prev => ({ ...prev, cm: { ...prev.cm, [key]: val } }));

  const doCalcRisk = () => {
    const aN = { '18-39': 30, '40-54': 47, '55-64': 60, '65-74': 70, '75+': 78 }[age] || 50;
    let tc = parseFloat(riskChol) || 200, hdl = parseFloat(riskHdl) || 50;
    if (riskUnit === 'mmol') { tc *= 38.67; hdl *= 38.67; }
    const sbpEst = 135; // estimate for risk calc
    let r = country === 'ca' ? 0.5 : 0.3;
    if (sex === 'male') r *= (country === 'ca' ? 1.8 : 1.6);
    r *= Math.pow(1.03, (aN - 50) / 5) * Math.pow(1.13, (sbpEst - 120) / 10) * (tc / hdl) / 4 * 0.8;
    if (smoking === 'current') r *= 1.7;
    if (cm.dm1 || cm.dm2) r *= (country === 'ca' ? 1.5 : 1.8);
    if (country === 'ca' && riskTr) r *= 0.85;
    const res = Math.min(Math.max(Math.round(r * 10) / 10, 0.3), 60);
    set('calcRisk', res);
    const threshold = country === 'ca' ? 20 : 7.5;
    if (res >= threshold) set('cvdRisk', 'yes');
  };

  return (
    <div className="section">
      <h2 className="section-title">Patient Profile and Comorbidities</h2>

      <div className="field-row-3">
        <div className="field">
          <label className="field-label">Sex <span className="required">*</span></label>
          <select className="select-input" value={sex} onChange={e => set('sex', e.target.value)}>
            <option value="">Select</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
            <option value="other">Other</option>
          </select>
        </div>
        <div className="field">
          <label className="field-label">Age range <span className="required">*</span></label>
          <select className="select-input" value={age} onChange={e => set('age', e.target.value)}>
            <option value="">Select</option>
            <option value="18-39">18–39</option>
            <option value="40-54">40–54</option>
            <option value="55-64">55–64</option>
            <option value="65-74">65–74</option>
            <option value="75+">≥ 75</option>
          </select>
        </div>
        <div className="field">
          <label className="field-label">BMI <span className="required">*</span></label>
          <input className="input" type="number" value={bmi} onChange={e => set('bmi', e.target.value)} placeholder="28" step="0.1" />
          {isObese && <div className="field-hint" style={{ color: 'var(--color-caution)', fontWeight: 600 }}>Obesity (BMI ≥ 30)</div>}
        </div>
      </div>

      {sex === 'female' && (
        <div className="field">
          <label className="field-label">Pregnant or planning pregnancy?</label>
          <div className="radio-group">
            {[['yes', 'Yes'], ['no', 'No']].map(([v, l]) => (
              <label key={v} className="radio-item"><input type="radio" name="preg" checked={pregnant === v} onChange={() => set('pregnant', v)} />{l}</label>
            ))}
          </div>
        </div>
      )}
      {pregnant === 'yes' && (
        <div className="clinical-alert danger">
          <div className="alert-title">This tool does not manage pregnancy-related hypertension</div>
          <div className="alert-body">Refer to Hypertension Canada 2018 or ACOG pregnancy guidelines. ACE inhibitors and ARBs are contraindicated.</div>
        </div>
      )}
      {showPD && pregnant === 'no' && (
        <div className="field">
          <label className="field-label">May desire pregnancy in the future?</label>
          <div className="radio-group">
            {[['yes', 'Yes'], ['no', 'No / Not applicable'], ['unknown', 'Unknown — will discuss']].map(([v, l]) => (
              <label key={v} className="radio-item"><input type="radio" name="dp" checked={desirePreg === v} onChange={() => set('desirePreg', v)} />{l}</label>
            ))}
          </div>
        </div>
      )}
      {sex === 'female' && (desirePreg === 'yes' || desirePreg === 'unknown') && (
        <div className="clinical-alert caution">
          <div className="alert-title">ACE inhibitors and ARBs are teratogenic</div>
          <div className="alert-body">These will be excluded from medication options. Ensure contraception counselling if RAS inhibitors are prescribed elsewhere.</div>
        </div>
      )}

      {pregnant !== 'yes' && (
        <>
          <div className="field">
            <label className="field-label">Smoking status <span className="required">*</span></label>
            <select className="select-input" value={smoking} onChange={e => set('smoking', e.target.value)}>
              <option value="">Select</option>
              <option value="current">Current smoker</option>
              <option value="ex">Ex-smoker</option>
              <option value="never">Never smoked</option>
            </select>
          </div>

          <div className="section-subtitle">Cardiovascular conditions</div>
          <div className="check-grid">
            {[['cad', 'Coronary artery disease'], ['hfref', 'Heart failure, reduced EF (≤ 40%)'], ['hfpef', 'Heart failure, preserved EF (> 40%)'],
              ['stroke', 'Prior stroke or TIA'], ['pad', 'Peripheral artery disease'], ['afib', 'Atrial fibrillation'], ['aortic', 'Aortic disease']].map(([k, l]) => (
              <label key={k} className="check-item"><input type="checkbox" checked={!!cm[k]} onChange={e => setCm(k, e.target.checked)} />{l}</label>
            ))}
          </div>

          <div className="section-subtitle">Metabolic and other conditions</div>
          <div className="check-grid">
            {[['dm1', 'Type 1 diabetes'], ['dm2', 'Type 2 diabetes'], ['ckd', 'Chronic kidney disease'],
              ['osa', 'Obstructive sleep apnea'], ['dyslipidemia', 'Dyslipidemia']].map(([k, l]) => (
              <label key={k} className="check-item"><input type="checkbox" checked={!!cm[k]} onChange={e => setCm(k, e.target.checked)} />{l}</label>
            ))}
          </div>

          {needsRiskQ && (
            <div className="field" style={{ marginTop: 12 }}>
              <label className="field-label">
                {country === 'ca' ? 'Framingham 10-year risk ≥ 20%?' : 'PREVENT 10-year CVD risk ≥ 7.5%?'} <span className="required">*</span>
              </label>
              <div className="radio-group">
                {[['yes', 'Yes — high risk'], ['no', 'No'], ['calc', 'Calculate']].map(([v, l]) => (
                  <label key={v} className="radio-item"><input type="radio" name="cvdr" checked={cvdRisk === v} onChange={() => set('cvdRisk', v)} />{l}</label>
                ))}
              </div>
              {cvdRisk === 'calc' && (
                <div style={{ padding: '12px 16px', background: 'var(--color-note-bg)', border: '1px solid var(--color-note-rule)', marginTop: 8 }}>
                  <div style={{ fontSize: '0.78rem', fontWeight: 600, marginBottom: 8 }}>
                    {country === 'ca' ? 'Framingham' : 'PREVENT'} Risk Calculator (simplified)
                  </div>
                  <div style={{ fontSize: '0.68rem', color: 'var(--color-ink-muted)', marginBottom: 8 }}>Diabetes and smoking auto-populated from above.</div>
                  <div className="field">
                    <label className="field-label">Lipid units</label>
                    <select className="select-input" value={riskUnit} onChange={e => setRU(e.target.value)} style={{ width: 120 }}>
                      <option value="mg">mg/dL</option>
                      <option value="mmol">mmol/L</option>
                    </select>
                  </div>
                  <div className="field-row">
                    <div className="field"><label className="field-label">Total cholesterol</label><input className="input" type="number" value={riskChol} onChange={e => setRC(e.target.value)} placeholder={riskUnit === 'mmol' ? '5.0' : '200'} /></div>
                    <div className="field"><label className="field-label">HDL</label><input className="input" type="number" value={riskHdl} onChange={e => setRH(e.target.value)} placeholder={riskUnit === 'mmol' ? '1.3' : '50'} /></div>
                  </div>
                  {country === 'ca' && <label className="check-item"><input type="checkbox" checked={riskTr} onChange={e => setRT(e.target.checked)} />On antihypertensive treatment</label>}
                  <button className="btn btn-primary" onClick={doCalcRisk} style={{ marginTop: 6 }}>Calculate</button>
                  {calcRisk !== null && (
                    <div className={`risk-box ${calcRisk >= (country === 'ca' ? 20 : 7.5) ? 'high' : 'low'}`} style={{ marginTop: 8 }}>
                      <span className={`risk-tag ${calcRisk >= (country === 'ca' ? 20 : 7.5) ? 'high' : 'low'}`}>{calcRisk}%</span>
                      {calcRisk >= (country === 'ca' ? 20 : 7.5) ? 'High cardiovascular risk' : 'Lower cardiovascular risk'}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className={`risk-box ${highRisk ? 'high' : 'low'}`}>
            <span className={`risk-tag ${highRisk ? 'high' : 'low'}`}>{highRisk ? 'HIGH RISK' : 'LOWER RISK'}</span>
            {highRisk ? 'Pharmacotherapy recommended at systolic BP ≥ 130 mmHg.' : 'If systolic BP 130–139, trial lifestyle changes for 3–6 months.'}
          </div>
        </>
      )}
    </div>
  );
}
