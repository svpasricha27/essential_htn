// Clinical Logic Engine for Hypertension Management Tool
// Based on: HTN Canada 2025 & AHA/ACC 2025

// ─── CKD-EPI eGFR ───
export function calcEGFR(creatinine, unit, sex, ageRange) {
  let cr = parseFloat(creatinine);
  if (!cr || cr <= 0) return null;
  if (unit === "umol") cr /= 88.4;
  const female = sex === "female";
  const kappa = female ? 0.7 : 0.9;
  const alpha = female ? -0.241 : -0.302;
  const age = { "18-39": 30, "40-54": 47, "55-64": 60, "65-74": 70, "75+": 78 }[ageRange] || 50;
  let gfr = 142 * Math.pow(Math.min(cr / kappa, 1), alpha) * Math.pow(Math.max(cr / kappa, 1), -1.2) * Math.pow(0.9938, age);
  if (female) gfr *= 1.012;
  return Math.round(gfr);
}

// ─── High CVD Risk Assessment ───
export function isHighRisk(comorbidities, egfr, hasAlbuminuria, ageRange, cvdRiskAnswer, calculatedRisk, country) {
  const cm = comorbidities;
  if (cm.cad || cm.hfref || cm.hfpef || cm.stroke || cm.pad) return true;
  if (cm.dm1 || cm.dm2) return true;
  if (cm.ckd && (egfr < 60 || hasAlbuminuria)) return true;
  if (ageRange === "75+") return true;
  if (cvdRiskAnswer === "yes") return true;
  const threshold = country === "ca" ? 20 : 7.5;
  if (calculatedRisk !== null && calculatedRisk >= threshold) return true;
  return false;
}

// ─── Diagnosis from BP ───
export function assessBP(sbp, dbp, method, comorbidities, isObese) {
  const s = parseFloat(sbp), d = parseFloat(dbp);
  if (!s) return { diagnosis: "", category: "" };

  const isOutOfOffice = method === "hbpm" || method === "abpm";
  if (isOutOfOffice) {
    if (s >= 130 || d >= 80) return { diagnosis: "Confirmed Hypertension (out-of-office measurement)", category: "confirmed" };
    return { diagnosis: "Blood pressure within normal range on out-of-office measurement", category: "normal" };
  }

  // Office-based
  if (s < 120 && d < 80) return { diagnosis: "Normal blood pressure", category: "normal" };
  if (s >= 120 && s < 130 && d < 80) {
    const maskedRisk = comorbidities.dm1 || comorbidities.dm2 || comorbidities.osa || isObese;
    return {
      diagnosis: maskedRisk
        ? "Elevated office BP (120–129 mmHg). This patient has diabetes, OSA, or obesity — conditions associated with higher masked hypertension prevalence. Out-of-office confirmation is recommended."
        : "Elevated office BP (120–129 mmHg). Consider out-of-office measurement if masked hypertension is suspected.",
      category: "elevated"
    };
  }
  return {
    diagnosis: "Office BP ≥ 130/80 mmHg. White-coat hypertension is present in 15–30% of patients with elevated office readings. Out-of-office confirmation is recommended before starting treatment.",
    category: "high_office"
  };
}

// ─── Treatment Decision ───
export function treatmentDecision(sbp, dbp, highRisk, confirmed) {
  if (!confirmed) return { decision: "", needsPharmaco: false };
  const s = parseFloat(sbp), d = parseFloat(dbp);
  if (s >= 140 || d >= 90) return { decision: "Lifestyle modification and pharmacotherapy", needsPharmaco: true };
  if (s >= 130 && highRisk) return { decision: "Lifestyle modification and pharmacotherapy (high cardiovascular risk with systolic BP 130–139)", needsPharmaco: true };
  if (s >= 130 && !highRisk) return { decision: "Lifestyle modification alone. Reassess blood pressure in 3–6 months. If systolic BP remains 130–139 mmHg without high-risk conditions, reassess every 6–12 months.", needsPharmaco: false };
  return { decision: "Lifestyle modification and pharmacotherapy", needsPharmaco: true };
}

