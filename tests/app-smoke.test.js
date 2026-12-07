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
const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');

async function createApp() {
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
    window: { ABXEngine: Engine, RenalDoseEngine, LocalDoseEngine },
    fetch: async url => ({
      ok: true,
      json: async () => String(url).includes('local-standard-doses') ? localDoseData :
        String(url).includes('renal-dosing') ? renalData : model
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
    if (["renal-stable","renal-dialysis"].includes(id) && handlers["app:change"]) {
      handlers["app:change"]({ target: { id } });
    }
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
  ui.check('community-reviewed');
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
  ui.check('community-reviewed');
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
  ui.check('community-reviewed');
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
  ui.number('days-icu',0);
  ui.number('days-ward',4);
  ui.check('mrsa-risk-0');
  ui.check('hospital-reviewed');
  ui.click('nosocomial-next');
  assert.match(ui.app.innerHTML,/Дополнительная оценка инвазивного кандидоза/);
  ui.radio('candida-confirm','no');
  ui.click('candida-next');
  assert.match(ui.app.innerHTML,/Линезолид/);
});

test('renal form uses SI creatinine and highlights unstable creatinine or dialysis', async () => {
  const ui = await createApp();
  await reachCommunityUtiOther(ui);
  ui.click('select-scheme','0|2');
  ui.select('scheme-regimen-levofloxacin','500_q24',true);
  ui.click('renal-open');
  assert.match(ui.app.innerHTML,/Креатинин, мкмоль\/л/);
  assert.doesNotMatch(ui.app.innerHTML,/renal-creatinine-unit|renal-bsa/);
  assert.match(ui.app.innerHTML,/renal-limit-warning/);
  assert.match(ui.app.innerHTML,/Нестабильный креатинин: пересчёт по КК\/СКФ не применяется/);
  ui.check('renal-stable');
  assert.doesNotMatch(ui.app.innerHTML,/Нестабильный креатинин: пересчёт/);
  ui.check('renal-dialysis');
  assert.match(ui.app.innerHTML,/Диализ \/ ЗПТ: пересчёт по КК\/СКФ не применяется/);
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
  ui.check('renal-stable');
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

test('renal calculation refuses unstable creatinine and stays on the calculation page', async () => {
  const ui = await createApp();
  await reachCommunityUtiOther(ui);
  ui.click('select-scheme','0|2');
  ui.select('scheme-regimen-levofloxacin','500_q24',true);
  ui.click('renal-open');
  ui.select('renal-sex','male');
  ui.number('renal-age',60);
  ui.number('renal-weight',70);
  ui.number('renal-creatinine',88.4);
  ui.click('renal-calc');
  assert.match(ui.app.innerHTML,/Автоматический расчёт запрещён/);
  assert.match(ui.app.innerHTML,/Пересчёт доз по КК \/ СКФ/);
  assert.doesNotMatch(ui.app.innerHTML,/КК Cockcroft–Gault:/);
});


test('conditional metronidazole is attached only to a selected cephalosporin regimen', async () => {
  const ui = await createApp();
  ui.click('localization','SEP');
  ui.click('setting','community');
  ui.check('community-reviewed');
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
  ui.check('community-reviewed');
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
  ui.check('community-unknown');
  ui.click('community-next');
  ui.click('manual-group','II');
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


test('direct indexed eGFR shortcut returns to the same regimen without patient demographics', async () => {
  const ui=await createApp();
  await reachCommunityUtiOther(ui);
  ui.click('select-scheme','0|2');
  ui.select('scheme-regimen-levofloxacin','500_q24',true);
  ui.click('renal-open');
  ui.click('renal-method','direct');
  assert.match(ui.app.innerHTML,/Ввести готовый КК \/ СКФ/);
  ui.select('renal-metric','egfr_indexed');
  ui.number('renal-known',25);
  ui.check('renal-stable');
  ui.click('renal-calc');
  assert.match(ui.app.innerHTML,/Подтвердите использование индексированной СКФ/);
  ui.check('renal-approximate');
  ui.click('renal-calc');
  assert.match(ui.app.innerHTML,/Введённая индексированная СКФ: 25 мл\/мин\/1,73 м²/);
  assert.match(ui.app.innerHTML,/Затем 250 мг q24 ч/);
  assert.match(ui.app.innerHTML,/Условная коррекция по КК/);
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
 ui.check('renal-stable');
 assert.doesNotMatch(ui.app.innerHTML,/renal-bsa|renal-creatinine-unit/);
 ui.click('renal-calc');
 assert.match(ui.app.innerHTML,/КК Cockcroft–Gault:/);
 assert.match(ui.app.innerHTML,/СКФ MDRD:/);
 assert.doesNotMatch(ui.app.innerHTML,/Абсолютная СКФ MDRD:/);
 assert.match(ui.app.innerHTML,/мл\/мин\/1,73 м²/);
});
