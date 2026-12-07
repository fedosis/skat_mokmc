const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const Engine = require('../engine.js');
const model = require('../data/decision-tree-v1.json');
const renalData = require('../data/renal-dosing-v1.json');
const localDoseData = require('../data/local-standard-doses-v1.json');
const RenalDoseEngine = require('../renal-engine.js');
const LocalDoseEngine = require('../local-dose-engine.js');
const SchemeEngine = require('../scheme-engine.js');
const Presentation = require('../presentation.js');
const regimenData = require('../data/regimens-v1.json');
const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

async function createApp(models = {model,renalData,localDoseData,regimenData}, presentation = Presentation) {
  const inputs = new Map();
  const radios = new Map();
  const alerts = [];
  const handlers = {};
  const app = {
    innerHTML: '',
    addEventListener(name, fn) { handlers['app:' + name] = fn; },
    querySelector(selector) {
      const match = selector.match(/input\[name="([^"]+)"\]:checked/);
      return match ? (radios.get(match[1]) || null) : null;
    }
  };
  const homeBtn = { addEventListener(name, fn) { handlers['home:' + name] = fn; } };
  const document = {
    getElementById(id) {
      if (id === 'app') return app;
      if (id === 'homeBtn') return homeBtn;
      if (!inputs.has(id)) inputs.set(id, { checked: false, value: '' });
      return inputs.get(id);
    }
  };
  const context = {
    document,
    window: { ABXEngine: Engine, RenalDoseEngine, LocalDoseEngine, SchemeEngine, Presentation:presentation },
    fetch: async url => ({
      ok: true,
      json: async () => String(url).includes('local-standard-doses') ? models.localDoseData :
        String(url).includes('renal-dosing') ? models.renalData :
        String(url).includes('regimens') ? models.regimenData : models.model
    }),
    alert: message => alerts.push(message)
  };
  vm.runInNewContext(source, context, { filename: 'app.js' });
  await new Promise(resolve => setImmediate(resolve));
  const click = (action, value) => {
    const target = { getAttribute: name => name === 'data-action' ? action : name === 'data-value' ? value : null };
    handlers['app:click']({ target: { closest: () => target } });
  };
  const check = (id, value = true) => {
    document.getElementById(id).checked = value;
  };
  const radio = (name, value, auto = false) => {
    radios.set(name, { value });
    if (auto && handlers['app:change']) {
      const input = { name, value, getAttribute: attr => attr === 'data-auto' ? 'true' : null };
      handlers['app:change']({ target: input });
    }
  };
  const number = (id, value) => { document.getElementById(id).value = String(value); };
  const select = (id, value, fire = false) => {
    document.getElementById(id).value = value;
    if (fire && handlers['app:change']) {
      if (id === 'renal-metric') {
        handlers['app:change']({ target: { id } });
        return;
      }
      const regimenKey = id.startsWith('scheme-regimen-') ? id.slice('scheme-regimen-'.length) : '';
      const choiceKey = id.startsWith('scheme-choice-') ? id.slice('scheme-choice-'.length) : '';
      const input = {
        id, value,
        hasAttribute: attr => (attr === 'data-scheme-regimen' && !!regimenKey) || (attr === 'data-scheme-choice' && !!choiceKey),
        getAttribute: attr => attr === 'data-scheme-regimen' ? regimenKey : attr === 'data-scheme-choice' ? choiceKey : null
      };
      handlers['app:change']({ target: input });
    }
  };
  const checkAttribute = (attribute, key, value = true) => {
    const input = {
      checked: value,
      hasAttribute: attr => attr === attribute,
      getAttribute: attr => attr === attribute ? key : null
    };
    handlers['app:change']({ target: input });
  };
  return { app, click, check, radio, number, select, checkAttribute, alerts };
}

async function reachCommunityUtiOther(ui) {
  ui.click('localization','UTI');
  ui.click('setting','community');
  ui.click('community-next');
  ui.radio('uti-form','other',true);
}

