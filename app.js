(() => {
  "use strict";
  const app = document.getElementById("app");
  const homeBtn = document.getElementById("homeBtn");
  const DATA_URL = "data/decision-tree-v1.json";
  let model = null;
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
  function reset() { history = []; state = {screen:"home", answers:{}}; render(); }
  function stepNumber() {
    if (state.screen === "home") return "Локализация";
    if (["setting", "community", "nosocomial", "manualGroup"].includes(state.screen)) return "Стратификация";
    if (["local", "candida"].includes(state.screen)) return "Клинические уточнения";
    if (state.screen === "result") return "Результат";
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
    result.cards.forEach(c => {
      body += '<div class="scheme"><h3>' + esc(c.title) + '</h3><ul>' + c.items.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></div>';
    });
    result.notes.forEach(n => { body += '<div class="alert">' + esc(n) + '</div>'; });
    body += '<div class="alert">Дозировки не показываются: дозировочная база ещё не прошла отдельную сверку. Это список вариантов эмпирической терапии, а не готовое назначение.</div>';
    body += '<p class="hint">Источник маршрута: ' + esc(route.source || model.source.routeAuthority) + '. Локальный фильтр: приказ МОКМЦ № 575, стр. ' + esc(model.source.mokmcPages[state.localization]) + '.</p>';
    panel("Результат", "Проверьте соответствие клинической ситуации выбранной ветви и локальным ограничениям.", body,
      button("Назад", "back") + button("Начать заново", "home", null, true), stepNumber());
  }
  function render() {
    if (!model) { panel("Загрузка модели", "Загружаю дерево решений СКАТ-2025 и локальный фильтр МОКМЦ.", "", ""); return; }
    switch (state.screen) {
      case "home": renderHome(); break;
      case "setting": renderSetting(); break;
      case "community": renderCommunity(); break;
      case "nosocomial": renderNosocomial(); break;
      case "manualGroup": renderManualGroup(); break;
      case "local": renderLocal(); break;
      case "candida": renderCandida(); break;
      case "result": renderResult(); break;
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
  });
  homeBtn.addEventListener("click", reset);
  fetch(DATA_URL).then(response => { if (!response.ok) throw new Error("HTTP " + response.status); return response.json(); })
    .then(json => { model = json; reset(); })
    .catch(error => { app.innerHTML = '<div class="panel"><h2>Не удалось загрузить модель</h2><p class="hint">Проверьте доступность файла data/decision-tree-v1.json.</p><div class="alert alert-danger">' + esc(error.message) + '</div></div>'; });
})();