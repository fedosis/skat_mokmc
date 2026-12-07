(function (root, factory) {
  const commonJS = typeof module !== "undefined" && module.exports;
  const api = commonJS ? factory(require("./local-dose-engine.js"),require("./renal-engine.js")) :
    factory(root.LocalDoseEngine,root.RenalDoseEngine);
  if (commonJS) module.exports = api;
  if (root) root.SchemeEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (local,renal) {
  "use strict";

  const {resolveScheme,getDrug,getComponentDrugId,validId} = local;
  const own = (map,key) => map && Object.hasOwn(map,key) ? map[key] : undefined;
  const exists = (data,id) => resolveScheme(data,id).components[0]?.reasonCode !== "unknown_regimen";
  const dict = () => Object.create(null);

  function createSelection(data,recommendations,cardId,regimenId) {
    const card = recommendations?.cards?.find(row => row.id === cardId && row.kind === "options");
    if (!card?.regimenIds.includes(regimenId) || !exists(data,regimenId)) return null;
    const choices = dict();
    for (const component of resolveScheme(data,regimenId).components) {
      if (component.type === "choice" && component.defaultValue) choices[component.key] = component.defaultValue;
    }
    const addOns = recommendations.cards.filter(row => row.kind === "conditional").flatMap((row,i) =>
      row.regimenIds.map((id,j) => ({
        key:"addon_" + i + "_" + j,cardId:row.id,regimenId:id,applicability:row.applicability
      })));
    return {cardId,regimenId,choices,optional:dict(),confirmations:dict(),regimens:dict(),addOns,addOnsSelected:dict()};
  }

  function inspectSelection(data,localData,selection) {
    const s = selection || {};
    const definition = resolveScheme(data,s.regimenId);
    const active = [];
    const missing = [];
    for (const component of definition.components) {
      const {key,type,optional} = component;
      if (type === "unresolved") {
        if (!optional) active.push({key,reasonCode:component.reasonCode,copyId:component.copyId});
      } else if (type === "choice") {
        const drugId = getComponentDrugId(component,s.choices);
        if (drugId) active.push({key,drugId});
        else if (!optional) missing.push({key,code:"required_choice",regimenId:s.regimenId});
      } else if (!optional || own(s.optional,key) === true) {
        if (type === "combination") component.parts.forEach((drugId,i) => active.push({key:key + "_" + i,drugId}));
        else if (type === "drug") active.push({key,drugId:component.id});
      }
    }
    const addOns = (s.addOns || []).map(row => {
      const rule = row.applicability;
      const applicable = exists(data,s.regimenId) && (rule?.type === "all" ||
        (rule?.type === "regimen_ids" && Array.isArray(rule.regimenIds) && rule.regimenIds.includes(s.regimenId)));
      const components = resolveScheme(data,row.regimenId).components;
      const drugId = components.length === 1 && components[0].type === "drug" && !components[0].optional ? components[0].id : null;
      const selectable = applicable && !!getDrug(localData,drugId) &&
        s.addOns.filter(other=>other.key===row.key).length === 1 && !active.some(leaf=>leaf.key===row.key);
      if (selectable && own(s.addOnsSelected,row.key) === true) active.push({key:row.key,drugId});
      return {...row,applicable,selectable,drugId};
    });
    for (const {key,drugId} of active) {
      const ids = getDrug(localData,drugId)?.renalOptions?.regimenIds;
      if (ids && !ids.includes(own(s.regimens,key))) missing.push({key,code:"required_regimen",drugId});
    }
    return {definition,addOns,active,missing};
  }

  const presetKeys = ["maintenanceDoseMg","intervalHours","dailyTmpMg","regimen","regimenConfirmed","ratioConfirmed"];
  function manual(code,details,warnings = []) {
    return {kind:"manual",code,outcome:{type:"manual",reasonCode:code,...details},warnings:warnings.map(code=>({code}))};
  }

  function calculateLeaf(localData,renalData,selection,kidney,leaf) {
    const {key,drugId,reasonCode,copyId} = leaf;
    if (!drugId) return manual("unresolved_component",{componentReasonCode:reasonCode,copyId},["dose_missing"]);
    const drug = getDrug(localData,drugId);
    if (!drug) return manual("missing_local_row");
    if (!drug.renalId) return manual("missing_renal_link");
    const controls = drug.renalOptions || {};
    if (controls.confirmationType && own(selection.confirmations,key) !== true) return manual("missing_confirmation",{drugId});
    const regimenId = own(selection.regimens,key);
    if (controls.regimenIds && !controls.regimenIds.includes(regimenId)) return manual("missing_regimen");
    const options = {};
    for (const key of presetKeys) if (own(controls.preset,key) !== undefined) options[key] = controls.preset[key];
    if (controls.confirmationType === "regimen") options.regimenConfirmed = true;
    if (controls.confirmationType === "ratio_1_to_1") options.ratioConfirmed = true;
    if (controls.regimenIds) options.regimen = regimenId;
    if (kidney?.egfr === true && drug.renalId === "colistimethate") {
      return manual("colistimethate_direct_egfr",{},["individual_dose"]);
    }
    const renalDrug = renalData.drugs.find(row=>row.id === drug.renalId);
    const metric = renal.selectRenalMetric(renalDrug,kidney);
    if (!metric.ok) return manual(metric.code);
    const result = renal.calculateDose(renalData,drug.renalId,metric.value,options);
    const warnings = result.warnings.slice();
    if (metric.approximate) warnings.push({code:"approximate_metric"});
    else if (metric.sourceId === "mdrd_indexed" || metric.sourceId === "mdrd_absolute") warnings.push({code:"exact_mdrd"});
    return {...result,metric,warnings,kind:metric.approximate && result.kind === "automatic" ? "conditional" : result.kind};
  }

  function calculateAdjustments(data,localData,renalData,selection,kidney) {
    const {active} = inspectSelection(data,localData,selection);
    return Object.fromEntries(active.map(leaf=>[leaf.key,calculateLeaf(localData,renalData,selection,kidney,leaf)]));
  }

  const routeFields = {
    SEP:{I:"anaerobic",II:"firstLine secondLineIfSepticShock",IIIa:"base utiAddOn tigeAddOn",IIIb:"regimens"},
    IAI:{I:"options",II:"options",IIIa:"options",IIIb:"regimens conditionalAddOn.options"},
    UTI:{I:"other cystitisOrUrethritis",II:"options urosepsisAddOn shockOptions",IIIa:"other cystitisOrUrethritis",IIIb:"regimens"},
    SSTI:{I:"general erysipelas betaLactamAllergy necrotizing",II:"general necrotizing",IIIa:"baseOptions optionalAddOns",IIIb:"regimens"},
    LRT:{I:"nonsevere severe",II:"nonsevere severe septicShock.options",IIIa:"firstLine secondLine",IIIb:"regimens MRSAAddOn"}
  };
  const requireModel = (condition,where) => { if (!condition) throw new Error("Invalid model contract: " + where); };
  const array = (value,check) => Array.isArray(value) && value.length > 0 && value.every(check);
  const unique = values => new Set(values).size === values.length;
  const record = value => value !== null && typeof value === "object" && !Array.isArray(value);
  const text = value => typeof value === "string";
  const optionalText = value => value === undefined || text(value);
  const fields = (value,keys) => record(value) && Object.keys(value).every(key=>keys.includes(key));
  const componentFields = {
    drug:["id"],choice:["options","defaultValue"],combination:["parts"],unresolved:["reasonCode","copyId"]
  };

  function validateModels(model,localData,renalData,data) {
    requireModel(model?.schemaVersion === 3 && localData?.schemaVersion === 2 &&
      renalData?.schemaVersion === 2 && data?.schemaVersion === 1,"schemaVersion");
    const {entry,stratification,source,commonPostRoute} = model;
    const hospital = stratification?.nosocomial;
    const duration = hospital?.durationCriterion;
    requireModel(hospital?.ui === "yes_no_and_checkboxes" &&
      fields(duration,["icuDaysAtLeast","hospitalDaysAtLeast","hospitalIncludesICU","operator","authority"]) &&
      duration.icuDaysAtLeast === 5 && duration.hospitalDaysAtLeast === 10 &&
      duration.hospitalIncludesICU === true && duration.operator === "or" &&
      duration.authority === "user_approved_local_convention" &&
      !Object.hasOwn(hospital,"unresolvedBoundaries") && !Object.hasOwn(hospital,"unknownHandling"),
    "nosocomial duration criterion");
    requireModel(record(source?.mokmcPages) && text(source.routeAuthority) &&
      array(entry?.options,row=>text(row?.value) && validId(row.value.toLowerCase()) && text(row.label)) &&
      array(stratification?.infectionSetting?.options,row=>validId(row?.value) && text(row.label)) &&
      array(stratification?.community?.factors,row=>validId(row?.value) && text(row.label)) &&
      ["carbRFactors","mrsaFactors","pseudomonasFactors"].every(key=>array(hospital?.[key],text)) &&
      array(commonPostRoute?.invasiveCandida?.riskFactors,text),"navigation");
    requireModel(record(data.display?.regimens) && record(data.display?.components) &&
      record(localData.notListed),"display maps");
    for (const [label,rows] of [["local",localData.drugs],["renal",renalData.drugs],["regimens",data.regimens]]) {
      requireModel(array(rows,row=>row && validId(row.id)) && unique(rows.map(row=>row.id)),label);
    }
    for (const row of renalData.drugs) {
      requireModel(renal.rules.includes(row.rule) && ["automatic","conditional","manual","blocked"].includes(row.status) &&
        [undefined,"crcl_absolute","egfr_indexed_mdrd","egfr_absolute_mdrd","unresolved_indexed_units"].includes(row.renalBasis) &&
        optionalText(row.note),"renal." + row.id);
    }
    for (const row of localData.drugs) {
      const linked = renalData.drugs.find(drug=>drug.id === row.renalId);
      requireModel(typeof row.name === "string" && typeof row.sourceDoseQuote === "string" && !Object.hasOwn(row,"dose") &&
        Number.isInteger(row.page) && (row.renalId === undefined || linked),"local." + row.id);
      if (row.renalOptions === undefined) continue;
      requireModel(linked && fields(row.renalOptions,["confirmationType","confirmationLabel","preset","regimenIds","regimenLabels"]),
        "local controls." + row.id);
      const {confirmationType,confirmationLabel,preset,regimenIds,regimenLabels} = row.renalOptions;
      requireModel(
        [undefined,"regimen","ratio_1_to_1"].includes(confirmationType) && optionalText(confirmationLabel) &&
        (preset === undefined || fields(preset,presetKeys)) &&
        (regimenIds === undefined || record(regimenLabels) && array(regimenIds,id=>renal.supportsRegimen(linked.rule,id) &&
          typeof own(regimenLabels,id)==="string") && unique(regimenIds)),"local controls." + row.id);
      for (const [key,value] of Object.entries(preset || {})) {
        const valid = key === "regimen" ? renal.supportsRegimen(linked.rule,value) :
          key === "regimenConfirmed" || key === "ratioConfirmed" ? typeof value === "boolean" :
          Number.isFinite(value) && value > 0;
        requireModel(presetKeys.includes(key) && valid,"local preset." + row.id + "." + key);
      }
    }
    const drug = id => !!getDrug(localData,id);
    for (const row of data.regimens) {
      requireModel(typeof own(data.display?.regimens,row.id)==="string" && array(row.components,c=>c && validId(c.key)) &&
        [undefined,"choose_carbapenem","ceftriaxone_source_discrepancy"].includes(row.noteCode),"regimen." + row.id);
      const keys = row.components.map(c=>c.key);
      for (const c of row.components) {
        let valid = false;
        if (c.type === "drug") valid = drug(c.id);
        else if (c.type === "choice") valid = array(c.options,drug) && unique(c.options) &&
          (c.defaultValue === undefined || c.options.includes(c.defaultValue));
        else if (c.type === "combination") {
          valid = array(c.parts,drug);
          if (valid) c.parts.forEach((_,i)=>keys.push(c.key + "_" + i));
        } else if (c.type === "unresolved") valid =
          ["missing_local_dose","missing_named_local_dose","optional_beta_lactam"].includes(c.reasonCode) &&
          c.id === undefined && (c.copyId === undefined || typeof own(localData.notListed,c.copyId)==="string");
        if (c.type !== "drug") valid = valid && typeof own(own(data.display.components,row.id),c.key)==="string";
        requireModel(valid && fields(c,["type","key","optional",...componentFields[c.type]]) &&
          (c.optional === undefined || typeof c.optional === "boolean"),"component." + row.id + "." + c.key);
      }
      requireModel(unique(keys) && keys.every(key=>!key.startsWith("addon_")),"component keys." + row.id);
    }
    const regimen = id => exists(data,id);
    const list = (value,where) => requireModel(array(value,regimen) && unique(value),where);
    for (const [loc,groups] of Object.entries(routeFields)) for (const [group,fields] of Object.entries(groups)) {
      const route = own(model.routes,loc);
      requireModel(text(route?.title) && source.mokmcPages[loc] != null,"route." + loc);
      const row = own(route,group);
      for (const field of fields.split(" ")) list(field.split(".").reduce(own,row),loc + "." + group + "." + field);
    }
    const {SEP,SSTI} = model.routes;
    requireModel(SEP.I.branches?.length === 3,"SEP.I.branches");
    SEP.I.branches.forEach((row,i)=>list(row.options,"SEP.I.branches." + i));
    if (SEP.II.urosepsisAddOn !== undefined) list(SEP.II.urosepsisAddOn,"SEP.II.urosepsisAddOn");
    if (SSTI.IIIa.standaloneOptions !== undefined) list(SSTI.IIIa.standaloneOptions,"SSTI.IIIa.standaloneOptions");
    for (const state of ["stable","severe"]) requireModel(regimen(own(model.commonPostRoute?.invasiveCandida?.regimenByState,state)),"Candida." + state);
  }

  return {createSelection,inspectSelection,calculateAdjustments,validateModels};
});