test('mobile UI loads and displays all five entry localizations', async () => {
  const ui = await createApp();
  assert.match(ui.app.innerHTML, /Выберите локализацию инфекции/);
  for (const label of ['Сепсис с неустановленным первичным очагом','Интраабдоминальная инфекция','Инфекция мочевыводящих путей','Инфекция кожи и мягких тканей','Инфекция нижних дыхательных путей']) {
    assert.ok(ui.app.innerHTML.includes(label), label);
  }
});

test('complete community UTI path reaches nitrofuran-only cystitis branch', async () => {
  const ui = await createApp();
  ui.click('localization','UTI');
  ui.click('setting','community');
  ui.click('community-next');
  assert.match(ui.app.innerHTML,/Уточнение локализационной ветви/);
  ui.radio('uti-form','cystitis',true);
  assert.match(ui.app.innerHTML,/Нитрофуран/);
  assert.doesNotMatch(ui.app.innerHTML,/Цефотаксим/);
});

test('SEP-I anaerobic checkbox adds metronidazole to selectable final result', async () => {
  const ui = await createApp();
  ui.click('localization','SEP');
  ui.click('setting','community');
  ui.click('community-next');
  ui.radio('sep-focus','skin');
  ui.check('sep-anaerobic');
  ui.click('local-next');
  assert.match(ui.app.innerHTML,/Метронидазол/);
  assert.match(ui.app.innerHTML,/select-scheme/);
});

test('nosocomial MRSA risk selected during stratification is reused for LRT add-on', async () => {
  const ui = await createApp();
  ui.click('localization','LRT');
  ui.click('setting','nosocomial');
  ui.radio('prior-abt','no');
  ui.check('mrsa-risk-0');
  ui.click('nosocomial-next');
  assert.match(ui.app.innerHTML,/Дополнительная оценка инвазивного кандидоза/);
  ui.radio('candida-confirm','no');
  ui.click('candida-next');
  assert.match(ui.app.innerHTML,/Линезолид/);
});

test('renal form uses SI creatinine and shows a fixed limitation notice without status checkboxes', async () => {
  const ui = await createApp();
  await reachCommunityUtiOther(ui);
  ui.click('select-scheme','0|2');
  ui.select('scheme-regimen-levofloxacin','500_q24',true);
  ui.click('renal-open');
  assert.match(ui.app.innerHTML,/Креатинин, мкмоль\/л/);
  assert.doesNotMatch(ui.app.innerHTML,/renal-creatinine-unit|renal-bsa/);
  assert.doesNotMatch(ui.app.innerHTML,/Креатинин стабилен|Программный диализ/);
  assert.match(ui.app.innerHTML,/renal-limit-warning/);
  assert.match(ui.app.innerHTML,/Пересчёт по КК\/СКФ не применяется при нестабильном креатинине и диализе\/ЗПТ/);
});

test('selecting a regimen opens its standard local dose, then CrCl recalculation returns to the same regimen', async () => {
  const ui = await createApp();
  await reachCommunityUtiOther(ui);
  assert.match(ui.app.innerHTML,/Левофлоксацин/);
  ui.click('select-scheme','0|2');
  assert.match(ui.app.innerHTML,/Выбранная схема и дозы/);
  assert.match(ui.app.innerHTML,/500 мг 1–2 раза в сутки с интервалом 12–24 часа/);
  ui.select('scheme-regimen-levofloxacin','500_q24',true);
  ui.click('renal-open');
  assert.match(ui.app.innerHTML,/Пересчёт доз по КК \/ СКФ/);
  ui.select('renal-sex','male');
  ui.number('renal-age',60);
  ui.number('renal-weight',70);
  ui.number('renal-creatinine',265);
  ui.click('renal-calc');
  assert.match(ui.app.innerHTML,/Выбранная схема и дозы/);
  assert.match(ui.app.innerHTML,/25\.9 мл\/мин/);
  assert.match(ui.app.innerHTML,/Первая доза: 500 мг/);
  assert.match(ui.app.innerHTML,/Затем 250 мг q24 ч/);
  assert.doesNotMatch(ui.app.innerHTML,/Выберите антибиотик из схемы выше/);
  assert.doesNotMatch(ui.app.innerHTML,/Результат коррекции дозы/);
});