// ─── Potassium-aware Drug Filtering ───
export function getDrugOptions(comorbidities, country, avoidRASi, potassium, egfr, hasAlbuminuria) {
  const k = parseFloat(potassium) || 4.0;
  const kHigh = k > 5.0;
  const kVeryHigh = k > 5.5;
  const kLow = k < 3.5;
  const kVeryLow = k < 3.0;
  const cm = comorbidities;

  const warnings = [];
  if (kVeryHigh) warnings.push({ type: "danger", text: "Potassium > 5.5 mmol/L — ACE inhibitors, ARBs, ARNi, and MRAs are excluded. These agents raise potassium and risk life-threatening hyperkalemia." });
  else if (kHigh) warnings.push({ type: "warning", text: "Potassium 5.0–5.5 mmol/L — ACE inhibitors, ARBs, and ARNi may further raise potassium. If prescribed, recheck potassium in 1–2 weeks. Consider thiazide or CCB first." });
  if (kVeryLow) warnings.push({ type: "danger", text: "Potassium < 3.0 mmol/L — Thiazide diuretics are excluded. Thiazides lower potassium and would worsen hypokalemia. Correct potassium before starting." });
  else if (kLow) warnings.push({ type: "warning", text: "Potassium < 3.5 mmol/L — Thiazide diuretics may further lower potassium. If prescribed, monitor closely. Consider ACE inhibitor or ARB (which raise potassium) instead, or correct hypokalemia first." });
  if (avoidRASi) warnings.push({ type: "danger", text: "ACE inhibitors and ARBs are excluded — teratogenic risk identified (pregnant or may desire pregnancy). All RASi-containing options removed." });
  if (egfr < 30) warnings.push({ type: "danger", text: "eGFR < 30 mL/min — co-management with nephrology required. Thiazide diuretics may be ineffective; loop diuretics may be needed." });

  // Filter function
  const canRASi = !avoidRASi && !kVeryHigh;
  const canTZ = !kVeryLow;
  const canMRA = !kVeryHigh && egfr > 30 && k <= 5.0;

  // Comorbidity-driven options
  if (cm.hfref) {
    const agents = [];
    agents.push({ id: "hf_bb_biso", name: "Bisoprolol 1.25 mg → 10 mg daily", class: "Beta-blocker", note: "Proven mortality benefit in HFrEF" });
    agents.push({ id: "hf_bb_carv", name: "Carvedilol 3.125 mg → 25 mg twice daily", class: "Beta-blocker", note: "Proven mortality benefit in HFrEF" });
    agents.push({ id: "hf_bb_meto", name: "Metoprolol succinate 12.5 mg → 200 mg daily", class: "Beta-blocker", note: "Proven mortality benefit in HFrEF" });
    if (canRASi) {
      agents.push({ id: "hf_arni", name: "Sacubitril/Valsartan 24/26 mg → 97/103 mg twice daily", class: "ARNi", note: "Preferred over ACEi/ARB in NYHA II–III" });
      agents.push({ id: "hf_acei", name: "Ramipril 1.25 mg → 10 mg daily", class: "ACE inhibitor", note: "If ARNi not feasible" });
    }
    if (canMRA) agents.push({ id: "hf_mra", name: "Spironolactone 12.5 mg → 50 mg daily", class: "MRA", note: "If eGFR > 30 and K⁺ < 5.0" });
    agents.push({ id: "hf_sglt2", name: "Dapagliflozin 10 mg or Empagliflozin 10 mg daily", class: "SGLT2 inhibitor", note: "Regardless of diabetes status" });
    return {
      label: "Heart failure with reduced ejection fraction — guideline-directed medical therapy",
      note: "Uptitrate HF medications for blood pressure. Co-manage with cardiology. Add thiazide or dihydropyridine CCB if additional BP lowering needed.",
      agents, warnings,
      framing: "Select medications to initiate or continue (multiple selections expected for HFrEF):",
      multiSelect: true
    };
  }

  if (cm.hfpef) {
    const agents = [];
    if (canRASi) {
      agents.push({ id: "hfp_arni", name: "Sacubitril/Valsartan 24/26 mg → 97/103 mg twice daily", class: "ARNi", note: "Preferred" });
      agents.push({ id: "hfp_arb", name: "Candesartan 4 mg → 32 mg daily", class: "ARB", note: "If ARNi not feasible" });
    }
    if (canMRA) agents.push({ id: "hfp_mra", name: "Spironolactone 12.5 mg → 50 mg daily", class: "MRA" });
    agents.push({ id: "hfp_sglt2", name: "Dapagliflozin 10 mg or Empagliflozin 10 mg daily", class: "SGLT2 inhibitor" });
    agents.push({ id: "hfp_ccb", name: "Amlodipine 2.5 mg → 10 mg daily", class: "CCB", note: "For additional BP lowering" });
    return {
      label: "Heart failure with preserved ejection fraction",
      note: "Beta-blockers are NOT recommended for blood pressure in HFpEF. Use only for specific indications (AF rate control, post-MI). Consider cardiology co-management.",
      agents, warnings,
      framing: "Select medication(s) to initiate:",
      multiSelect: true
    };
  }

  if (cm.cad) {
    const agents = [];
    if (canRASi) {
      agents.push({ id: "cad_rami", name: "Ramipril 2.5 mg → 10 mg daily", class: "ACE inhibitor", note: "Proven CV benefit in CAD" });
      agents.push({ id: "cad_peri", name: "Perindopril 2 mg → 8 mg daily", class: "ACE inhibitor", note: "Proven CV benefit in CAD" });
    }
    agents.push({ id: "cad_biso", name: "Bisoprolol 2.5 mg → 10 mg daily", class: "Beta-blocker", note: "If post-MI or angina" });
    agents.push({ id: "cad_amlo", name: "Amlodipine 2.5 mg → 10 mg daily", class: "CCB", note: "Additional BP lowering" });
    if (canTZ) agents.push({ id: "cad_tz", name: "HCTZ 12.5 mg → 25 mg daily or Chlorthalidone 12.5 mg → 25 mg daily", class: "Thiazide", note: "Additional BP lowering" });
    return {
      label: "Coronary artery disease",
      note: canRASi ? "ACE inhibitor or ARB preferred as foundation. Add beta-blocker if post-MI or angina." : "ACEi/ARB excluded. Use beta-blocker + CCB ± thiazide.",
      agents, warnings,
      framing: "Select first medication to add (additional agents at follow-up if target not reached):"
    };
  }

  if (cm.ckd && hasAlbuminuria) {
    const agents = [];
    if (canRASi) {
      agents.push({ id: "ckd_rami", name: "Ramipril 2.5 mg → 10 mg daily", class: "ACE inhibitor", note: "Mandatory with albuminuria — delays CKD progression" });
      agents.push({ id: "ckd_irb", name: "Irbesartan 150 mg → 300 mg daily", class: "ARB", note: "Mandatory with albuminuria — delays CKD progression" });
    }
    agents.push({ id: "ckd_amlo", name: "Amlodipine 2.5 mg → 10 mg daily", class: "CCB", note: "Add-on for BP lowering" });
    if (canTZ && egfr >= 30) agents.push({ id: "ckd_tz", name: "HCTZ 12.5 mg → 25 mg daily", class: "Thiazide", note: "Add-on (less effective if eGFR < 30)" });
    return {
      label: "Chronic kidney disease with albuminuria",
      note: canRASi ? "ACE inhibitor or ARB is mandatory with albuminuria. Recheck creatinine and potassium in 1–2 weeks. Up to 30% rise in creatinine is acceptable — if > 30%, investigate." : "ACEi/ARB excluded (pregnancy). Use CCB ± thiazide. Discuss with nephrology.",
      agents, warnings,
      framing: "Select first medication to add:"
    };
  }

  if ((cm.dm1 || cm.dm2) && hasAlbuminuria) {
    const agents = [];
    if (canRASi) {
      agents.push({ id: "dm_rami", name: "Ramipril 2.5 mg → 10 mg daily", class: "ACE inhibitor", note: "Preferred with albuminuria" });
      agents.push({ id: "dm_irb", name: "Irbesartan 150 mg → 300 mg daily", class: "ARB", note: "Preferred with albuminuria" });
    }
    agents.push({ id: "dm_amlo", name: "Amlodipine 2.5 mg → 10 mg daily", class: "CCB" });
    if (canTZ) agents.push({ id: "dm_tz", name: "Indapamide 1.25 mg → 2.5 mg daily", class: "Thiazide-like" });
    return {
      label: "Diabetes with albuminuria",
      note: "ACE inhibitor or ARB preferred to slow kidney disease. Consider SGLT2 inhibitor or GLP-1 receptor agonist for additional cardiorenal benefit (independent of blood pressure).",
      agents, warnings,
      framing: "Select first medication to add:"
    };
  }

  // ─── DEFAULT: No compelling comorbidity ───
  if (avoidRASi) {
    // No ACEi/ARB → CCB and/or thiazide only
    const agents = [];
    agents.push({ id: "def_amlo", name: "Amlodipine 2.5 mg → 10 mg daily", class: "CCB" });
    if (canTZ) {
      agents.push({ id: "def_hctz", name: "HCTZ 12.5 mg → 25 mg daily", class: "Thiazide" });
      agents.push({ id: "def_chlor", name: "Chlorthalidone 12.5 mg → 25 mg daily", class: "Thiazide-like" });
    }
    agents.push({ id: "def_nif", name: "Nifedipine XL 30 mg → 60 mg daily", class: "CCB" });
    return {
      label: "Standard first-line (ACEi/ARB excluded)",
      note: "ACEi and ARBs excluded due to teratogenic risk. Start CCB or thiazide, add the other class if target not reached.",
      agents, warnings,
      framing: "Select first medication to add (additional agents at follow-up if target not reached):"
    };
  }

  if (kVeryHigh) {
    const agents = [];
    agents.push({ id: "hk_amlo", name: "Amlodipine 2.5 mg → 10 mg daily", class: "CCB" });
    if (canTZ) agents.push({ id: "hk_hctz", name: "HCTZ 12.5 mg → 25 mg daily", class: "Thiazide", note: "Will help lower potassium" });
    return {
      label: "Standard first-line (potassium > 5.5 — RASi excluded)",
      note: "Address hyperkalemia before considering ACEi/ARB. Thiazides will help lower potassium.",
      agents, warnings,
      framing: "Select first medication to add:"
    };
  }

  // Standard pathway: ARB + Thiazide preferred
  const agents = [];
  if (country === "ca") {
    agents.push({ id: "ca_irb_hctz", name: "Irbesartan / HCTZ 150/12.5 mg daily (half tablet of 300/25 SPC)", class: "ARB + Thiazide", note: "HTN Canada preferred initial combination — $6.55/month", pref: true });
    agents.push({ id: "ca_tel_hctz", name: "Telmisartan / HCTZ 80/12.5 mg daily", class: "ARB + Thiazide", note: "$6.29/month" });
    agents.push({ id: "ca_can_hctz", name: "Candesartan / HCTZ 16/12.5 mg daily", class: "ARB + Thiazide", note: "$7.33/month" });
    agents.push({ id: "ca_per_ind", name: "Perindopril / Indapamide 4/1.25 mg daily", class: "ACEi + Thiazide-like", note: "$8.58/month" });
    agents.push({ id: "ca_tel_aml", name: "Telmisartan / Amlodipine 40/5 mg daily", class: "ARB + CCB", note: "$16.42/month — if thiazide not desired" });
  } else {
    agents.push({ id: "us_val_hctz", name: "Valsartan / HCTZ 80/12.5 mg → 320/25 mg daily", class: "ARB + Thiazide" });
    agents.push({ id: "us_los_hctz", name: "Losartan / HCTZ 50/12.5 mg → 100/25 mg daily", class: "ARB + Thiazide" });
    agents.push({ id: "us_olm_aml", name: "Olmesartan / Amlodipine 20/5 mg → 40/10 mg daily", class: "ARB + CCB" });
    agents.push({ id: "us_ben_aml", name: "Benazepril / Amlodipine 10/2.5 mg → 40/10 mg daily", class: "ACEi + CCB" });
    agents.push({ id: "us_lis_hctz", name: "Lisinopril / HCTZ 10/12.5 mg → 20/25 mg daily", class: "ACEi + Thiazide" });
  }
  return {
    label: `Standard first-line — dual combination therapy (${country === "ca" ? "HTN Canada" : "AHA/ACC"})`,
    note: "Low-dose dual combination in a single-pill is preferred (SPC). About 70% of patients need more than one class to reach target. Additional agents can be added at follow-up.",
    agents, warnings,
    framing: "Select first medication to add (additional agents at follow-up if target not reached):"
  };
}

