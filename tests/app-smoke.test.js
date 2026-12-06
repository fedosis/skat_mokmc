const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const Engine = require('../engine.js');
const model = require('../data/decision-tree-v1.json');
const renalData = require('../data/renal-dosing-v1.json');
const RenalDoseEngine = require('../renal-engine.js');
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
    window: { ABXEngine: Engine, RenalDoseEngine },
    fetch: async url => ({ ok: true, json: async () => String(url).includes('renal-dosing') ? renalData : model }),
    alert: message => alerts.push(message)
  };
  vm.runInNewContext(source, context, { filename: 'app.js' });
  await new Promise(resolve => setImmediate(resolve));
  const click = (action, value) => {
    const target = { getAttribute: name => name === 'data-action' ? action : name === 'data-value' ? value : null };
    handlers['app:click']({ target: { closest: () => target } });
  };
  const check = (id, value = true) => { document.getElementById(id).checked = value; };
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
      const input = { id, value, getAttribute: () => null };
      handlers['app:change']({ target: input });
    }
  };
  return { app, click, check, radio, number, select, alerts };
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

test('SEP-I anaerobic checkbox adds metronidazole to the final result', async () => {
  const ui = await createApp();
  ui.click('localization','SEP');
  ui.click('setting','community');
  ui.check('community-reviewed');
  ui.click('community-next');
  ui.radio('sep-focus','skin');
  ui.check('sep-anaerobic');
  ui.click('local-next');
  assert.match(ui.app.innerHTML,/Метронидазол/);
  assert.match(ui.app.innerHTML,/Метронидазол ± к цефалоспориновым вариантам/);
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


test('renal dose calculator is reachable from result and calculates CrCl plus a supported regimen', async () => {
  const ui = await createApp();
  ui.click('localization','UTI');
  ui.click('setting','community');
  ui.check('community-reviewed');
  ui.click('community-next');
  ui.radio('uti-form','cystitis',true);
  assert.match(ui.app.innerHTML,/Нитрофуран/);
  ui.click('renal-open');
  assert.match(ui.app.innerHTML,/КК и коррекция дозы/);
  ui.select('renal-drug','ceftazidime_avibactam',true);
  ui.select('renal-sex','male');
  ui.select('renal-creatinine-unit','umol');
  ui.number('renal-age',60);
  ui.number('renal-weight',70);
  ui.number('renal-creatinine',88.4);
  ui.check('renal-stable');
  ui.check('renal-regimen-confirm');
  ui.click('renal-calc');
  assert.match(ui.app.innerHTML,/77\.8 мл\/мин/);
  assert.match(ui.app.innerHTML,/2,5 г q8 ч/);
});

test('renal calculator refuses unstable creatinine before displaying a dose', async () => {
  const ui = await createApp();
  ui.click('renal-open');
  ui.select('renal-drug','doxycycline',true);
  ui.select('renal-sex','male');
  ui.select('renal-creatinine-unit','umol');
  ui.number('renal-age',60);
  ui.number('renal-weight',70);
  ui.number('renal-creatinine',88.4);
  ui.click('renal-calc');
  assert.match(ui.app.innerHTML,/Автоматический расчёт запрещён/);
  assert.doesNotMatch(ui.app.innerHTML,/Коррекция дозы по КК не требуется/);
});