test('standard dose is shown even when renal correction is not supported', async () => {
  const ui = await createApp();
  await reachCommunityUtiOther(ui);
  ui.click('select-scheme','0|0');
  assert.match(ui.app.innerHTML,/Цефотаксим/);
  assert.match(ui.app.innerHTML,/2 г 3–4 раза в сутки с интервалом 6–8 часов/);
  assert.match(ui.app.innerHTML,/Приложение № 4 приказа МОКМЦ № 575, стр\. 21/);
});

test('renal calculation proceeds without status checkboxes while keeping the limitation notice visible', async () => {
  const ui = await createApp();
  await reachCommunityUtiOther(ui);
  ui.click('select-scheme','0|2');
  ui.select('scheme-regimen-levofloxacin','500_q24',true);
  ui.click('renal-open');
  ui.select('renal-sex','male');
  ui.number('renal-age',60);
  ui.number('renal-weight',70);
  ui.number('renal-creatinine',88.4);
  assert.doesNotMatch(ui.app.innerHTML,/Креатинин стабилен|Программный диализ/);
  assert.match(ui.app.innerHTML,/Пересчёт по КК\/СКФ не применяется при нестабильном креатинине и диализе\/ЗПТ/);
  ui.click('renal-calc');
  assert.match(ui.app.innerHTML,/Выбранная схема и дозы/);
  assert.match(ui.app.innerHTML,/КК Cockcroft–Gault:/);
});


test('conditional metronidazole is attached only to a selected cephalosporin regimen', async () => {
  const ui = await createApp();
  ui.click('localization','SEP');
  ui.click('setting','community');
  ui.click('community-next');
  ui.radio('sep-focus','resp_uro_abd');
  ui.check('sep-anaerobic');
  ui.click('local-next');
  ui.click('select-scheme','0|0');
  assert.match(ui.app.innerHTML,/Выбранная схема и дозы/);
  assert.match(ui.app.innerHTML,/Цефотаксим/);
  assert.match(ui.app.innerHTML,/Условные дополнения по СКАТ/);
  assert.match(ui.app.innerHTML,/data-scheme-addon="addon_0_0"/);
  ui.checkAttribute('data-scheme-addon','addon_0_0');
  assert.match(ui.app.innerHTML,/Метронидазол/);
  assert.match(ui.app.innerHTML,/500 мг 3–4 раза в сутки с интервалом 6–8 часов/);
});

test('conditional metronidazole is not offered with a non-cephalosporin alternative', async () => {
  const ui = await createApp();
  ui.click('localization','SEP');
  ui.click('setting','community');
  ui.click('community-next');
  ui.radio('sep-focus','resp_uro_abd');
  ui.check('sep-anaerobic');
  ui.click('local-next');
  ui.click('select-scheme','1|2');
  assert.match(ui.app.innerHTML,/Левофлоксацин/);
  assert.doesNotMatch(ui.app.innerHTML,/data-scheme-addon=/);
  assert.match(ui.app.innerHTML,/не применяется к выбранной альтернативе/);
});


test('± sulbactam displays a single selected regimen and switches to fixed-combination dose', async () => {
  const ui = await createApp();
  ui.click('localization','LRT');
  ui.click('setting','community');
  ui.check('community-risk-0');
  ui.click('community-next');
  ui.radio('pneumonia-severity','nonsevere');
  ui.radio('shock','no');
  ui.click('local-next');
  assert.match(ui.app.innerHTML,/Цефотаксим ± сульбактам/);
  ui.click('select-scheme','0|1');
  assert.match(ui.app.innerHTML,/Выбранная схема и дозы/);
  assert.match(ui.app.innerHTML,/2 г 3–4 раза в сутки с интервалом 6–8 часов/);
  assert.match(ui.app.innerHTML,/Вариант цефотаксима/);
  ui.select('scheme-choice-cefotaxime_or_sulbactam','cefotaxime_sulbactam',true);
  assert.match(ui.app.innerHTML,/Цефотаксим\/сульбактам/);
  assert.match(ui.app.innerHTML,/1,5–3 г 3–4 раза в сутки с интервалом 6–8 часов/);
  assert.doesNotMatch(ui.app.innerHTML,/Сульбактам \(компонент комбинации\)/);
  assert.doesNotMatch(ui.app.innerHTML,/2 г 3–4 раза в сутки с интервалом 6–8 часов/);
});


