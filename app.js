(() => {
  "use strict";
  const app = document.getElementById("app");
  const homeBtn = document.getElementById("homeBtn");
  const {ABXEngine,LocalDoseEngine,RenalDoseEngine,SchemeEngine,Presentation} = window;
  const CACHE_TOKEN = "20261207-13";
  let model = null;
  let renalData = null;
  let localDoseData = null;
  let regimenData = null;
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
    return {method:"cg",metric:"egfr_indexed",knownValue:"",sex:"",age:"",weightKg:"",creatinine:""};
  }
  function reset() {
    if (!model) return;
    history = [];
    state = {screen:"home", answers:{}, renalForm:renalDefaults()};
    render();
  }
  function stepNumber() {
    if (state.screen === "home") return "Локализация";
    if (["setting", "community", "nosocomial"].includes(state.screen)) return "Стратификация";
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
    panel("Выберите локализацию инфекции", "", body, "", stepNumber());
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
    body += '</div>';
    panel("Факторы риска внебольничной инфекции", "При наличии отмеченного фактора выбирается тип II. Если ничего не отмечено, выбирается тип I.", body,
      button("Назад", "back") + button("Продолжить", "community-next", null, true), stepNumber());
  }
  function renderNosocomial() {
    let body = radioGroup("prior-abt", "АБТ или антибактериальная профилактика в текущую госпитализацию более 24 часов?", [
      {value:"yes", label:"Да, более 24 часов"},
      {value:"no", label:"Нет или не более 24 часов"}
    ]);
    body += '<p><strong>Факторы риска Carb-R</strong></p><div class="choices">';
    const {icuDaysAtLeast, hospitalDaysAtLeast} = model.stratification.nosocomial.durationCriterion;
    body += checkbox("prolonged-stay", icuDaysAtLeast + "+ дней в ОРИТ / " + hospitalDaysAtLeast + "+ дней в стационаре",
      "Отметьте, если выполнено хотя бы одно условие. Общий срок в стационаре включает дни в ОРИТ.");
    model.stratification.nosocomial.carbRFactors.forEach((x, i) => { body += checkbox("carbr-" + i, x); });
    body += '</div><details class="field"><summary>Факторы риска MRSA</summary><div class="choices">';
    model.stratification.nosocomial.mrsaFactors.forEach((x, i) => { body += checkbox("mrsa-risk-" + i, x); });
    body += '</div></details><details class="field"><summary>Факторы риска Pseudomonas aeruginosa</summary><div class="choices">';
    model.stratification.nosocomial.pseudomonasFactors.forEach((x, i) => { body += checkbox("pseudo-risk-" + i, x); });
    body += '</div></details>';
    panel("Стратификация нозокомиальной инфекции", "При выявлении фактора риска Carb-R, MRSA или Pseudomonas пациент относится к IIIb типу по разделу 8 СКАТ. Большинство факторов имеет низкую специфичность: учитывайте клинический контекст. При отмеченном критерии длительности выбирается тип IIIb по согласованному локальному правилу.", body,
      button("Назад", "back") + button("Определить тип", "nosocomial-next", null, true), stepNumber());
  }
  function renderLocal() {
    const loc = state.localization, group = state.group;
    let body = '';
    if (loc === "SEP" && group === "I") {
      body += radioGroup("sep-focus", "Предполагаемый первичный очаг", [
        {value:"skin", label:"Кожа, мягкие ткани или ангиогенный очаг"},
        {value:"resp_uro_abd", label:"Бронхолёгочный, урогенитальный, гинекологический или абдоминальный"},
        {value:"undetermined", label:"Очаг не определён"}
      ]);
      body += '<div class="choices">' + checkbox("sep-anaerobic", "Требуется анаэробное покрытие", "Метронидазол ± только к цефалоспориновым вариантам; не добавлять автоматически к альтернативам.") + '</div>';
    } else if (loc === "SEP" && group === "II") {
      body += radioGroup("urosepsis", "Есть предполагаемый уросепсис?", [{value:"yes",label:"Да"},{value:"no",label:"Нет"}]);
      body += radioGroup("shock", "Есть септический шок?", [{value:"yes",label:"Да"},{value:"no",label:"Нет"}]);
    } else if (loc === "SEP" && group === "IIIa") {
      body += '<p><strong>Условные дополнения по локализации</strong></p><div class="choices">' +
        checkbox("sep-uti", "Инфекция мочевыводящих путей — фосфомицин") +
        checkbox("sep-tige", "Инфекция кожи/мягких тканей, абдоминальная инфекция или ИОХВ — тигециклин") + '</div>';
    } else if (loc === "UTI" && (group === "I" || group === "IIIa")) {
      body += radioGroup("uti-form", "Форма инфекции", [{value:"other",label:"Пиелонефрит / осложнённая инфекция / другая форма"},{value:"cystitis",label:"Цистит или уретрит без пиелонефрита и системной инфекции"}], true);
    } else if (loc === "UTI" && group === "II") {
      body += radioGroup("urosepsis", "Есть уросепсис?", [{value:"yes",label:"Да"},{value:"no",label:"Нет"}]);
      body += radioGroup("shock", "Есть септический шок?", [{value:"yes",label:"Да"},{value:"no",label:"Нет"}]);
    } else if (loc === "SSTI" && (group === "I" || group === "II")) {
      body += radioGroup("ssti-form", "Клиническая форма", [{value:"general",label:"Инфекция кожи/мягких тканей без рожи и некротического процесса"},{value:"erysipelas",label:"Рожа"},{value:"necrotizing",label:"Некротическая инфекция"}], group === "II");
      if (group === "I") body += radioGroup("beta-allergy", "Аллергия на бета-лактамы?", [{value:"yes",label:"Да"},{value:"no",label:"Нет"}]);
    } else if (loc === "LRT" && (group === "I" || group === "II")) {
      body += radioGroup("pneumonia-severity", "Тяжесть внебольничной пневмонии", [{value:"nonsevere",label:"Нетяжёлое течение"},{value:"severe",label:"Тяжёлое течение"}], group === "I");
      if (group === "II") body += radioGroup("shock", "Есть септический шок?", [{value:"yes",label:"Да"},{value:"no",label:"Нет"}]);
    } else if (loc === "IAI" && group === "IIIb") {
      body += radioGroup("efaecium", "Есть риск Enterococcus faecium?", [{value:"yes",label:"Да"},{value:"no",label:"Нет"}], true);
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
    body += radioGroup("candida-confirm", "После клинической оценки критерии IV типа выполнены?", [{value:"yes",label:"Да"},{value:"no",label:"Нет"}]);
    body += radioGroup("candida-state", "Если IV тип подтверждён, состояние пациента", [
      {value:"stable",label:"Стабильное состояние, предшествующих азолов не было"},
      {value:"severe",label:"Тяжёлое состояние и/или предшествующие азолы и/или Candida non-albicans"}
    ]);
    panel("Дополнительная оценка инвазивного кандидоза", "Эта ветвь не заменяет клиническое решение о показаниях к упреждающей антифунгальной терапии.", body,
      button("Назад", "back") + button("К результату", "candida-next", null, true), stepNumber());
  }
  function renderResult() {
    const route = model.routes[state.localization];
    const result = ABXEngine.getRecommendations(model, state.localization, state.group, state.answers);
    const settingLabel = state.setting === "community" ? "внебольничная" : "нозокомиальная";
    let body = '<div class="scheme"><p class="line-label">Пройденный маршрут</p><p>' + esc(route.title) + ' → ' + settingLabel + ' инфекция → тип ' + esc(state.group) + '</p></div>';
    if (!result.cards.length) body += '<div class="alert alert-danger">Для выбранных условий нет готового варианта в отфильтрованном наборе. Не подбирайте препарат автоматически.</div>';
    result.cards.forEach((c, cardIndex) => {
      body += '<div class="scheme"><h3>' + esc(Presentation.cardTitle(c.titleCode)) + '</h3>';
      if (c.kind === "conditional") {
        body += '<p class="hint">Условное дополнение. Его можно включить после выбора базовой схемы.</p><ul>' +
          c.regimenIds.map(id => '<li>' + esc(Presentation.regimenLabel(regimenData,id)) + '</li>').join('') + '</ul>';
      } else {
        body += '<div class="choices">';
        c.regimenIds.forEach((id, itemIndex) => {
          body += choiceButton(Presentation.regimenLabel(regimenData,id), "select-scheme", cardIndex + "|" + itemIndex, "Посмотреть стандартные дозы и условия коррекции по КК");
        });
        body += '</div>';
      }
      body += '</div>';
    });
    result.notes.forEach(note => {
      const copy = Presentation.routeNote(note,model);
      if (copy) body += '<div class="alert">' + esc(copy) + '</div>';
    });
    if (result.cards.length) body += '<div class="alert">Выберите конкретный вариант схемы. На следующем экране будут показаны стандартные дозы из приложения № 4 приказа МОКМЦ № 575. Коррекция по КК выполняется отдельно и только для поддерживаемых режимов.</div>';
    body += '<p class="hint">Источник маршрута: ' + esc(route.source || model.source.routeAuthority) + '. Локальный фильтр: приказ МОКМЦ № 575, стр. ' + esc(model.source.mokmcPages[state.localization]) + '.</p>';
    panel("Результат", "Выберите один из вариантов эмпирической антибиотикотерапии.", body,
      button("Назад", "back") + button("Начать заново", "home"), stepNumber());
  }

  function renalOption(value, label, selected) {
    return '<option value="' + esc(value) + '"' + (selected === value ? ' selected' : '') + '>' + esc(label) + '</option>';
  }

  function inspectScheme() {
    return SchemeEngine.inspectSelection(regimenData,localDoseData,state.selectedScheme);
  }

  function renderDrugDose(component, drugId, embedded) {
    const entry = LocalDoseEngine.getDrug(localDoseData, drugId);
    const result = state.renalAdjustments?.[component.key];
    const open = embedded ? '<div class="field-group">' : '<div class="scheme">';
    if (!entry) {
      const label = Presentation.componentLabel(regimenData,state.selectedScheme.regimenId,component.key);
      return open + (embedded ? '<p class="line-label">' + esc(label) + '</p>' : '<h3>' + esc(label) + '</h3>') +
        '<div class="alert">' + esc(Presentation.unresolvedNote(component,localDoseData)) + '</div></div>';
    }
    let html = open + (embedded ? '<p class="line-label">' + esc(entry.name) + '</p>' : '<h3>' + esc(entry.name) + '</h3>') +
      '<p class="line-label">Стандартная доза по локальному приказу</p><p>' + esc(entry.sourceDoseQuote) + '</p>' +
      '<p class="hint">Приложение № 4 приказа МОКМЦ № 575, стр. ' + esc(entry.page) + '.</p>';
    if (entry.note) html += '<div class="alert">' + esc(entry.note) + '</div>';
    const renalEntry = renalData.drugs.find(drug => drug.id === entry.renalId);
    if (!result && renalEntry?.rule === "blocked_conflict") {
      html += '<div class="alert">' + esc(renalEntry.note) + '</div>';
    }
    if (result) {
      const adjustment = Presentation.adjustmentView(result,localDoseData,renalData,regimenData);
      const label = Presentation.correctionLabels[adjustment.kind];
      html += '<div class="field-group"><p class="line-label">' + esc(label) + '</p><strong>' + esc(adjustment.title) + '</strong><ul>' +
        adjustment.lines.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>';
      adjustment.warnings.forEach(w => { html += '<div class="alert">' + esc(w) + '</div>'; });
      html += '</div>';
    }
    const renal = entry.renalOptions || {};
    const key = component.key;
    if (entry.renalId && renal.regimenIds) {
      const selected = state.selectedScheme.regimens[key] || "";
      html += '<div class="field"><label for="scheme-regimen-' + esc(key) + '">Исходный режим для коррекции</label><select id="scheme-regimen-' + esc(key) + '" data-scheme-regimen="' + esc(key) + '">' +
        renalOption("", "Выберите исходный режим", selected) +
        renal.regimenIds.map(id => renalOption(id, renal.regimenLabels[id], selected)).join('') + '</select></div>';
    }
    if (entry.renalId && renal.confirmationType) {
      const checked = !!state.selectedScheme.confirmations[key];
      html += '<div class="choices"><label class="choice"><input type="checkbox" data-scheme-confirm="' + esc(key) + '"' +
        (checked ? ' checked' : '') + '><span>' + esc(Presentation.confirmationLabel(entry)) + '</span></label></div>';
    }
    html += '</div>';
    return html;
  }

  function renderCombinationDose(component) {
    let html = '<div class="scheme"><h3>' + esc(Presentation.componentLabel(regimenData,state.selectedScheme.regimenId,component.key)) + '</h3>' +
      '<p class="hint">Единая комбинированная схема. Дозы компонентов приведены внутри одной схемы; ингибитор не выбирается как самостоятельный антибиотик.</p>';
    component.parts.forEach((id,index) => {
      html += renderDrugDose({key:component.key + "_" + index},id,true);
    });
    return html + '</div>';
  }

  function renderScheme() {
    const selected = state.selectedScheme;
    if (!selected) { state.screen = "result"; return renderResult(); }
    const {definition,addOns} = inspectScheme();
    const cards = ABXEngine.getRecommendations(model,state.localization,state.group,state.answers).cards;
    const card = cards.find(row=>row.id === selected.cardId);
    const regimenId = selected.regimenId;
    let body = '<div class="scheme"><p class="line-label">Выбранный вариант</p><h3>' +
      esc(Presentation.cardTitle(card?.titleCode)) + '</h3><p>' + esc(Presentation.regimenLabel(regimenData,regimenId)) + '</p></div>';
    const note = Presentation.regimenNote(definition.noteCode);
    if (note) body += '<div class="alert">' + esc(note) + '</div>';
    if (state.renalCrcl) {
      const view = Presentation.kidneyFunctionView(state.renalCrcl);
      if (view.egfrMdrd) {
        body += '<div class="alert alert-success"><p><strong>КК Cockcroft–Gault: ' + esc(view.displayCrCl) + ' мл/мин.</strong></p>' +
          '<p><strong>СКФ MDRD: ' + esc(view.egfrMdrd.displayEGFR) + ' мл/мин/1,73 м².</strong></p></div>';
      } else {
        const label = view.formula || "КК Cockcroft–Gault";
        const unit = view.unit || "мл/мин";
        body += '<div class="alert alert-success"><strong>' + esc(label) + ': ' + esc(view.displayCrCl) +
          ' ' + esc(unit) + '.</strong></div>';
      }
    } else {
      body += '<p class="hint">Дозы для сохранной функции почек.</p>';
    }
    definition.components.forEach(component => {
      if (component.type === "choice") {
        const value = LocalDoseEngine.getComponentDrugId(component,selected.choices) || "";
        const isOptional = !!component.optional;
        body += '<div class="field"><label for="scheme-choice-' + esc(component.key) + '">' + esc(Presentation.componentLabel(regimenData,state.selectedScheme.regimenId,component.key)) + (isOptional ? ' (необязательно)' : '') + '</label><select id="scheme-choice-' + esc(component.key) + '" data-scheme-choice="' + esc(component.key) + '">';
        body += renalOption("", isOptional ? "Не добавлять" : "Выберите препарат", value);
        component.options.forEach(id => {
          const entry = LocalDoseEngine.getDrug(localDoseData,id);
          body += renalOption(id, entry ? entry.name : id, value);
        });
        body += '</select></div>';
        if (value) body += renderDrugDose(component,value);
      } else if (component.type === "combination") {
        if (!component.optional || selected.optional[component.key]) body += renderCombinationDose(component);
      } else if (component.type === "drug") {
        if (component.optional) {
          const checked = !!selected.optional[component.key];
          const entry = LocalDoseEngine.getDrug(localDoseData,component.id);
          body += '<div class="choices"><label class="choice"><input type="checkbox" data-scheme-optional="' + esc(component.key) + '"' +
            (checked ? ' checked' : '') + '><span>Добавить как необязательный компонент: ' + esc(entry ? entry.name : component.id) + '</span></label></div>';
          if (checked) body += renderDrugDose(component,component.id);
        } else {
          body += renderDrugDose(component,component.id);
        }
      } else {
        const label = Presentation.componentLabel(regimenData,regimenId,component.key);
        const copy = Presentation.unresolvedNote(component,localDoseData);
        if (!component.optional) {
          body += '<div class="scheme"><h3>' + esc(label) + '</h3><div class="alert">' + esc(copy) + '</div></div>';
        } else {
          body += '<div class="alert">' + esc(label + ": " + copy) + '</div>';
        }
      }
    });
    const applicableAddons = addOns.filter(row=>row.applicable);
    if (applicableAddons.length) {
      body += '<div class="field-group"><h3>Условные дополнения по СКАТ</h3><p class="hint">Отметьте только те компоненты, которые действительно показаны в выбранной клинической ситуации.</p>';
      applicableAddons.forEach(addon => {
        const title = Presentation.cardTitle(cards.find(row=>row.id === addon.cardId)?.titleCode);
        const label = Presentation.regimenLabel(regimenData,addon.regimenId);
        if (!addon.selectable) {
          body += '<div class="alert">' + esc(title + ": " + label + ". Компонент требует отдельного выбора; автоматическое добавление не выполняется.") + '</div>';
          return;
        }
        const checked = !!selected.addOnsSelected[addon.key];
        const entry = LocalDoseEngine.getDrug(localDoseData,addon.drugId);
        body += '<div class="choices"><label class="choice"><input type="checkbox" data-scheme-addon="' + esc(addon.key) + '"' +
          (checked ? ' checked' : '') + '><span>' + esc(title + ": " + (entry ? entry.name : label)) + '</span></label></div>';
        if (checked) body += renderDrugDose({key:addon.key},addon.drugId);
      });
      body += '</div>';
    } else if (addOns.length) {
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
    if (f.method === "direct") {
      f.metric = val("renal-metric") || f.metric;
      f.knownValue = val("renal-known") ?? "";
    } else {
      if (val("renal-sex") !== undefined) f.sex = val("renal-sex");
      if (val("renal-age") !== undefined) f.age = val("renal-age");
      if (val("renal-weight") !== undefined) f.weightKg = val("renal-weight");
      if (val("renal-creatinine") !== undefined) f.creatinine = val("renal-creatinine");
    }
    return f;
  }

  function renderRenal() {
    const form = state.renalForm || (state.renalForm = renalDefaults());
    const selected = state.selectedScheme;
    let body = '<div class="scheme"><p class="line-label">Выбранная схема</p><p>' + esc(selected ? Presentation.regimenLabel(regimenData,selected.regimenId) : "") + '</p></div>';
    body += '<div class="choices">' + button("Рассчитать КК + СКФ", "renal-method", "cg", form.method === "cg") +
      button("Ввести готовый КК / СКФ", "renal-method", "direct", form.method === "direct") + '</div>';
    if (form.method === "direct") {
      body += '<div class="field-grid">';
      body += '<div class="field"><label for="renal-metric">Показатель</label><select id="renal-metric">' +
        renalOption("egfr_indexed",Presentation.renalMetricLabel("egfr_indexed"),form.metric) +
        renalOption("egfr_absolute",Presentation.renalMetricLabel("egfr_absolute"),form.metric) +
        renalOption("crcl",Presentation.renalMetricLabel("crcl"),form.metric) + '</select></div>';
      body += '<div class="field"><label for="renal-known">Значение КК / СКФ</label><input id="renal-known" type="number" min="0" step="any" inputmode="decimal" value="' + esc(form.knownValue) + '"></div></div>';
    } else {
      body += '<div class="field-grid">';
      body += '<div class="field"><label for="renal-sex">Пол</label><select id="renal-sex">' + renalOption("", "Выберите пол", form.sex) + renalOption("male", "Мужской", form.sex) + renalOption("female", "Женский", form.sex) + '</select></div>';
      body += '<div class="field"><label for="renal-age">Возраст, лет</label><input id="renal-age" type="number" min="18" max="120" step="1" inputmode="numeric" value="' + esc(form.age) + '"></div>';
      body += '<div class="field"><label for="renal-weight">Масса для Cockcroft–Gault, кг</label><input id="renal-weight" type="number" min="1" max="400" step="any" inputmode="decimal" value="' + esc(form.weightKg) + '"></div>';
      body += '<div class="field"><label for="renal-creatinine">Креатинин, мкмоль/л</label><input id="renal-creatinine" type="number" min="0.01" step="any" inputmode="decimal" value="' + esc(form.creatinine) + '"></div>';
      body += '</div>';
    }
    body += '<p class="renal-limit-warning" role="note">Пересчёт по КК/СКФ не применяется при нестабильном креатинине и диализе/ЗПТ.</p>';
    if (state.renalError) body += '<div class="alert alert-danger" role="alert">' + esc(state.renalError) + '</div>';
    panel("Пересчёт доз по КК / СКФ", "", body,
      button("Назад к дозам", "back") + button("Рассчитать и вернуться к схеме", "renal-calc", null, true), "Коррекция по КК");
  }

  function render() {
    if (!model || !renalData || !localDoseData) { panel("Загрузка модели", "Загружаю дерево решений и дозировочную базу.", "", ""); return; }
    switch (state.screen) {
      case "home": renderHome(); break;
      case "setting": renderSetting(); break;
      case "community": renderCommunity(); break;
      case "nosocomial": renderNosocomial(); break;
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
    for (let i=0;i<length;i++) if (checked(prefix + i)) out.push(values ? values[i] : i);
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
    state.answers.communityRisks = risks;
    state.answers.pneumococcusRisk = pneumo;
    const result = ABXEngine.classifyCommunity({risks, pneumococcusRisk:pneumo, localization:state.localization});
    state.group = result.group;
    enterRoute();
  }
  function handleNosocomialNext() {
    const priorABT = radioValue("prior-abt");
    const carbRFactors = model.stratification.nosocomial.carbRFactors;
    const mrsaFactors = model.stratification.nosocomial.mrsaFactors;
    const pseudoFactors = model.stratification.nosocomial.pseudomonasFactors;
    const carbR = selectedCheckboxes("carbr-", carbRFactors.length);
    const mrsa = selectedCheckboxes("mrsa-risk-", mrsaFactors.length);
    const pseudomonas = selectedCheckboxes("pseudo-risk-", pseudoFactors.length);
    const result = ABXEngine.classifyNosocomial({
      priorABT, prolongedStay:checked("prolonged-stay"), carbR, mrsa, pseudomonas
    });
    if (result.errorCode) { alert("Укажите, превышала ли АБТ или антибактериальная профилактика 24 часа."); return; }
    state.answers.carbR = carbR;
    state.answers.mrsaRiskFactors = mrsa;
    state.answers.pseudomonasRiskFactors = pseudomonas;
    state.answers.mrsa = mrsa.length ? "yes" : "no";
    state.group = result.group;
    enterRoute();
  }
  function handleLocalNext() {
    const a = state.answers;
    if (state.localization === "SEP" && state.group === "I") {
      a.focus = radioValue("sep-focus"); a.anaerobic = checked("sep-anaerobic");
      if (!["skin","resp_uro_abd","undetermined"].includes(a.focus)) { alert("Выберите предполагаемый первичный очаг или укажите, что он не определён."); return; }
    }
    if ((state.localization === "SEP" || state.localization === "UTI") && state.group === "II") {
      a.urosepsis = radioValue("urosepsis"); a.shock = radioValue("shock");
      if (!ABXEngine.isYesNo(a.urosepsis) || !ABXEngine.isYesNo(a.shock)) { alert("Ответьте на оба вопроса."); return; }
    }
    if (state.localization === "SEP" && state.group === "IIIa") { a.sepUti = checked("sep-uti"); a.sepTige = checked("sep-tige"); }
    if (state.localization === "UTI" && (state.group === "I" || state.group === "IIIa")) {
      a.utiForm = radioValue("uti-form"); if (!a.utiForm) { alert("Выберите форму инфекции."); return; }
    }
    if (state.localization === "SSTI" && (state.group === "I" || state.group === "II")) {
      a.sstiForm = radioValue("ssti-form"); if (!a.sstiForm) { alert("Выберите клиническую форму."); return; }
      if (state.group === "I") { a.betaAllergy = radioValue("beta-allergy"); if (!ABXEngine.isYesNo(a.betaAllergy)) { alert("Укажите статус аллергии на бета-лактамы."); return; } }
    }
    if (state.localization === "LRT" && (state.group === "I" || state.group === "II")) {
      a.pneumoniaSeverity = radioValue("pneumonia-severity"); if (!a.pneumoniaSeverity) { alert("Выберите тяжесть течения."); return; }
      if (state.group === "II") { a.shock = radioValue("shock"); if (!ABXEngine.isYesNo(a.shock)) { alert("Укажите наличие септического шока."); return; } }
    }
    if (state.localization === "IAI" && state.group === "IIIb") { a.efaecium = radioValue("efaecium"); if (!ABXEngine.isYesNo(a.efaecium)) { alert("Укажите наличие риска Enterococcus faecium."); return; } }
    if (state.group === "IIIb") go("candida"); else go("result");
  }
  function handleCandidaNext() {
    state.answers.candidaConfirm = radioValue("candida-confirm");
    state.answers.candidaState = radioValue("candida-state");
    if (!ABXEngine.isYesNo(state.answers.candidaConfirm)) { alert("Укажите результат клинической оценки критериев IV типа."); return; }
    if (state.answers.candidaConfirm === "yes" && !["stable","severe"].includes(state.answers.candidaState)) { alert("Укажите клиническое состояние для выбора локально допустимого препарата."); return; }
    go("result");
  }
  app.addEventListener("change", event => {
    const input = event.target;
    if (!input) return;
    if (input.id === "renal-metric") {
      captureRenalForm();
      render();
      return;
    }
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
      handleLocalNext();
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
    if (action === "local-next") return handleLocalNext();
    if (action === "candida-next") return handleCandidaNext();
    if (action === "select-scheme") {
      const indices = String(value||"").split("|").map(Number);
      const result = ABXEngine.getRecommendations(model,state.localization,state.group,state.answers);
      const card = result.cards[indices[0]];
      const selection = SchemeEngine.createSelection(regimenData,result,card?.id,card?.regimenIds[indices[1]]);
      if (!selection) return;
      state.selectedScheme = selection;
      state.renalCrcl = null;
      state.renalAdjustments = null;
      state.renalError = "";
      return go("scheme");
    }
    if (action === "renal-open") {
      const {missing} = inspectScheme();
      if (missing.length) {
        state.renalError = Presentation.selectionError(missing,regimenData,localDoseData);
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
      const crcl = form.method === "direct" ? RenalDoseEngine.acceptKnownRenalFunction({
        metric:form.metric,value:form.knownValue,
        stable:true,dialysis:false
      }) : RenalDoseEngine.calculateCockcroftGault({
        sex:form.sex, age:Number(form.age), weightKg:Number(form.weightKg),
        creatinine:Number(form.creatinine), creatinineUnit:"umol",
        stable:true, dialysis:false
      });
      if (!crcl.ok) { state.renalError = Presentation.renalError(crcl.methodId,crcl.code); return render(); }
      state.renalCrcl = crcl;
      state.renalAdjustments = SchemeEngine.calculateAdjustments(regimenData,localDoseData,renalData,state.selectedScheme,crcl);
      state.renalError = "";
      state.screen = "scheme";
      if (history.length && history[history.length-1] === "scheme") history.pop();
      return render();
    }
  });
  homeBtn.addEventListener("click", reset);
  function loadModel(name) {
    return fetch("data/" + name + "-v1.json?v=" + CACHE_TOKEN).then(response => {
      if (!response.ok) throw new Error(name + ": HTTP " + response.status);
      return response.json();
    });
  }
  Promise.all(["decision-tree","renal-dosing","local-standard-doses","regimens"].map(loadModel))
    .then(([tree,renal,local,regimens]) => {
      SchemeEngine.validateModels(tree,local,renal,regimens);
      model = tree;
      renalData = renal;
      localDoseData = local;
      regimenData = regimens;
      reset();
    })
    .catch(error => { app.innerHTML = '<div class="panel"><h2>Не удалось загрузить данные</h2><p class="hint">Проверьте доступность дерева решений и локальной дозировочной базы.</p><div class="alert alert-danger">' + esc(error.message) + '</div></div>'; });
})();