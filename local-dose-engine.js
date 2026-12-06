(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.LocalDoseEngine = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const aliases = {
    "Азитромицин":"azithromycin",
    "Азтреонам":"aztreonam",
    "Ампициллин/сульбактам":"ampicillin_sulbactam",
    "Амоксициллин/клавуланат":"amoxicillin_clavulanate",
    "Амикацин":"amikacin",
    "Биапенем":"biapenem",
    "Ванкомицин":"vancomycin",
    "Гентамицин":"gentamicin",
    "Даптомицин":"daptomycin",
    "Доксициклин":"doxycycline",
    "Имипенем":"imipenem",
    "Кларитромицин":"clarithromycin",
    "Клиндамицин":"clindamycin",
    "Колистиметат натрия":"colistimethate",
    "Ко-тримоксазол":"cotrimoxazole",
    "Левофлоксацин":"levofloxacin",
    "Линезолид":"linezolid",
    "Метронидазол":"metronidazole",
    "Меропенем":"meropenem",
    "Моксифлоксацин":"moxifloxacin",
    "Полимиксин B":"polymyxin_b",
    "Полимиксин":"polymyxin_b",
    "Сульбактам":"not-listed:sulbactam-standalone",
    "Клавулановая кислота":"not-listed:clavulanate-standalone",
    "Клавуланат":"not-listed:clavulanate-standalone",
    "Клавулановой кислотой":"not-listed:clavulanate-standalone",
    "Клавулоновой кислотой":"not-listed:clavulanate-standalone",
    "Тигециклин":"tigecycline",
    "Цефазолин":"cefazolin",
    "Цефотаксим":"cefotaxime",
    "Цефотаксим/сульбактам":"cefotaxime_sulbactam",
    "Цефтриаксон":"ceftriaxone",
    "Цефепим":"cefepime",
    "Цефепим/сульбактам":"cefepime_sulbactam",
    "Цефоперазон/сульбактам":"cefoperazone_sulbactam",
    "Цефтаролин":"ceftaroline",
    "Цефтазидим":"ceftazidime",
    "Цефтазидим/авибактам":"ceftazidime_avibactam",
    "Цефтозолан/авибактам":"ceftolozane_avibactam",
    "Фосфомицин":"fosfomycin_iv",
    "Эртапенем":"ertapenem",
    "Нитрофуран":"not-listed:nitrofuran",
    "Цефуроксим":"not-listed:cefuroxime",
    "Пазуфлоксацин":"not-listed:pazufloxacin",
    "Амоксициллин":"not-listed:amoxicillin",
    "Ампициллин":"not-listed:ampicillin",
    "Цефтолозан/тазобактам":"not-listed:ceftolozane_tazobactam"
  };

  const carbapenems = ["imipenem","meropenem","biapenem"];
  const macrolides = ["azithromycin","clarithromycin"];
  const respiratoryFqs = ["levofloxacin","moxifloxacin"];

  const drug = (id,key,optional) => ({type:"drug",id,key:key||id,optional:!!optional});
  const choice = (key,label,options,optional,defaultValue) => ({
    type:"choice",key,label,options,optional:!!optional,
    ...(defaultValue ? {defaultValue} : {})
  });
  const combination = (key,label,parts,optional) => ({type:"combination",key,label,parts,optional:!!optional});
  const unresolved = (key,label,note,optional) => ({type:"unresolved",key,label,note,optional:!!optional});

  const fixedPairs = {
    "ампициллин + сульбактам":"ampicillin_sulbactam",
    "амоксициллин + клавулановая кислота":"amoxicillin_clavulanate",
    "амоксициллин + клавуланат":"amoxicillin_clavulanate",
    "амоксициллин + клавулановой кислотой":"amoxicillin_clavulanate",
    "амоксициллин + клавулоновой кислотой":"amoxicillin_clavulanate",
    "цефотаксим + сульбактам":"cefotaxime_sulbactam",
    "цефепим + сульбактам":"cefepime_sulbactam",
    "цефоперазон + сульбактам":"cefoperazone_sulbactam"
  };

  function getAlias(name) {
    const value = String(name||"").trim().toLowerCase();
    const key = Object.keys(aliases).find(candidate => candidate.toLowerCase() === value);
    return key ? aliases[key] : null;
  }

  function canonicalInhibitor(value) {
    const term = String(value||"").trim().toLowerCase();
    if (/сульбактам/.test(term)) return "сульбактам";
    if (/клавулан/.test(term)) return "клавулановая кислота";
    return term;
  }

  function parseCombinationPair(first,second,key,optional) {
    const normalized = String(first).trim().toLowerCase() + " + " + canonicalInhibitor(second);
    if (fixedPairs[normalized]) return drug(fixedPairs[normalized],fixedPairs[normalized],optional);
    const antibioticId = getAlias(first);
    if (/^сульбактам$/i.test(String(second).trim()) && antibioticId && !antibioticId.startsWith("not-listed:")) {
      return combination(key,String(first).trim() + "/" + String(second).trim(),[antibioticId,"sulbactam"],optional);
    }
    return unresolved(key,String(first).trim() + "/" + String(second).trim(),
      "В приложении № 4 нет отдельной дозировочной строки для этой фиксированной комбинации. Она рассматривается как единая комбинация; дозу нельзя собирать по аналогии из двух самостоятельных назначений.",optional);
  }

  function parsePart(raw, key, optional) {
    const part = String(raw||"").trim().replace(/[.,;]$/,"");
    if (!part) return null;
    const slashPair = part.match(/^(.+?)\s*\/\s*(сульбактам|клавулановая кислота|клавуланат|клавулановой кислотой|клавулоновой кислотой)$/i);
    if (slashPair) return parseCombinationPair(slashPair[1],slashPair[2],key,optional);
    if (/макролид/i.test(part) && /респираторн.*фторхинолон/i.test(part)) {
      return choice(key,"Макролид или респираторный фторхинолон",macrolides.concat(respiratoryFqs),optional);
    }
    if (/карбапенем/i.test(part)) return choice(key,"Карбапенем 2-й группы",carbapenems,optional);
    if (/цефалоспорин\s+III\s+поколения/i.test(part)) return choice(key,"Цефалоспорин III поколения",["cefotaxime","ceftriaxone","ceftazidime"],optional);
    if (/макролид/i.test(part)) return choice(key,"Макролид",macrolides,optional);
    if (/респираторн.*фторхинолон/i.test(part)) return choice(key,"Респираторный фторхинолон",respiratoryFqs,optional);
    if (/фторхинолон/i.test(part)) {
      const options = /кроме\s+моксифлоксацина/i.test(part) ? ["levofloxacin"] : respiratoryFqs;
      return choice(key,"Фторхинолон",options,optional);
    }
    if (/бета-лактам|β-лактам/i.test(part)) {
      return unresolved(key,"Бета-лактамный компонент", "В формулировке выбранного варианта конкретный бета-лактам не указан. Препарат и его дозу нельзя подставить автоматически.",optional);
    }
    let alias = getAlias(part);
    if (!alias) {
      const cleaned = part.replace(/\s*\([^)]*\)\s*/g,"").trim();
      alias = getAlias(cleaned);
    }
    if (alias) {
      if (alias.startsWith("not-listed:")) {
        const name = part;
        return unresolved(key,name,"В приложении № 4 нет однозначной стандартной дозировки для этого наименования.",optional);
      }
      return drug(alias,alias,optional);
    }
    return unresolved(key,part,"Не удалось однозначно сопоставить компонент с отдельной строкой приложения № 4. Дозу не выводить.",optional);
  }

  const overrides = {
    "Цефалоспорин III поколения + метронидазол": [
      choice("ceph3","Цефалоспорин III поколения",["cefotaxime","ceftriaxone","ceftazidime"]),
      drug("metronidazole")
    ],
    "Фторхинолон + метронидазол (кроме моксифлоксацина)": [
      choice("fquinolone","Фторхинолон (кроме моксифлоксацина)",["levofloxacin"]),
      drug("metronidazole")
    ],
    "Цефотаксим + макролид": [
      drug("cefotaxime"),
      choice("macrolide","Макролид",macrolides)
    ],
    "Цефтриаксон + макролид": [
      drug("ceftriaxone"),
      choice("macrolide","Макролид",macrolides)
    ],
    "Цефтаролин + макролид": [
      drug("ceftaroline"),
      choice("macrolide","Макролид",macrolides)
    ],
    "Цефотаксим ± сульбактам": [
      choice("cefotaxime_or_sulbactam","Вариант цефотаксима",["cefotaxime","cefotaxime_sulbactam"],false,"cefotaxime")
    ],
    "Цефепим ± сульбактам": [
      choice("cefepime_or_sulbactam","Вариант цефепима",["cefepime","cefepime_sulbactam"],false,"cefepime")
    ],
    "Цефтриаксон 4 г/сут ± сульбактам": [
      unresolved("ceftriaxone_sulbactam","Цефтриаксон ± сульбактам",
        "В приложении № 4 нет отдельной дозировочной строки для фиксированной комбинации цефтриаксона с сульбактамом. Не разделять её на два независимо выбираемых антибиотика и не выводить комбинированную дозу автоматически.")
    ],
    "Респираторный фторхинолон ± бета-лактам (левофлоксацин или моксифлоксацин)": [
      choice("respiratory_fq","Респираторный фторхинолон",respiratoryFqs),
      unresolved("beta_lactam","Возможный бета-лактамный компонент","В СКАТ указан только класс препаратов, без конкретного МНН. Калькулятор не выбирает его автоматически.",true)
    ],
    "Колистиметат натрия в/в и/или ингаляционно + карбапенем 2-й группы и/или тигециклин": [
      drug("colistimethate"),
      choice("carbapenem","Карбапенем 2-й группы",carbapenems,true),
      drug("tigecycline","tigecycline",true)
    ]
  };

  function resolveScheme(item) {
    const text = String(item||"").trim();
    if (overrides[text]) return {item:text,components:overrides[text].map(x=>({...x})),note:""};
    if (text === "Карбапенемы 2-й группы" || text === "Карбапенемы 2-й группы как вторая линия") {
      return {item:text,components:[choice("carbapenem","Карбапенем 2-й группы",carbapenems)],note:"Выберите один из препаратов, входящих в эту группу."};
    }
    if (text === "Цефтриаксон 4 г/сут") {
      return {item:text,components:[drug("ceftriaxone")],note:"СКАТ указывает 4 г/сут; в приложении № 4 приведено «2 г 1–2 раза в сутки с интервалом 6–8 часов». Эти формулировки не согласуются однозначно. Показана исходная запись приказа без пересчёта."};
    }
    const parts = text.split(/\s+±\s+/);
    const components = [];
    let index = 0;
    const addParts = (source, optional) => {
      const tokens = source.split(/\s+\+\s+/);
      for (let i=0;i<tokens.length;i++) {
        const first = tokens[i].trim();
        const second = tokens[i+1] && tokens[i+1].trim();
        if (second && /^(сульбактам|клавулановая кислота|клавуланат|клавулановой кислотой|клавулоновой кислотой)$/i.test(second)) {
          components.push(parseCombinationPair(first,second,"component_"+(++index),optional));
          i++;
          continue;
        }
        const parsed = parsePart(first,"component_"+(++index),optional);
        if (parsed) components.push(parsed);
      }
    };
    addParts(parts[0],false);
    if (parts.length>1) addParts(parts.slice(1).join(" ± "),true);
    if (!components.length) components.push(unresolved("unknown",text,"Для этого варианта нет однозначной привязки к дозировочной строке приложения № 4."));
    return {item:text,components,note:""};
  }

  function getDrug(data,id) {
    return data && Array.isArray(data.drugs) ? data.drugs.find(x=>x.id===id) || null : null;
  }

  function getComponentDrugId(component,selections) {
    if (!component) return null;
    if (component.type==="drug") return component.id;
    if (component.type==="choice") return selections && selections[component.key] || null;
    return null;
  }

  function getSelectedComponents(definition,selections) {
    const out=[];
    for (const component of definition.components||[]) {
      const id=getComponentDrugId(component,selections);
      if (component.type==="unresolved") {
        out.push({component,id:null,unresolved:true});
      } else if (component.type==="combination") {
        out.push({component,parts:component.parts.map(partId=>({id:partId,drug:null}))});
      } else if (component.optional && !id) {
        continue;
      } else if (id) {
        out.push({component,id,drug:null});
      } else {
        out.push({component,id:null,missingChoice:true});
      }
    }
    return out;
  }

  return {resolveScheme,getDrug,getComponentDrugId,getSelectedComponents};
});
