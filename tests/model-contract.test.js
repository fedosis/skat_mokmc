const test=require('node:test');
const assert=require('node:assert/strict');
const model=require('../data/decision-tree-v1.json');
const Engine=require('../engine.js');
const renalData=require('../data/renal-dosing-v1.json');
const Renal=require('../renal-engine.js');
const localDoseData=require('../data/local-standard-doses-v1.json');
const LocalDose=require('../local-dose-engine.js');
const P=require('../presentation.js');
const catalog=require('./fixture-model.js').catalog;
const labels=ids=>ids.map(id=>P.regimenLabel(catalog,id));
const fs=require('node:fs');
const path=require('node:path');
const locations=['SEP','IAI','UTI','SSTI','LRT'];
const groups=['I','II','IIIa','IIIb'];

test('model contains all five localizations and four patient types',()=>{
 assert.deepEqual(Object.keys(model.routes),locations);
 for(const loc of locations) for(const group of groups) assert.ok(model.routes[loc][group],loc+'.'+group);
});

test('SKAT is route authority; MOKMC order is only the drug filter',()=>{
 assert.match(model.source.routeAuthority,/СКАТ/);
 assert.match(model.source.filterAuthority,/МОКМЦ/);
 assert.equal(model.filterPolicy.operation,'intersection_by_drug_component');
 assert.equal(model.filterPolicy.preserveSkatRoutesAndCriteria,true);
 assert.equal(model.filterPolicy.preserveSkatCombinationOperators,true);
 assert.equal(model.doseDataStatus.readyToPrescribe,false);
});

test('SEP-IIIa retains cefoperazone/sulbactam from the source intersection',()=>{
 assert.ok(labels(model.routes.SEP.IIIa.base).includes('Цефоперазон/сульбактам'));
 assert.ok(!model.routes.SEP.IIIa.localOnlyExcluded.includes('Цефоперазон/сульбактам'));
});

test('LRT-IIIa excludes cefotaxime/sulbactam because it is absent from local category IIIa',()=>{
 assert.deepEqual(labels(model.routes.LRT.IIIa.firstLine),['Цефепим/сульбактам','Эртапенем']);
 assert.ok(model.routes.LRT.IIIa.excluded.includes('Цефотаксим/сульбактам'));
});

test('SSTI-IIIa retains vancomycin, linezolid and tigecycline as ± add-ons',()=>{
 assert.deepEqual(labels(model.routes.SSTI.IIIa.baseOptions),['Цефепим/сульбактам','Имипенем','Меропенем']);
 assert.equal(model.routes.SSTI.IIIa.operator,'±');
 assert.deepEqual(labels(model.routes.SSTI.IIIa.optionalAddOns),['Линезолид','Ванкомицин','Тигециклин']);
 assert.ok(!model.routes.SSTI.IIIa.localOnlyExcluded.includes('Ванкомицин'));
});

test('SEP-I anaerobic coverage is an actual conditional component',()=>{
 assert.ok(model.routes.SEP.I.conditionalComponents.some(x=>x.component==='Метронидазол'&&x.operator==='±'));
 const result=Engine.getRecommendations(model,'SEP','I',{focus:'skin',anaerobic:true});
 assert.ok(result.cards.some(x=>labels(x.regimenIds).includes('Метронидазол')));
});

test('LRT-II preserves SKAT operator for high-dose ceftriaxone',()=>{
 assert.ok(labels(model.routes.LRT.II.nonsevere).includes('Цефтриаксон 4 г/сут'));
 assert.ok(!labels(model.routes.LRT.II.nonsevere).some(x=>x.startsWith('Цефтриаксон')&&x.includes('±')));
});
test('community thresholds and nosocomial risk domains are explicit',()=>{
 assert.match(model.stratification.community.factors[0].label,/более 1 суток/);
 assert.match(model.stratification.community.factors[1].label,/более 2 дней/);
 const policy=model.stratification.nosocomial.classificationPolicy;
 assert.ok(policy.definiteIIIbCriteria.some(x=>/MRSA/.test(x)));
 assert.ok(policy.definiteIIIbCriteria.some(x=>/Pseudomonas/.test(x)));
 const hospital=model.stratification.nosocomial;
 assert.equal(hospital.ui,'yes_no_and_checkboxes');
 assert.deepEqual(hospital.durationCriterion,{
   icuDaysAtLeast:5,hospitalDaysAtLeast:10,hospitalIncludesICU:true,
   operator:'or',authority:'user_approved_local_convention'
 });
 assert.match(policy.priorABTThreshold,/Ровно 24 часа.*не более 24 часов/);
 assert.match(policy.source,/Критерий длительности: локальное правило/);
 for (const key of ['unresolvedBoundaries','unknownHandling','boundaryHandling']) {
   assert.equal(Object.hasOwn(hospital,key) || Object.hasOwn(policy,key),false);
 }
});

