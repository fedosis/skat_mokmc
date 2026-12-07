const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../engine.js');
const R = require('../renal-engine.js');
const L = require('../local-dose-engine.js');
const S = require('../scheme-engine.js');
const P = require('../presentation.js');
const model = require('../data/decision-tree-v1.json');
const catalog = require('../data/regimens-v1.json');
const local = require('../data/local-standard-doses-v1.json');
const renal = require('../data/renal-dosing-v1.json');

const defaults = {focus:'undetermined',anaerobic:true,sepUti:true,sepTige:true,urosepsis:'yes',shock:'yes',
  utiForm:'other',sstiForm:'necrotizing',betaAllergy:'no',pneumoniaSeverity:'severe',efaecium:'yes',mrsa:'yes',
  candidaConfirm:'yes',candidaState:'stable'};
const scenarios = Object.keys(model.routes).flatMap(loc=>['I','II','IIIa','IIIb'].flatMap(group=>
  [defaults,{...defaults,utiForm:'cystitis',pneumoniaSeverity:'nonsevere',candidaState:'severe'}]
    .map(answers=>({loc,group,answers}))));
const kidneyInputs = [0,9.999,10,14.999,15,29.999,30,50,59.999,60].flatMap(value =>
  ['crcl','egfr_indexed','egfr_absolute'].map(metric=>R.acceptKnownRenalFunction({stable:true,metric,value})));

function mutateCopy(seed) {
  const d = structuredClone({model,catalog,local,renal});
  const replacement = seed % 2 ? 'Цефазолин ± <script> MDRD 1:1 999 мг & КК' : 'Меропенем + & <замена>';
  const fields = new Set(['label','title','name','note','source','sourceNote','sourceDoseQuote','confirmationLabel','correctionNote']);
  function visit(row) {
    for (const [key,value] of Object.entries(row)) {
      if (typeof value === 'string' && fields.has(key)) row[key]=replacement;
      else if (value && typeof value === 'object') visit(value);
    }
  }
  visit(d);
  const replaceValues = row => Object.keys(row).forEach(key=>row[key]=replacement);
  replaceValues(d.catalog.display.regimens);
  Object.values(d.catalog.display.components).forEach(replaceValues);
  replaceValues(d.local.notListed);
  for (const drug of d.local.drugs) if (drug.renalOptions?.regimenLabels) replaceValues(drug.renalOptions.regimenLabels);
  for (const key of ['carbRFactors','mrsaFactors','pseudomonasFactors']) {
    d.model.stratification.nosocomial[key].fill(replacement);
  }
  if (seed % 2 === 0) {
    d.model.routes.LRT.II.note='';
    d.local.drugs.find(d=>d.id==='cefoperazone_sulbactam').renalOptions.confirmationLabel='';
    d.renal.drugs.forEach(d=>{ d.note=''; });
  }
  return d;
}

test('copy changes preserve route, component, control, metric and numeric semantics',()=>{
  let cases=0;
  for (const seed of [0,1]) {
    const changed = mutateCopy(seed);
    S.validateModels(changed.model,changed.local,changed.renal,changed.catalog);
    for (const {loc,group,answers} of scenarios) {
      const expected = E.getRecommendations(model,loc,group,answers);
      const actual = E.getRecommendations(changed.model,loc,group,answers);
      assert.deepEqual(actual,expected);
      for (const card of expected.cards.filter(c=>c.kind==='options')) for (const id of card.regimenIds) {
        const original = S.createSelection(catalog,expected,card.id,id);
        const mutated = S.createSelection(changed.catalog,actual,card.id,id);
        assert.deepEqual(mutated,original);
        for (const mode of [0,1,2]) {
          const selection = structuredClone(original);
          const definition = L.resolveScheme(catalog,id);
          for (const component of definition.components) {
            if (component.type==='choice' && mode) selection.choices[component.key]=component.options.at(mode===1 ? 0 : -1);
            if (component.optional && mode) selection.optional[component.key]=true;
          }
          if (mode) for (const addon of selection.addOns) selection.addOnsSelected[addon.key]=true;
          for (const leaf of S.inspectSelection(catalog,local,selection).active) {
            const controls = L.getDrug(local,leaf.drugId)?.renalOptions;
            if (controls?.regimenIds && mode) selection.regimens[leaf.key]=controls.regimenIds.at(mode===1 ? 0 : -1);
            if (controls?.confirmationType && mode===2) selection.confirmations[leaf.key]=true;
          }
          assert.deepEqual(S.inspectSelection(changed.catalog,changed.local,selection),S.inspectSelection(catalog,local,selection));
          for (const kidney of kidneyInputs) {
            assert.deepEqual(S.calculateAdjustments(changed.catalog,changed.local,changed.renal,selection,kidney),
              S.calculateAdjustments(catalog,local,renal,selection,kidney));
            cases++;
          }
        }
      }
    }
  }
  assert.ok(cases > 10000);
});