test('direct indexed eGFR is accepted without confirmation and used 1:1 for CrCl-based dosing', async () => {
  const ui=await createApp();
  await reachCommunityUtiOther(ui);
  ui.click('select-scheme','0|2');
  ui.select('scheme-regimen-levofloxacin','500_q24',true);
  ui.click('renal-open');
  ui.click('renal-method','direct');
  assert.match(ui.app.innerHTML,/Ввести готовый КК \/ СКФ/);
  ui.select('renal-metric','egfr_indexed');
  ui.number('renal-known',25);
  assert.doesNotMatch(ui.app.innerHTML,/renal-approximate|Использовать индексированную СКФ как приближение/);
  ui.click('renal-calc');
  assert.match(ui.app.innerHTML,/Введённая индексированная СКФ: 25 мл\/мин\/1,73 м²/);
  assert.match(ui.app.innerHTML,/Затем 250 мг q24 ч/);
  assert.match(ui.app.innerHTML,/использовано значение Введённая индексированная СКФ вместо КК Cockcroft–Gault по правилу 1:1/);
});


test('Cockcroft-Gault displays absolute CrCl and indexed MDRD without BSA or unit selector', async()=>{
 const ui=await createApp();
 await reachCommunityUtiOther(ui);
 ui.click('select-scheme','0|2');
 ui.select('scheme-regimen-levofloxacin','500_q24',true);
 ui.click('renal-open');
 ui.select('renal-sex','male');
 ui.number('renal-age',60);
 ui.number('renal-weight',70);
 ui.number('renal-creatinine',88.4);
 assert.doesNotMatch(ui.app.innerHTML,/renal-bsa|renal-creatinine-unit/);
 ui.click('renal-calc');
 assert.match(ui.app.innerHTML,/КК Cockcroft–Gault:/);
 assert.match(ui.app.innerHTML,/СКФ MDRD:/);
 assert.doesNotMatch(ui.app.innerHTML,/Абсолютная СКФ MDRD:/);
 assert.match(ui.app.innerHTML,/мл\/мин\/1,73 м²/);
});

test('changed display copy reaches the DOM as escaped text and preserves checkbox semantics', async () => {
  const models = structuredClone({model,renalData,localDoseData,regimenData});
  const marker = '<осторожно & проверить>';
  models.regimenData.display.regimens.cefotaxime = marker;
  const drug = models.localDoseData.drugs.find(x=>x.id==='cefotaxime');
  drug.sourceDoseQuote = marker + ' 9000 мг';
  drug.renalOptions.confirmationLabel = marker + ' 1:1';
  models.renalData.drugs.find(x=>x.id==='cefotaxime').note = marker;
  const ui = await createApp(models,{
    ...Presentation,
    cardTitle:()=>marker,
    renalMetricLabel:id=>id==='crcl' ? 'MDRD 1:1 ' + marker : 'КК ' + marker
  });
  await reachCommunityUtiOther(ui);
  assert.match(ui.app.innerHTML,/&lt;осторожно &amp; проверить&gt;/);
  ui.click('select-scheme','0|0');
  assert.match(ui.app.innerHTML,/&lt;осторожно &amp; проверить&gt; 9000 мг/);
  assert.match(ui.app.innerHTML,/data-scheme-confirm="cefotaxime"><span>&lt;осторожно &amp; проверить&gt; 1:1/);
  assert.doesNotMatch(ui.app.innerHTML,/<осторожно/);
  ui.click('renal-open');
  ui.click('renal-method','direct');
  assert.match(ui.app.innerHTML,/value="crcl">MDRD 1:1 &lt;осторожно &amp; проверить&gt;/);
  ui.select('renal-metric','crcl');
  ui.number('renal-known',9);
  ui.click('renal-calc');
  assert.match(ui.app.innerHTML,/Исходный режим не подтверждён/);
  ui.checkAttribute('data-scheme-confirm','cefotaxime');
  assert.doesNotMatch(ui.app.innerHTML,/Исходный режим не подтверждён/);
  ui.click('renal-open');
  ui.click('renal-calc');
  assert.match(ui.app.innerHTML,/Начальная доза: 2 г; затем 1 г q8 ч/);
  assert.match(ui.app.innerHTML,/&lt;осторожно &amp; проверить&gt;/);
  assert.doesNotMatch(ui.app.innerHTML,/<осторожно/);
});

