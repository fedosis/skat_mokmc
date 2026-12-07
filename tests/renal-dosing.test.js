const test = require('node:test');
const assert = require('node:assert/strict');
const data = require('../data/renal-dosing-v1.json');
const Renal = require('../renal-engine.js');

const P = require('../presentation.js');
const dose = (id, crcl, options={}) => P.adjustmentView(Renal.calculateDose(data,id,crcl,options),null,data);
const has = (result, text) => result.lines.some(x => x.includes(text));

test('renal source data contains exactly 36 drugs with agreed status counts',()=>{
  assert.equal(data.drugs.length,36);
  assert.deepEqual(data.statusCounts,{automatic:21,conditional:7,manual:7,blocked:1});
  assert.deepEqual(data.drugs.reduce((a,x)=>(a[x.status]++,a),{automatic:0,conditional:0,manual:0,blocked:0}),data.statusCounts);
});

test('Cockcroft-Gault calculates absolute CrCl and converts micromol/L',()=>{
  const male=Renal.calculateCockcroftGault({sex:'male',age:60,weightKg:70,creatinine:88.4,creatinineUnit:'umol',stable:true,dialysis:false});
  assert.equal(male.ok,true);
  assert.ok(Math.abs(male.crcl-77.7777778)<0.001);
  assert.equal(male.indexed,false);
  const female=Renal.calculateCockcroftGault({sex:'female',age:60,weightKg:70,creatinine:1,creatinineUnit:'mgdl',stable:true,dialysis:false});
  assert.ok(Math.abs(female.crcl-(77.7777778*0.85))<0.001);
});

test('Cockcroft-Gault refuses unstable creatinine and dialysis',()=>{
  assert.equal(Renal.calculateCockcroftGault({sex:'male',age:60,weightKg:70,creatinine:1,creatinineUnit:'mgdl',stable:false}).code,'unstable');
  assert.equal(Renal.calculateCockcroftGault({sex:'male',age:60,weightKg:70,creatinine:1,creatinineUnit:'mgdl',stable:true,dialysis:true}).code,'dialysis');
  assert.equal(Renal.calculateCockcroftGault({sex:'male',age:17,weightKg:70,creatinine:1,creatinineUnit:'mgdl',stable:true}).ok,false);
});

test('azithromycin, doxycycline, clindamycin, moxifloxacin and tigecycline do not require renal dose reduction',()=>{
  for(const id of ['azithromycin','doxycycline','clindamycin','moxifloxacin','tigecycline']){
    assert.equal(dose(id,5).kind,'automatic',id);
    assert.match(dose(id,5).lines.join(' '),/без изменения|не требуется|не менять/i,id);
  }
  assert.ok(dose('azithromycin',9).warnings.some(x=>x.includes('КК <10')));
});

test('aztreonam preserves initial dose and reduces maintenance dose at exact thresholds',()=>{
  assert.ok(has(dose('aztreonam',30,{maintenanceDoseMg:1000,intervalHours:8}),'500 мг q8'));
  assert.ok(has(dose('aztreonam',10,{maintenanceDoseMg:1000,intervalHours:8}),'500 мг q8'));
  assert.ok(has(dose('aztreonam',9.9,{maintenanceDoseMg:1000,intervalHours:8}),'250 мг q8'));
  assert.ok(has(dose('aztreonam',30.1,{maintenanceDoseMg:1000,intervalHours:8}),'1000 мг q8'));
  assert.equal(dose('aztreonam',20,{}).kind,'manual');
});

test('amoxicillin/clavulanate IV uses exact 1.2g loading and maintenance thresholds',()=>{
  assert.match(dose('amoxicillin_clavulanate_iv',30,{regimenConfirmed:true}).lines.join(' '),/600 мг q12/);
  assert.match(dose('amoxicillin_clavulanate_iv',10,{regimenConfirmed:true}).lines.join(' '),/600 мг q12/);
  assert.match(dose('amoxicillin_clavulanate_iv',9.9,{regimenConfirmed:true}).lines.join(' '),/600 мг q24/);
  assert.match(dose('amoxicillin_clavulanate_iv',30.1,{regimenConfirmed:true}).lines.join(' '),/Коррекция не требуется/);
});

