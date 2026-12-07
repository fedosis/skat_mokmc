(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.Presentation = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const notes = {
    "invalid_answers": "Проверьте обязательные ответы для выбранной ветви.",
    "consultation": "По СКАТ для пациентов IIIb типа требуется консультация клинического фармаколога.",
    "sep_undetermined_focus": "Первичный очаг не определён: показаны обе группы по локализациям из СКАТ.",
    "sep_anaerobic": "Метронидазол добавляется только к выбранному цефалоспориновому варианту; не переносить его автоматически на альтернативы цефалоспоринам.",
    "ssti_necrotizing_allergy": "Сочетание некротической инфекции и аллергии на бета-лактамы не имеет готовой отфильтрованной схемы; требуется клиническое решение.",
    "lrt_severity_missing": "Тяжесть внебольничной пневмонии не указана; варианты не показаны.",
    "lrt_shock_review": "Септический шок: общие рекомендации СКАТ указывают карбапенемы 2-й группы как вторую линию, но локализационная таблица СКАТ не определяет комбинацию. Требуется клиническое подтверждение.",
    "candida_review": "Назначение антифунгальной терапии требует клинической оценки.",
    "route_missing": "Для выбранной комбинации локализации и типа пациента маршрут не найден."
  };
  const titles = {
    "focus": "По предполагаемому очагу",
    "focus_undetermined": "Возможные варианты при неустановленном очаге",
    "alternatives": "Альтернативы",
    "anaerobic": "Метронидазол ± к цефалоспориновым вариантам",
    "first_line": "Первая линия",
    "urosepsis": "Дополнение при уросепсисе",
    "shock": "Вторая линия при септическом шоке",
    "main": "Основные варианты",
    "sep_uti": "Дополнение к базовой схеме при инфекции мочевыводящих путей",
    "sep_tige": "Дополнение к базовой схеме при инфекции кожи/мягких тканей, абдоминальной инфекции или ИОХВ",
    "combination": "Комбинированная терапия",
    "efaecium": "Добавить к каждому выбранному режиму при риске Enterococcus faecium",
    "filtered": "Варианты по СКАТ после локального фильтра",
    "options": "Варианты",
    "allergy": "При аллергии на бета-лактамы",
    "erysipelas": "Рожа",
    "necrotizing": "Некротическая инфекция",
    "optional_addons": "Дополнение ± к базовой схеме",
    "standalone": "Отдельный вариант по СКАТ",
    "lrt_shock": "Дополнительная ветвь — требует клинического подтверждения",
    "second_line": "Вторая линия",
    "mrsa": "Добавить к выбранному режиму при риске MRSA",
    "candida": "Тип IV — антифунгальная терапия",
    "severe": "Тяжёлое течение",
    "nonsevere": "Нетяжёлое течение"
  };
  const regimenNotes = {
    "missing_local_dose": "Не удалось однозначно сопоставить компонент с отдельной строкой приложения № 4. Дозу не выводить.",
    "choose_carbapenem": "Выберите один из препаратов, входящих в эту группу.",
    "missing_named_local_dose": "В приложении № 4 нет однозначной стандартной дозировки для этого наименования.",
    "optional_beta_lactam": "В СКАТ указан только класс препаратов, без конкретного МНН. Калькулятор не выбирает его автоматически.",
    "ceftriaxone_source_discrepancy": "СКАТ указывает 4 г/сут; в приложении № 4 приведено «2 г 1–2 раза в сутки с интервалом 6–8 часов». Эти формулировки не согласуются однозначно. Показана исходная запись приказа без пересчёта."
  };
  const errors = {
    "cg": {
      "unstable": "Автоматический расчёт запрещён: подтвердите стабильный креатинин. При ОПП/нестабильном креатинине формула неприменима.",
      "dialysis": "ЗПТ/диализ не входят в автоматический сценарий первой версии.",
      "sex": "Укажите пол для формулы Cockcroft–Gault.",
      "age": "Возраст должен быть от 18 до 120 лет.",
      "weight": "Введите корректную массу для формулы Cockcroft–Gault.",
      "creatinine": "Введите положительное значение креатинина.",
      "creatinineUnit": "Выберите единицы измерения креатинина.",
      "formula": "Не удалось рассчитать клиренс креатинина. Проверьте исходные данные."
    },
    "mdrd": {
      "unstable": "Расчёт MDRD запрещён при ОПП/нестабильном креатинине.",
      "dialysis": "MDRD не используется для автоматического дозирования при ЗПТ.",
      "sex": "Укажите пол для расчёта MDRD.",
      "age": "Возраст для MDRD должен быть от 18 до 120 лет.",
      "creatinine": "Введите положительное значение креатинина.",
      "creatinineUnit": "Выберите единицы измерения креатинина.",
      "formula": "Не удалось рассчитать СКФ MDRD. Проверьте исходные данные."
    },
    "direct": {
      "unstable": "Автоматический расчёт запрещён: функция почек должна быть стабильной, без ОПП.",
      "dialysis": "ЗПТ/диализ не входят в автоматический сценарий.",
      "metric": "Укажите тип показателя функции почек.",
      "value": "Введите неотрицательное числовое значение КК или СКФ."
    }
  };
  const formulaNotes = {
    "cg": "Использован абсолютный КК в мл/мин. Масса для формулы введена пользователем и автоматически не переопределялась.",
    "mdrd": "Расчёт предполагает креатинин, стандартизованный относительно IDMS; используется ветвь MDRD без множителя 1,212, а не race-free уравнение. MDRD — старая формула, менее точная при высокой СКФ; применять для дозирования только когда это соответствует методу и единицам в источнике конкретного препарата.",
    "direct": "Введённый показатель используется по исходному числовому значению; если для правила препарата требуется другой показатель, допускается приближённая подстановка 1:1 для первичной коррекции дозы."
  };
  const bsaError = "Площадь поверхности тела должна быть положительным числом; абсолютная СКФ не рассчитана.";
  const manualLines = {
    "unknown_renal_drug": "Препарат не найден в дозировочной базе.",
    "invalid_crcl": "Некорректное значение КК.",
    "aztreonam_dose": "Введите исходную разовую поддерживающую дозу в мг. Начальную дозу уменьшать не следует.",
    "aztreonam_interval": "Укажите интервал исходной поддерживающей схемы в часах.",
    "confirm_amox_clav": "Подтвердите, что назначена именно в/в форма 1,2 г (1000/200 мг).",
    "confirm_daptomycin": "Подтвердите исходный локальный режим 4–6 мг/кг q24 ч.",
    "confirm_clarithromycin": "Подтвердите исходный режим 500 мг q12 ч; для иных режимов автоматизация не предусмотрена.",
    "tmp_too_low": "КК <15 мл/мин: применение не рекомендуется; автоматическую дозу не выводить.",
    "tmp_daily_required": "Введите исходную суточную дозу триметоприма в мг; пересчёт выполняется по компоненту триметоприм.",
    "select_levofloxacin": "Выберите поддерживаемый исходный режим: 500 мг q24 ч или 500 мг q12 ч.",
    "select_imipenem": "Выберите один из исходных режимов, представленных в таблице коррекции.",
    "imipenem_above_table": "Для КК >89 мл/мин таблица коррекции не задаёт отдельный режим. Не экстраполировать автоматически.",
    "imipenem_below_table": "При КК <15 мл/мин имипенем не применять, если не планируется гемодиализ в ближайшие 48 часов. Диализный режим не автоматизирован.",
    "select_meropenem": "Выберите исходный режим меропенема: 1 г q8 ч или 2 г q8 ч.",
    "confirm_cefazolin": "Подтвердите локальную разовую дозу 1 г; начальная нагрузочная доза сохраняется.",
    "cefazolin_gap": "Таблица задаёт соседние целочисленные диапазоны ≤10 и 11–34 мл/мин. Для дробного значения между 10 и 11 мл/мин источник не определяет режим; требуется ручная оценка.",
    "confirm_cefotaxime": "Подтвердите исходный режим 2 г q8 ч.",
    "confirm_ceftriaxone": "Подтвердите локальный исходный режим 2 г q12 ч (4 г/сут); для других режимов этот расчёт не применяется.",
    "select_cefepime": "Выберите исходный режим цефепима из таблицы.",
    "manual_fixed_components": "Для формы 1000/500 мг (2:1) есть независимые ограничения компонентов: при КК <10 после начальной дозы суточную дозу цефотаксима уменьшить вдвое; максимум сульбактама — 2 г/сут при КК 15–30 и 1 г/сут при КК <15. Для фиксированного соотношения максимальная доза комбинации — 6 г/сут и 3 г/сут соответственно. При конфликте компонентов не пересобирать комбинацию автоматически; требуется ручной подбор.",
    "confirm_ratio": "Подтвердите, что используется форма цефоперазон/сульбактам 1:1.",
    "confirm_ceftaroline": "Подтвердите стандартный исходный режим 600 мг q12 ч. Специальный q8 ч режим здесь не автоматизирован.",
    "confirm_ceftazidime": "Подтвердите, что исходная локальная схема — именно 2 г q8 ч.",
    "confirm_avibactam": "Подтвердите стандартный исходный режим 2,5 г q8 ч (2 г/0,5 г).",
    "select_ertapenem": "Выберите исходный режим эртапенема.",
    "ertapenem_unsupported": "Исходный локальный режим 1 г q12 ч не соответствует стандартному зарегистрированному режиму; автоматическая коррекция для него не выполняется.",
    "unknown_rule": "Для выбранного препарата нет реализованного алгоритма коррекции."
  };
  const warningLines = {
    "blocked_rule": "Не использовать автоматический расчёт до разрешения блокирующего противоречия.",
    "manual_rule": "КК рассчитан, но он не является достаточным основанием для автоматического выбора дозы.",
    "azithromycin_low": "КК <10 мл/мин: осторожность; валидированной фиксированной схемы снижения дозы нет.",
    "linezolid_monitor": "При тяжёлой ХПН/длительном курсе контролировать ОАК; ТЛМ — при доступности.",
    "metronidazole_low": "При терминальной ХПН возможно накопление метаболитов; при диализе режим требует отдельной оценки.",
    "imipenem_special": "1 г q6 ч — отдельный режим для тяжёлых инфекций/возбудителей с промежуточной чувствительностью; не выбирать автоматически.",
    "meropenem_limited": "Для исходной разовой дозы 2 г инструкция отмечает ограниченность данных; автоматический вывод требует согласования.",
    "methodology_pending": "Автоматизация не включена до разрешения указанного методологического вопроса.",
    "cefoperazone_additional": "При тяжёлой инфекции может потребоваться дополнительный цефоперазон отдельно."
  };

  const own = (map,key) => map && Object.hasOwn(map,key) ? map[key] : undefined;
  const regimenLabel = (data,id) => own(data.display.regimens,id) ?? id;
  const componentLabel = (data,id,key) => own(own(data.display.components,id),key) ?? regimenLabel(data,id);
  const cardTitle = code => own(titles,code) ?? "";
  const routeNote = ({code},model) => code === "lrt_ii_nonsevere" ? model.routes.LRT.II.note : own(notes,code);
  const regimenNote = code => own(regimenNotes,code);
  const unresolvedNote = (component,localData) =>
    own(localData.notListed,component.copyId) ?? own(regimenNotes,component.reasonCode) ??
    "Для этого варианта нет однозначной привязки к дозировочной строке приложения № 4.";
  const findDrug = (data,id) => data.drugs.find(drug=>drug.id===id);
  const confirmationLabel = drug => drug?.renalOptions?.confirmationLabel || "Подтверждаю исходный режим для коррекции по КК";
  const renalError = (method,code) => own(own(errors,method),code) ?? "";
  const units = {ml_min:"мл/мин",ml_min_1_73m2:"мл/мин/1,73 м²"};
  const basisLabels = {crcl_absolute:"КК Cockcroft–Gault",egfr_indexed_mdrd:"СКФ MDRD (индексированная)",
    egfr_absolute_mdrd:"СКФ MDRD (абсолютная)"};
  const sourceLabels = {
    cg:basisLabels.crcl_absolute,mdrd_indexed:basisLabels.egfr_indexed_mdrd,mdrd_absolute:basisLabels.egfr_absolute_mdrd,
    entered_crcl:"Введённый КК",entered_egfr_indexed:"Введённая индексированная СКФ",
    entered_egfr_absolute:"Введённая абсолютная СКФ"
  };
  const renalMetricLabel = id => own({
    egfr_indexed:"СКФ, мл/мин/1,73 м²",egfr_absolute:"Абсолютная СКФ, мл/мин",crcl:"КК, мл/мин"
  },id);
  const metricErrors = {
    unverified_metric:"Метод/единицы коррекции для этого препарата не верифицированы.",
    missing_metric:"Нет доступного показателя функции почек для расчёта дозы."
  };
  const round = (n,digits=1) => Number(n.toFixed(digits));

  function kidneyFunctionView(result) {
    if (!result.ok) return {error:renalError(result.methodId,result.code)};
    const {methodId,unitId,crcl,egfr,egfrMdrd,egfrAbsolute,creatinineMgDl} = result;
    const formula = methodId === "direct" ? sourceLabels["entered_"+result.sourceMetric] :
      methodId === "mdrd" ? "MDRD-4 (IDMS, стандартная ветвь)" : "Cockcroft–Gault";
    return {
      formula,unit:units[unitId],note:formulaNotes[methodId],
      ...(crcl === undefined ? {} : {displayCrCl:round(crcl)}),
      ...(typeof egfr === "number" ? {displayEGFR:round(egfr)} : {}),
      ...(typeof egfrAbsolute === "number" ? {displayEGFRAbsolute:round(egfrAbsolute)} : {}),
      ...(creatinineMgDl === undefined ? {} : {creatinineMgDl:round(creatinineMgDl,3)}),
      ...(egfrMdrd ? {egfrMdrd:kidneyFunctionView(egfrMdrd)} : {}),
      ...(result.bsaErrorCode ? {bsaError} : {})
    };
  }

  function selectionError(missing,regimenData,localData) {
    const labels = missing.map(row => row.code === "required_choice" ? componentLabel(regimenData,row.regimenId,row.key) :
      (findDrug(localData,row.drugId)?.name ?? row.drugId) + " — исходный режим");
    return "Сначала уточните: " + labels.join(", ") + ".";
  }

  const correctionLabels = {
    automatic:"Коррекция по КК выполнена",conditional:"Условная коррекция по КК",
    blocked:"Коррекция заблокирована",manual:"Автоматическая коррекция не выполнена"
  };
  const quote = (data,ref) => ref?.table === "renal" && ref.field === "note" ? findDrug(data,ref.id)?.note : undefined;
  const hours = interval => "q" + (interval.value ?? interval.min + "–" + interval.max) + " ч";
  const grams = mg => String(mg/1000).replace(".",",") + " г";
  const weightDose = amount => amount.min + "–" + amount.max + " мг/кг";
  const mg = value => value + " мг";
  const usual = value => value >= 1000 ? grams(value) : mg(value);
  const doseInterval = (pair,format=mg) => format(pair.amount.value) + " " + hours(pair.interval);
  const capLine = ({doseMg,intervalHours,dailyMg}) => usual(doseMg) + " q" + intervalHours + " ч (" + grams(dailyMg) + "/сут).";

  function doseView(code,outcome) {
    const {base,maintenance,loading,amount,relative,limits,regimenId} = outcome;
    const cefazolin = "Цефазолин — после начальной нагрузочной дозы";
    const cefotaxime = "Цефотаксим — исходный режим 2 г q8 ч";
    const clarithromycin = "Кларитромицин — исходный режим 500 мг q12 ч";
    const amoxClav = "Амоксициллин/клавуланат в/в 1,2 г";
    const first = "Первая доза: ";
    switch (code) {
      case "unchanged": return ["Коррекция дозы по КК не требуется","Сохранить исходную стандартную схему без изменения дозы по КК."];
      case "aztreonam_unchanged": return ["Поддерживающая доза без коррекции","Начальную дозу не уменьшать.","Поддерживающая доза: " + doseInterval(base) + "."];
      case "aztreonam_reduced": return ["Снижение поддерживающей дозы азтреонама","Начальную дозу не уменьшать.",
        "Поддерживающая доза: " + doseInterval(maintenance) + " (" + relative.fraction*100 + "% исходной разовой дозы)."];
      case "amox_clav_unchanged": return [amoxClav,"Коррекция не требуется; использовать исходный режим для подтверждённой в/в формы 1,2 г (1000/200 мг)."];
      case "amox_clav_reduced": return [amoxClav,"Начальная доза: " + grams(loading.value) + "; затем " + doseInterval(maintenance) + "."];
      case "daptomycin": return ["Даптомицин",weightDose(maintenance.amount) + " " + hours(maintenance.interval) +
        (maintenance.interval.value === base.interval.value ? " — интервал не меняется." : " — разовая доза сохраняется, интервал увеличивается.")];
      case "clarithromycin_unchanged": return [clarithromycin,doseInterval(base) + " — коррекция не требуется."];
      case "clarithromycin_reduced": return [clarithromycin,doseInterval(maintenance) + " (" + relative.fraction*100 + "% исходной суточной дозы)."];
      case "cotrimoxazole": return ["Ко-тримоксазол","Суточная доза триметоприма: " + mg(amount.value) +
        (relative ? " (" + relative.fraction*100 + "% исходной суточной дозы)." : " (без коррекции).")];
      case "levofloxacin_unchanged": return ["Левофлоксацин — исходный режим " + doseInterval(base),doseInterval(base) + " — коррекция не требуется."];
      case "levofloxacin_reduced": return ["Левофлоксацин",first + mg(loading.value) + ".","Затем " + doseInterval(maintenance) + "."];
      case "imipenem": return ["Имипенем/циластатин — исходный режим " + doseInterval(base,usual) +
        (regimenId === "1000_q6" ? " (специальный режим)" : ""),doseInterval(maintenance) + " (поддерживающая схема)."];
      case "meropenem": return ["Меропенем — исходный режим " + doseInterval(base,grams),doseInterval(maintenance) + "."];
      case "sulbactam_unchanged": return ["Сульбактам","Коррекция не требуется; обычный максимум — " + grams(limits[0].dailyMg) + "/сут."];
      case "sulbactam_cap": return ["Сульбактам","Максимум: " + capLine(limits[0]),"Дозу второго компонента комбинации корректировать отдельно."];
      case "cefazolin_unchanged": return [cefazolin,"Обычная поддерживающая доза; коррекция по КК не требуется."];
      case "cefazolin_schedule": return [cefazolin,doseInterval(maintenance,usual) + "."];
      case "cefazolin_range": return [cefazolin,doseInterval(maintenance) +
        ". Интервал в указанном диапазоне не выбирается автоматически; требуется клиническое решение."];
      case "cefotaxime_unchanged": return [cefotaxime,doseInterval(base,grams) + " — коррекция не требуется."];
      case "cefotaxime_reduced": return [cefotaxime,"Начальная доза: " + grams(loading.value) + "; затем " +
        doseInterval(maintenance,grams) + " (поддерживающая суточная доза уменьшена вдвое)."];
      case "ceftriaxone_unchanged": return ["Цефтриаксон","При изолированной почечной недостаточности коррекция обычно не требуется."];
      case "ceftriaxone_cap": return ["Цефтриаксон — ограничение суточной дозы","При КК <10 мл/мин: не более " +
        grams(limits[0].dailyMg) + "/сут.","Локальный режим " + doseInterval(base,grams) + " составляет " +
        grams(base.dailyMg) + "/сут и превышает этот предел. Калькулятор не выбирает новую разовую дозу/интервал автоматически; требуется пересмотр схемы."];
      case "cefepime": return ["Цефепим — исходный режим " + doseInterval(base,usual),doseInterval(maintenance,usual) + "."];
      case "cefoperazone_unchanged": return ["Цефоперазон/сульбактам 1:1","КК ≥30 мл/мин: стандартная доза по локальному алгоритму."];
      case "cefoperazone_cap": return ["Цефоперазон/сульбактам 1:1 — ограничение сульбактама",
        "Максимум сульбактама: " + capLine(limits[0]),"Максимум комбинации 1:1: " + capLine(limits[1])];
      case "ceftaroline": return ["Цефтаролин — стандартный режим",doseInterval(maintenance) + "."];
      case "ceftazidime": return ["Цефтазидим — подтверждённый локальный режим 2 г q8 ч",doseInterval(maintenance,grams) + "."];
      case "avibactam": return ["Цефтазидим/авибактам — стандартный режим 2,5 г q8 ч",doseInterval(maintenance,grams) + "."];
      case "ertapenem": return ["Эртапенем — стандартный режим",doseInterval(maintenance,usual) + "."];
    }
    return [];
  }

  function manualView(code,outcome,localData,renalData) {
    const title = "Автоматическая коррекция не выполняется";
    switch (code) {
      case "blocked_source": return ["Препарат заблокирован",quote(renalData,outcome.sourceRef)];
      case "manual_source":
      case "manual_methodology": return [title,quote(renalData,outcome.sourceRef)];
      case "unresolved_component": return ["Доза компонента не определена",regimenNote(outcome.componentReasonCode) ||
        "В приложении № 4 нет однозначной дозировки для этого компонента."];
      case "missing_local_row": return ["Нет локальной дозировки","В приложении № 4 нет однозначной стандартной дозировки для выбранного наименования."];
      case "missing_renal_link": return ["Автоматическая коррекция не предусмотрена",
        "КК рассчитан, но для этого препарата/исходного режима нет подтверждённого правила коррекции, применимого к дозе приложения № 4. Требуется ручной подбор."];
      case "missing_confirmation": return ["Исходный режим не подтверждён",findDrug(localData,outcome.drugId)?.renalOptions?.confirmationLabel ||
        "Подтвердите исходную форму/режим на экране выбранной схемы."];
      case "missing_regimen": return ["Исходный режим не выбран","Выберите точный исходный режим на экране выбранной схемы."];
      case "colistimethate_direct_egfr": return ["Уточните КК для колистиметата натрия","Для этого препарата приближённая подстановка СКФ не используется."];
      case "unverified_metric":
      case "missing_metric": return ["Показатель для этой инструкции не рассчитан",metricErrors[code]];
      default: return [title,own(manualLines,code)];
    }
  }

  function warningView(warning,metric,renalData) {
    switch (warning.code) {
      case "renal_source_note": return quote(renalData,warning.sourceRef);
      case "dose_missing": return "КК рассчитан, но дозировка не выводится.";
      case "individual_dose": return "Требуется индивидуальный подбор режима.";
      case "approximate_metric": return "Для первичной коррекции дозы использовано значение " + sourceLabels[metric.sourceId] +
        " вместо " + basisLabels[metric.basis] + " по правилу 1:1. Результат приближённый.";
      case "exact_mdrd": return "Пороговые значения применены к " + basisLabels[metric.basis] + " (" +
        units[metric.unitId] + ") согласно привязке инструкции препарата.";
      default: return own(warningLines,warning.code);
    }
  }

  function adjustmentView(result,localData,renalData) {
    const {kind,code,outcome,metric,warnings} = result;
    const [title,...lines] = outcome.type === "manual" || outcome.type === "blocked" ?
      manualView(code,outcome,localData,renalData) : doseView(code,outcome);
    const exactMdrd = metric && !metric.approximate && (metric.sourceId === "mdrd_indexed" || metric.sourceId === "mdrd_absolute");
    const display = text => exactMdrd ? text.replace(/КК/g,"СКФ MDRD") : text;
    return {kind,title:display(title),lines:lines.filter(Boolean).map(display),
      warnings:warnings.map(w => warningView(w,metric,renalData)).filter(Boolean).map(display)};
  }

  return {regimenLabel,componentLabel,cardTitle,routeNote,kidneyFunctionView,renalError,
    selectionError,adjustmentView,regimenNote,unresolvedNote,confirmationLabel,correctionLabels,renalMetricLabel};
});
