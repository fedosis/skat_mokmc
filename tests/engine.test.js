const test = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../engine.js');
const model = require('./fixture-model.js');
const P = require('../presentation.js');
const labels = card => card.regimenIds.map(id=>P.regimenLabel(model.catalog,id));
const items = result => result.cards.flatMap(labels);
const card = (result,title) => result.cards.find(x => P.cardTitle(x.titleCode) === title);

test('community classification uses each selected risk and the LRT pneumococcus rule', () => {
  const production = require('../data/decision-tree-v1.json');
  assert.deepEqual(Engine.classifyCommunity({risks:[],localization:'UTI'}),
    {group:'I',manual:false,reasonCode:'community_negative'});
  for (const {value} of production.stratification.community.factors) {
    assert.deepEqual(Engine.classifyCommunity({risks:[value],localization:'UTI'}),
      {group:'II',manual:false,reasonCode:'community_positive'});
  }
  assert.equal(Engine.classifyCommunity({risks:[],pneumococcusRisk:true,localization:'LRT'}).group,'II');
  assert.equal(Engine.classifyCommunity({risks:[],pneumococcusRisk:true,localization:'UTI'}).group,'I');
});

const noHospitalRisks = {priorABT:'no',prolongedStay:false,carbR:[],mrsa:[],pseudomonas:[]};

test('nosocomial classification: IIIa and each definite IIIb criterion', () => {
  assert.deepEqual(Engine.classifyNosocomial(noHospitalRisks),
    {group:'IIIa',manual:false,reasonCode:'hospital_iiia'});
  for (const risk of [{priorABT:'yes'},{prolongedStay:true},{carbR:[0]},{mrsa:[0]},{pseudomonas:[0]}]) {
    assert.deepEqual(Engine.classifyNosocomial({...noHospitalRisks,...risk}),
      {group:'IIIb',manual:false,reasonCode:'hospital_positive'});
  }
});

test('nosocomial invalid required answers fail closed even with a positive risk', () => {
  assert.deepEqual(Engine.classifyNosocomial(null),{group:null,errorCode:'invalid_prior_abt'});
  for (const priorABT of [undefined,'unknown','',false]) {
    assert.deepEqual(Engine.classifyNosocomial({...noHospitalRisks,priorABT,mrsa:[0]}),
      {group:null,errorCode:'invalid_prior_abt'});
  }
  for (const prolongedStay of [undefined,'true',1,null]) {
    assert.deepEqual(Engine.classifyNosocomial({...noHospitalRisks,priorABT:'yes',prolongedStay}),
      {group:null,errorCode:'invalid_prolonged_stay'});
  }
});

test('SEP-I displays focus-dependent options and the selected anaerobic add-on', () => {
  let result=Engine.getRecommendations(model,'SEP','I',{focus:'skin',anaerobic:false});
  assert.ok(items(result).includes('Цефазолин'));
  assert.ok(!items(result).includes('Метронидазол'));
  result=Engine.getRecommendations(model,'SEP','I',{focus:'resp_uro_abd',anaerobic:true});
  assert.ok(items(result).includes('Цефотаксим'));
  assert.ok(items(result).includes('Метронидазол'));
  assert.ok(card(result,'Метронидазол ± к цефалоспориновым вариантам'));
});

test('SEP-II conditional fosfomycin and septic-shock second line are independent', () => {
  let result=Engine.getRecommendations(model,'SEP','II',{urosepsis:'no',shock:'no'});
  assert.ok(!items(result).includes('Фосфомицин'));
  assert.ok(!items(result).includes('Имипенем'));
  result=Engine.getRecommendations(model,'SEP','II',{urosepsis:'yes',shock:'yes'});
  assert.ok(items(result).includes('Фосфомицин'));
  assert.ok(items(result).includes('Меропенем'));
});

test('SEP-IIIa conditional components appear only for selected localizations', () => {
  let result=Engine.getRecommendations(model,'SEP','IIIa',{sepUti:false,sepTige:false});
  assert.ok(!items(result).includes('Фосфомицин'));
  assert.ok(!items(result).includes('Тигециклин'));
  result=Engine.getRecommendations(model,'SEP','IIIa',{sepUti:true,sepTige:true});
  assert.ok(items(result).includes('Цефоперазон/сульбактам'));
  assert.ok(items(result).includes('Фосфомицин'));
  assert.ok(items(result).includes('Тигециклин'));
});