test('daptomycin changes interval below 30 without reducing mg/kg dose',()=>{
  assert.match(dose('daptomycin',30,{regimenConfirmed:true}).lines.join(' '),/4–6 мг\/кг q24/);
  assert.match(dose('daptomycin',29.9,{regimenConfirmed:true}).lines.join(' '),/4–6 мг\/кг q48/);
});

test('clarithromycin halves 500mg q12 regimen below 30',()=>{
  assert.match(dose('clarithromycin',30,{regimenConfirmed:true}).lines.join(' '),/500 мг q12/);
  assert.match(dose('clarithromycin',29.9,{regimenConfirmed:true}).lines.join(' '),/250 мг q12/);
});

test('co-trimoxazole halves daily trimethoprim at 15–30 and blocks below 15',()=>{
  assert.match(dose('cotrimoxazole',30,{dailyTmpMg:320}).lines.join(' '),/160 мг/);
  assert.match(dose('cotrimoxazole',15,{dailyTmpMg:320}).lines.join(' '),/160 мг/);
  assert.match(dose('cotrimoxazole',30.1,{dailyTmpMg:320}).lines.join(' '),/320 мг/);
  assert.equal(dose('cotrimoxazole',14.9,{dailyTmpMg:320}).kind,'manual');
});

test('levofloxacin retains loading dose and applies two supported maintenance regimens',()=>{
  assert.match(dose('levofloxacin',50.1,{regimen:'500_q24'}).lines.join(' '),/500 мг q24/);
  assert.match(dose('levofloxacin',50,{regimen:'500_q24'}).lines.join(' '),/Первая доза: 500 мг.*250 мг q24/);
  assert.match(dose('levofloxacin',20,{regimen:'500_q12'}).lines.join(' '),/250 мг q12/);
  assert.match(dose('levofloxacin',19.9,{regimen:'500_q12'}).lines.join(' '),/125 мг q12/);
  assert.match(dose('levofloxacin',10,{regimen:'500_q12'}).lines.join(' '),/125 мг q12/);
  assert.match(dose('levofloxacin',9.9,{regimen:'500_q12'}).lines.join(' '),/125 мг q24/);
});

test('imipenem table follows selected base regimen and blocks unsupported ranges',()=>{
  assert.match(dose('imipenem_cilastatin',60,{regimen:'500_q6'}).lines.join(' '),/400 мг q6/);
  assert.match(dose('imipenem_cilastatin',59.9,{regimen:'1000_q8'}).lines.join(' '),/500 мг q8/);
  assert.match(dose('imipenem_cilastatin',30,{regimen:'1000_q6'}).lines.join(' '),/500 мг q6/);
  assert.match(dose('imipenem_cilastatin',15,{regimen:'1000_q8'}).lines.join(' '),/500 мг q12/);
  assert.equal(dose('imipenem_cilastatin',14.9,{regimen:'1000_q8'}).kind,'manual');
  assert.equal(dose('imipenem_cilastatin',90,{regimen:'1000_q8'}).kind,'manual');
});

test('meropenem supports 1g and 2g q8 base regimens with source caveat',()=>{
  assert.match(dose('meropenem',50,{regimen:'1000_q8'}).lines.join(' '),/1000 мг q12/);
  assert.match(dose('meropenem',25,{regimen:'1000_q8'}).lines.join(' '),/500 мг q12/);
  assert.match(dose('meropenem',9.9,{regimen:'1000_q8'}).lines.join(' '),/500 мг q24/);
  const high=dose('meropenem',25,{regimen:'2000_q8'});
  assert.match(high.lines.join(' '),/1000 мг q12/);
  assert.ok(high.warnings.some(x=>x.includes('ограниченность данных')));
  assert.equal(dose('meropenem',40,{}).kind,'manual');
});

test('sulbactam maximum daily dose boundaries are explicit',()=>{
  assert.match(dose('sulbactam',30).lines.join(' '),/4 г\/сут/);
  assert.match(dose('sulbactam',29.9).lines.join(' '),/2 г\/сут/);
  assert.match(dose('sulbactam',15).lines.join(' '),/2 г\/сут/);
  assert.match(dose('sulbactam',14.9).lines.join(' '),/1 г\/сут/);
});

