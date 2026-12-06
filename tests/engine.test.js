const test = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../engine.js');
const model = require('./fixture-model.js');
const items = result => result.cards.flatMap(card => card.items);
const card = (result,title) => result.cards.find(x => x.title === title);

test('community classification: I, II, pneumococcus risk, and unknown values', () => {
  assert.equal(Engine.classifyCommunity({risks:[],reviewed:true,localization:'UTI'}).group,'I');
  assert.equal(Engine.classifyCommunity({risks:['antibiotics'],reviewed:true,localization:'UTI'}).group,'II');
  assert.equal(Engine.classifyCommunity({risks:[],pneumococcusRisk:true,reviewed:true,localization:'LRT'}).group,'II');
  assert.equal(Engine.classifyCommunity({risks:[],pneumococcusRisk:true,reviewed:true,localization:'UTI'}).group,'I');
  assert.equal(Engine.classifyCommunity({risks:[],unknown:true,reviewed:true}).manual,true);
  assert.equal(Engine.classifyCommunity({risks:['antibiotics'],unknown:true,reviewed:false}).group,'II');
});

test('nosocomial classification: IIIa and each definite IIIb criterion', () => {
  const base={priorABT:'no',daysICU:0,daysWard:4,reviewed:true};
  assert.equal(Engine.classifyNosocomial(base).group,'IIIa');
  assert.equal(Engine.classifyNosocomial({...base,priorABT:'yes'}).group,'IIIb');
  assert.equal(Engine.classifyNosocomial({...base,carbR:['previous carbapenem']}).group,'IIIb');
  assert.equal(Engine.classifyNosocomial({...base,mrsa:['nasal carriage']}).group,'IIIb');
  assert.equal(Engine.classifyNosocomial({...base,pseudomonas:['ventilation']}).group,'IIIb');
  assert.equal(Engine.classifyNosocomial({...base,daysICU:6}).group,'IIIb');
  assert.equal(Engine.classifyNosocomial({...base,daysWard:11}).group,'IIIb');
});

test('nosocomial exact boundaries and unknown data require manual classification', () => {
  const base={priorABT:'no',daysICU:0,daysWard:4,reviewed:true};
  assert.equal(Engine.classifyNosocomial({...base,daysICU:5}).manual,true);
  assert.equal(Engine.classifyNosocomial({...base,daysWard:10}).manual,true);
  assert.equal(Engine.classifyNosocomial({...base,priorABT:'unknown'}).manual,true);
  assert.equal(Engine.classifyNosocomial({...base,unknown:true}).manual,true);
  assert.equal(Engine.classifyNosocomial({...base,daysICU:-1}).manual,true);
  assert.equal(Engine.classifyNosocomial({...base,daysICU:5,mrsa:['prior MRSA']}).group,'IIIb');
  assert.equal(Engine.classifyNosocomial({...base,priorABT:'no'}).group,'IIIa');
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
  let result=Engine.getRecommendations(model,'IAI','IIIb',{efaecium:'no'});
  assert.ok(!items(result).includes('Линезолид'));
  result=Engine.getRecommendations(model,'IAI','IIIb',{efaecium:'yes'});
  assert.ok(items(result).includes('Линезолид'));
  result=Engine.getRecommendations(model,'IAI','IIIb',{efaecium:'unknown'});
  assert.ok(!items(result).includes('Линезолид'));
  assert.ok(result.notes.some(x=>x.includes('не установлен')));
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
  assert.ok(card(result,'Дополнение при уросепсисе').items.includes('Фосфомицин'));
  assert.ok(items(result).includes('Имипенем'));
});

test('SSTI-I covers erysipelas, necrotizing infection, allergy, and unknown allergy', () => {
  assert.ok(items(Engine.getRecommendations(model,'SSTI','I',{sstiForm:'erysipelas',betaAllergy:'no'})).includes('Цефтриаксон'));
  assert.ok(items(Engine.getRecommendations(model,'SSTI','I',{sstiForm:'necrotizing',betaAllergy:'no'})).includes('Цефепим + клиндамицин'));
  assert.deepEqual(items(Engine.getRecommendations(model,'SSTI','I',{sstiForm:'general',betaAllergy:'yes'})),['Клиндамицин']);
  const unknown=Engine.getRecommendations(model,'SSTI','I',{sstiForm:'general',betaAllergy:'unknown'});
  assert.equal(unknown.cards.length,0);
  assert.ok(unknown.notes.some(x=>x.includes('не уточнён')));
});

test('SSTI-II necrotizing infection returns combinations, not a flat list', () => {
  const result=Engine.getRecommendations(model,'SSTI','II',{sstiForm:'necrotizing'});
  assert.ok(items(result).includes('Меропенем + клиндамицин'));
  assert.ok(!items(result).includes('Цефепим/сульбактам'));
});

test('SSTI-IIIa separates base drugs from all SKAT/local optional add-ons', () => {
  const result=Engine.getRecommendations(model,'SSTI','IIIa',{});
  assert.deepEqual(card(result,'Основные варианты').items,['Цефепим/сульбактам','Имипенем','Меропенем']);
  assert.deepEqual(card(result,'Дополнение ± к базовой схеме').items,['Линезолид','Ванкомицин','Тигециклин']);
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
  let result=Engine.getRecommendations(model,'LRT','IIIb',{mrsa:'no'});
  assert.ok(!items(result).includes('Линезолид'));
  result=Engine.getRecommendations(model,'LRT','IIIb',{mrsa:'yes'});
  assert.ok(items(result).includes('Линезолид'));
  result=Engine.getRecommendations(model,'LRT','IIIb',{mrsa:'unknown'});
  assert.ok(!items(result).includes('Линезолид'));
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
  const defaults={focus:'unknown',utiForm:'other',sstiForm:'general',betaAllergy:'no',pneumoniaSeverity:'nonsevere',urosepsis:'no',shock:'no',mrsa:'no',efaecium:'no',candidaConfirm:'no'};
  for(const loc of ['SEP','IAI','UTI','SSTI','LRT']) for(const group of ['I','II','IIIa','IIIb']) {
    assert.doesNotThrow(()=>Engine.getRecommendations(model,loc,group,defaults),loc+'.'+group);
  }
});
