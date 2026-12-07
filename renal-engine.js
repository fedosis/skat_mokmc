(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.RenalDoseEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const round = (n, digits) => Number(n.toFixed(digits == null ? 1 : digits));
  const validPositive = value => Number.isFinite(Number(value)) && Number(value) > 0;
  const manual = (message, warnings) => ({
    kind: "manual",
    title: "Автоматическая коррекция не выполняется",
    lines: [message],
    warnings: warnings || []
  });
  const automatic = (title, lines, warnings) => ({
    kind: "automatic",
    title,
    lines: Array.isArray(lines) ? lines : [lines],
    warnings: warnings || []
  });
  const conditional = (title, lines, warnings) => ({
    kind: "conditional",
    title,
    lines: Array.isArray(lines) ? lines : [lines],
    warnings: warnings || []
  });

  function calculateCockcroftGault(input) {
    const x = input || {};
    if (x.stable !== true) {
      return { ok:false, code:"unstable", error:"Автоматический расчёт запрещён: подтвердите стабильный креатинин. При ОПП/нестабильном креатинине формула неприменима." };
    }
    if (x.dialysis === true) {
      return { ok:false, code:"dialysis", error:"ЗПТ/диализ не входят в автоматический сценарий первой версии." };
    }
    if (x.sex !== "male" && x.sex !== "female") {
      return { ok:false, code:"sex", error:"Укажите пол для формулы Cockcroft–Gault." };
    }
    const age = Number(x.age);
    const weight = Number(x.weightKg);
    const creatinine = Number(x.creatinine);
    if (!Number.isFinite(age) || age < 18 || age > 120) {
      return { ok:false, code:"age", error:"Возраст должен быть от 18 до 120 лет." };
    }
    if (!Number.isFinite(weight) || weight <= 0 || weight > 400) {
      return { ok:false, code:"weight", error:"Введите корректную массу для формулы Cockcroft–Gault." };
    }
    if (!Number.isFinite(creatinine) || creatinine <= 0) {
      return { ok:false, code:"creatinine", error:"Введите положительное значение креатинина." };
    }
    let scrMgDl;
    if (x.creatinineUnit === "umol") scrMgDl = creatinine / 88.4;
    else if (x.creatinineUnit === "mgdl") scrMgDl = creatinine;
    else return { ok:false, code:"creatinineUnit", error:"Выберите единицы измерения креатинина." };
    const factor = x.sex === "female" ? 0.85 : 1;
    const crcl = ((140 - age) * weight) / (72 * scrMgDl) * factor;
    if (!Number.isFinite(crcl) || crcl < 0) {
      return { ok:false, code:"formula", error:"Не удалось рассчитать клиренс креатинина. Проверьте исходные данные." };
    }
    const egfrMdrd = calculateMDRD({sex:x.sex,age,creatinine,creatinineUnit:x.creatinineUnit,stable:true,dialysis:false,bsa:x.bsa});
    return {
      ok:true,
      crcl,
      displayCrCl:round(crcl,1),
      egfrMdrd:egfrMdrd.ok ? egfrMdrd : null,
      creatinineMgDl:round(scrMgDl,3),
      formula:"Cockcroft–Gault",
      unit:"мл/мин",
      indexed:false,
      note:"Использован абсолютный КК в мл/мин. Масса для формулы введена пользователем и автоматически не переопределялась."
    };
  }


  function calculateMDRD(input) {
    const x = input || {};
    const fail = (code,error) => ({ok:false,code,error});
    if (x.stable !== true) return fail("unstable","Расчёт MDRD запрещён при ОПП/нестабильном креатинине.");
    if (x.dialysis === true) return fail("dialysis","MDRD не используется для автоматического дозирования при ЗПТ.");
    if (x.sex !== "male" && x.sex !== "female") return fail("sex","Укажите пол для расчёта MDRD.");
    const age = Number(x.age), creatinine = Number(x.creatinine);
    if (!Number.isFinite(age) || age < 18 || age > 120) return fail("age","Возраст для MDRD должен быть от 18 до 120 лет.");
    if (!Number.isFinite(creatinine) || creatinine <= 0) return fail("creatinine","Введите положительное значение креатинина.");
    let scrMgDl;
    if (x.creatinineUnit === "umol") scrMgDl = creatinine / 88.4;
    else if (x.creatinineUnit === "mgdl") scrMgDl = creatinine;
    else return fail("creatinineUnit","Выберите единицы измерения креатинина.");
    const sexFactor = x.sex === "female" ? 0.742 : 1;
    const egfr = 175 * Math.pow(scrMgDl,-1.154) * Math.pow(age,-0.203) * sexFactor;
    if (!Number.isFinite(egfr) || egfr < 0) return fail("formula","Не удалось рассчитать СКФ MDRD. Проверьте исходные данные.");
    const result = {
      ok:true, egfr, displayEGFR:round(egfr,1), creatinineMgDl:round(scrMgDl,3),
      formula:"MDRD-4 (IDMS, стандартная ветвь)",
      unit:"мл/мин/1,73 м²", indexed:true,
      note:"Расчёт предполагает креатинин, стандартизованный относительно IDMS; используется ветвь MDRD без множителя 1,212, а не race-free уравнение. MDRD — старая формула, менее точная при высокой СКФ; применять для дозирования только когда это соответствует методу и единицам в источнике конкретного препарата."
    };
    if (x.bsa != null && String(x.bsa).trim() !== "") {
      const bsa=Number(x.bsa);
      if (!Number.isFinite(bsa) || bsa<=0) result.bsaError="Площадь поверхности тела должна быть положительным числом; абсолютная СКФ не рассчитана.";
      else {
        result.bsa=bsa;
        result.egfrAbsolute=egfr*bsa/1.73;
        result.displayEGFRAbsolute=round(result.egfrAbsolute,1);
      }
    }
    return result;
  }

  function selectRenalMetric(drug, kidneyFunction) {
    const basis = drug && drug.renalBasis ? drug.renalBasis : "crcl_absolute";
    const k = kidneyFunction || {};
    if (basis === "crcl_absolute") {
      const value = Number(k.crcl);
      return Number.isFinite(value) ? {ok:true,value,basis,unit:"мл/мин",label:"КК Cockcroft–Gault"} : {ok:false,error:"Нет рассчитанного абсолютного КК."};
    }
    if (basis === "egfr_indexed_mdrd") {
      const value = Number(k.egfrMdrd && k.egfrMdrd.egfr);
      return Number.isFinite(value) ? {ok:true,value,basis,unit:"мл/мин/1,73 м²",label:"СКФ MDRD"} : {ok:false,error:"Для этой инструкции требуется расчёт СКФ MDRD."};
    }
    if (basis === "egfr_absolute_mdrd") {
      const value = Number(k.egfrMdrd && k.egfrMdrd.egfrAbsolute);
      return Number.isFinite(value) ? {ok:true,value,basis,unit:"мл/мин",label:"Абсолютная СКФ MDRD"} : {ok:false,error:"Для этой инструкции требуется СКФ MDRD и площадь поверхности тела."};
    }
    return {ok:false,error:"Метод/единицы коррекции для этого препарата не верифицированы."};
  }

  function acceptKnownRenalFunction(input) {
    const x = input || {};
    const fail = (code,error) => ({ok:false,code,error});
    if (x.stable !== true) return fail("unstable","Автоматический расчёт запрещён: подтвердите стабильную функцию почек, без ОПП.");
    if (x.dialysis === true) return fail("dialysis","ЗПТ/диализ не входят в автоматический сценарий.");
    if (!["crcl","egfr_absolute","egfr_indexed"].includes(x.metric)) return fail("metric","Укажите тип показателя функции почек.");
    if (x.value == null || String(x.value).trim() === "" || !Number.isFinite(Number(x.value)) || Number(x.value) < 0) return fail("value","Введите неотрицательное числовое значение КК или СКФ.");
    let k=Number(x.value), approximate=false;
    const egfr=x.metric !== "crcl";
    if (x.metric === "egfr_indexed") {
      if (x.bsa != null && String(x.bsa).trim() !== "") {
        const bsa=Number(x.bsa);
        if (!Number.isFinite(bsa) || bsa<=0) return fail("bsa","Введите положительную площадь поверхности тела в м².");
        k=k*bsa/1.73;
      } else {
        if (x.approximateConfirmed !== true) return fail("approximation","Укажите площадь поверхности тела либо подтвердите приближение КК ≈ СКФ при обычном телосложении.");
        approximate=true;
      }
    }
    if (!Number.isFinite(k)) return fail("value","Некорректное значение функции почек.");
    const indexedValue = egfr && x.metric === "egfr_indexed" ? Number(x.value) : null;
    const absoluteValue = egfr ? (x.metric === "egfr_absolute" ? Number(x.value) : (x.bsa != null && String(x.bsa).trim() !== "" ? k : null)) : null;
    const outputUnit = egfr && x.metric === "egfr_indexed" && (x.bsa == null || String(x.bsa).trim() === "") ? "мл/мин/1,73 м²" : "мл/мин";
    return {ok:true,crcl:k,displayCrCl:round(k,1),unit:outputUnit,indexed:outputUnit==="мл/мин/1,73 м²",metric:x.metric,
      inputValue:Number(x.value),approximate,egfr,
      egfrIndexed:indexedValue == null ? null : {egfr:indexedValue,displayEGFR:round(indexedValue,1),unit:"мл/мин/1,73 м²"},
      egfrAbsolute:absoluteValue == null ? null : {egfr:absoluteValue,displayEGFR:round(absoluteValue,1),unit:"мл/мин"},
      formula:egfr ? (x.metric === "egfr_indexed" && (x.bsa == null || String(x.bsa).trim() === "") ? "Введённая индексированная СКФ" : "Абсолютная СКФ") : "Введённый КК",
      note:egfr ? "Введённая СКФ используется только как тот показатель, который указан в источнике конкретного препарата. Не приравнивайте индексированную СКФ к абсолютному КК без обоснования." : "Использован введённый абсолютный КК."};
  }

  function calculateDose(data, drugId, crcl, options) {
    const list = data && Array.isArray(data.drugs) ? data.drugs : [];
    const drug = list.find(x => x.id === drugId);
    if (!drug) return manual("Препарат не найден в дозировочной базе.");
    const k = Number(crcl);
    if (!Number.isFinite(k) || k < 0) return manual("Некорректное значение КК.");
    const o = options || {};
    const note = drug.note ? [drug.note] : [];

    if (drug.status === "blocked") {
      return { kind:"blocked", title:"Препарат заблокирован", lines:[drug.note], warnings:["Не использовать автоматический расчёт до разрешения блокирующего противоречия."] };
    }
    if (drug.status === "manual") {
      return manual(drug.note, ["КК рассчитан, но он не является достаточным основанием для автоматического выбора дозы."]);
    }

    switch (drug.rule) {
      case "unchanged": {
        const warnings = note.slice();
        if (drugId === "azithromycin" && k < 10) warnings.push("КК <10 мл/мин: осторожность; валидированной фиксированной схемы снижения дозы нет.");
        if (drugId === "linezolid") warnings.push("При тяжёлой ХПН/длительном курсе контролировать ОАК; ТЛМ — при доступности.");
        if (drugId === "metronidazole" && k < 10) warnings.push("При терминальной ХПН возможно накопление метаболитов; при диализе режим требует отдельной оценки.");
        return automatic("Коррекция дозы по КК не требуется", ["Сохранить исходную стандартную схему без изменения дозы по КК."], warnings);
      }
      case "maintenance_percent": {
        if (!validPositive(o.maintenanceDoseMg)) return manual("Введите исходную разовую поддерживающую дозу в мг. Начальную дозу уменьшать не следует.");
        const dose = Number(o.maintenanceDoseMg);
        const interval = Number(o.intervalHours);
        if (!Number.isFinite(interval) || interval <= 0) return manual("Укажите интервал исходной поддерживающей схемы в часах.");
        if (k > 30) return automatic("Поддерживающая доза без коррекции", ["Начальную дозу не уменьшать.", "Поддерживающая доза: " + dose + " мг q" + interval + " ч."], note);
        const factor = k >= 10 ? 0.5 : 0.25;
        return automatic("Снижение поддерживающей дозы азтреонама", [
          "Начальную дозу не уменьшать.",
          "Поддерживающая доза: " + round(dose * factor,2) + " мг q" + interval + " ч (" + (factor * 100) + "% исходной разовой дозы)."
        ], note);
      }
      case "amox_clav_iv":
        if (o.regimenConfirmed !== true) return manual("Подтвердите, что назначена именно в/в форма 1,2 г (1000/200 мг).");
        if (k > 30) return automatic("Амоксициллин/клавуланат в/в 1,2 г", ["Коррекция не требуется; использовать исходный режим для подтверждённой в/в формы 1,2 г (1000/200 мг)."], note);
        if (k >= 10) return automatic("Амоксициллин/клавуланат в/в 1,2 г", ["Начальная доза: 1,2 г; затем 600 мг q12 ч."], note);
        return automatic("Амоксициллин/клавуланат в/в 1,2 г", ["Начальная доза: 1,2 г; затем 600 мг q24 ч."], note);
      case "daptomycin":
        if (o.regimenConfirmed !== true) return manual("Подтвердите исходный локальный режим 4–6 мг/кг q24 ч.");
        return automatic("Даптомицин", [k >= 30 ? "4–6 мг/кг q24 ч — интервал не меняется." : "4–6 мг/кг q48 ч — разовая доза сохраняется, интервал увеличивается."], note);
      case "clarithromycin":
        if (o.regimenConfirmed !== true) return manual("Подтвердите исходный режим 500 мг q12 ч; для иных режимов автоматизация не предусмотрена.");
        return automatic("Кларитромицин — исходный режим 500 мг q12 ч", [k < 30 ? "250 мг q12 ч (50% исходной суточной дозы)." : "500 мг q12 ч — коррекция не требуется."], note);
      case "cotrimoxazole": {
        if (k < 15) return manual("КК <15 мл/мин: применение не рекомендуется; автоматическую дозу не выводить.", note);
        if (!validPositive(o.dailyTmpMg)) return manual("Введите исходную суточную дозу триметоприма в мг; пересчёт выполняется по компоненту триметоприм.");
        const daily = Number(o.dailyTmpMg);
        return automatic("Ко-тримоксазол", [k > 30 ? "Суточная доза триметоприма: " + daily + " мг (без коррекции)." : "Суточная доза триметоприма: " + round(daily/2,2) + " мг (50% исходной суточной дозы)."], note);
      }
      case "levofloxacin": {
        const reg = o.regimen;
        if (reg !== "500_q24" && reg !== "500_q12") return manual("Выберите поддерживаемый исходный режим: 500 мг q24 ч или 500 мг q12 ч.");
        const originalInterval = reg === "500_q24" ? 24 : 12;
        if (k > 50) return automatic("Левофлоксацин — исходный режим 500 мг q" + originalInterval + " ч", ["500 мг q" + originalInterval + " ч — коррекция не требуется."], note);
        if (k >= 20) return automatic("Левофлоксацин", ["Первая доза: 500 мг.", "Затем 250 мг q" + originalInterval + " ч."], note);
        if (k >= 10) return automatic("Левофлоксацин", ["Первая доза: 500 мг.", "Затем 125 мг q" + originalInterval + " ч."], note);
        return automatic("Левофлоксацин", ["Первая доза: 500 мг.", "Затем 125 мг q24 ч."], note);
      }
      case "imipenem_table": {
        const tables = {
          "500_q6": {label:"500 мг q6 ч", values:["400 мг q6 ч","300 мг q6 ч","200 мг q6 ч"]},
          "1000_q8": {label:"1 г q8 ч", values:["500 мг q6 ч","500 мг q8 ч","500 мг q12 ч"]},
          "1000_q6": {label:"1 г q6 ч (специальный режим)", values:["750 мг q8 ч","500 мг q6 ч","500 мг q12 ч"]}
        };
        const t = tables[o.regimen];
        if (!t) return manual("Выберите один из исходных режимов, представленных в таблице коррекции.");
        if (k > 89) return manual("Для КК >89 мл/мин таблица коррекции не задаёт отдельный режим. Не экстраполировать автоматически.", note);
        if (k < 15) return manual("При КК <15 мл/мин имипенем не применять, если не планируется гемодиализ в ближайшие 48 часов. Диализный режим не автоматизирован.", note);
        const index = k >= 60 ? 0 : (k >= 30 ? 1 : 2);
        const warnings = note.slice();
        if (o.regimen === "1000_q6") warnings.push("1 г q6 ч — отдельный режим для тяжёлых инфекций/возбудителей с промежуточной чувствительностью; не выбирать автоматически.");
        return conditional("Имипенем/циластатин — исходный режим " + t.label, [t.values[index] + " (поддерживающая схема)."], warnings);
      }
      case "meropenem_table": {
        const base = o.regimen === "1000_q8" ? 1000 : (o.regimen === "2000_q8" ? 2000 : 0);
        if (!base) return manual("Выберите исходный режим меропенема: 1 г q8 ч или 2 г q8 ч.");
        let dose, interval;
        if (k > 50) { dose = base; interval = 8; }
        else if (k > 25) { dose = base; interval = 12; }
        else if (k >= 10) { dose = base / 2; interval = 12; }
        else { dose = base / 2; interval = 24; }
        const warnings = note.slice();
        if (base === 2000) warnings.push("Для исходной разовой дозы 2 г инструкция отмечает ограниченность данных; автоматический вывод требует согласования.");
        return conditional("Меропенем — исходный режим " + (base/1000) + " г q8 ч", [round(dose,0) + " мг q" + interval + " ч."], warnings);
      }
      case "sulbactam_caps":
        if (k >= 30) return automatic("Сульбактам", ["Коррекция не требуется; обычный максимум — 4 г/сут."], note);
        if (k >= 15) return automatic("Сульбактам", ["Максимум: 1 г q12 ч (2 г/сут).", "Дозу второго компонента комбинации корректировать отдельно."], note);
        return automatic("Сульбактам", ["Максимум: 500 мг q12 ч (1 г/сут).", "Дозу второго компонента комбинации корректировать отдельно."], note);
      case "cefazolin":
        if (o.regimenConfirmed !== true) return manual("Подтвердите локальную разовую дозу 1 г; начальная нагрузочная доза сохраняется.");
        if (k >= 55) return automatic("Цефазолин — после начальной нагрузочной дозы", ["Обычная поддерживающая доза; коррекция по КК не требуется."], note);
        if (k > 10 && k < 11) return manual("Таблица задаёт соседние целочисленные диапазоны ≤10 и 11–34 мл/мин. Для дробного значения между 10 и 11 мл/мин источник не определяет режим; требуется ручная оценка.", note);
        if (k > 10 && k < 55) {
          if (k >= 35) return automatic("Цефазолин — после начальной нагрузочной дозы", ["1 г q8 ч."], note);
          return automatic("Цефазолин — после начальной нагрузочной дозы", ["500 мг q12 ч."], note);
        }
        return conditional("Цефазолин — после начальной нагрузочной дозы", ["500 мг q18–24 ч. Интервал в указанном диапазоне не выбирается автоматически; требуется клиническое решение."], note);
      case "cefotaxime":
        if (o.regimenConfirmed !== true) return manual("Подтвердите исходный режим 2 г q8 ч.");
        return automatic("Цефотаксим — исходный режим 2 г q8 ч", [k >= 10 ? "2 г q8 ч — коррекция не требуется." : "Начальная доза: 2 г; затем 1 г q8 ч (поддерживающая суточная доза уменьшена вдвое)."], note);
      case "ceftriaxone":
        if (o.regimenConfirmed !== true) return manual("Подтвердите локальный исходный режим 2 г q12 ч (4 г/сут); для других режимов этот расчёт не применяется.");
        if (k >= 10) return automatic("Цефтриаксон", ["При изолированной почечной недостаточности коррекция обычно не требуется."], note);
        return conditional("Цефтриаксон — ограничение суточной дозы", ["При КК <10 мл/мин: не более 2 г/сут.", "Локальный режим 2 г q12 ч составляет 4 г/сут и превышает этот предел. Калькулятор не выбирает новую разовую дозу/интервал автоматически; требуется пересмотр схемы."], note);
      case "cefepime_table": {
        const table = {
          "500_q12":["500 мг q12 ч","500 мг q24 ч","500 мг q24 ч","250 мг q24 ч"],
          "1000_q12":["1 г q12 ч","1 г q24 ч","500 мг q24 ч","250 мг q24 ч"],
          "2000_q12":["2 г q12 ч","2 г q24 ч","1 г q24 ч","500 мг q24 ч"],
          "2000_q8":["2 г q8 ч","2 г q12 ч","2 г q24 ч","1 г q24 ч"]
        };
        const labels = {"500_q12":"500 мг q12 ч","1000_q12":"1 г q12 ч","2000_q12":"2 г q12 ч","2000_q8":"2 г q8 ч"};
        if (!table[o.regimen]) return manual("Выберите исходный режим цефепима из таблицы.");
        const index = k > 60 ? 0 : (k >= 30 ? 1 : (k >= 11 ? 2 : 3));
        return automatic("Цефепим — исходный режим " + labels[o.regimen], [table[o.regimen][index] + "."], note);
      }
      case "manual_units":
      case "manual_weight_policy":
        return manual(drug.note, ["Автоматизация не включена до разрешения указанного методологического вопроса."]);
      case "manual_combination_components":
        return manual("Для формы 1000/500 мг (2:1) есть независимые ограничения компонентов: при КК <10 после начальной дозы суточную дозу цефотаксима уменьшить вдвое; максимум сульбактама — 2 г/сут при КК 15–30 и 1 г/сут при КК <15. Для фиксированного соотношения максимальная доза комбинации — 6 г/сут и 3 г/сут соответственно. При конфликте компонентов не пересобирать комбинацию автоматически; требуется ручной подбор.", note);
      case "cefoperazone_sulbactam_caps":
        if (o.ratioConfirmed !== true) return manual("Подтвердите, что используется форма цефоперазон/сульбактам 1:1.");
        if (k >= 30) return conditional("Цефоперазон/сульбактам 1:1", ["КК ≥30 мл/мин: стандартная доза по локальному алгоритму."], note);
        if (k >= 15) return conditional("Цефоперазон/сульбактам 1:1 — ограничение сульбактама", ["Максимум сульбактама: 1 г q12 ч (2 г/сут).", "Максимум комбинации 1:1: 2 г q12 ч (4 г/сут)."], note.concat(["При тяжёлой инфекции может потребоваться дополнительный цефоперазон отдельно."]));
        return conditional("Цефоперазон/сульбактам 1:1 — ограничение сульбактама", ["Максимум сульбактама: 500 мг q12 ч (1 г/сут).", "Максимум комбинации 1:1: 1 г q12 ч (2 г/сут)."], note.concat(["При тяжёлой инфекции может потребоваться дополнительный цефоперазон отдельно."]));
      case "ceftaroline":
        if (o.regimenConfirmed !== true) return manual("Подтвердите стандартный исходный режим 600 мг q12 ч. Специальный q8 ч режим здесь не автоматизирован.");
        if (k > 50) return automatic("Цефтаролин — стандартный режим", ["600 мг q12 ч."], note);
        if (k > 30) return automatic("Цефтаролин — стандартный режим", ["400 мг q12 ч."], note);
        if (k >= 15) return automatic("Цефтаролин — стандартный режим", ["300 мг q12 ч."], note);
        return automatic("Цефтаролин — стандартный режим", ["200 мг q12 ч."], note);
      case "ceftazidime_high_dose":
        if (o.regimenConfirmed !== true) return manual("Подтвердите, что исходная локальная схема — именно 2 г q8 ч.");
        if (k > 50) return conditional("Цефтазидим — подтверждённый локальный режим 2 г q8 ч", ["2 г q8 ч."], note);
        if (k > 30) return conditional("Цефтазидим — подтверждённый локальный режим 2 г q8 ч", ["2 г q12 ч."], note);
        if (k > 15) return conditional("Цефтазидим — подтверждённый локальный режим 2 г q8 ч", ["2 г q24 ч."], note);
        if (k >= 6) return conditional("Цефтазидим — подтверждённый локальный режим 2 г q8 ч", ["1 г q24 ч."], note);
        return conditional("Цефтазидим — подтверждённый локальный режим 2 г q8 ч", ["1 г q48 ч."], note);
      case "ceftazidime_avibactam":
        if (o.regimenConfirmed !== true) return manual("Подтвердите стандартный исходный режим 2,5 г q8 ч (2 г/0,5 г).");
        if (k > 50) return automatic("Цефтазидим/авибактам — стандартный режим 2,5 г q8 ч", ["2,5 г q8 ч."], note);
        if (k > 30) return automatic("Цефтазидим/авибактам — стандартный режим 2,5 г q8 ч", ["1,25 г q8 ч."], note);
        if (k > 15) return automatic("Цефтазидим/авибактам — стандартный режим 2,5 г q8 ч", ["0,94 г q12 ч."], note);
        if (k > 5) return automatic("Цефтазидим/авибактам — стандартный режим 2,5 г q8 ч", ["0,94 г q24 ч."], note);
        return automatic("Цефтазидим/авибактам — стандартный режим 2,5 г q8 ч", ["0,94 г q48 ч."], note);
      case "ertapenem":
        if (o.regimen !== "1000_q24" && o.regimen !== "1000_q12") return manual("Выберите исходный режим эртапенема.");
        if (o.regimen === "1000_q12") return manual("Исходный локальный режим 1 г q12 ч не соответствует стандартному зарегистрированному режиму; автоматическая коррекция для него не выполняется.", note);
        if (k > 30) return automatic("Эртапенем — стандартный режим", ["1 г q24 ч."], note);
        return automatic("Эртапенем — стандартный режим", ["500 мг q24 ч."], note);
      default:
        return manual("Для выбранного препарата нет реализованного алгоритма коррекции.");
    }
  }

  return { calculateCockcroftGault, calculateMDRD, selectRenalMetric, acceptKnownRenalFunction, calculateDose };
});