test('cefazolin preserves loading dose and does not resolve the undefined 10–11 gap',()=>{
  assert.match(dose('cefazolin',55,{regimenConfirmed:true}).lines.join(' '),/Обычная поддерживающая/);
  assert.match(dose('cefazolin',54.9,{regimenConfirmed:true}).lines.join(' '),/1 г q8/);
  assert.match(dose('cefazolin',34.9,{regimenConfirmed:true}).lines.join(' '),/500 мг q12/);
  assert.match(dose('cefazolin',10,{regimenConfirmed:true}).lines.join(' '),/500 мг q18–24/);
  assert.equal(dose('cefazolin',10.5,{regimenConfirmed:true}).kind,'manual');
});

test('cefotaxime halves maintenance dose only below 10 after initial dose',()=>{
  assert.match(dose('cefotaxime',10,{regimenConfirmed:true}).lines.join(' '),/2 г q8/);
  assert.match(dose('cefotaxime',9.9,{regimenConfirmed:true}).lines.join(' '),/Начальная доза: 2 г; затем 1 г q8/);
});

test('ceftriaxone caps daily dose below 10 without inventing a replacement schedule',()=>{
  assert.match(dose('ceftriaxone',10,{regimenConfirmed:true}).lines.join(' '),/коррекция обычно не требуется/i);
  const low=dose('ceftriaxone',9.9,{regimenConfirmed:true});
  assert.match(low.lines.join(' '),/не более 2 г\/сут/);
  assert.ok(low.lines.some(x=>x.includes('4 г/сут')));
});

test('cefepime uses exact source base-regimen columns and thresholds',()=>{
  assert.match(dose('cefepime',60,{regimen:'2000_q8'}).lines.join(' '),/2 г q12/);
  assert.match(dose('cefepime',60.1,{regimen:'2000_q8'}).lines.join(' '),/2 г q8/);
  assert.match(dose('cefepime',30,{regimen:'1000_q12'}).lines.join(' '),/1 г q24/);
  assert.match(dose('cefepime',29.9,{regimen:'2000_q12'}).lines.join(' '),/1 г q24/);
  assert.match(dose('cefepime',11,{regimen:'500_q12'}).lines.join(' '),/500 мг q24/);
  assert.match(dose('cefepime',10.9,{regimen:'1000_q12'}).lines.join(' '),/250 мг q24/);
});

test('cefoperazone/sulbactam requires 1:1 confirmation and caps combination',()=>{
  assert.equal(dose('cefoperazone_sulbactam',20,{}).kind,'manual');
  assert.match(dose('cefoperazone_sulbactam',30,{ratioConfirmed:true}).lines.join(' '),/стандартная доза/);
  assert.match(dose('cefoperazone_sulbactam',29.9,{ratioConfirmed:true}).lines.join(' '),/4 г\/сут/);
  assert.match(dose('cefoperazone_sulbactam',15,{ratioConfirmed:true}).lines.join(' '),/4 г\/сут/);
  assert.match(dose('cefoperazone_sulbactam',14.9,{ratioConfirmed:true}).lines.join(' '),/2 г\/сут/);
});

test('ceftaroline standard q12 regimen follows all four renal bands',()=>{
  assert.match(dose('ceftaroline',50.1,{regimenConfirmed:true}).lines.join(' '),/600 мг q12/);
  assert.match(dose('ceftaroline',50,{regimenConfirmed:true}).lines.join(' '),/400 мг q12/);
  assert.match(dose('ceftaroline',30,{regimenConfirmed:true}).lines.join(' '),/300 мг q12/);
  assert.match(dose('ceftaroline',14.9,{regimenConfirmed:true}).lines.join(' '),/200 мг q12/);
});

test('ceftazidime high-dose table is only used for local 2g q8 and exact boundaries',()=>{
  assert.match(dose('ceftazidime',50.1,{regimenConfirmed:true}).lines.join(' '),/2 г q8/);
  assert.match(dose('ceftazidime',50,{regimenConfirmed:true}).lines.join(' '),/2 г q12/);
  assert.match(dose('ceftazidime',30,{regimenConfirmed:true}).lines.join(' '),/2 г q24/);
  assert.match(dose('ceftazidime',15,{regimenConfirmed:true}).lines.join(' '),/1 г q24/);
  assert.match(dose('ceftazidime',5.9,{regimenConfirmed:true}).lines.join(' '),/1 г q48/);
});