test('schema and referential integrity reject malformed and mixed data before startup',()=>{
  S.validateModels(model,local,renal,catalog);
  assert.equal(catalog.regimens.length,59);
  for (const corrupt of [
    d=>{ d.model.schemaVersion=2; },
    d=>{ delete d.model.stratification.nosocomial.durationCriterion; },
    d=>{ d.model.stratification.nosocomial.durationCriterion.hospitalIncludesICU=false; },
    d=>{ d.model.stratification.nosocomial.durationCriterion.operator='and'; },
    d=>{ d.model.stratification.nosocomial.durationCriterion.icuDaysAtLeast=6; },
    d=>{ d.model.stratification.nosocomial.unknownHandling='legacy'; },
    d=>{ d.model.routes.UTI.II.urosepsisAddOn=['missing']; },
    d=>{ d.model.routes.SEP.I.branches[1].options=['Цефепим']; },
    d=>{ d.model.commonPostRoute.invasiveCandida.regimenByState.stable='constructor'; },
    d=>{ d.catalog.regimens.push(d.catalog.regimens[0]); },
    d=>{ d.catalog.regimens[0].components[0].id='missing'; },
    d=>{ d.catalog.regimens[0].components.push(d.catalog.regimens[0].components[0]); },
    d=>{ d.catalog.regimens.find(x=>x.id==='cefotaxime_or_sulbactam').components[0].defaultValue='cefepime'; },
    d=>{ d.catalog.regimens.find(x=>x.id==='nitrofuran').components[0].copyId='missing'; },
    d=>{ delete d.catalog.display.regimens.cefepime; },
    d=>{ d.local.drugs.find(x=>x.id==='levofloxacin').renalOptions.regimenIds.push('5_q9'); },
    d=>{ d.local.drugs[0].renalId='missing'; },
    d=>{ d.renal.drugs[0].renalBasis='constructor'; },
    d=>{ d.renal.drugs[0].rule='missing'; }
  ]) {
    const d = structuredClone({model,local,renal,catalog});
    corrupt(d);
    assert.throws(()=>S.validateModels(d.model,d.local,d.renal,d.catalog),/Invalid model contract/);
  }
});

test('unknown, inherited or inapplicable selections cannot produce a schedule',()=>{
  const rec = E.getRecommendations(model,'SEP','I',{focus:'skin',anaerobic:true});
  assert.equal(S.createSelection(catalog,rec,'sep_i_focus','meropenem'),null);
  assert.equal(S.createSelection(catalog,rec,'sep_i_anaerobic','metronidazole'),null);
  assert.equal(S.createSelection(catalog,rec,'toString','cefazolin'),null);
  assert.equal(L.getDrug(local,'constructor'),null);
  const unknown = S.calculateAdjustments(catalog,local,renal,{regimenId:'__proto__'},{crcl:25});
  assert.equal(unknown.unknown.outcome.componentReasonCode,'unknown_regimen');
  const alternative = S.createSelection(catalog,rec,'sep_i_alternatives','levofloxacin');
  alternative.addOnsSelected.addon_0_0=true;
  alternative.regimens.levofloxacin='constructor';
  const inspected = S.inspectSelection(catalog,local,alternative);
  assert.equal(inspected.addOns[0].applicable,false);
  assert.deepEqual(inspected.active,[{key:'levofloxacin',drugId:'levofloxacin'}]);
  assert.equal(inspected.missing[0].code,'required_regimen');
  assert.equal(S.calculateAdjustments(catalog,local,renal,alternative,{crcl:25}).levofloxacin.code,'missing_regimen');
  const adverse = E.getRecommendations(model,'LRT','II',{pneumoniaSeverity:'nonsevere',shock:'no'});
  const selected = S.createSelection(catalog,adverse,'lrt_ii','cefotaxime_or_sulbactam');
  assert.equal(selected.choices.cefotaxime_or_sulbactam,'cefotaxime');
  selected.choices.cefotaxime_or_sulbactam='cefepime';
  assert.equal(S.inspectSelection(catalog,local,selected).missing[0].code,'required_choice');
  assert.deepEqual(S.calculateAdjustments(catalog,local,renal,selected,{crcl:25}),{});
  assert.throws(()=>S.validateModels(model,local,renal,{...catalog,regimens:null}),/Invalid model contract/);
});

