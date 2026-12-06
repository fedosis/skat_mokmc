(() => {
  "use strict";

  const app = document.getElementById("app");
  const homeBtn = document.getElementById("homeBtn");
  const DATA_URL = "data/decision-tree-v1.json";

  let model = null;
  let state = {};
  let history = [];

  const esc = (value) => String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[ch]));

  const button = (label, action, value, primary) =>
    '<button type="button" class="button ' + (primary ? "button-primary" : "button-secondary") +
    '" data-action="' + esc(action) + '"' +
    (value == null ? "" : ' data-value="' + esc(value) + '"') + ">" + esc(label) + "</button>";

  const choiceButton = (label, action, value, detail) =>
    '<button type="button" class="choice choice-option" data-action="' + esc(action) +
    '" data-value="' + esc(value) + '"><span><strong>' + esc(label) +
    "</strong>" + (detail ? "<small>" + esc(detail) + "</small>" : "") + "</span></button>";

  const checkbox = (id, label, detail) =>
    '<label class="choice"><input type="checkbox" id="' + esc(id) + '"><span>' +
    esc(label) + (detail ? "<small>" + esc(detail) + "</small>" : "") + "</span></label>";

  const radioGroup = (id, label, options) => {
    let html = '<fieldset class="field"><legend>' + esc(label) + "</legend><div class=\"choices\">";
    options.forEach((o) => {
      html += '<label class="choice"><input type="radio" name="' + esc(id) + '" value="' +
        esc(o.value) + '"><span>' + esc(o.label) +
        (o.detail ? "<small>" + esc(o.detail) + "</small>" : "") + "</span></label>";
    });
    html += "</div></fieldset>";
    return html;
  };

  function panel(title, hint, body, actions, step) {
    app.innerHTML =
      '<div class="panel">' +
        (step ? '<p class="progress">' + esc(step) + "</p>" : "") +
        "<h2>" + esc(title) + "</h2>" +
        (hint ? '<p class="hint">' + esc(hint) + "</p>" : "") +
        body +
        '<div class="actions">' + actions + "</div>" +
      "</div>";
  }

  function go(screen) {
    history.push(state.screen);
    state.screen = screen;
    render();
  }

  function back() {
    if (!history.length) return reset();
    state.screen = history.pop();
    render();
  }

  function reset() {
    history = [];
    state = {
      screen:"home",
      answers:{},
      routeOptions:[],
      warnings:[]
    };
    render();
  }

  function stepNumber() {
    const order = ["home","setting","community","nosocomial","manualGroup","local","candida","result"];
    const i = order.indexOf(state.screen);
    return "Шаг " + (i < 0 ? 1 : i + 1) + " из " + order.length;
  }

  function renderHome() {
    const options = model.entry.options.filter((x) => x.value !== "OTHER");
    let body = '<div class="choices">';
    options.forEach((x) => {
      body += choiceButton(x.label, "localization", x.value);
    });
    body += choiceButton("Другая локализация", "other-localization", "OTHER",
      "В этой версии отдельный маршрут не предусмотрен.");
    body += "</div>";
    panel("Выберите локализацию инфекции",
      "Маршруты построены по СКАТ-2025. Локальный приказ МОКМЦ используется только для фильтра конечных препаратов.",
      body, "", stepNumber());
  }

  function renderSetting() {
    let body = '<div class="choices">';
    model.stratification.infectionSetting.options.forEach((x) => {
      body += choiceButton(x.label, "setting", x.value, x.rule);
    });
    body += "</div>";
    panel("Где возникла инфекция?",
      "Граница между внебольничной и нозокомиальной инфекцией — 48 часов после поступления.",
      body, button("Назад","back"), stepNumber());
  }

  function renderCommunity() {
    let body = '<p><strong>Отметьте все факторы, которые присутствуют.</strong></p><div class="choices">';
    model.stratification.community.factors.forEach((x, i) => {
      body += checkbox("community-risk-" + i, x.label, x.sourceNote);
    });
    if (state.localization === "LRT") {
      body += checkbox("community-pneumo-risk",
        "В семье есть дети, посещающие дошкольные учреждения",
        "Дополнительный фактор риска полирезистентного S. pneumoniae; учитывать только для респираторной локализации.");
    }
    body += checkbox("community-unknown",
      "Не могу достоверно оценить хотя бы один фактор риска");
    body += checkbox("community-reviewed",
      "Все остальные факторы проверены");
    body += "</div>";
    panel("Факторы риска внебольничной инфекции",
      "Если факторов нет, это можно считать отрицательным результатом только после проверки всех пунктов.",
      body,
      button("Назад","back") + button("Продолжить","community-next",null,true),
      stepNumber());
  }

  function renderNosocomial() {
    let body = radioGroup("prior-abt",
      "Предшествующая АБТ или антибактериальная профилактика в текущую госпитализацию более 24 часов?",
      [
        {value:"yes",label:"Да"},
        {value:"no",label:"Нет"},
        {value:"unknown",label:"Неизвестно / длительность неясна"}
      ]);
    body += '<div class="field"><label for="days-icu">Дней в ОРИТ (если не было — 0)</label><input id="days-icu" type="number" min="0" step="1" inputmode="numeric" placeholder="Например, 0"></div>';
    body += '<div class="field"><label for="days-ward">Дней вне ОРИТ (если не было — 0)</label><input id="days-ward" type="number" min="0" step="1" inputmode="numeric" placeholder="Например, 4"></div>';
    body += '<p><strong>Факторы риска Carb-R</strong></p><div class="choices">';
    model.stratification.nosocomial.carbRFactors.forEach((x, i) => {
      body += checkbox("carbr-" + i, x);
    });
    body += checkbox("carbr-unknown","Не могу оценить хотя бы один фактор Carb-R");
    body += checkbox("carbr-reviewed","Все факторы Carb-R проверены");
    body += "</div>";
    body += '<details class="field"><summary>Дополнительные факторы MRSA</summary><ul>' +
      model.stratification.nosocomial.mrsaFactors.map((x) => "<li>" + esc(x) + "</li>").join("") +
      "</ul></details>";
    body += '<details class="field"><summary>Факторы риска Pseudomonas aeruginosa</summary><ul>' +
      model.stratification.nosocomial.pseudomonasFactors.map((x) => "<li>" + esc(x) + "</li>").join("") +
      "</ul></details>";
    panel("Стратификация нозокомиальной инфекции",
      "Укажите длительность пребывания и предшествующую АБТ. Если пациент не находился в одном из подразделений, укажите 0.",
      body,
      button("Назад","back") + button("Определить тип","nosocomial-next",null,true),
      stepNumber());
  }

  function renderManualGroup() {
    const isCommunity = state.setting === "community";
    const choices = isCommunity
      ? [{value:"I",label:"Тип I"},{value:"II",label:"Тип II"}]
      : [{value:"IIIa",label:"Тип IIIa"},{value:"IIIb",label:"Тип IIIb"}];
    let body = '<div class="alert">' + esc(state.manualReason || "Автоматическая классификация невозможна: часть факторов неизвестна или попадает на границу, не определённую в СКАТ.") + " Выберите тип после клинической оценки.</div><div class=\"choices\">";
    choices.forEach((x) => {
      body += choiceButton(x.label,"manual-group",x.value);
    });
    body += "</div>";
    panel("Требуется ручная стратификация",
      "Неизвестные данные не приравниваются к отсутствию факторов риска.",
      body, button("Назад","back"), stepNumber());
  }

  function renderLocal() {
    const loc = state.localization;
    const group = state.group;
    let body = "";
    let hint = "Ответьте на вопросы, предусмотренные выбранной ветвью СКАТ.";

    if (loc === "SEP" && group === "I") {
      body += radioGroup("sep-focus","Предполагаемый первичный очаг",[
        {value:"skin",label:"Кожа, мягкие ткани или ангиогенный очаг"},
        {value:"resp_uro_abd",label:"Бронхолёгочный, урогенитальный, гинекологический или абдоминальный"},
        {value:"unknown",label:"Очаг не определён"}
      ]);
      body += checkbox("sep-anaerobic","Требуется анаэробное покрытие","Метронидазол — только условное дополнение по СКАТ.");
    } else if (loc === "SEP" && group === "II") {
      body += radioGroup("urosepsis","Есть ли предполагаемый уросепсис?",[
        {value:"yes",label:"Да"},{value:"no",label:"Нет"},{value:"unknown",label:"Неизвестно"}
      ]);
      body += radioGroup("shock","Есть ли септический шок?",[
        {value:"yes",label:"Да"},{value:"no",label:"Нет"},{value:"unknown",label:"Неизвестно"}
      ]);
    } else if (loc === "SEP" && group === "IIIa") {
      body += '<p><strong>Отметьте локализации, для которых СКАТ предусматривает условные дополнения.</strong></p><div class="choices">';
      body += checkbox("sep-uti","Инфекция мочевыводящих путей — фосфомицин");
      body += checkbox("sep-tige","Инфекция кожи/мягких тканей, абдоминальная инфекция или ИОХВ — тигециклин");
      body += "</div>";
    } else if (loc === "UTI" && (group === "I" || group === "IIIa")) {
      body += radioGroup("uti-form","Форма инфекции",[
        {value:"other",label:"Пиелонефрит / осложнённая инфекция / другая форма"},
        {value:"cystitis",label:"Цистит или уретрит"}
      ]);
    } else if (loc === "UTI" && group === "II") {
      body += radioGroup("urosepsis","Уросепсис?",[
        {value:"yes",label:"Да"},{value:"no",label:"Нет"},{value:"unknown",label:"Неизвестно"}
      ]);
      body += radioGroup("shock","Септический шок?",[
        {value:"yes",label:"Да"},{value:"no",label:"Нет"},{value:"unknown",label:"Неизвестно"}
      ]);
    } else if (loc === "SSTI" && (group === "I" || group === "II")) {
      body += radioGroup("ssti-form","Клиническая форма",[
        {value:"general",label:"Инфекция кожи/мягких тканей без рожи и некротического процесса"},
        {value:"erysipelas",label:"Рожа"},
        {value:"necrotizing",label:"Некротическая инфекция"}
      ]);
      if (group === "I") {
        body += radioGroup("beta-allergy","Аллергия на бета-лактамы?",[
          {value:"yes",label:"Да"},{value:"no",label:"Нет"},{value:"unknown",label:"Неизвестно"}
        ]);
      }
    } else if (loc === "LRT" && (group === "I" || group === "II")) {
      body += radioGroup("pneumonia-severity","Тяжесть внебольничной пневмонии",[
        {value:"nonsevere",label:"Нетяжёлое течение"},
        {value:"severe",label:"Тяжёлое течение"}
      ]);
      if (group === "II") {
        body += radioGroup("shock","Септический шок?",[
          {value:"yes",label:"Да"},{value:"no",label:"Нет"},{value:"unknown",label:"Неизвестно"}
        ]);
      }
    } else if (loc === "LRT" && group === "IIIb") {
      body += '<p><strong>Факторы риска MRSA по СКАТ:</strong></p><ul>' +
        model.stratification.nosocomial.mrsaFactors.map((x) => "<li>" + esc(x) + "</li>").join("") +
        "</ul>";
      body += radioGroup("mrsa","Есть ли хотя бы один из этих факторов?",[
        {value:"yes",label:"Да"},{value:"no",label:"Нет"},{value:"unknown",label:"Неизвестно"}
      ]);
    } else if (loc === "IAI" && group === "IIIb") {
      body += radioGroup("efaecium","Есть риск Enterococcus faecium?",[
        {value:"yes",label:"Да"},{value:"no",label:"Нет"},{value:"unknown",label:"Неизвестно"}
      ]);
    }

    panel("Уточнение локализационной ветви",
      hint, body,
      button("Назад","back") + button("Показать варианты","local-next",null,true),
      stepNumber());
  }

  function renderCandida() {
    const candida = model.commonPostRoute.invasiveCandida;
    let body = '<div class="alert">Критерии IV типа в СКАТ требуют клинической оценки. Калькулятор не классифицирует риск автоматически.</div>';
    body += '<p>' + esc(candida.sourceWording) + "</p><div class=\"choices\">";
    candida.riskFactors.forEach((x) => {
      body += '<div class="choice"><span>' + esc(x) + "</span></div>";
    });
    body += "</div>";
    if (candida.additionalRiskFactors && candida.additionalRiskFactors.length) {
      body += "<p><strong>Факторы, учитываемые при подсчёте двух и более:</strong></p><ul>";
      candida.additionalRiskFactors.forEach((x) => { body += "<li>" + esc(x) + "</li>"; });
      body += "</ul>";
    }
    body += radioGroup("candida-confirm","После клинической оценки критерии IV типа выполнены?",[
      {value:"yes",label:"Да"},
      {value:"no",label:"Нет"},
      {value:"uncertain",label:"Не уверен"}
    ]);
    body += radioGroup("candida-state","Если IV тип подтверждён, состояние пациента",[
      {value:"stable",label:"Стабильное состояние, предшествующих азолов не было"},
      {value:"severe",label:"Тяжёлое состояние и/или предшествующие азолы и/или Candida non-albicans"}
    ]);
    panel("Дополнительная оценка инвазивного кандидоза",
      "Эта ветвь не заменяет клиническое решение о показаниях к упреждающей антифунгальной терапии.",
      body,
      button("Назад","back") + button("К результату","candida-next",null,true),
      stepNumber());
  }

  function getOptions() {
    const route = model.routes[state.localization];
    const g = state.group;
    let cards = [];
    let notes = [];
    if (g === "IIIb") notes.push("По СКАТ для пациентов IIIb типа требуется консультация клинического фармаколога.");

    if (state.localization === "SEP") {
      if (g === "I") {
        const focus = state.answers.focus || "unknown";
        if (focus === "skin") cards.push({title:"По предполагаемому очагу",items:route.I.branches[0].options});
        else if (focus === "resp_uro_abd") cards.push({title:"По предполагаемому очагу",items:route.I.branches[1].options});
        else {
          cards.push({title:"Возможные варианты при неустановленном очаге",items:route.I.branches[0].options.concat(route.I.branches[1].options)});
          notes.push("Первичный очаг не определён: показаны обе группы по локализациям из СКАТ.");
        }
        cards.push({title:"Альтернативы",items:route.I.branches[2].options});
        if (state.answers.anaerobic) notes.push("Метронидазол — условное дополнение при необходимости анаэробного покрытия.");
      }
      if (g === "II") {
        let items = route.II.firstLine.slice();
        if (state.answers.urosepsis === "yes") items = items.concat(route.II.conditional);
        cards.push({title:"Первая линия",items});
        if (state.answers.shock === "yes") cards.push({title:"Вторая линия при септическом шоке",items:route.II.secondLineIfSepticShock});
        if (state.answers.shock === "unknown" || state.answers.urosepsis === "unknown") notes.push("Часть условий не установлена; не считать условные препараты автоматически показанными.");
      }
      if (g === "IIIa") {
        let items = route.IIIa.base.slice();
        if (state.answers.sepUti) items = items.concat(["Фосфомицин — при инфекции мочевыводящих путей"]);
        if (state.answers.sepTige) items = items.concat(["Тигециклин — при инфекции кожи/мягких тканей, абдоминальной инфекции или ИОХВ"]);
        cards.push({title:"Основные варианты",items});
      }
      if (g === "IIIb") cards.push({title:"Комбинированная терапия",items:route.IIIb.regimens});
    }

    if (state.localization === "IAI") {
      const group = route[g];
      if (g === "IIIb") {
        cards.push({title:"Комбинированная терапия",items:group.regimens});
        if (state.answers.efaecium === "yes") cards.push({title:"При риске Enterococcus faecium",items:model.globalAugmentations.EnterococcusFaecium.retained});
        if (state.answers.efaecium === "unknown") notes.push("Риск Enterococcus faecium не установлен; линезолид автоматически не добавляется.");
      } else {
        cards.push({title:"Варианты по СКАТ после локального фильтра",items:group.options});
      }
    }

    if (state.localization === "UTI") {
      if (g === "I") {
        cards.push({title:"Основные варианты",items:state.answers.utiForm === "cystitis" ? route.I.cystitisOrUrethritis : route.I.other});
      }
      if (g === "II") {
        let items = route.II.options.slice();
        if (state.answers.urosepsis === "yes") items.push("Фосфомицин — только при уросепсисе");
        cards.push({title:"Основные варианты",items});
        if (state.answers.shock === "yes") cards.push({title:"Вторая линия при септическом шоке",items:["Имипенем","Меропенем","Биапенем"]});
        if (state.answers.urosepsis === "unknown" || state.answers.shock === "unknown") notes.push("Неизвестные условия не считаются выполненными.");
      }
      if (g === "IIIa") {
        cards.push({title:"Варианты",items:state.answers.utiForm === "cystitis" ? route.IIIa.cystitisOrUrethritis : route.IIIa.other});
      }
      if (g === "IIIb") cards.push({title:"Комбинированная терапия",items:route.IIIb.regimens});
    }

    if (state.localization === "SSTI") {
      if (g === "I") {
        const form = state.answers.sstiForm || "general";
        if (state.answers.betaAllergy === "unknown") {
          notes.push("Аллергологический анамнез не уточнён. До его проверки не показываем бета-лактамные схемы.");
        } else if (state.answers.betaAllergy === "yes") {
          if (form === "necrotizing") {
            notes.push("Сочетание некротической инфекции и аллергии на бета-лактамы не имеет готовой отфильтрованной схемы в этой модели; требуется клиническое решение.");
          } else {
            cards.push({title:"При аллергии на бета-лактамы",items:route.I.betaLactamAllergy});
          }
        } else if (form === "erysipelas") cards.push({title:"Рожа",items:route.I.erysipelas});
        else if (form === "necrotizing") cards.push({title:"Некротическая инфекция",items:route.I.necrotizing});
        else cards.push({title:"Основные варианты",items:route.I.general});
      }
      if (g === "II") {
        if (state.answers.sstiForm === "necrotizing") cards.push({title:"Некротическая инфекция",items:route.II.necrotizing});
        else cards.push({title:"Основные варианты",items:route.II.general});
      }
      if (g === "IIIa") cards.push({title:"Варианты",items:route.IIIa.options});
      if (g === "IIIb") cards.push({title:"Комбинированная терапия",items:route.IIIb.regimens});
    }

    if (state.localization === "LRT") {
      if (g === "I") {
        cards.push({
          title:state.answers.pneumoniaSeverity === "severe" ? "Тяжёлое течение" : "Нетяжёлое течение",
          items:state.answers.pneumoniaSeverity === "severe" ? route.I.severe : route.I.nonsevere
        });
      }
      if (g === "II") {
        cards.push({
          title:state.answers.pneumoniaSeverity === "severe" ? "Тяжёлое течение" : "Нетяжёлое течение",
          items:state.answers.pneumoniaSeverity === "severe" ? route.II.severe : route.II.nonsevere
        });
        if (state.answers.pneumoniaSeverity === "nonsevere" && route.II.note) notes.push(route.II.note);
        if (state.answers.shock === "unknown") notes.push("Статус септического шока не установлен; условную вторую линию не добавляем.");
        if (state.answers.shock === "yes") {
          notes.push("Септический шок: общие рекомендации СКАТ указывают карбапенемы 2-й группы как вторую линию, но локализационная таблица СКАТ не определяет комбинацию. Требуется клиническое подтверждение.");
          cards.push({title:"Дополнительная ветвь — требует клинического подтверждения",items:route.II.septicShock.options});
        }
      }
      if (g === "IIIa") {
        cards.push({title:"Первая линия",items:route.IIIa.firstLine});
        cards.push({title:"Вторая линия",items:route.IIIa.secondLine});
      }
      if (g === "IIIb") {
        cards.push({title:"Комбинированная терапия",items:route.IIIb.regimens});
        if (state.answers.mrsa === "yes") cards.push({title:"Дополнение при риске MRSA",items:route.IIIb.MRSAAddOn});
        if (state.answers.mrsa === "unknown") notes.push("Факторы риска MRSA не оценены; линезолид автоматически не добавляется.");
      }
    }

    if (state.group === "IIIb" && state.answers.candidaConfirm === "yes") {
      const candida = model.commonPostRoute.invasiveCandida;
      if (state.answers.candidaState === "stable") cards.push({title:"Тип IV — антифунгальная терапия",items:[candida.retainedOptions[0]]});
      else if (state.answers.candidaState === "severe") cards.push({title:"Тип IV — антифунгальная терапия",items:[candida.retainedOptions[1]]});
      else notes.push("Критерии типа IV подтверждены, но состояние для выбора между флуконазолом и микафунгином не указано.");
      if (candida.status === "requires_clinical_review") notes.push("Назначение антифунгальной терапии требует клинической оценки.");
    } else if (state.group === "IIIb" && state.answers.candidaConfirm === "uncertain") {
      notes.push("Риск инвазивного кандидоза не установлен; тип IV автоматически не присваивается.");
    }

    return {cards,notes};
  }

  function renderResult() {
    const route = model.routes[state.localization];
    const group = state.group;
    const result = getOptions();
    const groupLabel = group === "I" ? "I" : group === "II" ? "II" : group;
    const path = route.title + " → " + (state.setting === "community" ? "внебольничная" : "нозокомиальная") + " инфекция → тип " + groupLabel;
    let body = '<div class="scheme"><p class="line-label">Пройденный маршрут</p><p>' + esc(path) + "</p></div>";
    if (!result.cards.length) {
      body += '<div class="alert alert-danger">Для выбранного сочетания условий нет готового варианта в отфильтрованном наборе. Не подбирайте препарат автоматически.</div>';
    }
    result.cards.forEach((card) => {
      body += '<div class="scheme"><h3>' + esc(card.title) + '</h3><ul>';
      card.items.forEach((item) => { body += "<li>" + esc(item) + "</li>"; });
      body += "</ul></div>";
    });
    result.notes.forEach((note) => {
      body += '<div class="alert">' + esc(note) + "</div>";
    });
    body += '<div class="alert">Дозировки в этой версии не показываются: дозировочная база ещё не прошла отдельную сверку. Это список вариантов эмпирической терапии, а не готовое назначение.</div>';
    body += '<p class="hint">Источник маршрута: ' + esc(route.source) + ". Локальный фильтр: приказ МОКМЦ № 575, стр. " +
      esc(model.source.mokmcPages[state.localization]) + ".</p>";
    panel("Результат", "Проверьте соответствие клинической ситуации выбранной ветви и локальным ограничениям.", body,
      button("Назад","back") + button("Начать заново","home",null,true),
      stepNumber());
  }

  function render() {
    if (!model) {
      panel("Загрузка модели", "Загружаю дерево решений СКАТ-2025 и локальный фильтр МОКМЦ.", "", "");
      return;
    }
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

  function radioValue(name) {
    const node = app.querySelector('input[name="' + name + '"]:checked');
    return node ? node.value : "";
  }

  function checked(id) {
    const node = document.getElementById(id);
    return !!(node && node.checked);
  }

  function handleCommunityNext() {
    const factors = model.stratification.community.factors;
    const selected = [];
    factors.forEach((x, i) => { if (checked("community-risk-" + i)) selected.push(x.value); });
    const pneumo = checked("community-pneumo-risk");
    const unknown = checked("community-unknown");
    const reviewed = checked("community-reviewed");
    if (!reviewed && !unknown) {
      alert("Подтвердите, что все факторы проверены, либо отметьте неизвестный фактор.");
      return;
    }
    state.answers.communityRisks = selected;
    state.answers.pneumococcusRisk = pneumo;
    if (unknown) {
      state.manualReason = "Есть неизвестные факторы риска внебольничной инфекции.";
      go("manualGroup");
      return;
    }
    state.group = (selected.length || (state.localization === "LRT" && pneumo)) ? "II" : "I";
    go("local");
  }

  function handleNosocomialNext() {
    const prior = radioValue("prior-abt");
    const icuRaw = document.getElementById("days-icu").value;
    const wardRaw = document.getElementById("days-ward").value;
    const carbr = model.stratification.nosocomial.carbRFactors;
    const selected = [];
    carbr.forEach((x, i) => { if (checked("carbr-" + i)) selected.push(x); });
    const unknown = prior === "unknown" || checked("carbr-unknown") || icuRaw === "" || wardRaw === "";
    const reviewed = checked("carbr-reviewed");
    if (!prior || !reviewed) {
      alert("Заполните сведения об АБТ и подтвердите оценку факторов Carb-R.");
      return;
    }
    const icu = Number(icuRaw);
    const ward = Number(wardRaw);
    if (!Number.isFinite(icu) || !Number.isFinite(ward)) {
      state.manualReason = "Часть критериев нозокомиальной стратификации неизвестна.";
      go("manualGroup");
      return;
    }
    const definiteIIIb = prior === "yes" || selected.length > 0 || icu > 5 || ward > 10;
    if (definiteIIIb) {
      state.group = "IIIb";
    } else if (unknown) {
      state.manualReason = "Часть критериев нозокомиальной стратификации неизвестна.";
      go("manualGroup");
      return;
    } else if (icu === 5 || ward === 10) {
      state.manualReason = "Ровно 5 дней в ОРИТ или 10 дней вне ОРИТ не классифицированы однозначно в СКАТ.";
      go("manualGroup");
      return;
    } else if (prior === "no" && icu < 5 && ward < 10) {
      state.group = "IIIa";
    } else {
      state.manualReason = "Комбинация критериев не позволяет однозначно определить тип.";
      go("manualGroup");
      return;
    }
    state.answers.carbR = selected;
    go("local");
  }

  function handleLocalNext() {
    const a = state.answers;
    if (state.localization === "SEP" && state.group === "I") {
      a.focus = radioValue("sep-focus");
      a.anaerobic = checked("sep-anaerobic");
      if (!a.focus) { alert("Выберите предполагаемый первичный очаг или укажите, что он не определён."); return; }
    }
    if (state.localization === "SEP" && state.group === "II") {
      a.urosepsis = radioValue("urosepsis");
      a.shock = radioValue("shock");
      if (!a.urosepsis || !a.shock) { alert("Ответьте на оба вопроса."); return; }
    }
    if (state.localization === "SEP" && state.group === "IIIa") {
      a.sepUti = checked("sep-uti");
      a.sepTige = checked("sep-tige");
    }
    if (state.localization === "UTI" && (state.group === "I" || state.group === "IIIa")) {
      a.utiForm = radioValue("uti-form");
      if (!a.utiForm) { alert("Выберите форму инфекции."); return; }
    }
    if (state.localization === "UTI" && state.group === "II") {
      a.urosepsis = radioValue("urosepsis");
      a.shock = radioValue("shock");
      if (!a.urosepsis || !a.shock) { alert("Ответьте на оба вопроса."); return; }
    }
    if (state.localization === "SSTI" && (state.group === "I" || state.group === "II")) {
      a.sstiForm = radioValue("ssti-form");
      if (!a.sstiForm) { alert("Выберите клиническую форму."); return; }
      if (state.group === "I") {
        a.betaAllergy = radioValue("beta-allergy");
        if (!a.betaAllergy) { alert("Укажите статус аллергии на бета-лактамы."); return; }
      }
    }
    if (state.localization === "LRT" && (state.group === "I" || state.group === "II")) {
      a.pneumoniaSeverity = radioValue("pneumonia-severity");
      if (!a.pneumoniaSeverity) { alert("Выберите тяжесть течения."); return; }
      if (state.group === "II") {
        a.shock = radioValue("shock");
        if (!a.shock) { alert("Укажите наличие септического шока."); return; }
      }
    }
    if (state.localization === "LRT" && state.group === "IIIb") {
      a.mrsa = radioValue("mrsa");
      if (!a.mrsa) { alert("Укажите статус факторов риска MRSA."); return; }
    }
    if (state.localization === "IAI" && state.group === "IIIb") {
      a.efaecium = radioValue("efaecium");
      if (!a.efaecium) { alert("Укажите наличие риска Enterococcus faecium."); return; }
    }
    if (state.group === "IIIb") go("candida");
    else go("result");
  }

  function handleCandidaNext() {
    state.answers.candidaConfirm = radioValue("candida-confirm");
    state.answers.candidaState = radioValue("candida-state");
    if (!state.answers.candidaConfirm) {
      alert("Укажите результат клинической оценки критериев IV типа.");
      return;
    }
    if (state.answers.candidaConfirm === "yes" && !state.answers.candidaState) {
      alert("Укажите клиническое состояние для выбора локально допустимого препарата.");
      return;
    }
    go("result");
  }

  app.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;
    const action = target.getAttribute("data-action");
    const value = target.getAttribute("data-value");
    if (action === "back") return back();
    if (action === "home") return reset();
    if (action === "localization") {
      state.localization = value;
      state.answers = {};
      return go("setting");
    }
    if (action === "other-localization") {
      panel("Маршрут не найден",
        "В первой версии реализованы только пять локализаций из согласованного перечня.",
        '<div class="alert">Не подбирайте антибиотик по аналогии с другой локализацией.</div>',
        button("На главную","home",null,true), stepNumber());
      return;
    }
    if (action === "setting") {
      state.setting = value;
      return go(value === "community" ? "community" : "nosocomial");
    }
    if (action === "community-next") return handleCommunityNext();
    if (action === "nosocomial-next") return handleNosocomialNext();
    if (action === "manual-group") {
      state.group = value;
      return go("local");
    }
    if (action === "local-next") return handleLocalNext();
    if (action === "candida-next") return handleCandidaNext();
  });

  homeBtn.addEventListener("click", reset);

  fetch(DATA_URL)
    .then((response) => {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.json();
    })
    .then((json) => {
      model = json;
      reset();
    })
    .catch((error) => {
      app.innerHTML = '<div class="panel"><h2>Не удалось загрузить модель</h2><p class="hint">Проверьте доступность файла data/decision-tree-v1.json.</p><div class="alert alert-danger">' +
        esc(error.message) + "</div></div>";
    });
})();