test('confirmed MRSA and Pseudomonas risk each classify as IIIb',()=>{
 const base={priorABT:'no',prolongedStay:false,carbR:[],mrsa:[],pseudomonas:[]};
 assert.equal(Engine.classifyNosocomial({...base,mrsa:['MRSA carriage']}).group,'IIIb');
 assert.equal(Engine.classifyNosocomial({...base,pseudomonas:['ventilation']}).group,'IIIb');
});

test('local-only and SKAT-only exclusions stay excluded',()=>{
 assert.ok(model.routes.SEP.II.localOnlyExcluded.includes('Цефтриаксон/сульбактам'));
 assert.ok(!labels(model.routes.SEP.II.firstLine).includes('Цефтриаксон/сульбактам'));
 assert.ok(model.routes.IAI.II.excluded.includes('Пиперациллин/тазобактам'));
 assert.ok(model.routes.LRT.IIIb.localOnlyExcluded.includes('Ванкомицин'));
 assert.deepEqual(labels(model.routes.LRT.IIIb.MRSAAddOn),['Линезолид']);
 assert.ok(!labels(model.routes.LRT.IIIb.regimens).some(x=>/Метронидазол/.test(x)));
 assert.ok(model.routes.SSTI.I.localOnlyExcluded.some(x=>/Ванкомицин/.test(x)));
});

test('Candida type IV retains only locally allowed agents',()=>{
 assert.deepEqual(labels(Object.values(model.commonPostRoute.invasiveCandida.regimenByState)),['Флуконазол','Микафунгин']);
});

test('app JavaScript parses and HTML loads the engine before the UI',()=>{
 const appSource=fs.readFileSync(path.join(__dirname,'..','app.js'),'utf8');
 assert.doesNotThrow(()=>new Function(appSource));
 const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
 assert.ok(html.indexOf('engine.js') < html.indexOf('renal-engine.js'));
 assert.ok(html.indexOf('renal-engine.js') < html.indexOf('local-dose-engine.js'));
 assert.ok(html.indexOf('local-dose-engine.js') < html.indexOf('app.js'));
 assert.match(appSource,/ABXEngine\.getRecommendations/);
 assert.match(appSource,/RenalDoseEngine\.calculateCockcroftGault/);
 assert.match(appSource,/"local-standard-doses","regimens"/);
 assert.doesNotThrow(()=>new Function(fs.readFileSync(path.join(__dirname,'..','local-dose-engine.js'),'utf8')));
 assert.doesNotThrow(()=>new Function(fs.readFileSync(path.join(__dirname,'..','renal-engine.js'),'utf8')));
});