test('mixed schema stops startup before any route is rendered',async ()=>{
  const ui = await createApp({model,renalData,regimenData,localDoseData:{...localDoseData,schemaVersion:1}});
  assert.match(ui.app.innerHTML,/Не удалось загрузить данные/);
  assert.doesNotMatch(ui.app.innerHTML,/data-action="localization"/);
});

test('community renders selected risks only and the former manual action cannot assign a type', async () => {
  const ui = await createApp();
  ui.click('localization','UTI');
  ui.click('setting','community');
  const html = ui.app.innerHTML;
  assert.doesNotMatch(html,/community-(?:unknown|reviewed)|manual-group/);
  ui.click('manual-group','II');
  assert.equal(ui.app.innerHTML,html);
  ui.click('community-next');
  ui.radio('uti-form','other',true);
  assert.match(ui.app.innerHTML,/инфекция → тип I</);
});

test('one combined Carb-R duration checkbox, explicit ABT gate, and each hospital risk', async () => {
  for (const [risk,group] of [
    [null,'IIIa'],['prolonged-stay','IIIb'],['carbr-0','IIIb'],
    ['mrsa-risk-0','IIIb'],['pseudo-risk-0','IIIb'],['prior-abt','IIIb']
  ]) {
    const ui = await createApp();
    ui.click('localization','LRT');
    ui.click('setting','nosocomial');
    const html = ui.app.innerHTML;
    assert.doesNotMatch(html,/days-(?:icu|ward)|type="number"|hospital-(?:unknown|reviewed)|value="unknown"/);
    assert.equal(html.match(/id="prolonged-stay"/g)?.length,1);
    assert.match(html,/Факторы риска Carb-R<\/strong><\/p><div class="choices"><label[^>]*><input type="checkbox" id="prolonged-stay"><span>5\+ дней в ОРИТ \/ 10\+ дней в стационаре/);
    assert.match(html,/хотя бы одно условие.*Общий срок в стационаре включает дни в ОРИТ/);
    assert.match(html,/более 24 часов/);
    if (risk && risk !== 'prior-abt') ui.check(risk);
    for (const bad of ['', 'unknown']) {
      ui.radio('prior-abt',bad);
      ui.click('nosocomial-next');
      assert.equal(ui.app.innerHTML,html);
    }
    assert.equal(ui.alerts.length,2);
    ui.radio('prior-abt',risk === 'prior-abt' ? 'yes' : 'no');
    ui.click('nosocomial-next');
    if (group === 'IIIb') {
      assert.match(ui.app.innerHTML,/Дополнительная оценка инвазивного кандидоза/);
      assert.doesNotMatch(ui.app.innerHTML,/value="uncertain"/);
      for (const bad of ['', 'uncertain']) {
        ui.radio('candida-confirm',bad);
        ui.click('candida-next');
        assert.doesNotMatch(ui.app.innerHTML,/select-scheme/);
      }
      ui.radio('candida-confirm','no');
      ui.click('candida-next');
    }
    assert.match(ui.app.innerHTML,new RegExp('инфекция → тип ' + group + '<'));
  }
});