test('renal ranges, ceilings, relative amounts, blocked and unresolved outcomes have distinct structures',()=>{
  const get = (id,k,o)=>R.calculateDose(renal,id,k,o);
  const cefazolin=get('cefazolin',10,{regimenConfirmed:true});
  assert.equal(cefazolin.kind,'conditional');
  assert.deepEqual(cefazolin.outcome.maintenance.interval,{min:18,max:24,unit:'hours'});
  assert.deepEqual(cefazolin.outcome.loading,{preserve:true});
  assert.deepEqual(get('daptomycin',30,{regimenConfirmed:true}).outcome.maintenance.amount,{min:4,max:6,unit:'mg_per_kg'});
  const cap=get('cefoperazone_sulbactam',15,{ratioConfirmed:true});
  assert.deepEqual(cap.outcome.limits,[{target:'sulbactam',dailyMg:2000,doseMg:1000,intervalHours:12},
    {target:'combination',dailyMg:4000,doseMg:2000,intervalHours:12}]);
  assert.equal(cap.outcome.maintenance,undefined);
  const reduced=get('aztreonam',9.999,{maintenanceDoseMg:2001.239,intervalHours:8});
  assert.equal(reduced.outcome.type,'relative_maintenance');
  assert.deepEqual(reduced.outcome.relative,{fraction:0.25,basis:'per_dose'});
  assert.equal(reduced.outcome.maintenance.amount.value,500.31);
  assert.equal(get('ceftazidime_avibactam',30,{regimenConfirmed:true}).outcome.maintenance.amount.value,940);
  assert.match(P.adjustmentView(get('ceftazidime_avibactam',30,{regimenConfirmed:true}),local,renal).lines[0],/^0,94 г q12 ч\.$/);
  for (const result of [get('cefazolin',10.5,{regimenConfirmed:true}),get('polymyxin_b',25),get('cefepime',60,{regimen:'constructor'})]) {
    assert.ok(['manual','blocked'].includes(result.outcome.type));
    for (const key of ['maintenance','loading','limits','amount']) assert.equal(result.outcome[key],undefined);
  }
});

test('exact calculated MDRD, direct eGFR and approximate metric warnings retain order and status',()=>{
  const results = E.getRecommendations(model,'SEP','I',{focus:'skin',anaerobic:true});
  const selection = S.createSelection(catalog,results,'sep_i_focus','cefazolin');
  selection.addOnsSelected.addon_0_0=true;
  const renalData = structuredClone(renal);
  const metronidazole = renalData.drugs.find(d=>d.id==='metronidazole');
  metronidazole.renalBasis='egfr_indexed_mdrd';
  const adjust = kidney => S.calculateAdjustments(catalog,local,renalData,selection,kidney).addon_0_0;
  const measured=adjust({crcl:42,egfrMdrd:{egfr:9.9999}});
  assert.equal(measured.kind,'automatic');
  assert.equal(measured.metric.sourceId,'mdrd_indexed');
  assert.deepEqual(measured.warnings.map(x=>x.code),['renal_source_note','metronidazole_low','exact_mdrd']);
  const view=P.adjustmentView(measured,local,renalData);
  assert.match(view.title,/СКФ MDRD/);
  const exact=adjust(R.acceptKnownRenalFunction({stable:true,metric:'egfr_indexed',value:9.9999}));
  assert.equal(exact.kind,'automatic');
  assert.deepEqual(exact.warnings.map(x=>x.code),['renal_source_note','metronidazole_low']);
  assert.match(P.adjustmentView(exact,local,renalData).title,/КК/);
  const fallback=adjust({crcl:9.9999});
  assert.equal(fallback.kind,'conditional');
  assert.deepEqual(fallback.warnings.map(x=>x.code),['renal_source_note','metronidazole_low','approximate_metric']);
});
