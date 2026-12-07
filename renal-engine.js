(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.RenalDoseEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const round = (n, digits) => Number(n.toFixed(digits == null ? 1 : digits));
  const validPositive = value => Number.isFinite(Number(value)) && Number(value) > 0;
  function calculateCockcroftGault(input) {
    const x = input || {};
    if (x.stable !== true) {
      return { ok:false, code:"unstable", methodId:"cg" };
    }
    if (x.dialysis === true) {
      return { ok:false, code:"dialysis", methodId:"cg" };
    }
    if (x.sex !== "male" && x.sex !== "female") {
      return { ok:false, code:"sex", methodId:"cg" };
    }
    const age = Number(x.age);
    const weight = Number(x.weightKg);
    const creatinine = Number(x.creatinine);
    if (!Number.isFinite(age) || age < 18 || age > 120) {
      return { ok:false, code:"age", methodId:"cg" };
    }
    if (!Number.isFinite(weight) || weight <= 0 || weight > 400) {
      return { ok:false, code:"weight", methodId:"cg" };
    }
    if (!Number.isFinite(creatinine) || creatinine <= 0) {
      return { ok:false, code:"creatinine", methodId:"cg" };
    }
    let scrMgDl;
    if (x.creatinineUnit === "umol") scrMgDl = creatinine / 88.4;
    else if (x.creatinineUnit === "mgdl") scrMgDl = creatinine;
    else return { ok:false, code:"creatinineUnit", methodId:"cg" };
    const factor = x.sex === "female" ? 0.85 : 1;
    const crcl = ((140 - age) * weight) / (72 * scrMgDl) * factor;
    if (!Number.isFinite(crcl) || crcl < 0) {
      return { ok:false, code:"formula", methodId:"cg" };
    }
    const egfrMdrd = calculateMDRD({sex:x.sex,age,creatinine,creatinineUnit:x.creatinineUnit,stable:true,dialysis:false,bsa:x.bsa});
    return {
      ok:true,
      crcl,
      egfrMdrd:egfrMdrd.ok ? egfrMdrd : null,
      creatinineMgDl:scrMgDl,
      methodId:"cg", unitId:"ml_min",
      indexed:false,
    };
  }


  function calculateMDRD(input) {
    const x = input || {};
    const fail = (code) => ({ok:false,code,methodId:"mdrd"});
    if (x.stable !== true) return fail("unstable");
    if (x.dialysis === true) return fail("dialysis");
    if (x.sex !== "male" && x.sex !== "female") return fail("sex");
    const age = Number(x.age), creatinine = Number(x.creatinine);
    if (!Number.isFinite(age) || age < 18 || age > 120) return fail("age");
    if (!Number.isFinite(creatinine) || creatinine <= 0) return fail("creatinine");
    let scrMgDl;
    if (x.creatinineUnit === "umol") scrMgDl = creatinine / 88.4;
    else if (x.creatinineUnit === "mgdl") scrMgDl = creatinine;
    else return fail("creatinineUnit");
    const sexFactor = x.sex === "female" ? 0.742 : 1;
    const egfr = 175 * Math.pow(scrMgDl,-1.154) * Math.pow(age,-0.203) * sexFactor;
    if (!Number.isFinite(egfr) || egfr < 0) return fail("formula");
    const result = {
      ok:true, egfr, creatinineMgDl:scrMgDl,
      methodId:"mdrd", unitId:"ml_min_1_73m2", indexed:true,
    };
    if (x.bsa != null && String(x.bsa).trim() !== "") {
      const bsa=Number(x.bsa);
      if (!Number.isFinite(bsa) || bsa<=0) result.bsaErrorCode="bsa";
      else {
        result.bsa=bsa;
        result.egfrAbsolute=egfr*bsa/1.73;
      }
    }
    return result;
  }

  function selectRenalMetric(drug, kidneyFunction) {
    const basis = drug && drug.renalBasis ? drug.renalBasis : "crcl_absolute";
    const k = kidneyFunction || {};
    const unitIds = {crcl_absolute:"ml_min",egfr_indexed_mdrd:"ml_min_1_73m2",egfr_absolute_mdrd:"ml_min"};
    if (!Object.hasOwn(unitIds,basis)) return {ok:false,code:"unverified_metric"};
    const finite = value => value !== null && value !== undefined && String(value).trim() !== "" && Number.isFinite(Number(value));
    const candidates = [];
    if (k.sourceMetric) {
      const sourceMap = {
        crcl:"crcl_absolute",
        egfr_indexed:"egfr_indexed_mdrd",
        egfr_absolute:"egfr_absolute_mdrd"
      };
      const sourceBasis = Object.hasOwn(sourceMap,k.sourceMetric) ? sourceMap[k.sourceMetric] : null;
      const sourceValue = finite(k.sourceValue) ? Number(k.sourceValue) : (finite(k.inputValue) ? Number(k.inputValue) : null);
      if (sourceBasis && sourceValue !== null) {
        candidates.push({basis:sourceBasis,value:sourceValue,sourceId:"entered_" + k.sourceMetric});
      }
    } else {
      if (finite(k.crcl)) candidates.push({basis:"crcl_absolute",value:Number(k.crcl),sourceId:"cg"});
      if (finite(k.egfrMdrd && k.egfrMdrd.egfr)) candidates.push({basis:"egfr_indexed_mdrd",value:Number(k.egfrMdrd.egfr),sourceId:"mdrd_indexed"});
      if (finite(k.egfrMdrd && k.egfrMdrd.egfrAbsolute)) candidates.push({basis:"egfr_absolute_mdrd",value:Number(k.egfrMdrd.egfrAbsolute),sourceId:"mdrd_absolute"});
      if (finite(k.egfrIndexed && k.egfrIndexed.egfr)) candidates.push({basis:"egfr_indexed_mdrd",value:Number(k.egfrIndexed.egfr),sourceId:"entered_egfr_indexed"});
      if (finite(k.egfrAbsolute && k.egfrAbsolute.egfr)) candidates.push({basis:"egfr_absolute_mdrd",value:Number(k.egfrAbsolute.egfr),sourceId:"entered_egfr_absolute"});
    }
    const project = (source, approximate) => ({
      ok:true,value:source.value,basis,sourceBasis:source.basis,sourceId:source.sourceId,
      unitId:unitIds[basis],sourceUnitId:unitIds[source.basis],approximate
    });
    const exact = candidates.find(item => item.basis === basis);
    if (exact) return project(exact,false);
    const fallbackOrder = {
      crcl_absolute:["egfr_indexed_mdrd","egfr_absolute_mdrd"],
      egfr_indexed_mdrd:["crcl_absolute","egfr_absolute_mdrd"],
      egfr_absolute_mdrd:["crcl_absolute","egfr_indexed_mdrd"]
    }[basis] || [];
    const fallback = fallbackOrder.map(source => candidates.find(item => item.basis === source)).find(Boolean);
    if (fallback) {
      return project(fallback,true);
    }
    return {ok:false,code:"missing_metric"};
  }

  function acceptKnownRenalFunction(input) {
    const x = input || {};
    const fail = (code) => ({ok:false,code,methodId:"direct"});
    if (x.stable !== true) return fail("unstable");
    if (x.dialysis === true) return fail("dialysis");
    if (!["crcl","egfr_absolute","egfr_indexed"].includes(x.metric)) return fail("metric");
    if (x.value == null || String(x.value).trim() === "" || !Number.isFinite(Number(x.value)) || Number(x.value) < 0) return fail("value");
    const value = Number(x.value);
    const egfr = x.metric !== "crcl";
    const unitId = x.metric === "egfr_indexed" ? "ml_min_1_73m2" : "ml_min";
    return {
      ok:true,crcl:value,methodId:"direct",unitId,indexed:x.metric === "egfr_indexed",
      metric:x.metric,sourceMetric:x.metric,sourceValue:value,inputValue:value,egfr,
      egfrIndexed:x.metric === "egfr_indexed" ? {egfr:value,unitId} : null,
      egfrAbsolute:x.metric === "egfr_absolute" ? {egfr:value,unitId} : null,
    };
  }

  const imipenem = {
    "500_q6": [[500,6],[400,6],[300,6],[200,6]],
    "1000_q8": [[1000,8],[500,6],[500,8],[500,12]],
    "1000_q6": [[1000,6],[750,8],[500,6],[500,12]]
  };
  const cefepime = {
    "500_q12": [[500,12],[500,12],[500,24],[500,24],[250,24]],
    "1000_q12": [[1000,12],[1000,12],[1000,24],[500,24],[250,24]],
    "2000_q12": [[2000,12],[2000,12],[2000,24],[1000,24],[500,24]],
    "2000_q8": [[2000,8],[2000,8],[2000,12],[2000,24],[1000,24]]
  };
  const regimenIds = {
    levofloxacin:["500_q24","500_q12"],
    imipenem_table:Object.keys(imipenem),
    meropenem_table:["1000_q8","2000_q8"],
    cefepime_table:Object.keys(cefepime),
    ertapenem:["1000_q24","1000_q12"]
  };
  const rules = Object.freeze([...Object.keys(regimenIds),"unchanged","maintenance_percent","amox_clav_iv",
    "daptomycin","clarithromycin","cotrimoxazole","sulbactam_caps","cefazolin","cefotaxime",
    "ceftriaxone","manual_units","manual_weight_policy","manual_combination_components",
    "cefoperazone_sulbactam_caps","ceftaroline","ceftazidime_high_dose","ceftazidime_avibactam",
    "manual_tdm","manual_no_validated_table","blocked_conflict","manual_unknown_columns","manual_name_indication","manual_no_interpolation"]);
  const warning = (code,params) => params ? {code,params} : {code};
  const sourceNote = id => ({code:"renal_source_note",sourceRef:{table:"renal",id,field:"note"}});
  const amount = (value,unit = "mg") => ({value,unit});
  const range = (min,max,unit) => ({min,max,unit});
  const pair = (dose,hours) => ({amount:amount(dose),...(hours === undefined ? {} : {interval:amount(hours,"hours")})});
  const schedule = (dose,hours,extra) => ({type:"schedule",maintenance:pair(dose,hours),...extra});
  const unchanged = extra => ({type:"unchanged",...extra});
  const half = {fraction:0.5,basis:"daily"};
  const preserve = {preserve:true};
  const limit = (target,dailyMg,doseMg,intervalHours) =>
    ({target,dailyMg,...(doseMg === undefined ? {} : {doseMg,intervalHours})});
  const cap = (dose,combined) => {
    const limits = [limit("sulbactam",dose*2,dose,12)];
    if (combined) limits.push(limit("combination",dose*4,dose*2,12));
    return {type:"limit_only",limits,...(combined ? {ratio:[1,1]} : {})};
  };
  const result = (kind,code,outcome,warnings = []) => ({kind,code,outcome,warnings});
  const manual = (code,warnings,sourceRef) =>
    result("manual",code,{type:"manual",reasonCode:code,...(sourceRef ? {sourceRef} : {})},warnings);

  function supportsRegimen(rule,id) {
    return Object.hasOwn(regimenIds,rule) && regimenIds[rule].includes(id);
  }

  function calculateDose(data, drugId, crcl, options) {
    const drug = data?.drugs?.find(row => row.id === drugId);
    if (!drug) return manual("unknown_renal_drug");
    const k = Number(crcl);
    if (!Number.isFinite(k) || k < 0) return manual("invalid_crcl");
    const o = options || {};
    const ref = sourceNote(drugId);
    const note = [ref];
    const automatic = (code,outcome,warnings = note) => result("automatic",code,outcome,warnings);
    const conditional = (code,outcome,warnings = note) => result("conditional",code,outcome,warnings);
    if (drug.status === "blocked") {
      return result("blocked","blocked_source",{type:"blocked",reasonCode:"blocked_source",sourceRef:ref.sourceRef},[warning("blocked_rule")]);
    }
    if (drug.status === "manual") return manual("manual_source",[warning("manual_rule")],ref.sourceRef);

    switch (drug.rule) {
      case "unchanged": {
        const warnings = [...note];
        if (drugId === "azithromycin" && k < 10) warnings.push(warning("azithromycin_low"));
        if (drugId === "linezolid") warnings.push(warning("linezolid_monitor"));
        if (drugId === "metronidazole" && k < 10) warnings.push(warning("metronidazole_low"));
        return automatic("unchanged",unchanged(),warnings);
      }
      case "maintenance_percent": {
        if (!validPositive(o.maintenanceDoseMg)) return manual("aztreonam_dose");
        if (!validPositive(o.intervalHours)) return manual("aztreonam_interval");
        const dose = Number(o.maintenanceDoseMg), interval = Number(o.intervalHours);
        const base = pair(dose,interval);
        if (k > 30) return automatic("aztreonam_unchanged",unchanged({base,loading:preserve}));
        const fraction = k >= 10 ? 0.5 : 0.25;
        return automatic("aztreonam_reduced",{type:"relative_maintenance",base,loading:preserve,
          maintenance:pair(round(dose*fraction,2),interval),relative:{fraction,basis:"per_dose"}});
      }
      case "amox_clav_iv": {
        if (o.regimenConfirmed !== true) return manual("confirm_amox_clav");
        const extra = {base:{...pair(1200),parts:[amount(1000),amount(200)]}};
        if (k > 30) return automatic("amox_clav_unchanged",unchanged(extra));
        return automatic("amox_clav_reduced",schedule(600,k >= 10 ? 12 : 24,{...extra,loading:amount(1200)}));
      }
      case "daptomycin": {
        if (o.regimenConfirmed !== true) return manual("confirm_daptomycin");
        const dose = range(4,6,"mg_per_kg");
        const base = {amount:dose,interval:amount(24,"hours")};
        return automatic("daptomycin",{type:"schedule",base,maintenance:{amount:dose,interval:amount(k >= 30 ? 24 : 48,"hours")}});
      }
      case "clarithromycin": {
        if (o.regimenConfirmed !== true) return manual("confirm_clarithromycin");
        const base = pair(500,12);
        return k < 30 ? automatic("clarithromycin_reduced",schedule(250,12,{base,relative:half})) :
          automatic("clarithromycin_unchanged",unchanged({base}));
      }
      case "cotrimoxazole": {
        if (k < 15) return manual("tmp_too_low",note);
        if (!validPositive(o.dailyTmpMg)) return manual("tmp_daily_required");
        const daily = Number(o.dailyTmpMg);
        const reduced = k <= 30;
        return automatic("cotrimoxazole",{type:"daily_amount",component:"trimethoprim",base:amount(daily),
          amount:amount(reduced ? round(daily/2,2) : daily),...(reduced ? {relative:half} : {})});
      }
      case "levofloxacin": {
        if (!supportsRegimen(drug.rule,o.regimen)) return manual("select_levofloxacin");
        const interval = o.regimen === "500_q24" ? 24 : 12;
        const base = pair(500,interval);
        if (k > 50) return automatic("levofloxacin_unchanged",unchanged({base}));
        return automatic("levofloxacin_reduced",schedule(k >= 20 ? 250 : 125,k >= 10 ? interval : 24,{base,loading:amount(500)}));
      }
      case "imipenem_table": {
        if (!supportsRegimen(drug.rule,o.regimen)) return manual("select_imipenem");
        if (k > 89) return manual("imipenem_above_table",note);
        if (k < 15) return manual("imipenem_below_table",note);
        const [base,...table] = imipenem[o.regimen];
        const [dose,hours] = table[k >= 60 ? 0 : k >= 30 ? 1 : 2];
        const warnings = o.regimen === "1000_q6" ? [...note,warning("imipenem_special")] : note;
        return conditional("imipenem",schedule(dose,hours,{base:pair(...base),regimenId:o.regimen}),warnings);
      }
      case "meropenem_table": {
        if (!supportsRegimen(drug.rule,o.regimen)) return manual("select_meropenem");
        const base = o.regimen === "1000_q8" ? 1000 : 2000;
        const dose = round(k > 25 ? base : base/2,0);
        const hours = k > 50 ? 8 : k >= 10 ? 12 : 24;
        const warnings = base === 2000 ? [...note,warning("meropenem_limited")] : note;
        return conditional("meropenem",schedule(dose,hours,{base:pair(base,8)}),warnings);
      }
      case "sulbactam_caps":
        if (k >= 30) return automatic("sulbactam_unchanged",unchanged({limits:[limit("sulbactam",4000)]}));
        return automatic("sulbactam_cap",cap(k >= 15 ? 1000 : 500,false));
      case "cefazolin": {
        if (o.regimenConfirmed !== true) return manual("confirm_cefazolin");
        const extra = {base:pair(1000),loading:preserve};
        if (k >= 55) return automatic("cefazolin_unchanged",unchanged(extra));
        if (k > 10 && k < 11) return manual("cefazolin_gap",note);
        if (k >= 35) return automatic("cefazolin_schedule",schedule(1000,8,extra));
        if (k >= 11) return automatic("cefazolin_schedule",schedule(500,12,extra));
        return conditional("cefazolin_range",{type:"schedule",maintenance:{amount:amount(500),interval:range(18,24,"hours")},...extra});
      }
      case "cefotaxime": {
        if (o.regimenConfirmed !== true) return manual("confirm_cefotaxime");
        const base = pair(2000,8);
        if (k >= 10) return automatic("cefotaxime_unchanged",unchanged({base}));
        return automatic("cefotaxime_reduced",schedule(1000,8,{base,loading:amount(2000),relative:half}));
      }
      case "ceftriaxone": {
        if (o.regimenConfirmed !== true) return manual("confirm_ceftriaxone");
        const base = {...pair(2000,12),dailyMg:4000};
        if (k >= 10) return automatic("ceftriaxone_unchanged",unchanged({base}));
        return conditional("ceftriaxone_cap",{type:"limit_only",base,limits:[limit("drug",2000)]});
      }
      case "cefepime_table": {
        if (!supportsRegimen(drug.rule,o.regimen)) return manual("select_cefepime");
        const [base,...table] = cefepime[o.regimen];
        const [dose,hours] = table[k > 60 ? 0 : k >= 30 ? 1 : k >= 11 ? 2 : 3];
        return automatic("cefepime",schedule(dose,hours,{base:pair(...base),regimenId:o.regimen}));
      }
      case "manual_units":
      case "manual_weight_policy":
        return manual("manual_methodology",[warning("methodology_pending")],ref.sourceRef);
      case "manual_combination_components":
        return manual("manual_fixed_components",note);
      case "cefoperazone_sulbactam_caps":
        if (o.ratioConfirmed !== true) return manual("confirm_ratio");
        if (k >= 30) return conditional("cefoperazone_unchanged",unchanged({ratio:[1,1]}));
        return conditional("cefoperazone_cap",cap(k >= 15 ? 1000 : 500,true),[...note,warning("cefoperazone_additional")]);
      case "ceftaroline":
        if (o.regimenConfirmed !== true) return manual("confirm_ceftaroline");
        return automatic("ceftaroline",schedule(k > 50 ? 600 : k > 30 ? 400 : k >= 15 ? 300 : 200,12,{base:pair(600,12)}));
      case "ceftazidime_high_dose":
        if (o.regimenConfirmed !== true) return manual("confirm_ceftazidime");
        return conditional("ceftazidime",schedule(k > 15 ? 2000 : 1000,k > 50 ? 8 : k > 30 ? 12 : k >= 6 ? 24 : 48,{base:pair(2000,8)}));
      case "ceftazidime_avibactam":
        if (o.regimenConfirmed !== true) return manual("confirm_avibactam");
        return automatic("avibactam",schedule(k > 50 ? 2500 : k > 30 ? 1250 : 940,
          k > 30 ? 8 : k > 15 ? 12 : k > 5 ? 24 : 48,{base:{...pair(2500,8),parts:[amount(2000),amount(500)]}}));
      case "ertapenem":
        if (!supportsRegimen(drug.rule,o.regimen)) return manual("select_ertapenem");
        if (o.regimen === "1000_q12") return manual("ertapenem_unsupported",note);
        return automatic("ertapenem",schedule(k > 30 ? 1000 : 500,24,{base:pair(1000,24)}));
      default:
        return manual("unknown_rule");
    }
  }

  return {calculateCockcroftGault,calculateMDRD,selectRenalMetric,acceptKnownRenalFunction,calculateDose,rules,supportsRegimen};
});
