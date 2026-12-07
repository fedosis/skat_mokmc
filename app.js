(() => {
  "use strict";
  const app = document.getElementById("app");
  const homeBtn = document.getElementById("homeBtn");
  const DATA_URL = "data/decision-tree-v1.json?v=20261207-7";
  let model = null;
  let renalData = null;
  let localDoseData = null;
  let state = {};
  let history = [];

  const esc = value => String(value == null ? "" : value).replace(/[&<>"']/g, ch => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[ch]));
  const button = (label, action, value, primary) =>
    '<button type="button" class="button ' + (primary ? "button-primary" : "button-secondary") +
    '" data-action="' + esc(action) + '"' + (value == null ? "" : ' data-value="' + esc(value) + '"') + ">" + esc(label) + "</button>";
  const choiceButton = (label, action, value, detail) =>
    '<button type="button" class="choice choice-option" data-action="' + esc(action) + '" data-value="' + esc(value) +
    '"><span><strong>' + esc(label) + "</strong>" + (detail ? "<small>" + esc(detail) + "</small>" : "") + "</span></button>";
  const checkbox = (id, label, detail) =>
    '<label class="choice"><input type="checkbox" id="' + esc(id) + '"><span>' + esc(label) +
    (detail ? "<small>" + esc(detail) + "</small>" : "") + "</span></label>";
  const checkboxState = (id, label, checked, detail) =>
    '<label class="choice"><input type="checkbox" id="' + esc(id) + '"' + (checked ? ' checked' : '') + '><span>' + esc(label) +
    (detail ? "<small>" + esc(detail) + "</small>" : "") + "</span></label>";

  function radioGroup(id, label, options, auto) {
    let html = '<fieldset class="field"><legend>' + esc(label) + '</legend><div class="choices">';
    for (const o of options) {
      html += '<label class="choice"><input type="radio" name="' + esc(id) + '" value="' + esc(o.value) +
        '"' + (auto ? ' data-auto="true"' : '') + '><span>' + esc(o.label) + (o.detail ? '<small>' + esc(o.detail) + '</small>' : '') + '</span></label>';
    }
    return html + '</div></fieldset>';
  }
  function panel(title, hint, body, actions, step) {
    app.innerHTML = '<div class="panel">' + (step ? '<p class="progress">' + esc(step) + '</p>' : '') +
      '<h2>' + esc(title) + '</h2>' + (hint ? '<p class="hint">' + esc(hint) + '</p>' : '') +
      body + '<div class="actions">' + actions + '</div></div>';
  }
  function go(screen) { history.push(state.screen); state.screen = screen; render(); }
  function back() { if (!history.length) return reset(); state.screen = history.pop(); render(); }
  function renalDefaults() {
    return {method:"cg",metric:"egfr_indexed",knownValue:"",bsa:"",approximateConfirmed:false,sex:"",age:"",weightKg:"",creatinine:"",creatinineUnit:"",stable:false,dialysis:false};
  }
  function reset() { history = []; state = {screen:"home", answers:{}, renalForm:renalDefaults()}; render(); }
  function stepNumber() {
    if (state.screen === "home") return "Локализация";
    if (["setting", "community", "nosocomial", "manualGroup"].includes(state.screen)) return "Стратификация";
    if (["local", "candida"].includes(state.screen)) return "Клинические уточнения";
    if (state.screen === "result") return "Выбор схемы";
    if (state.screen === "scheme") return "Стандартные дозы";
    if (state.screen === "renal") return "Коррекция по КК";
    return "";
  }
  function renderHome() {
    let body = '<div class="choices">';
    model.entry.options.filter(x => x.value !== "OTHER").forEach(x => { body += choiceButton(x.label, "localization", x.value); });
    body += choiceButton("Другая локализация", "other-localization", "OTHER", "В этой версии отдельный маршрут не предусмотрен.") + '</div>';
    panel("Выберите локализацию инфекции", "Маршруты построены по СКАТ-2025. Приказ МОКМЦ № 575 используется только для фильтра конечного перечня препаратов.", body, "", stepNumber());
  }
  function renderSetting() {
    let body = '<div class="choices">';
    model.stratification.infectionSetting.options.forEach(x => { body += choiceButton(x.label, "setting", x.value, x.rule); });
    body += '</div>';
    panel("Где возникла инфекция?", "Нозокомиальная инфекция — более 48 часов после поступления в стационар.", body, button("Назад", "back"), stepNumber());
  }
  function renderCommunity() {
    let body = '<p><strong>Отметьте все выявленные факторы.</strong></p><div class="choices">';
    model.stratification.community.factors.forEach((x, i) => { body += checkbox("community-risk-" + i, x.label, x.sourceNote); });
    if (state.localization === "LRT") {
      body += checkbox("community-pneumo-risk", "В семье есть дети, посещающие дошкольные учреждения", "Дополнительный фактор риска полирезистентного S. pneumoniae; учитывать только для респираторной локализации.");
    }
    body += checkbox("community-unknown", "Не могу достоверно оценить хотя бы один фактор риска");
    body += checkbox("community-reviewed", "Остальные факторы проверены");
    body += '</div>';
    panel("Факторы риска внебольничной инфекции", "При наличии хотя бы одного подтверждённого фактора выбирается тип II. Если положительных факторов нет, но часть данных неизвестна, требуется ручная стратификация.", body,
      button("Назад", "back") + button("Продолжить", "community-next", null, true), stepNumber());
  }
  function renderNosocomial() {
    let body = radioGroup("prior-abt", "АБТ или антибактериальная профилактика в текущую госпитализацию более 24 часов?", [
      {value:"yes", label:"Да, более 24 часов"},
      {value:"no", label:"Нет или не более 24 часов"},
      {value:"unknown", label:"Неизвестно"}
    ]);
    body += '<div class="field"><label for="days-icu">Дней в ОРИТ (если не было — 0)</label><input id="days-icu" type="number" min="0" step="0.1" inputmode="decimal" placeholder="Например, 0"></div>';
    body += '<div class="field"><label for="days-ward">Дней вне ОРИТ (если не было — 0)</label><input id="days-ward" type="number" min="0" step="0.1" inputmode="decimal" placeholder="Например, 4"></div>';
    body += '<p><strong>Факторы риска Carb-R</strong></p><div class="choices">';
    model.stratification.nosocomial.carbRFactors.forEach((x, i) => { body += checkbox("carbr-" + i, x); });
    body += '</div><details class="field"><summary>Факторы риска MRSA</summary><div class="choices">';
    model.stratification.nosocomial.mrsaFactors.forEach((x, i) => { body += checkbox("mrsa-risk-" + i, x); });
    body += '</div></details><details class="field"><summary>Факторы риска Pseudomonas aeruginosa</summary><div class="choices">';
    model.stratification.nosocomial.pseudomonasFactors.forEach((x, i) => { body += checkbox("pseudo-risk-" + i, x); });
    body += '</div></details>';
    body += '<div class="choices">' + checkbox("hospital-unknown", "Не могу достоверно оценить хотя бы один фактор риска") +
      checkbox("hospital-reviewed", "Факторы риска Carb-R, MRSA и Pseudomonas оценены") + '</div>';
    panel("Стратификация нозокомиальной инфекции", "При выявлении фактора риска Carb-R, MRSA или Pseudomonas пациент относится к IIIb типу по разделу 8 СКАТ. Большинство факторов имеет низкую специфичность: учитывайте клинический контекст. Ровно 5 дней в ОРИТ или 10 дней вне ОРИТ требуют ручной оценки, если нет другого критерия IIIb.", body,
      button("Назад", "back") + button("Определить тип", "nosocomial-next", null, true), stepNumber());
  }
  function renderManualGroup() {
    const community = state.setting === "community";
    const options = community ? [{value:"I", label:"Тип I"}, {value:"II", label:"Тип II"}] : [{value:"IIIa", label:"Тип IIIa"}, {value:"IIIb", label:"Тип IIIb"}];
    let body = '<div class="alert">' + esc(state.manualReason || "Автоматическая классификация невозможна.") + ' Выберите тип после клинической оценки.</div><div class="choices">';
    options.forEach(x => { body += choiceButton(x.label, "manual-group", x.value); });
    body += '</div>';
    panel("Требуется ручная стратификация", "Неизвестные данные не приравниваются к отсутствию факторов риска.", body, button("Назад", "back"), stepNumber());
  }
  function renderLocal() {
    const loc = state.localization, group = state.group;
    let body = '';
    if (loc === "SEP" && group === "I") {
      body += radioGroup("sep-focus", "Предполагаемый первичный очаг", [
        {value:"skin", label:"Кожа, мягкие ткани или ангиогенный очаг"},
        {value:"resp_uro_abd", label:"Бронхолёгочный, урогенитальный, гинекологический или абдоминальный"},
        {value:"unknown", label:"Очаг не определён"}
      ]);
      body += '<div class="choices">' + checkbox("sep-anaerobic", "Требуется анаэробное покрытие", "Метронидазол ± только к цефалоспориновым вариантам; не добавлять автоматически к альтернативам.") + '</div>';
    } else if (loc === "SEP" && group === "II") {
      body += radioGroup("urosepsis", "Есть предполагаемый уросепсис?", [{value:"yes",label:"Да"},{value:"no",label:"Нет"},{value:"unknown",label:"Неизвестно"}]);
      body += radioGroup("shock", "Есть септический шок?", [{value:"yes",label:"Да"},{value:"no",label:"Нет"},{value:"unknown",label:"Неизвестно"}]);
    } else if (loc === "SEP" && group === "IIIa") {
      body += '<p><strong>Условные дополнения по локализации</strong></p><div class="choices">' +
        checkbox("sep-uti", "Инфекция мочевыводящих путей — фосфомицин") +
        checkbox("sep-tige", "Инфекция кожи/мягких тканей, абдоминальная инфекция или ИОХВ — тигециклин") + '</div>';
    } else if (loc === "UTI" && (group === "I" || group === "IIIa")) {
      body += radioGroup("uti-form", "Форма инфекции", [{value:"other",label:"Пиелонефрит / осложнённая инфекция / другая форма"},{value:"cystitis",label:"Цистит или уретрит без пиелонефрита и системной инфекции"}], true);
    } else if (loc === "UTI" && group === "II") {
      body += radioGroup("urosepsis", "Есть уросепсис?", [{value:"yes",label:"Да"},{value:"no",label:"Нет"},{value:"unknown",label:"Неизвестно"}]);
      body += radioGroup("shock", "Есть септический шок?", [{value:"yes",label:"Да"},{value:"no",label:"Нет"},{value:"unknown",label:"Неизвестно"}]);
    } else if (loc === "SSTI" && (group === "I" || group === "II")) {
      body += radioGroup("ssti-form", "Клиническая форма", [{value:"general",label:"Инфекция кожи/мягких тканей без рожи и некротического процесса"},{value:"erysipelas",label:"Рожа"},{value:"necrotizing",label:"Некротическая инфекция"}], group === "II");
      if (group === "I") body += radioGroup("beta-allergy", "Аллергия на бета-лактамы?", [{value:"yes",label:"Да"},{value:"no",label:"Нет"},{value:"unknown",label:"Неизвестно"}]);
    } else if (loc === "LRT" && (group === "I" || group === "II")) {
      body += radioGroup("pneumonia-severity", "Тяжесть внебольничной пневмонии", [{value:"nonsevere",label:"Нетяжёлое течение"},{value:"severe",label:"Тяжёлое течение"}], group === "I");
      if (group === "II") body += radioGroup("shock", "Есть септический шок?", [{value:"yes",label:"Да"},{value:"no",label:"Нет"},{value:"unknown",label:"Неизвестно"}]);
    } else if (loc === "LRT" && group === "IIIb") {
      const selectedMrsa = state.answers.mrsaRiskFactors || [];
      if (selectedMrsa.length) {
        body += '<div class="alert">Отмеченные факторы риска MRSA:<ul>' + selectedMrsa.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>Линезолид будет добавлен как условный компонент по СКАТ.</div>';
      } else if (state.answers.mrsa === "unknown") {
        body += '<div class="alert">Статус факторов риска MRSA неизвестен. Линезолид автоматически не добавляется.</div>';
      } else {
        body += '<div class="alert">Факторы риска MRSA при стратификации не выявлены.</div>';
      }
    } else if (loc === "IAI" && group === "IIIb") {
      body += radioGroup("efaecium", "Есть риск Enterococcus faecium?", [{value:"yes",label:"Да"},{value:"no",label:"Нет"},{value:"unknown",label:"Неизвестно"}], true);
    }
    const autoScreen =
      (loc === "UTI" && (group === "I" || group === "IIIa")) ||
      (loc === "SSTI" && group === "II") ||
      (loc === "LRT" && group === "I") ||
      (loc === "IAI" && group === "IIIb");
    panel("Уточнение локализационной ветви", "Ответьте на вопрос выбранной ветви СКАТ.", body,
      button("Назад", "back") + (autoScreen ? "" : button("Показать варианты", "local-next", null, true)), stepNumber());
  }
  function renderCandida() {
    const c = model.commonPostRoute.invasiveCandida;
    let body = '<div class="alert">Критерии IV типа в СКАТ требуют клинической оценки. Калькулятор не присваивает IV тип автоматически.</div>' +
      '<p>' + esc(c.sourceWording) + '</p><div class="choices">';
    c.riskFactors.forEach(x => { body += '<div class="choice"><span>' + esc(x) + '</span></div>'; });
    body += '</div><p><strong>Факторы, учитываемые при подсчёте двух и более:</strong></p><ul>' +
      c.additionalRiskFactors.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>';
    body += radioGroup("candida-confirm", "После клинической оценки критерии IV типа выполнены?", [{value:"yes",label:"Да"},{value:"no",label:"Нет"},{value:"uncertain",label:"Не уверен"}]);
    body += radioGroup("candida-state", "Если IV тип подтверждён, состояние пациента", [
      {value:"stable",label:"Стабильное состояние, предшествующих азолов не было"},
      {value:"severe",label:"Тяжёлое состояние и/или предшествующие азолы и/или Candida non-albicans"}
    ]);
    panel("Дополнительная оценка инвазивного кандидоза", "Эта ветвь не заменяет клиническое решение о показаниях к упреждающей антифунгальной терапии.", body,
      button("Назад", "back") + button("К результату", "candida-next", null, true), stepNumber());
  }
  function renderResult() {
    const route = model.routes[state.localization];
    const result = window.ABXEngine.getRecommendations(model, state.localization, state.group, state.answers);
    const settingLabel = state.setting === "community" ? "внебольничная" : "нозокомиальная";
    let body = '<div class="scheme"><p class="line-label">Пройденный маршрут</p><p>' + esc(route.title) + ' → ' + settingLabel + ' инфекция → тип ' + esc(state.group) + '</p></div>';
    if (!result.cards.length) body += '<div class="alert alert-danger">Для выбранных условий нет готового варианта в отфильтрованном наборе. Не подбирайте препарат автоматически.</div>';
    result.cards.forEach((c, cardIndex) => {
      body += '<div class="scheme"><h3>' + esc(c.title) + '</h3>';
      if (c.kind === "conditional") {
        body += '<p class="hint">Условное дополнение. Его можно включить после выбора базовой схемы.</p><ul>' +
          c.items.map(item => '<li>' + esc(item) + '</li>').join('') + '</ul>';
      } else {
        body += '<div class="choices">';
        c.items.forEach((item, itemIndex) => {
          body += choiceButton(item, "select-scheme", cardIndex + "|" + itemIndex, "Посмотреть стандартные дозы и условия коррекции по КК");
        });
        body += '</div>';
      }
      body += '</div>';
    });
    result.notes.forEach(n => { body += '<div class="alert">' + esc(n) + '</div>'; });
    if (result.cards.length) body += '<div class="alert">Выберите конкретный вариант схемы. На следующем экране будут показаны стандартные дозы из приложения № 4 приказа МОКМЦ № 575. Коррекция по КК выполняется отдельно и только для поддерживаемых режимов.</div>';
    body += '<p class="hint">Источник маршрута: ' + esc(route.source || model.source.routeAuthority) + '. Локальный фильтр: приказ МОКМЦ № 575, стр. ' + esc(model.source.mokmcPages[state.localization]) + '.</p>';
    panel("Результат", "Выберите один из вариантов эмпирической антибиотикотерапии.", body,
      button("Назад", "back") + button("Начать заново", "home"), stepNumber());
  }

  function renalOption(value, label, selected) {
    return '<option value="' + esc(value) + '"' + (selected === value ? ' selected' : '') + '>' + esc(label) + '</option>';
  }

  function selectedSchemeDefinition() {
    if (!state.selectedScheme) return {item:"",components:[]};
    return window.LocalDoseEngine.resolveScheme(state.selectedScheme.item);
  }

  function renderDrugDose(component, drugId, embedded) {
    const entry = window.LocalDoseEngine.getDrug(localDoseData, drugId);
    const adjustment = state.renalAdjustments && state.renalAdjustments[component.key];
    const open = embedded ? '<div class="field-group">' : '<div class="scheme">';
    if (!entry) {
      const label = component.label || component.name || component.id || drugId;
      const note = localDoseData.notListed && localDoseData.notListed[label];
      return open + (embedded ? '<p class="line-label">' + esc(label) + '</p>' : '<h3>' + esc(label) + '</h3>') +
        '<div class="alert">' + esc(note || "Для этого компонента в приложении № 4 не найдена однозначная стандартная дозировка. Не подставлять дозу по аналогии.") +
        '</div></div>';
    }
    let html = open + (embedded ? '<p class="line-label">' + esc(entry.name) + '</p>' : '<h3>' + esc(entry.name) + '</h3>') +
      '<p class="line-label">Стандартная доза по локальному приказу</p><p>' + esc(entry.dose) + '</p>' +
      '<p class="hint">Приложение № 4 приказа МОКМЦ № 575, стр. ' + entry.page + '.</p>';
    if (entry.note) html += '<div class="alert">' + esc(entry.note) + '</div>';
    if (adjustment) {
      const label = adjustment.kind === "automatic" ? "Коррекция по КК выполнена" :
        adjustment.kind === "conditional" ? "Условная коррекция по КК" :
        adjustment.kind === "blocked" ? "Коррекция заблокирована" : "Автоматическая коррекция не выполнена";
      html += '<div class="field-group"><p class="line-label">' + esc(label) + '</p><strong>' + esc(adjustment.title) + '</strong><ul>' +
        adjustment.lines.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>';
      adjustment.warnings.forEach(w => { html += '<div class="alert">' + esc(w) + '</div>'; });
      html += '</div>';
    }
    const renal = entry.renalOptions || {};
    const key = component.key;
    if (entry.renalId && renal.requiresRegimenChoice) {
      const selected = state.selectedScheme.regimens[key] || "";
      html += '<div class="field"><label for="scheme-regimen-' + esc(key) + '">Исходный режим для коррекции</label><select id="scheme-regimen-' + esc(key) + '" data-scheme-regimen="' + esc(key) + '">' +
        renalOption("", "Выберите исходный режим", selected) +
        renal.regimens.map(x => renalOption(x.value, x.label, selected)).join('') + '</select></div>';
    }
    if (entry.renalId && renal.requiresConfirmation) {
      const checked = !!state.selectedScheme.confirmations[key];
      html += '<div class="choices"><label class="choice"><input type="checkbox" data-scheme-confirm="' + esc(key) + '"' +
        (checked ? ' checked' : '') + '><span>' + esc(renal.confirmationLabel || "Подтверждаю исходный режим для коррекции по КК") + '</span></label></div>';
    }
    html += '</div>';
    return html;
  }

  function renderCombinationDose(component) {
    let html = '<div class="scheme"><h3>' + esc(component.label) + '</h3>' +
      '<p class="hint">Единая комбинированная схема. Дозы компонентов приведены внутри одной схемы; ингибитор не выбирается как самостоятельный антибиотик.</p>';
    component.parts.forEach((id,index) => {
      html += renderDrugDose({key:component.key + "_" + index},id,true);
    });
    return html + '</div>';
  }

  function renderScheme() {
    const selected = state.selectedScheme;
    if (!selected) { state.screen = "result"; return renderResult(); }
    const definition = selectedSchemeDefinition();
    selected.choices = selected.choices || {};
    selected.optional = selected.optional || {};
    selected.confirmations = selected.confirmations || {};
    selected.regimens = selected.regimens || {};
    let body = '<div class="scheme"><p class="line-label">Выбранный вариант</p><h3>' + esc(selected.cardTitle) + '</h3><p>' + esc(selected.item) + '</p></div>';
    if (definition.note) body += '<div class="alert">' + esc(definition.note) + '</div>';
    if (state.renalCrcl) {
      if (state.renalCrcl.egfrMdrd) {
        body += '<div class="alert alert-success"><p><strong>КК Cockcroft–Gault: ' + esc(state.renalCrcl.displayCrCl) + ' мл/мин.</strong></p>' +
          '<p><strong>СКФ MDRD: ' + esc(state.renalCrcl.egfrMdrd.displayEGFR) + ' мл/мин/1,73 м².</strong></p>' +
          (state.renalCrcl.egfrMdrd.displayEGFRAbsolute != null ? '<p>Абсолютная СКФ MDRD: ' + esc(state.renalCrcl.egfrMdrd.displayEGFRAbsolute) + ' мл/мин.</p>' : '') +
          (state.renalCrcl.egfrMdrd.bsaError ? '<p class="hint">' + esc(state.renalCrcl.egfrMdrd.bsaError) + '</p>' : '') +
          '</div><p class="hint">Показатели рассчитываются независимо. MDRD — старая формула и менее точна при высокой СКФ; используйте её для дозирования только если источник конкретного препарата опирается на MDRD/индексированную СКФ. Предполагается стандартизованный креатинин.</p>';
      } else {
        const label = state.renalCrcl.formula || "КК Cockcroft–Gault";
        const unit = state.renalCrcl.unit || "мл/мин";
        body += '<div class="alert alert-success"><strong>' + esc(label) + ': ' + esc(state.renalCrcl.displayCrCl) +
          ' ' + esc(unit) + '.</strong> Ниже показан результат коррекции для каждого компонента, для которого в проекте есть применимое правило.</div>';
        if (state.renalCrcl.egfr) body += '<div class="alert">' + esc(state.renalCrcl.note) + '</div>';
      }
    } else {
      body += '<p class="hint">Стандартные дозы приведены для взрослых с сохранной функцией почек.</p>';
    }
    definition.components.forEach(component => {
      if (component.type === "choice") {
        const value = selected.choices[component.key] || "";
        const isOptional = !!component.optional;
        body += '<div class="field"><label for="scheme-choice-' + esc(component.key) + '">' + esc(component.label) + (isOptional ? ' (необязательно)' : '') + '</label><select id="scheme-choice-' + esc(component.key) + '" data-scheme-choice="' + esc(component.key) + '">';
        body += renalOption("", isOptional ? "Не добавлять" : "Выберите препарат", value);
        component.options.forEach(id => {
          const entry = window.LocalDoseEngine.getDrug(localDoseData,id);
          body += renalOption(id, entry ? entry.name : id, value);
        });
        body += '</select></div>';
        if (value) body += renderDrugDose(component,value);
      } else if (component.type === "combination") {
        body += renderCombinationDose(component);
      } else if (component.type === "drug") {
        if (component.optional) {
          const checked = !!selected.optional[component.key];
          const entry = window.LocalDoseEngine.getDrug(localDoseData,component.id);
          body += '<div class="choices"><label class="choice"><input type="checkbox" data-scheme-optional="' + esc(component.key) + '"' +
            (checked ? ' checked' : '') + '><span>Добавить как необязательный компонент: ' + esc(entry ? entry.name : component.id) + '</span></label></div>';
          if (checked) body += renderDrugDose(component,component.id);
        } else {
          body += renderDrugDose(component,component.id);
        }
      } else {
        if (!component.optional) {
          const specificNote = localDoseData.notListed && localDoseData.notListed[component.label];
          body += '<div class="scheme"><h3>' + esc(component.label) + '</h3><div class="alert">' + esc(specificNote || component.note) + '</div></div>';
        } else {
          body += '<div class="alert">' + esc(component.label + ": " + component.note) + '</div>';
        }
      }
    });
    const addons = selected.addOns || [];
    const applicableAddons = addons.filter(addon => {
      if (!/цефалоспориновым вариантам/i.test(addon.title)) return true;
      return /^(Цефазолин|Цефотаксим|Цефтриаксон|Цефепим|Цефтазидим|Цефтаролин)/i.test(selected.item);
    });
    if (applicableAddons.length) {
      body += '<div class="field-group"><h3>Условные дополнения по СКАТ</h3><p class="hint">Отметьте только те компоненты, которые действительно показаны в выбранной клинической ситуации.</p>';
      applicableAddons.forEach(addon => {
        const definition = window.LocalDoseEngine.resolveScheme(addon.item);
        const first = definition.components[0];
        if (definition.components.length !== 1 || !first || first.type !== "drug") {
          body += '<div class="alert">' + esc(addon.title + ": " + addon.item + ". Компонент требует отдельного выбора; автоматическое добавление не выполняется.") + '</div>';
          return;
        }
        const checked = !!selected.addOnsSelected[addon.key];
        const entry = window.LocalDoseEngine.getDrug(localDoseData,first.id);
        body += '<div class="choices"><label class="choice"><input type="checkbox" data-scheme-addon="' + esc(addon.key) + '"' +
          (checked ? ' checked' : '') + '><span>' + esc(addon.title + ": " + (entry ? entry.name : addon.item)) + '</span></label></div>';
        if (checked) body += renderDrugDose({key:addon.key},first.id);
      });
      body += '</div>';
    } else if (addons.length) {
      body += '<div class="alert">Условное дополнение из этой ветви не применяется к выбранной альтернативе; оператор СКАТ сохраняется только для цефалоспориновых вариантов.</div>';
    }
    if (state.renalError) body += '<div class="alert alert-danger" role="alert">' + esc(state.renalError) + '</div>';
    body += '<div class="alert">Дозировки выше воспроизводят приложение № 4 приказа МОКМЦ № 575. Если препарат или фиксированная комбинация не имеют однозначной строки в таблице, доза не рассчитывается по аналогии.</div>';
    const recalcLabel = state.renalCrcl ? "Изменить параметры / пересчитать по КК" : "Пересчитать по КК";
    panel("Выбранная схема и дозы", "Проверьте состав схемы, лекарственную форму и специальные условия.", body,
      button("Назад к вариантам", "back") + button(recalcLabel, "renal-open", null, true), "Стандартные дозы");
  }

  function captureRenalForm() {
    const f = state.renalForm || (state.renalForm = renalDefaults());
    const val = id => { const el = document.getElementById(id); return el ? el.value : undefined; };
    const isChecked = id => { const el = document.getElementById(id); return !!(el && el.checked); };
    if (f.method === "direct") {
      f.metric = val("renal-metric") || f.metric;
      f.knownValue = val("renal-known") ?? "";
      f.bsa = val("renal-bsa") ?? "";
      f.approximateConfirmed = isChecked("renal-approximate");
    } else {
      if (val("renal-sex") !== undefined) f.sex = val("renal-sex");
      if (val("renal-age") !== undefined) f.age = val("renal-age");
      if (val("renal-weight") !== undefined) f.weightKg = val("renal-weight");
      if (val("renal-creatinine") !== undefined) f.creatinine = val("renal-creatinine");
      if (val("renal-creatinine-unit") !== undefined) f.creatinineUnit = val("renal-creatinine-unit");
      f.bsa = val("renal-bsa") ?? "";
    }
    f.stable = isChecked("renal-stable");
    f.dialysis = isChecked("renal-dialysis");
    return f;
  }

  function renderRenal() {
    const form = state.renalForm || (state.renalForm = renalDefaults());
    const selected = state.selectedScheme;
    let body = '<div class="scheme"><p class="line-label">Выбранная схема</p><p>' + esc(selected ? selected.item : "") + '</p></div>';
    body += '<div class="choices">' + button("Рассчитать КК + СКФ", "renal-method", "cg", form.method === "cg") +
      button("Ввести готовый КК / СКФ", "renal-method", "direct", form.method === "direct") + '</div>';
    if (form.method === "direct") {
      body += '<div class="field-grid">';
      body += '<div class="field"><label for="renal-metric">Показатель</label><select id="renal-metric">' +
        renalOption("egfr_indexed","СКФ, мл/мин/1,73 м²",form.metric) +
        renalOption("egfr_absolute","Абсолютная СКФ, мл/мин",form.metric) +
        renalOption("crcl","КК, мл/мин",form.metric) + '</select></div>';
      body += '<div class="field"><label for="renal-known">Значение КК / СКФ</label><input id="renal-known" type="number" min="0" step="any" inputmode="decimal" value="' + esc(form.knownValue) + '"></div>';
      body += '<div class="field"><label for="renal-bsa">Площадь поверхности тела, м² (только для индексированной СКФ, необязательно)</label><input id="renal-bsa" type="number" min="0.01" step="any" inputmode="decimal" value="' + esc(form.bsa) + '"></div></div>';
      body += '<div class="choices">' + checkboxState("renal-approximate","При обычном телосложении допускаю приближение КК ≈ СКФ без пересчёта на площадь тела",form.approximateConfirmed) + '</div>';
      body += '<p class="hint">При известной площади тела СКФ пересчитывается: СКФ × площадь тела / 1,73. Для препаратов с высоким риском токсичности и при пограничных значениях уточняйте КК.</p>';
    } else {
    body += '<div class="field-grid">';
    body += '<div class="field"><label for="renal-sex">Пол для формулы</label><select id="renal-sex">' + renalOption("", "Выберите пол", form.sex) + renalOption("male", "Мужской", form.sex) + renalOption("female", "Женский", form.sex) + '</select></div>';
    body += '<div class="field"><label for="renal-age">Возраст, лет</label><input id="renal-age" type="number" min="18" max="120" step="1" inputmode="numeric" value="' + esc(form.age) + '"></div>';
    body += '<div class="field"><label for="renal-weight">Масса для Cockcroft–Gault, кг</label><input id="renal-weight" type="number" min="1" max="400" step="any" inputmode="decimal" value="' + esc(form.weightKg) + '"></div>';
    body += '<div class="field"><label for="renal-creatinine">Креатинин</label><input id="renal-creatinine" type="number" min="0.01" step="any" inputmode="decimal" value="' + esc(form.creatinine) + '"></div>';
    body += '<div class="field"><label for="renal-creatinine-unit">Единицы креатинина</label><select id="renal-creatinine-unit">' + renalOption("", "Выберите единицы", form.creatinineUnit) + renalOption("umol", "мкмоль/л", form.creatinineUnit) + renalOption("mgdl", "мг/дл", form.creatinineUnit) + '</select></div>';
    body += '<div class="field"><label for="renal-bsa">Площадь поверхности тела, м² (необязательно)</label><input id="renal-bsa" type="number" min="0.01" step="any" inputmode="decimal" value="' + esc(form.bsa || "") + '"></div>';
    body += '</div>';
    }
    body += '<div class="choices">' + checkboxState("renal-stable", "Креатинин стабилен; нет ОПП/динамического изменения", form.stable) +
      checkboxState("renal-dialysis", "Пациент получает диализ или другую ЗПТ", form.dialysis) + '</div>';
    if (form.method === "cg") body += '<p class="hint">Массу для формулы выбирает врач. Калькулятор не определяет автоматически фактическую, идеальную или скорректированную массу.</p>';
    body += '<p class="hint">Коррекция при нестабильном креатинине и ЗПТ запрещена.</p>';
    if (state.renalError) body += '<div class="alert alert-danger" role="alert">' + esc(state.renalError) + '</div>';
    panel("Пересчёт доз по КК / СКФ", "Введите параметры пациента. После расчёта вернётесь к дозам выбранной схемы.", body,
      button("Назад к дозам", "back") + button("Рассчитать и вернуться к схеме", "renal-calc", null, true), "Коррекция по КК");
  }

  function activeSchemeComponents(definition) {
    const selected = state.selectedScheme;
    const active = [];
    const missing = [];
    definition.components.forEach(component => {
      if (component.type === "unresolved") {
        if (!component.optional) active.push({component,id:null});
        return;
      }
      if (component.type === "combination") {
        if (component.optional && !selected.optional[component.key]) return;
        component.parts.forEach((id,index) => active.push({component:{key:component.key + "_" + index},id}));
        return;
      }
      if (component.type === "drug") {
        if (component.optional && !selected.optional[component.key]) return;
        active.push({component,id:component.id});
        return;
      }
      const id = selected.choices[component.key] || "";
      if (!id) {
        if (!component.optional) missing.push(component.label);
        return;
      }
      active.push({component,id});
    });
    (selected.addOns || []).forEach(addon => {
      if (!selected.addOnsSelected[addon.key]) return;
      const addonDefinition = window.LocalDoseEngine.resolveScheme(addon.item);
      const component = addonDefinition.components[0];
      if (addonDefinition.components.length === 1 && component && component.type === "drug") {
        active.push({component:Object.assign({},component,{key:addon.key}),id:component.id});
      } else {
        active.push({component:{key:addon.key,label:addon.item,note:"Условное дополнение не имеет однозначной дозировочной привязки."},id:null});
      }
    });
    return {active,missing};
  }

  function calculateSchemeRenalAdjustments(kidneyFunction) {
    const definition = selectedSchemeDefinition();
    const active = activeSchemeComponents(definition);
    const adjustments = {};
    active.active.forEach(({component,id}) => {
      if (!id) {
        adjustments[component.key] = {
          kind:"manual", title:"Доза компонента не определена",
          lines:[component.note || "В приложении № 4 нет однозначной дозировки для этого компонента."],
          warnings:["КК рассчитан, но дозировка не выводится."]
        };
        return;
      }
      const entry = window.LocalDoseEngine.getDrug(localDoseData,id);
      if (!entry) {
        adjustments[component.key] = {kind:"manual",title:"Нет локальной дозировки",lines:["В приложении № 4 нет однозначной стандартной дозировки для выбранного наименования."],warnings:[]};
        return;
      }
      if (!entry.renalId) {
        adjustments[component.key] = {kind:"manual",title:"Автоматическая коррекция не предусмотрена",lines:["КК рассчитан, но для этого препарата/исходного режима нет подтверждённого правила коррекции, применимого к дозе приложения № 4. Требуется ручной подбор."],warnings:[]};
        return;
      }
      const renal = entry.renalOptions || {};
      if (renal.requiresConfirmation && !state.selectedScheme.confirmations[component.key]) {
        adjustments[component.key] = {kind:"manual",title:"Исходный режим не подтверждён",lines:[renal.confirmationLabel || "Подтвердите исходную форму/режим на экране выбранной схемы."],warnings:[]};
        return;
      }
      if (renal.requiresRegimenChoice && !state.selectedScheme.regimens[component.key]) {
        adjustments[component.key] = {kind:"manual",title:"Исходный режим не выбран",lines:["Выберите точный исходный режим на экране выбранной схемы."],warnings:[]};
        return;
      }
      const options = Object.assign({},renal);
      delete options.requiresConfirmation;
      delete options.confirmationLabel;
      delete options.requiresRegimenChoice;
      delete options.regimens;
      if (renal.requiresConfirmation) {
        if (/1:1/.test(renal.confirmationLabel || "")) options.ratioConfirmed = true;
        else options.regimenConfirmed = true;
      }
      if (renal.requiresRegimenChoice) options.regimen = state.selectedScheme.regimens[component.key];
      if (state.renalCrcl && state.renalCrcl.egfr && entry.renalId === "colistimethate") {
        adjustments[component.key] = {kind:"manual",title:"Уточните КК для колистиметата натрия",lines:["Для этого препарата приближённая подстановка СКФ не используется."],warnings:["Требуется индивидуальный подбор режима."]};
        return;
      }
      const renalDrug = renalData.drugs.find(x => x.id === entry.renalId);
      const metric = window.RenalDoseEngine.selectRenalMetric(renalDrug,kidneyFunction);
      if (!metric.ok) {
        adjustments[component.key] = {kind:"manual",title:"Показатель для этой инструкции не рассчитан",lines:[metric.error],warnings:[]};
        return;
      }
      const result = window.RenalDoseEngine.calculateDose(renalData,entry.renalId,metric.value,options);
      if (metric.basis === "egfr_indexed_mdrd" || metric.basis === "egfr_absolute_mdrd") {
        const rewrite = value => String(value).replace(/КК/g,"СКФ MDRD");
        result.title = rewrite(result.title);
        result.lines = (result.lines || []).map(rewrite);
        result.warnings = (result.warnings || []).map(rewrite);
        result.warnings.push("Пороговые значения применены к СКФ MDRD в " + metric.unit + " согласно привязке инструкции препарата.");
      }
      if (state.renalCrcl && state.renalCrcl.egfr && (result.kind === "automatic" || result.kind === "conditional")) {
        result.kind = "conditional";
        result.warnings = (result.warnings || []).concat("Расчёт по СКФ вместо КК условный; при близости к порогу дозировки уточните КК.");
      }
      adjustments[component.key] = result;
    });
    return adjustments;
  }
  function render() {
    if (!model || !renalData || !localDoseData) { panel("Загрузка модели", "Загружаю дерево решений и дозировочную базу.", "", ""); return; }
    switch (state.screen) {
      case "home": renderHome(); break;
      case "setting": renderSetting(); break;
      case "community": renderCommunity(); break;
      case "nosocomial": renderNosocomial(); break;
      case "manualGroup": renderManualGroup(); break;
      case "local": renderLocal(); break;
      case "candida": renderCandida(); break;
      case "result": renderResult(); break;
      case "scheme": renderScheme(); break;
      case "renal": renderRenal(); break;
      default: renderHome();
    }
  }
  function radioValue(name) { const n = app.querySelector('input[name="' + name + '"]:checked'); return n ? n.value : ""; }
  function checked(id) { const n = document.getElementById(id); return !!(n && n.checked); }
  function selectedCheckboxes(prefix, length, values) {
    const out = [];
    for (let i=0;i<length;i++) if (checked(prefix + i)) out.push(values[i]);
    return out;
  }
  function enterRoute() {
    const loc = state.localization, group = state.group;
    const needsLocal =
      (loc === "SEP" && ["I","II","IIIa"].includes(group)) ||
      (loc === "UTI" && ["I","II","IIIa"].includes(group)) ||
      (loc === "SSTI" && ["I","II"].includes(group)) ||
      (loc === "LRT" && ["I","II"].includes(group)) ||
      (loc === "IAI" && group === "IIIb");
    if (needsLocal) go("local");
    else if (group === "IIIb") go("candida");
    else go("result");
  }
  function handleCommunityNext() {
    const factors = model.stratification.community.factors;
    const risks = selectedCheckboxes("community-risk-", factors.length, factors.map(x => x.value));
    const pneumo = checked("community-pneumo-risk");
    const unknown = checked("community-unknown");
    const reviewed = checked("community-reviewed");
    if (!reviewed && !unknown && risks.length === 0 && !pneumo) { alert("Подтвердите оценку факторов риска или отметьте неизвестный фактор."); return; }
    state.answers.communityRisks = risks;
    state.answers.pneumococcusRisk = pneumo;
    const result = window.ABXEngine.classifyCommunity({risks, pneumococcusRisk:pneumo, localization:state.localization, unknown, reviewed});
    if (result.manual) { state.manualReason = result.reason; go("manualGroup"); return; }
    state.group = result.group;
    enterRoute();
  }
  function handleNosocomialNext() {
    const priorABT = radioValue("prior-abt");
    const icuRaw = document.getElementById("days-icu").value;
    const wardRaw = document.getElementById("days-ward").value;
    if (!priorABT || icuRaw === "" || wardRaw === "") { alert("Заполните сведения об АБТ и длительности пребывания."); return; }
    const carbRFactors = model.stratification.nosocomial.carbRFactors;
    const mrsaFactors = model.stratification.nosocomial.mrsaFactors;
    const pseudoFactors = model.stratification.nosocomial.pseudomonasFactors;
    const carbR = selectedCheckboxes("carbr-", carbRFactors.length, carbRFactors);
    const mrsa = selectedCheckboxes("mrsa-risk-", mrsaFactors.length, mrsaFactors);
    const pseudomonas = selectedCheckboxes("pseudo-risk-", pseudoFactors.length, pseudoFactors);
    const unknown = checked("hospital-unknown");
    const reviewed = checked("hospital-reviewed");
    if (!reviewed && !unknown && !carbR.length && !mrsa.length && !pseudomonas.length) { alert("Подтвердите оценку факторов риска или отметьте неизвестный фактор."); return; }
    const result = window.ABXEngine.classifyNosocomial({
      priorABT, daysICU:Number(icuRaw), daysWard:Number(wardRaw), carbR, mrsa, pseudomonas, unknown, reviewed
    });
    state.answers.carbR = carbR;
    state.answers.mrsaRiskFactors = mrsa;
    state.answers.pseudomonasRiskFactors = pseudomonas;
    state.answers.mrsa = mrsa.length ? "yes" : (unknown ? "unknown" : "no");
    if (result.manual) { state.manualReason = result.reason; go("manualGroup"); return; }
    state.group = result.group;
    enterRoute();
  }
  function handleLocalNext() {
    const a = state.answers;
    if (state.localization === "SEP" && state.group === "I") {
      a.focus = radioValue("sep-focus"); a.anaerobic = checked("sep-anaerobic");
      if (!a.focus) { alert("Выберите предполагаемый первичный очаг или укажите, что он не определён."); return; }
    }
    if ((state.localization === "SEP" || state.localization === "UTI") && state.group === "II") {
      a.urosepsis = radioValue("urosepsis"); a.shock = radioValue("shock");
      if (!a.urosepsis || !a.shock) { alert("Ответьте на оба вопроса."); return; }
    }
    if (state.localization === "SEP" && state.group === "IIIa") { a.sepUti = checked("sep-uti"); a.sepTige = checked("sep-tige"); }
    if (state.localization === "UTI" && (state.group === "I" || state.group === "IIIa")) {
      a.utiForm = radioValue("uti-form"); if (!a.utiForm) { alert("Выберите форму инфекции."); return; }
    }
    if (state.localization === "SSTI" && (state.group === "I" || state.group === "II")) {
      a.sstiForm = radioValue("ssti-form"); if (!a.sstiForm) { alert("Выберите клиническую форму."); return; }
      if (state.group === "I") { a.betaAllergy = radioValue("beta-allergy"); if (!a.betaAllergy) { alert("Укажите статус аллергии на бета-лактамы."); return; } }
    }
    if (state.localization === "LRT" && (state.group === "I" || state.group === "II")) {
      a.pneumoniaSeverity = radioValue("pneumonia-severity"); if (!a.pneumoniaSeverity) { alert("Выберите тяжесть течения."); return; }
      if (state.group === "II") { a.shock = radioValue("shock"); if (!a.shock) { alert("Укажите наличие септического шока."); return; } }
    }
    if (state.localization === "IAI" && state.group === "IIIb") { a.efaecium = radioValue("efaecium"); if (!a.efaecium) { alert("Укажите наличие риска Enterococcus faecium."); return; } }
    if (state.group === "IIIb") go("candida"); else go("result");
  }
  function handleCandidaNext() {
    state.answers.candidaConfirm = radioValue("candida-confirm");
    state.answers.candidaState = radioValue("candida-state");
    if (!state.answers.candidaConfirm) { alert("Укажите результат клинической оценки критериев IV типа."); return; }
    if (state.answers.candidaConfirm === "yes" && !state.answers.candidaState) { alert("Укажите клиническое состояние для выбора локально допустимого препарата."); return; }
    go("result");
  }
  app.addEventListener("change", event => {
    const input = event.target;
    if (!input) return;
    if (input.hasAttribute && input.hasAttribute("data-scheme-choice")) {
      const key = input.getAttribute("data-scheme-choice");
      state.selectedScheme.choices[key] = input.value;
      state.renalCrcl = null;
      state.renalAdjustments = null;
      state.renalError = "";
      render();
      return;
    }
    if (input.hasAttribute && input.hasAttribute("data-scheme-optional")) {
      const key = input.getAttribute("data-scheme-optional");
      state.selectedScheme.optional[key] = !!input.checked;
      state.renalCrcl = null;
      state.renalAdjustments = null;
      state.renalError = "";
      render();
      return;
    }
    if (input.hasAttribute && input.hasAttribute("data-scheme-addon")) {
      const key = input.getAttribute("data-scheme-addon");
      state.selectedScheme.addOnsSelected[key] = !!input.checked;
      state.renalCrcl = null;
      state.renalAdjustments = null;
      state.renalError = "";
      render();
      return;
    }
    if (input.hasAttribute && input.hasAttribute("data-scheme-confirm")) {
      const key = input.getAttribute("data-scheme-confirm");
      state.selectedScheme.confirmations[key] = !!input.checked;
      state.renalCrcl = null;
      state.renalAdjustments = null;
      state.renalError = "";
      render();
      return;
    }
    if (input.hasAttribute && input.hasAttribute("data-scheme-regimen")) {
      const key = input.getAttribute("data-scheme-regimen");
      state.selectedScheme.regimens[key] = input.value;
      state.renalCrcl = null;
      state.renalAdjustments = null;
      state.renalError = "";
      render();
      return;
    }
    if (!input || input.getAttribute("data-auto") !== "true") return;
    if (state.localization === "UTI" && (state.group === "I" || state.group === "IIIa") && input.name === "uti-form") {
      state.answers.utiForm = input.value;
      go("result");
    } else if (state.localization === "SSTI" && state.group === "II" && input.name === "ssti-form") {
      state.answers.sstiForm = input.value;
      go("result");
    } else if (state.localization === "LRT" && state.group === "I" && input.name === "pneumonia-severity") {
      state.answers.pneumoniaSeverity = input.value;
      go("result");
    } else if (state.localization === "IAI" && state.group === "IIIb" && input.name === "efaecium") {
      state.answers.efaecium = input.value;
      go("candida");
    }
  });
  app.addEventListener("click", event => {
    const target = event.target.closest("[data-action]"); if (!target) return;
    const action = target.getAttribute("data-action"), value = target.getAttribute("data-value");
    if (action === "back") return back();
    if (action === "home") return reset();
    if (action === "localization") { state.localization = value; state.answers = {}; return go("setting"); }
    if (action === "other-localization") { panel("Маршрут не найден", "В первой версии реализованы только пять локализаций.", '<div class="alert">Не подбирайте антибиотик по аналогии с другой локализацией.</div>', button("На главную", "home", null, true), stepNumber()); return; }
    if (action === "setting") { state.setting = value; return go(value === "community" ? "community" : "nosocomial"); }
    if (action === "community-next") return handleCommunityNext();
    if (action === "nosocomial-next") return handleNosocomialNext();
    if (action === "manual-group") { state.group = value; return enterRoute(); }
    if (action === "local-next") return handleLocalNext();
    if (action === "candida-next") return handleCandidaNext();
    if (action === "select-scheme") {
      const indices = String(value||"").split("|").map(Number);
      const result = window.ABXEngine.getRecommendations(model,state.localization,state.group,state.answers);
      const card = result.cards[indices[0]], item = card && card.items[indices[1]];
      if (!card || item == null) return;
      const addOns = result.cards.filter(x => x.kind === "conditional").flatMap((x,addOnCardIndex) =>
        x.items.map((addOnItem,addOnItemIndex) => ({
          title:x.title,item:addOnItem,key:"addon_" + addOnCardIndex + "_" + addOnItemIndex
        }))
      );
      state.selectedScheme = {cardTitle:card.title,item,kind:card.kind||"base",choices:{},optional:{},confirmations:{},regimens:{},addOns,addOnsSelected:{}};
      window.LocalDoseEngine.resolveScheme(item).components.forEach(component => {
        if (component.type === "choice" && component.defaultValue) {
          state.selectedScheme.choices[component.key] = component.defaultValue;
        }
      });
      state.renalCrcl = null;
      state.renalAdjustments = null;
      state.renalError = "";
      return go("scheme");
    }
    if (action === "renal-open") {
      const definition = selectedSchemeDefinition();
      const active = activeSchemeComponents(definition);
      const regimenMissing = active.active.filter(x => {
        if (!x.id) return false;
        const entry = window.LocalDoseEngine.getDrug(localDoseData,x.id);
        const renal = entry && entry.renalOptions || {};
        return renal.requiresRegimenChoice && !state.selectedScheme.regimens[x.component.key];
      }).map(x => {
        const entry = window.LocalDoseEngine.getDrug(localDoseData,x.id);
        return entry ? entry.name : x.id;
      });
      if (active.missing.length || regimenMissing.length) {
        const missing = active.missing.concat(regimenMissing.map(x => x + " — исходный режим"));
        state.renalError = "Сначала уточните: " + missing.join(", ") + ".";
        return render();
      }
      state.renalForm = state.renalForm || renalDefaults();
      state.renalError = "";
      return go("renal");
    }
    if (action === "renal-method") {
      if (!["cg","direct"].includes(value)) return;
      const form = captureRenalForm();
      form.method = value;
      state.renalError = "";
      return render();
    }
    if (action === "renal-calc") {
      const form = captureRenalForm();
      const crcl = form.method === "direct" ? window.RenalDoseEngine.acceptKnownRenalFunction({
        metric:form.metric,value:form.knownValue,bsa:form.bsa,approximateConfirmed:form.approximateConfirmed,
        stable:form.stable,dialysis:form.dialysis
      }) : window.RenalDoseEngine.calculateCockcroftGault({
        sex:form.sex, age:Number(form.age), weightKg:Number(form.weightKg),
        creatinine:Number(form.creatinine), creatinineUnit:form.creatinineUnit,bsa:form.bsa,
        stable:form.stable, dialysis:form.dialysis
      });
      if (!crcl.ok) { state.renalError = crcl.error; return render(); }
      state.renalCrcl = crcl;
      state.renalAdjustments = calculateSchemeRenalAdjustments(crcl);
      state.renalError = "";
      state.screen = "scheme";
      if (history.length && history[history.length-1] === "scheme") history.pop();
      return render();
    }
  });
  homeBtn.addEventListener("click", reset);
  Promise.all([
    fetch(DATA_URL).then(response => { if (!response.ok) throw new Error("decision-tree: HTTP " + response.status); return response.json(); }),
    fetch("data/renal-dosing-v1.json?v=20261207-7").then(response => { if (!response.ok) throw new Error("renal-dosing: HTTP " + response.status); return response.json(); }),
    fetch("data/local-standard-doses-v1.json?v=20261207-7").then(response => { if (!response.ok) throw new Error("local-standard-doses: HTTP " + response.status); return response.json(); })
  ]).then(([json,doses,localDoses]) => { model = json; renalData = doses; localDoseData = localDoses; reset(); })
    .catch(error => { app.innerHTML = '<div class="panel"><h2>Не удалось загрузить данные</h2><p class="hint">Проверьте доступность дерева решений и локальной дозировочной базы.</p><div class="alert alert-danger">' + esc(error.message) + '</div></div>'; });
})();