test('mobile radio and checkbox controls are excluded from full-width text-field sizing',()=>{
 const css=fs.readFileSync(path.join(__dirname,'..','style.css'),'utf8');
 assert.match(css,/\.field input:not\(\[type="radio"\]\):not\(\[type="checkbox"\]\),\.field select\{font:inherit/);
 assert.match(css,/\.field input:not\(\[type="radio"\]\):not\(\[type="checkbox"\]\),\.field select\{max-width:100%;width:100%;min-height:48px\}/);
 assert.match(css,/\.choice input\{[^}]*width:18px;min-width:18px;max-width:18px/);
 const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
 assert.match(html,/style\.css\?v=20261207-8/);
 assert.match(html,/renal-engine\.js\?v=20261207-13/);
 assert.match(html,/app\.js\?v=20261207-13/);
});

test('renal dose model covers 36 drugs and preserves agreed automation classes',()=>{
 assert.equal(renalData.drugs.length,36);
 assert.deepEqual(renalData.statusCounts,{automatic:21,conditional:7,manual:7,blocked:1});
 assert.equal(renalData.source.calculation,'Cockcroft–Gault');
 assert.equal(renalData.source.outputUnit,'мл/мин, абсолютный КК');
 assert.equal(typeof Renal.calculateCockcroftGault,'function');
 assert.equal(typeof Renal.calculateDose,'function');
 assert.ok(renalData.globalRules.some(x=>x.includes('нестабильный креатинин')));
 assert.ok(renalData.globalRules.some(x=>x.includes('заместительная почечная терапия')));
});

test('local standard dose database reproduces all 36 rows from appendix 4 of order 575',()=>{
 assert.equal(localDoseData.drugs.length,36);
 assert.deepEqual(localDoseData.source.pages,[20,21]);
 assert.match(localDoseData.source.title,/сохранной функции почек/);
 const cefepime=localDoseData.drugs.find(x=>x.id==='cefepime');
 assert.equal(cefepime.sourceDoseQuote,'2 г 2–3 раза в сутки с интервалом 6–8 часов');
 const colistin=localDoseData.drugs.find(x=>x.id==='colistimethate');
 assert.match(colistin.sourceDoseQuote,/9 млн МЕ в\/в/);
 const polymyxin=localDoseData.drugs.find(x=>x.id==='polymyxin_b');
 assert.match(polymyxin.sourceDoseQuote,/2,5 мг\/кг 2 раза в сутки/);
});

test('regimen dose resolver keeps fixed combinations intact and exposes generic choices',()=>{
 const fixed=LocalDose.resolveScheme(catalog,'cefepime_sulbactam');
 assert.equal(fixed.components.length,1);
 assert.equal(fixed.components[0].id,'cefepime_sulbactam');
 const macrolide=LocalDose.resolveScheme(catalog,'ceftaroline_macrolide');
 assert.deepEqual(macrolide.components.map(x=>x.type),['drug','choice']);
 assert.deepEqual(macrolide.components[1].options,['azithromycin','clarithromycin']);
 const carbapenem=LocalDose.resolveScheme(catalog,'carbapenem_colistimethate_optional_tigecycline');
 assert.equal(carbapenem.components.length,3);
 assert.equal(carbapenem.components[0].type,'choice');
 assert.equal(carbapenem.components[2].optional,true);
});

test('agents absent from appendix 4 are never assigned an invented standard dose',()=>{
 const cefuroxime=LocalDose.resolveScheme(catalog,'cefuroxime');
 assert.equal(cefuroxime.components[0].type,'unresolved');
 assert.ok(localDoseData.notListed.cefuroxime);
 const nitrofuran=LocalDose.resolveScheme(catalog,'nitrofuran');
 assert.equal(nitrofuran.components[0].type,'unresolved');
 const amikacin=LocalDose.resolveScheme(catalog,'amikacin');
 assert.equal(amikacin.components[0].id,'amikacin');
});


test('sulbactam and clavulanate combinations are resolved as one drug',()=>{
 const cases=[
  ['Ампициллин/сульбактам','ampicillin_sulbactam'],
  ['Амоксициллин/клавуланат','amoxicillin_clavulanate'],
  ['Цефотаксим/сульбактам','cefotaxime_sulbactam'],
  ['Цефепим/сульбактам','cefepime_sulbactam'],
  ['Цефоперазон/сульбактам','cefoperazone_sulbactam'],
  ['Цефотаксим + сульбактам','cefotaxime_sulbactam'],
  ['Цефепим + сульбактам','cefepime_sulbactam'],
  ['Ампициллин + сульбактам','ampicillin_sulbactam'],
  ['Амоксициллин + клавулановая кислота','amoxicillin_clavulanate'],
  ['Амоксициллин + клавулоновой кислотой','amoxicillin_clavulanate']
 ];
 for(const [text,id] of cases){
  const result=LocalDose.resolveScheme(catalog,id);
  assert.equal(result.components.length,1,text);
  assert.equal(result.components[0].type,'drug',text);
  assert.equal(result.components[0].id,id,text);
 }
 const combo=LocalDose.resolveScheme(catalog,'ampicillin_sulbactam_clindamycin');
 assert.deepEqual(combo.components.map(x=>x.id),['ampicillin_sulbactam','clindamycin']);
});

test('SKAT ± sulbactam means one selectable base or fixed-combination product',()=>{
 const cefotaxime=LocalDose.resolveScheme(catalog,'cefotaxime_or_sulbactam');
 assert.equal(cefotaxime.components.length,1);
 assert.equal(cefotaxime.components[0].type,'choice');
 assert.deepEqual(cefotaxime.components[0].options,['cefotaxime','cefotaxime_sulbactam']);
 assert.equal(cefotaxime.components[0].defaultValue,'cefotaxime');
 const cefepime=LocalDose.resolveScheme(catalog,'cefepime_or_sulbactam');
 assert.equal(cefepime.components.length,1);
 assert.deepEqual(cefepime.components[0].options,['cefepime','cefepime_sulbactam']);
 assert.equal(cefepime.components[0].defaultValue,'cefepime');
});

test('non-fixed ceftriaxone plus sulbactam remains one combined regimen with component doses',()=>{
 const result=LocalDose.resolveScheme(catalog,'linked_ceftriaxone_sulbactam');
 assert.equal(result.components.length,1);
 assert.equal(result.components[0].type,'combination');
 assert.deepEqual(result.components[0].parts,['ceftriaxone','sulbactam']);
 const standalone=LocalDose.resolveScheme(catalog,'standalone_sulbactam');
 assert.equal(standalone.components[0].type,'unresolved');
 const clavulanate=LocalDose.resolveScheme(catalog,'standalone_clavulanate_variant');
 assert.equal(clavulanate.components[0].type,'unresolved');
 assert.equal(clavulanate.components[0].copyId,undefined);
 assert.equal(LocalDose.resolveScheme(catalog,'standalone_clavulanate').components[0].copyId,'clavulanic_acid');
 assert.match(localDoseData.notListed.sulbactam,/1–4 г\/сутки/);
});

test('fixture-only colistimethate wording retains distinct composition from both production regimens',()=>{
 const fixture=LocalDose.resolveScheme(catalog,'fixture_colistimethate_carbapenem_tigecycline');
 assert.deepEqual(fixture.components.map(c=>[c.key,c.type,!!c.optional]),
   [['colistimethate','drug',false],['component_2','choice',false]]);
 assert.deepEqual(fixture.components[1].options,['imipenem','meropenem','biapenem']);
 const production=require('../data/regimens-v1.json');
 const lrt=LocalDose.resolveScheme(production,'colistimethate_optional_carbapenem_optional_tigecycline');
 assert.deepEqual(lrt.components.map(c=>[c.key,c.type,!!c.optional]),
   [['colistimethate','drug',false],['carbapenem','choice',true],['tigecycline','drug',true]]);
 const sep=LocalDose.resolveScheme(production,'carbapenem_colistimethate_optional_tigecycline');
 assert.deepEqual(sep.components.map(c=>[c.key,c.type,!!c.optional]),
   [['component_1','choice',false],['colistimethate','drug',false],['tigecycline','drug',true]]);
 assert.equal(LocalDose.resolveScheme(production,fixture.id).components[0].reasonCode,'unknown_regimen');
});

test('local dose wording uses explicit grams and canonical polymyxin B identity',()=>{
 for (const id of ['biapenem','ceftaroline']) {
   const row=localDoseData.drugs.find(x=>x.id===id);
   assert.match(row.sourceDoseQuote,/^0,6 г/);
   assert.equal(Object.hasOwn(row,'note'),false);
   assert.equal(Object.hasOwn(row,'unitAssumption'),false);
   assert.equal(Object.hasOwn(row,'renalId'),false);
 }
 assert.match(localDoseData.source.rule,/Дозы биапенема и цефтаролина указаны в граммах/);
 const polymyxin=localDoseData.drugs.find(x=>x.id==='polymyxin_b');
 assert.equal(polymyxin.name,'Полимиксин B');
 assert.equal(Object.hasOwn(polymyxin,'note'),false);
 const renal=renalData.drugs.find(x=>x.id===polymyxin.renalId);
 assert.equal(renal.rule,'blocked_conflict');
 assert.equal(renal.status,'blocked');
 assert.match(renal.note,/Заблокирован: противоречие/);
});