test('IAI-IIIb adds linezolid only when E. faecium risk is confirmed', () => {
  let result=Engine.getRecommendations(model,'IAI','IIIb',{efaecium:'no',candidaConfirm:'no'});
  assert.ok(!items(result).includes('Линезолид'));
  result=Engine.getRecommendations(model,'IAI','IIIb',{efaecium:'yes',candidaConfirm:'no'});
  assert.ok(items(result).includes('Линезолид'));
});

test('UTI I and IIIa distinguish cystitis/urethritis from other infections', () => {
  let result=Engine.getRecommendations(model,'UTI','I',{utiForm:'cystitis'});
  assert.deepEqual(items(result),['Нитрофуран']);
  result=Engine.getRecommendations(model,'UTI','I',{utiForm:'other'});
  assert.ok(items(result).includes('Цефотаксим'));
  assert.ok(!items(result).includes('Нитрофуран'));
  result=Engine.getRecommendations(model,'UTI','IIIa',{utiForm:'cystitis'});
  assert.deepEqual(items(result),['Нитрофуран + амикацин']);
});

test('UTI-II conditional fosfomycin and carbapenems require their respective indications', () => {
  let result=Engine.getRecommendations(model,'UTI','II',{urosepsis:'no',shock:'no'});
  assert.ok(!items(result).includes('Фосфомицин'));
  assert.ok(!items(result).includes('Имипенем'));
  result=Engine.getRecommendations(model,'UTI','II',{urosepsis:'yes',shock:'yes'});
  assert.ok(labels(card(result,'Дополнение при уросепсисе')).includes('Фосфомицин'));
  assert.ok(items(result).includes('Имипенем'));
});

test('SSTI-I covers erysipelas, necrotizing infection, and allergy', () => {
  assert.ok(items(Engine.getRecommendations(model,'SSTI','I',{sstiForm:'erysipelas',betaAllergy:'no'})).includes('Цефтриаксон'));
  assert.ok(items(Engine.getRecommendations(model,'SSTI','I',{sstiForm:'necrotizing',betaAllergy:'no'})).includes('Цефепим + клиндамицин'));
  assert.deepEqual(items(Engine.getRecommendations(model,'SSTI','I',{sstiForm:'general',betaAllergy:'yes'})),['Клиндамицин']);
  const necrotizingAllergy=Engine.getRecommendations(model,'SSTI','I',{sstiForm:'necrotizing',betaAllergy:'yes'});
  assert.deepEqual(necrotizingAllergy,{cards:[],notes:[{code:'ssti_necrotizing_allergy'}]});
});

test('SSTI-II necrotizing infection returns combinations, not a flat list', () => {
  const result=Engine.getRecommendations(model,'SSTI','II',{sstiForm:'necrotizing'});
  assert.ok(items(result).includes('Меропенем + клиндамицин'));
  assert.ok(!items(result).includes('Цефепим/сульбактам'));
});

test('SSTI-IIIa separates base drugs from all SKAT/local optional add-ons', () => {
  const result=Engine.getRecommendations(model,'SSTI','IIIa',{});
  assert.deepEqual(labels(card(result,'Основные варианты')),['Цефепим/сульбактам','Имипенем','Меропенем']);
  assert.deepEqual(labels(card(result,'Дополнение ± к базовой схеме')),['Линезолид','Ванкомицин','Тигециклин']);
});

test('LRT-I and II select severity branches; septic shock is conditional', () => {
  assert.ok(items(Engine.getRecommendations(model,'LRT','I',{pneumoniaSeverity:'nonsevere'})).includes('Цефтриаксон'));
  assert.ok(items(Engine.getRecommendations(model,'LRT','I',{pneumoniaSeverity:'severe'})).includes('Цефтриаксон + макролид'));
  const nonsevereII=Engine.getRecommendations(model,'LRT','II',{pneumoniaSeverity:'nonsevere',shock:'no'});
  assert.ok(items(nonsevereII).includes('Цефтриаксон 4 г/сут'));
  assert.ok(!items(nonsevereII).some(x=>x.startsWith('Цефтриаксон')&&x.includes('±')));
  let result=Engine.getRecommendations(model,'LRT','II',{pneumoniaSeverity:'severe',shock:'no'});
  assert.ok(items(result).includes('Цефтаролин + макролид'));
  assert.ok(!items(result).includes('Карбапенемы 2-й группы'));
  result=Engine.getRecommendations(model,'LRT','II',{pneumoniaSeverity:'severe',shock:'yes'});
  assert.ok(items(result).includes('Карбапенемы 2-й группы'));
});

