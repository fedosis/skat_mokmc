(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.ABXEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function classifyCommunity(input) {
    const risks = Array.isArray(input.risks) ? input.risks : [];
    const pneumococcusRisk = input.localization === "LRT" && input.pneumococcusRisk === true;
    if (risks.length > 0 || pneumococcusRisk) {
      return { group: "II", manual: false, reasonCode: "community_positive" };
    }
    return { group: "I", manual: false, reasonCode: "community_negative" };
  }

  const isYesNo = value => value === "yes" || value === "no";

  function classifyNosocomial(input) {
    const {priorABT, prolongedStay, carbR, mrsa, pseudomonas} = input ?? {};
    if (!isYesNo(priorABT)) return { group: null, errorCode: "invalid_prior_abt" };
    if (typeof prolongedStay !== "boolean") return { group: null, errorCode: "invalid_prolonged_stay" };
    const positiveRisk = [carbR, mrsa, pseudomonas].some(factors => Array.isArray(factors) && factors.length > 0);
    if (priorABT === "yes" || prolongedStay || positiveRisk) {
      return { group: "IIIb", manual: false, reasonCode: "hospital_positive" };
    }
    return { group: "IIIa", manual: false, reasonCode: "hospital_iiia" };
  }

  function addCard(cards, id, titleCode, regimenIds, kind = "options", applicability = {type:"all"}) {
    if (!Array.isArray(regimenIds) || !regimenIds.length) return;
    const card = {id, titleCode, kind, regimenIds};
    if (kind === "conditional") card.applicability = applicability;
    cards.push(card);
  }

  const own = (obj, key) => obj && Object.hasOwn(obj, key) ? obj[key] : undefined;

  function getRecommendations(model, localization, group, answers) {
    const a = answers || {};
    const route = own(model.routes, localization);
    const cards = [];
    const notes = [];
    if (!own(route, group)) {
      return { cards, notes: [{code:"route_missing"}] };
    }
    const invalid = { cards, notes: [{code:"invalid_answers"}] };
    if (localization === "SEP" && group === "I" && !["skin","resp_uro_abd","undetermined"].includes(a.focus)) return invalid;
    if (group === "II" && ["SEP","UTI"].includes(localization) && !isYesNo(a.urosepsis)) return invalid;
    if (group === "II" && ["SEP","UTI","LRT"].includes(localization) && !isYesNo(a.shock)) return invalid;
    if (localization === "SSTI" && group === "I" && !isYesNo(a.betaAllergy)) return invalid;
    if (group === "IIIb") {
      if (!isYesNo(a.candidaConfirm)) return invalid;
      if (localization === "IAI" && !isYesNo(a.efaecium)) return invalid;
      if (localization === "LRT" && !isYesNo(a.mrsa)) return invalid;
      if (a.candidaConfirm === "yes" && !own(model.commonPostRoute.invasiveCandida.regimenByState, a.candidaState)) return invalid;
    }

    const r = route[group];
    const routeId = localization.toLowerCase() + "_" + group.toLowerCase();

    if (group === "IIIb") {
      notes.push({code:"consultation"});
    }

    if (localization === "SEP") {
      if (group === "I") {
        const focus = a.focus;
        if (focus === "skin") addCard(cards, "sep_i_focus", "focus", route.I.branches[0].options);
        else if (focus === "resp_uro_abd") addCard(cards, "sep_i_focus", "focus", route.I.branches[1].options);
        else if (focus === "undetermined") {
          addCard(cards, "sep_i_focus", "focus_undetermined",
            route.I.branches[0].options.concat(route.I.branches[1].options));
          notes.push({code:"sep_undetermined_focus"});
        }
        addCard(cards, "sep_i_alternatives", "alternatives", route.I.branches[2].options);
        if (a.anaerobic === true) {
          addCard(cards, "sep_i_anaerobic", "anaerobic", r.anaerobic, "conditional",
            {type:"regimen_ids",regimenIds:["cefazolin","cefotaxime","ceftriaxone","cefepime"]});
          notes.push({code:"sep_anaerobic"});
        }
      } else if (group === "II") {
        addCard(cards, "sep_ii_first", "first_line", route.II.firstLine);
        if (a.urosepsis === "yes") {
          addCard(cards, "sep_ii_urosepsis", "urosepsis", route.II.urosepsisAddOn, "conditional");
        }
        if (a.shock === "yes") addCard(cards, "sep_ii_shock", "shock", route.II.secondLineIfSepticShock);
      } else if (group === "IIIa") {
        addCard(cards, "sep_iiia_base", "main", route.IIIa.base);
        if (a.sepUti === true) addCard(cards, "sep_iiia_uti", "sep_uti", r.utiAddOn, "conditional");
        if (a.sepTige === true) addCard(cards, "sep_iiia_tige", "sep_tige", r.tigeAddOn, "conditional");
      } else {
        addCard(cards, "sep_iiib_combination", "combination", route.IIIb.regimens);
      }
    }

    if (localization === "IAI") {
      if (group === "IIIb") {
        addCard(cards, "iai_iiib_combination", "combination", r.regimens);
        if (a.efaecium === "yes") addCard(cards, "iai_iiib_efaecium", "efaecium", r.conditionalAddOn.options, "conditional");
      } else addCard(cards, routeId, "filtered", r.options);
    }

    if (localization === "UTI") {
      if (group === "I") {
        addCard(cards, "uti_i_main", "main", a.utiForm === "cystitis" ? r.cystitisOrUrethritis : r.other);
      } else if (group === "II") {
        const items = r.options.slice();
        addCard(cards, "uti_ii_main", "main", items);
        if (a.urosepsis === "yes") addCard(cards, "uti_ii_urosepsis", "urosepsis", r.urosepsisAddOn, "conditional");
        if (a.shock === "yes") addCard(cards, "uti_ii_shock", "shock", r.shockOptions);
      } else if (group === "IIIa") {
        addCard(cards, "uti_iiia_main", "options", a.utiForm === "cystitis" ? r.cystitisOrUrethritis : r.other);
      } else addCard(cards, "uti_iiib_combination", "combination", r.regimens);
    }

    if (localization === "SSTI") {
      if (group === "I") {
        const form = a.sstiForm || "general";
        if (a.betaAllergy === "yes") {
          if (form === "necrotizing") notes.push({code:"ssti_necrotizing_allergy"});
          else addCard(cards, "ssti_i_allergy", "allergy", route.I.betaLactamAllergy);
        } else if (form === "erysipelas") addCard(cards, "ssti_i_erysipelas", "erysipelas", route.I.erysipelas);
        else if (form === "necrotizing") addCard(cards, "ssti_i_necrotizing", "necrotizing", route.I.necrotizing);
        else addCard(cards, "ssti_i_main", "main", route.I.general);
      } else if (group === "II") {
        if (a.sstiForm === "necrotizing") addCard(cards, "ssti_ii_necrotizing", "necrotizing", r.necrotizing);
        else addCard(cards, "ssti_ii_main", "main", r.general);
      } else if (group === "IIIa") {
        if (r.baseOptions) {
          addCard(cards, "ssti_iiia_main", "main", r.baseOptions);
          addCard(cards, "ssti_iiia_addons", "optional_addons", r.optionalAddOns, "conditional");
          addCard(cards, "ssti_iiia_standalone", "standalone", r.standaloneOptions);
        }
      } else addCard(cards, "ssti_iiib_combination", "combination", r.regimens);
    }

    if (localization === "LRT") {
      if (group === "I" || group === "II") {
        const severity = a.pneumoniaSeverity;
        if (severity !== "severe" && severity !== "nonsevere") {
          notes.push({code:"lrt_severity_missing"});
        } else {
          const list = severity === "severe" ? r.severe : r.nonsevere;
          addCard(cards, routeId, severity === "severe" ? "severe" : "nonsevere", list);
        }
        if (group === "II" && severity === "nonsevere") notes.push({code:"lrt_ii_nonsevere"});
        if (group === "II" && a.shock === "yes") {
          notes.push({code:"lrt_shock_review"});
          addCard(cards, "lrt_ii_shock", "lrt_shock", r.septicShock.options);
        }
      } else if (group === "IIIa") {
        addCard(cards, "lrt_iiia_first", "first_line", r.firstLine);
        addCard(cards, "lrt_iiia_second", "second_line", r.secondLine);
      } else {
        addCard(cards, "lrt_iiib_combination", "combination", r.regimens);
        if (a.mrsa === "yes") addCard(cards, "lrt_iiib_mrsa", "mrsa", r.MRSAAddOn, "conditional");
      }
    }

    if (group === "IIIb" && a.candidaConfirm === "yes") {
      const c = model.commonPostRoute.invasiveCandida;
      const regimenId = own(c.regimenByState, a.candidaState);
      addCard(cards, "candida_iv", "candida", [regimenId]);
      if (c.status === "requires_clinical_review") notes.push({code:"candida_review"});
    }

    return { cards, notes };
  }

  return { isYesNo, classifyCommunity, classifyNosocomial, getRecommendations };
});