test('ceftazidime/avibactam follows standard 2.5g q8 renal table',()=>{
  assert.match(dose('ceftazidime_avibactam',50.1,{regimenConfirmed:true}).lines.join(' '),/2,5 г q8/);
  assert.match(dose('ceftazidime_avibactam',50,{regimenConfirmed:true}).lines.join(' '),/1,25 г q8/);
  assert.match(dose('ceftazidime_avibactam',30,{regimenConfirmed:true}).lines.join(' '),/0,94 г q12/);
  assert.match(dose('ceftazidime_avibactam',15,{regimenConfirmed:true}).lines.join(' '),/0,94 г q24/);
  assert.match(dose('ceftazidime_avibactam',5,{regimenConfirmed:true}).lines.join(' '),/0,94 г q48/);
});

test('ertapenem supports standard 1g q24 only',()=>{
  assert.match(dose('ertapenem',30.1,{regimen:'1000_q24'}).lines.join(' '),/1 г q24/);
  assert.match(dose('ertapenem',30,{regimen:'1000_q24'}).lines.join(' '),/500 мг q24/);
  assert.equal(dose('ertapenem',20,{regimen:'1000_q12'}).kind,'manual');
});

test('manual and blocked medicines never return a calculated dose',()=>{
  for(const id of ['ampicillin_sulbactam','amikacin','biapenem','vancomycin','gentamicin','colistimethate','cefotaxime_sulbactam','cefepime_sulbactam','ceftolozane_tazobactam','fosfomycin_iv']){
    assert.equal(dose(id,25).kind,'manual',id);
  }
  assert.equal(dose('polymyxin_b',25).kind,'blocked');
});


test('fixed-base-regimen drugs require explicit confirmation or selection',()=>{
  for(const id of ['amoxicillin_clavulanate_iv','daptomycin','clarithromycin','cefazolin','cefotaxime','ceftriaxone','ceftaroline','ceftazidime','ceftazidime_avibactam']){
    assert.equal(dose(id,25).kind,'manual',id);
  }
  for(const id of ['levofloxacin','imipenem_cilastatin','meropenem','cefepime','ertapenem']){
    assert.equal(dose(id,25).kind,'manual',id);
  }
  assert.equal(dose('aztreonam',25,{maintenanceDoseMg:1000}).kind,'manual');
  assert.equal(dose('aztreonam',25,{maintenanceDoseMg:1000,intervalHours:8}).kind,'automatic');
  assert.equal(dose('ertapenem',25).kind,'manual');
});


test('known kidney function accepts CrCl and either indexed or absolute eGFR without confirmation',()=>{
 const mod = require('../renal-engine.js');
 const f=mod.acceptKnownRenalFunction;
 const base={stable:true,dialysis:false,value:35};
 const abs=f({...base,metric:'egfr_absolute'});
 assert.equal(abs.ok,true);
 assert.equal(abs.crcl,35);
 assert.equal(abs.egfr,true);
 assert.equal(abs.sourceMetric,'egfr_absolute');
 const indexed=f({...base,metric:'egfr_indexed'});
 assert.equal(indexed.ok,true);
 assert.equal(indexed.crcl,35);
 assert.equal(P.kidneyFunctionView(indexed).unit,'мл/мин/1,73 м²');
 assert.equal(indexed.sourceMetric,'egfr_indexed');
 const crcl=f({...base,metric:'crcl'});
 assert.equal(crcl.ok,true);
 assert.equal(crcl.egfr,false);
 assert.equal(crcl.sourceMetric,'crcl');
 assert.equal(f({...base,metric:'egfr_absolute',stable:false}).ok,false);
 assert.equal(f({...base,metric:'crcl',dialysis:true}).ok,false);
 assert.equal(f({...base,metric:'crcl',value:''}).ok,false);
 assert.equal(f({...base,metric:'crcl',value:-1}).ok,false);
});


