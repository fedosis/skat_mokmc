const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const assert = require('node:assert/strict');

const appNode = { innerHTML: '', onclick: null, addEventListener() {}, textContent: '', value: '' };
const nodes = new Map();
const context = { chosen: [], document: null, window: { scrollTo() {} }, console, Intl };
context.document = {
  querySelector(selector) {
    if (selector === '#app') return appNode;
    if (!nodes.has(selector)) nodes.set(selector, { innerHTML: '', onclick: null, addEventListener() {}, textContent: '', value: '' });
    return nodes.get(selector);
  },
  querySelectorAll(selector) {
    if (selector === '.scheme-check:checked') return context.chosen.map(value => ({ value: String(value) }));
    return [];
  }
};
vm.createContext(context);
const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
vm.runInContext(source + `\nglobalThis.testAPI = { answers, questions, combos, eligibility, unresolvedBranch, renderResult, setChosen(value) { selectedSchemeIndices = value; } };`, context);
const api = context.testAPI;

const branchCases = [
  ['SEP','I',{focus:'unknown',anaerobe:'yes'}], ['SEP','II',{shock:'yes'}], ['SEP','IIIa',{focus3:'mvp'}], ['SEP','IIIb',{}],
  ['IAI','I',{pancreatitis:'no',apache:10,pid:'no'}], ['IAI','II',{pancreatitis:'no',apache:15}], ['IAI','IIIa',{}], ['IAI','IIIb',{efaecium:'yes'}],
  ['UTI','I',{cystitis:'yes'}], ['UTI','II',{shock:'no',urosepsis:'yes'}], ['UTI','IIIa',{cystitis:'no'}], ['UTI','IIIb',{}],
  ['SSTI','I',{form:'necrotic',mrsa:['1']}], ['SSTI','II',{necrotic:'yes'}], ['SSTI','IIIa',{}], ['SSTI','IIIb',{}],
  ['LRT','I',{pneumonia:[],shock:'no',aspiration:'no'}], ['LRT','II',{pneumonia:['2','3','4'],shock:'no',aspiration:'no'}],
  ['LRT','IIIa',{line:'first'}], ['LRT','IIIb',{mrsa:['1'],colistinRoute:'iv'}]
];

function clearAnswers() { for (const key of Object.keys(api.answers)) delete api.answers[key]; }
function setCase(site, group, extra = {}) {
  clearAnswers();
  Object.assign(api.answers, { site, group, type: ['I','II'].includes(group) ? 'community' : 'hospital', risk: group === 'I' ? [] : ['risk'], pregnancy: 'no', allergy: [], ...extra });
}

test('first screen starts with infection localization', () => {
  clearAnswers();
  assert.equal(api.questions()[0].id, 'site');
  assert.match(appNode.innerHTML, /Выберите локализацию/);
});

test('all 20 location/risk terminal branches produce flat schemes with doses', () => {
  for (const [site, group, extra] of branchCases) {
    setCase(site, group, extra);
    const schemes = api.combos(api.answers);
    assert.ok(schemes.length > 0, `${site}-${group} produced no schemes`);
    for (const scheme of schemes) {
      assert.ok(Array.isArray(scheme), `${site}-${group} produced a non-array scheme`);
      for (const item of scheme) {
        assert.equal(typeof item.name, 'string', `${site}-${group} has invalid drug`);
        assert.equal(typeof item.dose, 'string', `${site}-${group} has no dose/status`);
      }
    }
  }
});

test('unknown branch answers are not treated as negative', () => {
  setCase('SEP','II',{shock:'unknown'});
  assert.equal(api.unresolvedBranch(api.answers), true);
  api.setChosen(null);
  api.renderResult();
  assert.match(appNode.innerHTML, /схемы пока не показаны/);
  setCase('UTI','I',{cystitis:'unknown'});
  assert.equal(api.unresolvedBranch(api.answers), true);
  setCase('IAI','I',{pancreatitis:'unknown',apache:12});
  assert.equal(api.unresolvedBranch(api.answers), true);
});

test('selecting a weight-based regimen asks for mass, then displays calculated dose', () => {
  setCase('UTI','I',{cystitis:'no'});
  api.setChosen(null);
  api.renderResult();
  context.chosen = [4]; // the amikacin alternative in UTI-I
  nodes.get('#showSelected').onclick();
  assert.match(appNode.innerHTML, /Введите массу тела/);
  context.document.querySelector('#weightInput').value = '70';
  context.document.querySelector('#weightContinue').onclick();
  assert.match(appNode.innerHTML, /350/);
});
