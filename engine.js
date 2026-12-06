(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.ABXEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function classifyCommunity(input) {
    const risks = Array.isArray(input.risks) ? input.risks : [];
    const pneumococcusRisk = input.localization === "LRT" && input.pneumococcusRisk === true;
    if (risks.length > 0 || pneumococcusRisk) {
      return { group: "II", manual: false, reason: "Выявлен фактор риска полирезистентных возбудителей." };
    }
    if (input.unknown === true || input.reviewed !== true) {
      return { group: null, manual: true, reason: "Факторы риска оценены не полностью." };
    }
    return { group: "I", manual: false, reason: "Факторы риска не выявлены." };
  }

  function classifyNosocomial(input) {
    const icu = Number(input.daysICU);
    const ward = Number(input.daysWard);
    const validDays = Number.isFinite(icu) && Number.isFinite(ward) && icu >= 0 && ward >= 0;
    if (!validDays) {
      return { group: null, manual: true, reason: "Проверьте длительность пребывания: нужны неотрицательные числовые значения." };
    }

    const carbR = Array.isArray(input.carbR) ? input.carbR : [];
    const mrsa = Array.isArray(input.mrsa) ? input.mrsa : [];
    const pseudomonas = Array.isArray(input.pseudomonas) ? input.pseudomonas : [];
    const positiveRisk = carbR.length > 0 || mrsa.length > 0 || pseudomonas.length > 0;
    const definiteIIIb = input.priorABT === "yes" || positiveRisk || icu > 5 || ward > 10;

    if (definiteIIIb) {
      return { group: "IIIb", manual: false, reason: "Выявлен критерий типа IIIb." };
    }

    if (input.priorABT !== "no" || input.unknown === true || input.reviewed !== true) {
      return { group: null, manual: true, reason: "Часть критериев нозокомиальной стратификации неизвестна или не оценена." };
    }

    if (icu === 5 || ward === 10) {
      return { group: null, manual: true, reason: "Ровно 5 дней в ОРИТ или 10 дней вне ОРИТ не классифицированы в СКАТ." };
    }

    if (icu < 5 && ward < 10) {
      return { group: "IIIa", manual: false, reason: "Критерии типа IIIa выполнены." };
    }

    return { group: null, manual: true, reason: "Комбинация критериев не позволяет однозначно определить тип." };
  }

  function addCard(cards, title, items, kind) {
    if (Array.isArray(items) && items.length) cards.push({ title, items, kind: kind || "options" });
  }

  function getRecommendations(model, localization, group, answers) {
    const a = answers || {};
    const route = model.routes[localization];
    const cards = [];
    const notes = [];
    if (!route || !route[group]) {
      return { cards, notes: ["Для выбранной комбинации локализации и типа пациента маршрут не найден."] };
    }
    const r = route[group];

    if (group === "IIIb") {
      notes.push("По СКАТ для пациентов IIIb типа требуется консультация клинического фармаколога.");
    }

    if (localization === "SEP") {
      if (group === "I") {
        const focus = a.focus || "unknown";
        if (focus === "skin") addCard(cards, "По предполагаемому очагу", route.I.branches[0].options);
        else if (focus === "resp_uro_abd") addCard(cards, "По предполагаемому очагу", route.I.branches[1].options);
        else {
          addCard(cards, "Возможные варианты при неустановленном очаге",
            route.I.branches[0].options.concat(route.I.branches[1].options));
          notes.push("Первичный очаг не определён: показаны обе группы по локализациям из СКАТ.");
        }
        addCard(cards, "Альтернативы", route.I.branches[2].options);
        if (a.anaerobic === true) {
          addCard(cards, "Метронидазол ± к цефалоспориновым вариантам", ["Метронидазол"], "conditional");
          notes.push("Метронидазол добавляется только к выбранному цефалоспориновому варианту; не переносить его автоматически на альтернативы цефалоспоринам.");
        }
      } else if (group === "II") {
        addCard(cards, "Первая линия", route.II.firstLine);
        if (a.urosepsis === "yes") {
          (route.II.conditional || []).forEach(x => addCard(cards, "Дополнение при уросепсисе", x.options, "conditional"));
        }
        if (a.shock === "yes") addCard(cards, "Вторая линия при септическом шоке", route.II.secondLineIfSepticShock);
        if (a.shock === "unknown" || a.urosepsis === "unknown") notes.push("Часть условий не установлена; условные препараты автоматически не добавлены.");
      } else if (group === "IIIa") {
        addCard(cards, "Основные варианты", route.IIIa.base);
        if (a.sepUti === true) addCard(cards, "Дополнение к базовой схеме при инфекции мочевыводящих путей", ["Фосфомицин"], "conditional");
        if (a.sepTige === true) addCard(cards, "Дополнение к базовой схеме при инфекции кожи/мягких тканей, абдоминальной инфекции или ИОХВ", ["Тигециклин"], "conditional");
      } else {
        addCard(cards, "Комбинированная терапия", route.IIIb.regimens);
      }
    }

    if (localization === "IAI") {
      if (group === "IIIb") {
        addCard(cards, "Комбинированная терапия", r.regimens);
        if (a.efaecium === "yes") addCard(cards, "Добавить к каждому выбранному режиму при риске Enterococcus faecium", r.conditionalAddOn.options, "conditional");
        if (a.efaecium === "unknown") notes.push("Риск Enterococcus faecium не установлен; линезолид автоматически не добавляется.");
      } else addCard(cards, "Варианты по СКАТ после локального фильтра", r.options);
    }

    if (localization === "UTI") {
      if (group === "I") {
        addCard(cards, "Основные варианты", a.utiForm === "cystitis" ? r.cystitisOrUrethritis : r.other);
      } else if (group === "II") {
        const items = r.options.slice();
        addCard(cards, "Основные варианты", items);
        if (a.urosepsis === "yes") addCard(cards, "Дополнение при уросепсисе", ["Фосфомицин"], "conditional");
        if (a.shock === "yes") addCard(cards, "Вторая линия при септическом шоке", ["Имипенем", "Меропенем", "Биапенем"]);
        if (a.urosepsis === "unknown" || a.shock === "unknown") notes.push("Неизвестные условия не считаются выполненными.");
      } else if (group === "IIIa") {
        addCard(cards, "Варианты", a.utiForm === "cystitis" ? r.cystitisOrUrethritis : r.other);
      } else addCard(cards, "Комбинированная терапия", r.regimens);
    }

    if (localization === "SSTI") {
      if (group === "I") {
        const form = a.sstiForm || "general";
        if (a.betaAllergy === "unknown") {
          notes.push("Аллергологический анамнез не уточнён. До его проверки не показываем бета-лактамные схемы.");
        } else if (a.betaAllergy === "yes") {
          if (form === "necrotizing") notes.push("Сочетание некротической инфекции и аллергии на бета-лактамы не имеет готовой отфильтрованной схемы; требуется клиническое решение.");
          else addCard(cards, "При аллергии на бета-лактамы", route.I.betaLactamAllergy);
        } else if (form === "erysipelas") addCard(cards, "Рожа", route.I.erysipelas);
        else if (form === "necrotizing") addCard(cards, "Некротическая инфекция", route.I.necrotizing);
        else addCard(cards, "Основные варианты", route.I.general);
      } else if (group === "II") {
        if (a.sstiForm === "necrotizing") addCard(cards, "Некротическая инфекция", r.necrotizing);
        else addCard(cards, "Основные варианты", r.general);
      } else if (group === "IIIa") {
        if (r.baseOptions) {
          addCard(cards, "Основные варианты", r.baseOptions);
          addCard(cards, "Дополнение ± к базовой схеме", r.optionalAddOns, "conditional");
          addCard(cards, "Отдельный вариант по СКАТ", r.standaloneOptions);
        } else addCard(cards, "Варианты", r.options);
      } else addCard(cards, "Комбинированная терапия", r.regimens);
    }

    if (localization === "LRT") {
      if (group === "I" || group === "II") {
        const severity = a.pneumoniaSeverity;
        if (severity !== "severe" && severity !== "nonsevere") {
          notes.push("Тяжесть внебольничной пневмонии не указана; варианты не показаны.");
        } else {
          const list = severity === "severe" ? r.severe : r.nonsevere;
          addCard(cards, severity === "severe" ? "Тяжёлое течение" : "Нетяжёлое течение", list);
        }
        if (group === "II" && severity === "nonsevere" && r.note) notes.push(r.note);
        if (group === "II" && a.shock === "yes") {
          notes.push("Септический шок: общие рекомендации СКАТ указывают карбапенемы 2-й группы как вторую линию, но локализационная таблица СКАТ не определяет комбинацию. Требуется клиническое подтверждение.");
          addCard(cards, "Дополнительная ветвь — требует клинического подтверждения", r.septicShock.options);
        }
        if (group === "II" && a.shock === "unknown") notes.push("Статус септического шока не установлен; условная вторая линия не добавлена.");
      } else if (group === "IIIa") {
        addCard(cards, "Первая линия", r.firstLine);
        addCard(cards, "Вторая линия", r.secondLine);
      } else {
        addCard(cards, "Комбинированная терапия", r.regimens);
        if (a.mrsa === "yes") addCard(cards, "Добавить к выбранному режиму при риске MRSA", r.MRSAAddOn, "conditional");
        if (a.mrsa === "unknown") notes.push("Факторы риска MRSA не оценены; линезолид автоматически не добавляется.");
      }
    }

    if (group === "IIIb" && a.candidaConfirm === "yes") {
      const c = model.commonPostRoute.invasiveCandida;
      if (a.candidaState === "stable") addCard(cards, "Тип IV — антифунгальная терапия", [c.retainedOptions[0]]);
      else if (a.candidaState === "severe") addCard(cards, "Тип IV — антифунгальная терапия", [c.retainedOptions[1]]);
      else notes.push("Критерии типа IV подтверждены, но состояние для выбора между флуконазолом и микафунгином не указано.");
      if (c.status === "requires_clinical_review") notes.push("Назначение антифунгальной терапии требует клинической оценки.");
    } else if (group === "IIIb" && a.candidaConfirm === "uncertain") {
      notes.push("Риск инвазивного кандидоза не установлен; тип IV автоматически не присваивается.");
    }

    return { cards, notes };
  }

  return { classifyCommunity, classifyNosocomial, getRecommendations };
});