test('LRT-IIIa includes the filtered first-line pair and second-line carbapenems', () => {
  const result=Engine.getRecommendations(model,'LRT','IIIa',{});
  assert.ok(items(result).includes('Цефепим/сульбактам'));
  assert.ok(items(result).includes('Эртапенем'));
  assert.ok(items(result).includes('Меропенем'));
  assert.ok(!items(result).includes('Цефотаксим/сульбактам'));
});

test('LRT-IIIb adds linezolid only when MRSA risk is confirmed', () => {
  let result=Engine.getRecommendations(model,'LRT','IIIb',{mrsa:'no',candidaConfirm:'no'});
  assert.ok(!items(result).includes('Линезолид'));
  result=Engine.getRecommendations(model,'LRT','IIIb',{mrsa:'yes',candidaConfirm:'no'});
  assert.ok(items(result).includes('Линезолид'));
});

test('Candida type IV is a separate clinically confirmed post-route branch', () => {
  let result=Engine.getRecommendations(model,'SEP','IIIb',{candidaConfirm:'no'});
  assert.ok(!items(result).includes('Флуконазол'));
  result=Engine.getRecommendations(model,'SEP','IIIb',{candidaConfirm:'yes',candidaState:'stable'});
  assert.ok(items(result).includes('Флуконазол'));
  result=Engine.getRecommendations(model,'SEP','IIIb',{candidaConfirm:'yes',candidaState:'severe'});
  assert.ok(items(result).includes('Микафунгин'));
});

test('all twenty localization/type combinations are callable without runtime errors', () => {
  const defaults={focus:'undetermined',utiForm:'other',sstiForm:'general',betaAllergy:'no',pneumoniaSeverity:'nonsevere',urosepsis:'no',shock:'no',mrsa:'no',efaecium:'no',candidaConfirm:'no'};
  for(const loc of ['SEP','IAI','UTI','SSTI','LRT']) for(const group of ['I','II','IIIa','IIIb']) {
    assert.doesNotThrow(()=>Engine.getRecommendations(model,loc,group,defaults),loc+'.'+group);
  }
});

test('the production SEP-II urosepsis metadata emits no add-on even when shock is selected', () => {
  const production = require('../data/decision-tree-v1.json');
  for (const shock of ['yes','no']) {
    const result = Engine.getRecommendations(production,'SEP','II',{urosepsis:'yes',shock});
    assert.equal(result.cards.some(card=>card.kind==='conditional'),false);
    assert.equal(result.cards.some(card=>card.id==='sep_ii_shock'),shock==='yes');
  }
});

test('SEP-I combines options only with explicitly undetermined focus', () => {
  const result = Engine.getRecommendations(model,'SEP','I',{focus:'undetermined'});
  assert.ok(items(result).includes('Цефазолин'));
  assert.ok(items(result).includes('Цефотаксим'));
  assert.deepEqual(result.notes,[{code:'sep_undetermined_focus'}]);
});

test('missing and removed required enums yield no recommendations', () => {
  const cases = [
    ['SEP','I','focus',{},'unknown'],
    ['SEP','II','urosepsis',{shock:'yes'},'unknown'],
    ['SEP','II','shock',{urosepsis:'yes'},'unknown'],
    ['UTI','II','urosepsis',{shock:'yes'},'unknown'],
    ['UTI','II','shock',{urosepsis:'yes'},'unknown'],
    ['SSTI','I','betaAllergy',{sstiForm:'general'},'unknown'],
    ['LRT','II','shock',{pneumoniaSeverity:'severe'},'unknown'],
    ['LRT','IIIb','mrsa',{candidaConfirm:'no'},'unknown'],
    ['IAI','IIIb','efaecium',{candidaConfirm:'no'},'unknown'],
    ['SEP','IIIb','candidaConfirm',{},'uncertain'],
    ['SEP','IIIb','candidaState',{candidaConfirm:'yes'},'unknown']
  ];
  for (const [loc,group,key,answers,removed] of cases) {
    for (const value of [undefined,removed,'invalid']) {
      assert.deepEqual(Engine.getRecommendations(model,loc,group,{...answers,[key]:value}),
        {cards:[],notes:[{code:'invalid_answers'}]},loc + '.' + group + '.' + key);
    }
  }
});