// ─── Secondary HTN Screening ───
export function getSecondaryAlerts(secondaryChecks, potassium, sbp, comorbidities, sex, ageRange, smoking) {
  const k = parseFloat(potassium) || 4.0;
  const s = parseFloat(sbp) || 0;
  const alerts = [];
  const workupOptions = [];

  // Primary Aldosteronism
  const paTriggers = [];
  if (secondaryChecks.resistantHTN) paTriggers.push("Resistant hypertension (uncontrolled on 3 or more drugs including a diuretic)");
  if (k > 0 && k < 3.5) paTriggers.push(`Spontaneous hypokalemia (K⁺ ${potassium} mmol/L)`);
  if (secondaryChecks.hypoKDiuretic) paTriggers.push("Diuretic-induced hypokalemia");
  if (secondaryChecks.adrenalMass) paTriggers.push("Incidentally discovered adrenal mass");
  if (comorbidities.osa || secondaryChecks.osaDiagnosed) paTriggers.push("Obstructive sleep apnea with hypertension");
  if (secondaryChecks.familyEarlyHTN) paTriggers.push("Family history of early-onset hypertension or stroke before age 40");

  if (paTriggers.length > 0) {
    alerts.push({
      type: "warning",
      title: "Primary Aldosteronism — Screening Recommended",
      reason: "The following conditions are associated with a high prevalence of primary aldosteronism (found in 5–25% of patients with hypertension):",
      triggers: paTriggers,
      action: "Order plasma aldosterone concentration (PAC) and plasma renin activity (PRA) or direct renin concentration (DRC), and calculate the aldosterone-to-renin ratio. No need to stop mineralocorticoid receptor antagonists for initial screening. Correct hypokalemia before testing. Refer to hypertension specialist or endocrinologist if positive."
    });
    workupOptions.push({ id: "wo_aldo", label: "Aldosterone and renin (PRA or DRC) with ratio", reason: "Primary aldosteronism screening" });
  } else if (s >= 140) {
    alerts.push({
      type: "info",
      title: "Primary Aldosteronism — Consider Screening",
      reason: "Stage 2 hypertension (systolic BP ≥ 140 mmHg) is present. AHA/ACC guidelines (Class 2b) suggest screening for primary aldosteronism may be considered even without classic triggers, as prevalence increases with hypertension severity.",
      triggers: [],
      action: "Consider ordering PAC and PRA/DRC if clinical suspicion warrants."
    });
    workupOptions.push({ id: "wo_aldo_c", label: "Aldosterone and renin — consider (stage 2 HTN)", reason: "Primary aldosteronism screening (optional)" });
  }

  // OSA
  const osaReasons = [];
  if (comorbidities.osa) osaReasons.push("known OSA");
  if (parseFloat(comorbidities.bmi) >= 30) osaReasons.push("obesity");
  if (secondaryChecks.resistantHTN) osaReasons.push("resistant hypertension");
  alerts.push({
    type: "info",
    title: "Obstructive Sleep Apnea",
    reason: `OSA is present in 25–50% of patients with hypertension and is a leading cause of resistant hypertension.${osaReasons.length ? ` This patient has: ${osaReasons.join(", ")}.` : ""}`,
    triggers: [],
    action: "Use STOP-BANG questionnaire to assess risk. If intermediate or high risk, refer for polysomnography or home sleep apnea testing."
  });
  workupOptions.push({ id: "wo_sleep", label: "Sleep study (polysomnography or home sleep apnea test)", reason: "Obstructive sleep apnea screening" });

  // Renovascular — atherosclerotic
  const atheroTriggers = [];
  if (secondaryChecks.resistantHTN && (comorbidities.pad || comorbidities.cad || comorbidities.dyslipidemia || smoking === "current")) atheroTriggers.push("Resistant hypertension with diffuse atherosclerotic risk factors");
  if (secondaryChecks.abruptOnset) atheroTriggers.push("Abrupt onset or sudden worsening of previously controlled hypertension");
  if (secondaryChecks.flashPulm) atheroTriggers.push("Flash pulmonary edema (hallmark of bilateral renal artery stenosis)");
  if (secondaryChecks.crRiseRASi) atheroTriggers.push("Creatinine rise > 30% after starting ACE inhibitor or ARB");

  if (atheroTriggers.length > 0) {
    alerts.push({
      type: "warning",
      title: "Atherosclerotic Renal Artery Stenosis — Investigate",
      reason: "The following findings suggest possible hemodynamically significant atherosclerotic renovascular disease:",
      triggers: atheroTriggers,
      action: "Order renal duplex Doppler ultrasound as initial imaging. Optimize medical therapy (RASi, statin, antiplatelet). Revascularization rarely improves outcomes except in select cases (flash pulmonary edema, progressive CKD)."
    });
    workupOptions.push({ id: "wo_renal_us", label: "Renal duplex Doppler ultrasound (for atherosclerotic renal artery stenosis)", reason: "Renovascular hypertension screening" });
  }

  // FMD
  const fmdSuspected = (sex === "female" && ageRange === "18-39") || secondaryChecks.youngFemaleFMD;
  if (fmdSuspected) {
    alerts.push({
      type: "warning",
      title: "Fibromuscular Dysplasia — Investigate",
      reason: "Young female with hypertension raises concern for fibromuscular dysplasia (FMD). FMD accounts for ~10% of renovascular hypertension, is most common in women (90%), and may be curable with angioplasty.",
      triggers: ["Young female with hypertension"],
      action: "Order CT angiography (CTA) or MR angiography (MRA) of the renal arteries. Do NOT use duplex ultrasound — it is for atherosclerotic disease and may miss FMD. Refer to hypertension specialist if positive."
    });
    workupOptions.push({ id: "wo_renal_cta", label: "CT angiography (CTA) of renal arteries (for fibromuscular dysplasia)", reason: "FMD screening" });
    workupOptions.push({ id: "wo_renal_mra", label: "MR angiography (MRA) of renal arteries (for fibromuscular dysplasia)", reason: "FMD screening" });
  }

  // Cushing
  if (secondaryChecks.cushingFeatures) {
    alerts.push({
      type: "warning",
      title: "Cushing Syndrome Features — Screen for Hypercortisolism",
      reason: "Clinical features suggesting cortisol excess: truncal obesity, moon facies, buffalo hump, proximal muscle weakness, wide purple striae, easy bruising, hyperglycemia.",
      triggers: ["Cushingoid features identified"],
      action: "Order 1 mg overnight dexamethasone suppression test: administer dexamethasone 1 mg orally at 11 PM, measure serum cortisol at 8 AM the next morning. A cortisol level > 50 nmol/L (1.8 µg/dL) is a positive screen. Refer to endocrinologist for confirmatory testing."
    });
    workupOptions.push({ id: "wo_dex", label: "1 mg overnight dexamethasone suppression test (for hypercortisolism)", reason: "Cushing syndrome screening" });
  }

  // Pheochromocytoma
  if (secondaryChecks.spells) {
    alerts.push({
      type: "warning",
      title: "Pheochromocytoma — Screen with Plasma Metanephrines",
      reason: "Paroxysmal hypertension with the classic triad of headache, sweating, and palpitations raises concern for catecholamine-secreting tumour.",
      triggers: ["Paroxysmal symptoms (spells)"],
      action: "Order plasma free metanephrines (drawn supine after 20 minutes rest, with indwelling IV cannula if possible). If positive, order CT or MRI of the abdomen and pelvis. Refer to endocrinologist or hypertension specialist."
    });
    workupOptions.push({ id: "wo_metaneph", label: "Plasma free metanephrines (for pheochromocytoma)", reason: "Pheochromocytoma screening" });
  }

  // Young onset
  if (ageRange === "18-39" && s >= 140 && !secondaryChecks.spells && !secondaryChecks.cushingFeatures && !fmdSuspected) {
    alerts.push({
      type: "info",
      title: "Young-Onset Hypertension (< 40 years with stage 2)",
      reason: "Hypertension before age 40, especially stage 2, warrants consideration of secondary causes.",
      triggers: [],
      action: "Consider comprehensive secondary hypertension workup including renal imaging, aldosterone/renin, thyroid function, and metanephrines."
    });
  }

  return { alerts, workupOptions };
}

