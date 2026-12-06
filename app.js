(() => {
  "use strict";
  const app = document.getElementById("app");
  const homeBtn = document.getElementById("homeBtn");
  const DATA_URL = "data/decision-tree-v1.json";
  let model = null;
  let renalData = null;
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
    return {drugId:"",sex:"",age:"",weightKg:"",creatinine:"",creatinineUnit:"",stable:false,dialysis:false,maintenanceDoseMg:"",intervalHours:"",dailyTmpMg:"",regimen:"",regimenConfirmed:false,ratioConfirmed:false};
  }
  function reset() { history = []; state = {screen:"home", answers:{}, renalForm:renalDefaults()}; render(); }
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
      button("Назад", "back") + button("Проверить коррекцию дозы по КК", "renal-open", null, true) + button("Начать заново", "home"), stepNumber());
  }

  function renalOption(value, label, selected) {
    return '<option value="' + esc(value) + '"' + (selected === value ? ' selected' : '') + '>' + esc(label) + '</option>';
  }
  function renalSpecificInputs(form) {
    const id = form.drugId;
    let html = "";
    if (id === "aztreonam") {
      html += '<div class="field"><label for="renal-maintenance-mg">Исходная разовая поддерживающая доза, мг</label><input id="renal-maintenance-mg" type="number" min="0.1" step="any" inputmode="decimal" value="' + esc(form.maintenanceDoseMg) + '"></div>';
      html += '<div class="field"><label for="renal-interval-hours">Интервал исходной поддерживающей схемы, часов</label><input id="renal-interval-hours" type="number" min="1" max="48" step="any" inputmode="decimal" value="' + esc(form.intervalHours) + '"></div>';
    } else if (id === "cotrimoxazole") {
      html += '<div class="field"><label for="renal-daily-tmp">Исходная суточная доза триметоприма, мг</label><input id="renal-daily-tmp" type="number" min="0.1" step="any" inputmode="decimal" value="' + esc(form.dailyTmpMg) + '"></div>';
    } else if (id === "levofloxacin") {
      html += '<div class="field"><label for="renal-regimen">Исходный режим</label><select id="renal-regimen">' +
        renalOption("","Выберите режим",form.regimen) + renalOption("500_q24","500 мг q24 ч",form.regimen) + renalOption("500_q12","500 мг q12 ч",form.regimen) + '</select></div>';
    } else if (id === "imipenem_cilastatin") {
      html += '<div class="field"><label for="renal-regimen">Исходный режим</label><select id="renal-regimen">' +
        renalOption("","Выберите режим",form.regimen) + renalOption("500_q6","500 мг q6 ч",form.regimen) +
        renalOption("1000_q8","1 г q8 ч",form.regimen) + renalOption("1000_q6","1 г q6 ч — специальный режим",form.regimen) + '</select></div>';
    } else if (id === "meropenem") {
      html += '<div class="field"><label for="renal-regimen">Исходный режим</label><select id="renal-regimen">' +
        renalOption("","Выберите режим",form.regimen) + renalOption("1000_q8","1 г q8 ч",form.regimen) +
        renalOption("2000_q8","2 г q8 ч — требует отдельного согласования",form.regimen) + '</select></div>';
    } else if (id === "cefepime") {
      html += '<div class="field"><label for="renal-regimen">Исходный режим</label><select id="renal-regimen">' +
        renalOption("","Выберите режим",form.regimen) + renalOption("500_q12","500 мг q12 ч",form.regimen) +
        renalOption("1000_q12","1 г q12 ч",form.regimen) + renalOption("2000_q12","2 г q12 ч",form.regimen) +
        renalOption("2000_q8","2 г q8 ч",form.regimen) + '</select></div>';
    } else if (id === "cefoperazone_sulbactam") {
      html += '<div class="choices">' + checkboxState("renal-ratio-confirm","Подтверждаю форму 1:1 и локальный исходный режим 4 г 2 раза/сут",form.ratioConfirmed) + '</div>';
    } else if (id === "ertapenem") {
      html += '<div class="field"><label for="renal-regimen">Исходный режим</label><select id="renal-regimen">' +
        renalOption("","Выберите режим",form.regimen) +
        renalOption("1000_q24","1 г q24 ч — стандартный режим",form.regimen) +
        renalOption("1000_q12","1 г q12 ч — локальный нестандартный режим",form.regimen) + '</select></div>';
    } else if (id === "amoxicillin_clavulanate_iv") {
      html += '<div class="choices">' + checkboxState("renal-regimen-confirm","Подтверждаю в/в форму 1,2 г (1000/200 мг)",form.regimenConfirmed) + '</div>';
    } else if (id === "daptomycin") {
      html += '<div class="choices">' + checkboxState("renal-regimen-confirm","Подтверждаю исходный режим 4–6 мг/кг q24 ч",form.regimenConfirmed) + '</div>';
    } else if (id === "clarithromycin") {
      html += '<div class="choices">' + checkboxState("renal-regimen-confirm","Подтверждаю исходный режим 500 мг q12 ч",form.regimenConfirmed) + '</div>';
    } else if (id === "cefazolin") {
      html += '<div class="choices">' + checkboxState("renal-regimen-confirm","Подтверждаю локальную разовую дозу 1 г",form.regimenConfirmed) + '</div>';
    } else if (id === "cefotaxime") {
      html += '<div class="choices">' + checkboxState("renal-regimen-confirm","Подтверждаю исходный режим 2 г q8 ч",form.regimenConfirmed) + '</div>';
    } else if (id === "ceftriaxone") {
      html += '<div class="choices">' + checkboxState("renal-regimen-confirm","Подтверждаю локальный исходный режим 2 г q12 ч (4 г/сут)",form.regimenConfirmed) + '</div>';
    } else if (id === "cefotaxime_sulbactam") {
      html += '<div class="alert">Модуль покажет ограничения отдельных компонентов, но не будет автоматически пересобирать фиксированную комбинацию.</div>';
    } else if (id === "ceftaroline") {
      html += '<div class="choices">' + checkboxState("renal-regimen-confirm","Подтверждаю стандартный исходный режим 600 мг q12 ч",form.regimenConfirmed) + '</div>';
    } else if (id === "ceftazidime") {
      html += '<div class="choices">' + checkboxState("renal-regimen-confirm","Подтверждаю исходную локальную схему 2 г q8 ч",form.regimenConfirmed) + '</div>';
    } else if (id === "ceftazidime_avibactam") {
      html += '<div class="choices">' + checkboxState("renal-regimen-confirm","Подтверждаю стандартный исходный режим 2,5 г q8 ч (2 г/0,5 г)",form.regimenConfirmed) + '</div>';
    } else if (id === "colistimethate") {
      html += '<div class="alert">Автоматический расчёт отключён до утверждения правила выбора массы тела при ожирении.</div>';
    } else if (id === "ampicillin_sulbactam") {
      html += '<div class="alert">Автоматический расчёт отключён: пороги источника индексированы на 1,73 м², а Cockcroft–Gault даёт абсолютный КК.</div>';
    }
    return html;
  }
  function renderRenal() {
    const form = state.renalForm || (state.renalForm = renalDefaults());
    const drug = renalData.drugs.find(x => x.id === form.drugId);
    const groups = [
      ["automatic","Автоматический расчёт — 21"],
      ["conditional","Условный режим — 7"],
      ["manual","Не автоматизируется — 7"],
      ["blocked","Заблокировано — 1"]
    ];
    let options = '<option value="">Выберите антибиотик из схемы выше</option>';
    groups.forEach(([status,label]) => {
      options += '<optgroup label="' + esc(label) + '">';
      renalData.drugs.filter(x => x.status === status).forEach(x => { options += renalOption(x.id,x.name,form.drugId); });
      options += '</optgroup>';
    });
    let body = '<div class="alert">Расчёт выполняется по Cockcroft–Gault в абсолютных мл/мин. Только стабильный креатинин, без диализа/ЗПТ. Выберите препарат из рекомендованной схемы выше.</div>';
    body += '<div class="field"><label for="renal-drug">Антибактериальный препарат</label><select id="renal-drug">' + options + '</select></div>';
    if (drug) {
      body += '<div class="scheme"><p class="line-label">Статус дозировочной базы</p><p>' + esc(drug.status === "automatic" ? "Автоматический режим для указанных в источнике условий" : drug.status === "conditional" ? "Условная автоматизация — только при соблюдении указанной формы/исходного режима" : drug.status === "blocked" ? "Заблокировано до разрешения противоречия" : "Требуется ручной подбор, ТЛМ или уточнение источника") + '</p><p>' + esc(drug.note) + '</p></div>';
    }
    body += '<div class="field-grid">';
    body += '<div class="field"><label for="renal-sex">Пол для формулы</label><select id="renal-sex">' + renalOption("","Выберите пол",form.sex) + renalOption("male","Мужской",form.sex) + renalOption("female","Женский",form.sex) + '</select></div>';
    body += '<div class="field"><label for="renal-age">Возраст, лет</label><input id="renal-age" type="number" min="18" max="120" step="1" inputmode="numeric" value="' + esc(form.age) + '"></div>';
    body += '<div class="field"><label for="renal-weight">Масса для Cockcroft–Gault, кг</label><input id="renal-weight" type="number" min="1" max="400" step="any" inputmode="decimal" value="' + esc(form.weightKg) + '"></div>';
    body += '<div class="field"><label for="renal-creatinine">Креатинин</label><input id="renal-creatinine" type="number" min="0.01" step="any" inputmode="decimal" value="' + esc(form.creatinine) + '"></div>';
    body += '<div class="field"><label for="renal-creatinine-unit">Единицы креатинина</label><select id="renal-creatinine-unit">' + renalOption("","Выберите единицы",form.creatinineUnit) + renalOption("umol","мкмоль/л",form.creatinineUnit) + renalOption("mgdl","мг/дл",form.creatinineUnit) + '</select></div>';
    body += '</div>';
    body += '<div class="choices">' + checkboxState("renal-stable","Креатинин стабилен; нет ОПП/динамического изменения",form.stable) +
      checkboxState("renal-dialysis","Пациент получает диализ или другую ЗПТ",form.dialysis) + '</div>';
    body += '<p class="hint">Массу для формулы выбирает врач. Калькулятор не определяет автоматически фактическую, идеальную или скорректированную массу. Для колистиметата натрия правило массы тела отдельно не утверждено.</p>';
    if (drug) body += '<div class="field-group"><h3>Исходная схема / дополнительные условия</h3>' + renalSpecificInputs(form) + '</div>';
    if (state.renalError) body += '<div class="alert alert-danger" role="alert">' + esc(state.renalError) + '</div>';
    panel("КК и коррекция дозы", "Введите параметры пациента и выберите препарат. Неизвестные единицы и неподдерживаемые режимы не интерпретируются автоматически.", body,
      button("Назад к схеме", "renal-return") + button("Рассчитать", "renal-calc", null, true), "Дозировочный модуль");
  }
  function captureRenalForm() {
    const f = state.renalForm || (state.renalForm = renalDefaults());
    const val = id => { const el = document.getElementById(id); return el ? el.value : undefined; };
    const isChecked = id => { const el = document.getElementById(id); return !!(el && el.checked); };
    f.drugId = val("renal-drug") || f.drugId;
    f.sex = val("renal-sex") || f.sex;
    f.age = val("renal-age") == null ? f.age : val("renal-age");
    f.weightKg = val("renal-weight") == null ? f.weightKg : val("renal-weight");
    f.creatinine = val("renal-creatinine") == null ? f.creatinine : val("renal-creatinine");
    f.creatinineUnit = val("renal-creatinine-unit") || f.creatinineUnit;
    f.stable = isChecked("renal-stable");
    f.dialysis = isChecked("renal-dialysis");
    if (val("renal-maintenance-mg") !== undefined) f.maintenanceDoseMg = val("renal-maintenance-mg");
    if (val("renal-interval-hours") !== undefined) f.intervalHours = val("renal-interval-hours");
    if (val("renal-daily-tmp") !== undefined) f.dailyTmpMg = val("renal-daily-tmp");
    if (val("renal-regimen") !== undefined) f.regimen = val("renal-regimen");
    if (document.getElementById("renal-ratio-confirm")) f.ratioConfirmed = isChecked("renal-ratio-confirm");
    if (document.getElementById("renal-regimen-confirm")) f.regimenConfirmed = isChecked("renal-regimen-confirm");
    return f;
  }
  function renderRenalResult() {
    const c = state.renalCrcl, result = state.renalResult;
    let body = '<div class="scheme"><p class="line-label">Клиренс креатинина Cockcroft–Gault</p><p><strong>' + esc(c.displayCrCl) + ' мл/мин</strong> (абсолютное значение, не индексировано на 1,73 м²).</p><p class="hint">Креатинин: ' + esc(c.creatinineMgDl) + ' мг/дл после пересчёта единиц. ' + esc(c.note) + '</p></div>';
    const kindLabel = result.kind === "automatic" ? "Автоматический расчёт" : result.kind === "conditional" ? "Условный расчёт" : result.kind === "blocked" ? "Заблокировано" : "Ручной подбор";
    body += '<div class="scheme"><h3>' + esc(result.title) + '</h3><p class="line-label">' + esc(kindLabel) + '</p><ul>' + result.lines.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></div>';
    result.warnings.forEach(w => { body += '<div class="alert">' + esc(w) + '</div>'; });
    body += '<div class="alert">Результат воспроизводит алгоритм дозировочного файла проекта. Он не заменяет проверку конкретной инструкции, клиническую оценку, ТЛМ и контроль функции почек. При ОПП/нестабильном креатинине или ЗПТ автоматический расчёт запрещён.</div>';
    panel("Результат коррекции дозы", "Проверьте исходную схему, лекарственную форму и единицы перед использованием результата.", body,
      button("Изменить параметры", "renal-edit") + button("К итоговой схеме", "renal-return", null, true), "Дозировочный модуль");
  }
  function render() {
    if (!model || !renalData) { panel("Загрузка модели", "Загружаю дерево решений и дозировочную базу.", "", ""); return; }
    switch (state.screen) {
      case "home": renderHome(); break;
      case "setting": renderSetting(); break;
      case "community": renderCommunity(); break;
      case "nosocomial": renderNosocomial(); break;
      case "manualGroup": renderManualGroup(); break;
      case "local": renderLocal(); break;
      case "candida": renderCandida(); break;
      case "result": renderResult(); break;
      case "renal": renderRenal(); break;
      case "renalResult": renderRenalResult(); break;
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
    if (input && input.id === "renal-drug") {
      const previousDrug = state.renalForm && state.renalForm.drugId;
      captureRenalForm();
      if (previousDrug !== input.value) {
        state.renalForm.drugId = input.value;
        state.renalForm.regimen = "";
        state.renalForm.regimenConfirmed = false;
        state.renalForm.ratioConfirmed = false;
        state.renalForm.maintenanceDoseMg = "";
        state.renalForm.intervalHours = "";
        state.renalForm.dailyTmpMg = "";
      }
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
    if (action === "renal-open") {
      state.renalReturnScreen = state.screen;
      state.renalForm = state.renalForm || renalDefaults();
      state.renalError = "";
      return go("renal");
    }
    if (action === "renal-calc") {
      const form = captureRenalForm();
      if (!form.drugId) { state.renalError = "Выберите антибактериальный препарат."; return render(); }
      const crcl = window.RenalDoseEngine.calculateCockcroftGault({
        sex:form.sex, age:Number(form.age), weightKg:Number(form.weightKg),
        creatinine:Number(form.creatinine), creatinineUnit:form.creatinineUnit,
        stable:form.stable, dialysis:form.dialysis
      });
      if (!crcl.ok) { state.renalError = crcl.error; return render(); }
      state.renalCrcl = crcl;
      state.renalResult = window.RenalDoseEngine.calculateDose(renalData,form.drugId,crcl.crcl,form);
      state.renalError = "";
      return go("renalResult");
    }
    if (action === "renal-edit") { state.screen = "renal"; return render(); }
    if (action === "renal-return") {
      state.screen = state.renalReturnScreen || "result";
      history = [];
      return render();
    }
  });
  homeBtn.addEventListener("click", reset);
  Promise.all([
    fetch(DATA_URL).then(response => { if (!response.ok) throw new Error("decision-tree: HTTP " + response.status); return response.json(); }),
    fetch("data/renal-dosing-v1.json").then(response => { if (!response.ok) throw new Error("renal-dosing: HTTP " + response.status); return response.json(); })
  ]).then(([json,doses]) => { model = json; renalData = doses; reset(); })
    .catch(error => { app.innerHTML = '<div class="panel"><h2>Не удалось загрузить данные</h2><p class="hint">Проверьте доступность дерева решений и дозировочной базы.</p><div class="alert alert-danger">' + esc(error.message) + '</div></div>'; });
})();