test('SEP requires an explicit focus, including the combined undetermined option', async () => {
  const ui = await createApp();
  ui.click('localization','SEP');
  ui.click('setting','community');
  ui.click('community-next');
  assert.match(ui.app.innerHTML,/name="sep-focus" value="undetermined"/);
  for (const bad of ['', 'unknown']) {
    ui.radio('sep-focus',bad);
    ui.click('local-next');
    assert.doesNotMatch(ui.app.innerHTML,/select-scheme/);
  }
  assert.equal(ui.alerts.length,2);
  ui.radio('sep-focus','undetermined');
  ui.click('local-next');
  assert.match(ui.app.innerHTML,/Первичный очаг не определён/);
  assert.match(ui.app.innerHTML,/Цефазолин/);
  assert.match(ui.app.innerHTML,/Цефотаксим/);
});

test('local yes/no radio guards reject missing and removed values before advancing', async () => {
  for (const [loc,group,field,otherAnswers] of [
    ['SEP','II','urosepsis',{'shock':'yes'}],
    ['UTI','II','shock',{'urosepsis':'yes'}],
    ['LRT','II','shock',{'pneumonia-severity':'severe'}],
    ['SSTI','I','beta-allergy',{'ssti-form':'necrotizing'}],
    ['IAI','IIIb','efaecium',{}]
  ]) {
    const ui = await createApp();
    ui.click('localization',loc);
    if (group === 'IIIb') {
      ui.click('setting','nosocomial');
      ui.radio('prior-abt','yes');
      ui.click('nosocomial-next');
    } else {
      ui.click('setting','community');
      if (group === 'II') ui.check('community-risk-0');
      ui.click('community-next');
    }
    const html = ui.app.innerHTML;
    assert.doesNotMatch(html,/value="unknown"/);
    assert.deepEqual([...html.matchAll(new RegExp('name="' + field + '" value="([^"]+)"','g'))].map(m=>m[1]),['yes','no']);
    for (const [name,value] of Object.entries(otherAnswers)) ui.radio(name,value);
    for (const bad of ['', 'unknown']) {
      ui.radio(field,bad,group === 'IIIb');
      if (group !== 'IIIb') ui.click('local-next');
      assert.equal(ui.app.innerHTML,html);
    }
    assert.equal(ui.alerts.length,2);
    ui.radio(field,'yes',group === 'IIIb');
    if (group !== 'IIIb') ui.click('local-next');
    assert.match(ui.app.innerHTML,group === 'IIIb' ? /Дополнительная оценка инвазивного кандидоза/ : /Пройденный маршрут/);
    if (loc === 'SSTI') {
      assert.match(ui.app.innerHTML,/Сочетание некротической инфекции и аллергии/);
      assert.doesNotMatch(ui.app.innerHTML,/select-scheme/);
    }
    if (group === 'IIIb') {
      ui.radio('candida-confirm','yes');
      ui.click('candida-next');
      assert.doesNotMatch(ui.app.innerHTML,/select-scheme/);
      ui.radio('candida-state','severe');
      ui.click('candida-next');
      assert.match(ui.app.innerHTML,/Микафунгин/);
      assert.match(ui.app.innerHTML,/Линезолид/);
    }
  }
});

test('polymyxin B dose card retains the separate renal conflict warning', async () => {
  const ui = await createApp();
  ui.click('localization','SEP');
  ui.click('setting','nosocomial');
  ui.radio('prior-abt','yes');
  ui.click('nosocomial-next');
  ui.radio('candida-confirm','no');
  ui.click('candida-next');
  ui.click('select-scheme','0|0');
  assert.match(ui.app.innerHTML,/<h3>Полимиксин B<\/h3>/);
  assert.match(ui.app.innerHTML,/Заблокирован: противоречие между локальной записью/);
  assert.doesNotMatch(ui.app.innerHTML,/без уточнения B|не является разрешением на автоматическое назначение/);
  ui.click('renal-open');
  ui.click('renal-method','direct');
  ui.select('renal-metric','crcl');
  ui.number('renal-known',25);
  ui.click('renal-calc');
  assert.match(ui.app.innerHTML,/Коррекция заблокирована/);
  assert.match(ui.app.innerHTML,/Заблокирован: противоречие между локальной записью/);
});