// ─── Follow-up interval ───
export function getFollowUpInterval(needsPharmaco, startingRASi) {
  if (needsPharmaco) {
    return {
      weeks: "4–6 weeks",
      needsLabs: startingRASi,
      labText: startingRASi ? "Blood test (potassium and kidney function) in 1–2 weeks" : ""
    };
  }
  return {
    weeks: "3–6 months",
    needsLabs: false,
    labText: ""
  };
}

// ─── Side effects by drug class ───
export function getSideEffectsByMeds(currentMeds) {
  const effects = [];
  if (currentMeds.some(m => m.class === "ACEi" || m.name?.includes("ACE"))) {
    effects.push({ med: "ACE inhibitor", effects: ["Persistent dry cough", "Dizziness or lightheadedness", "Elevated potassium", "Angioedema (rare but serious — swelling of face/lips/tongue)"] });
  }
  if (currentMeds.some(m => m.class === "ARB" || m.name?.includes("ARB") || m.name?.includes("sartan"))) {
    effects.push({ med: "Angiotensin receptor blocker", effects: ["Dizziness", "Elevated potassium", "Angioedema (rare)"] });
  }
  if (currentMeds.some(m => m.class === "CCB" || m.name?.includes("amlodipine") || m.name?.includes("nifedipine"))) {
    effects.push({ med: "Calcium channel blocker", effects: ["Ankle swelling (peripheral edema)", "Flushing", "Headache", "Constipation (with non-dihydropyridine type)"] });
  }
  if (currentMeds.some(m => m.class === "TZ" || m.class === "Thiazide" || m.name?.includes("HCTZ") || m.name?.includes("chlorthalidone") || m.name?.includes("indapamide"))) {
    effects.push({ med: "Thiazide diuretic", effects: ["Increased urination", "Muscle cramps", "Dizziness or lightheadedness", "Low potassium", "Elevated blood sugar", "Gout flares"] });
  }
  if (currentMeds.some(m => m.class === "BB" || m.name?.includes("bisoprolol") || m.name?.includes("carvedilol") || m.name?.includes("metoprolol"))) {
    effects.push({ med: "Beta-blocker", effects: ["Fatigue", "Cold hands and feet", "Exercise intolerance", "Weight gain", "Worsening of depressive symptoms"] });
  }
  if (currentMeds.some(m => m.class === "MRA" || m.name?.includes("spironolactone") || m.name?.includes("eplerenone"))) {
    effects.push({ med: "Mineralocorticoid receptor antagonist", effects: ["Elevated potassium", "Breast tenderness or enlargement (spironolactone — 10% of males)", "Menstrual irregularities (spironolactone)"] });
  }
  if (currentMeds.some(m => m.class === "ARNi" || m.name?.includes("sacubitril"))) {
    effects.push({ med: "Angiotensin receptor-neprilysin inhibitor", effects: ["Dizziness", "Elevated potassium", "Low blood pressure", "Cough (less common than with ACE inhibitors)", "Angioedema (rare)"] });
  }
  return effects;
}