test('MDRD-4 IDMS is calculated independently alongside Cockcroft-Gault',()=>{
 const cg=Renal.calculateCockcroftGault({sex:'male',age:60,weightKg:70,creatinine:88.4,creatinineUnit:'umol',stable:true,dialysis:false});
 const egfr=Renal.calculateMDRD({sex:'male',age:60,creatinine:88.4,creatinineUnit:'umol',stable:true,dialysis:false});
 assert.equal(cg.ok,true);
 assert.equal(egfr.ok,true);
 assert.equal(P.kidneyFunctionView(cg.egfrMdrd).displayEGFR,P.kidneyFunctionView(egfr).displayEGFR);
 assert.equal(P.kidneyFunctionView(egfr).unit,'мл/мин/1,73 м²');
 assert.equal(P.kidneyFunctionView(egfr).formula,'MDRD-4 (IDMS, стандартная ветвь)');
 assert.ok(Math.abs(egfr.egfr-(175*Math.pow(1,-1.154)*Math.pow(60,-0.203)))<0.001);
 const female=Renal.calculateMDRD({sex:'female',age:60,creatinine:1,creatinineUnit:'mgdl',stable:true,dialysis:false});
 assert.ok(Math.abs(female.egfr-egfr.egfr*0.742)<0.001);
});

test('MDRD optionally reports absolute eGFR after BSA de-indexing',()=>{
 const x=Renal.calculateMDRD({sex:'male',age:60,creatinine:1,creatinineUnit:'mgdl',stable:true,dialysis:false,bsa:1.2});
 assert.ok(Math.abs(x.egfrAbsolute-x.egfr*1.2/1.73)<0.001);
 assert.equal(P.kidneyFunctionView(x).unit,'мл/мин/1,73 м²');
 assert.ok(P.kidneyFunctionView(x).displayEGFRAbsolute>0);
});

test('renal metric routing prefers the requested measure and falls back 1:1 when it is absent',()=>{
 const both={crcl:42,egfrMdrd:{egfr:35,egfrAbsolute:24}};
 const crcl=Renal.selectRenalMetric({renalBasis:'crcl_absolute'},both);
 const indexed=Renal.selectRenalMetric({renalBasis:'egfr_indexed_mdrd'},both);
 const absolute=Renal.selectRenalMetric({renalBasis:'egfr_absolute_mdrd'},both);
 assert.equal(crcl.value,42); assert.equal(crcl.approximate,false);
 assert.equal(indexed.value,35); assert.equal(indexed.approximate,false);
 assert.equal(absolute.value,24); assert.equal(absolute.approximate,false);

 const onlyCrcl={crcl:42};
 const crclToIndexed=Renal.selectRenalMetric({renalBasis:'egfr_indexed_mdrd'},onlyCrcl);
 const crclToAbsolute=Renal.selectRenalMetric({renalBasis:'egfr_absolute_mdrd'},onlyCrcl);
 assert.equal(crclToIndexed.value,42); assert.equal(crclToIndexed.approximate,true);
 assert.equal(crclToAbsolute.value,42); assert.equal(crclToAbsolute.approximate,true);

 const directIndexed=Renal.acceptKnownRenalFunction({stable:true,dialysis:false,metric:'egfr_indexed',value:35});
 const indexedToCrcl=Renal.selectRenalMetric({renalBasis:'crcl_absolute'},directIndexed);
 const directCrcl=Renal.acceptKnownRenalFunction({stable:true,dialysis:false,metric:'crcl',value:42});
 const crclToIndexedDirect=Renal.selectRenalMetric({renalBasis:'egfr_indexed_mdrd'},directCrcl);
 const directAbsolute=Renal.acceptKnownRenalFunction({stable:true,dialysis:false,metric:'egfr_absolute',value:30});
 const absoluteToIndexed=Renal.selectRenalMetric({renalBasis:'egfr_indexed_mdrd'},directAbsolute);
 assert.equal(indexedToCrcl.value,35); assert.equal(indexedToCrcl.approximate,true);
 assert.equal(crclToIndexedDirect.value,42); assert.equal(crclToIndexedDirect.approximate,true);
 assert.equal(absoluteToIndexed.value,30); assert.equal(absoluteToIndexed.approximate,true);

 assert.equal(Renal.selectRenalMetric({renalBasis:'unresolved_indexed_units'},both).ok,false);
 assert.equal(Renal.selectRenalMetric({renalBasis:'egfr_indexed_mdrd'},{egfrIndexed:{egfr:35}}).approximate,false);
});

test('MDRD is blocked for unstable creatinine and dialysis',()=>{
 const base={sex:'male',age:60,creatinine:1,creatinineUnit:'mgdl'};
 assert.equal(Renal.calculateMDRD({...base,stable:false,dialysis:false}).ok,false);
 assert.equal(Renal.calculateMDRD({...base,stable:true,dialysis:true}).ok,false);
});
