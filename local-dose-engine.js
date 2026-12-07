(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.LocalDoseEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const validId = id => typeof id === "string" && /^[a-z][a-z0-9_]*$/.test(id) && !Object.hasOwn(Object.prototype,id);
  const own = (map,key) => map && Object.hasOwn(map,key) ? map[key] : undefined;

  function resolveScheme(data,id) {
    const row = validId(id) && data?.regimens?.find(regimen => regimen.id === id);
    return row || {id,components:[{type:"unresolved",key:"unknown",reasonCode:"unknown_regimen"}]};
  }

  function getDrug(data,id) {
    return validId(id) && Array.isArray(data?.drugs) ? data.drugs.find(drug => drug.id === id) || null : null;
  }

  function getComponentDrugId(component,choices) {
    if (component?.type === "drug") return validId(component.id) ? component.id : null;
    if (component?.type !== "choice") return null;
    const value = own(choices,component.key);
    return validId(value) && component.options.includes(value) ? value : null;
  }

  return {resolveScheme,getDrug,getComponentDrugId,validId};
});
