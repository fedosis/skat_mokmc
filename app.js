const app = document.querySelector('#app');
const answers = Object.create(null);
let step = 0;
let history = [];
let selectedSchemeIndices = null;
const doses = {
  'Азитромицин':'500 мг каждые 24 ч','Азтреонам':'2 г каждые 8 ч','Ампициллин/сульбактам':'3 г каждые 6 или 8 ч','Амоксициллин/клавуланат':'1,2 г каждые 6 или 8 ч','Амикацин':'5 мг/кг каждые 8 ч или 7,5 мг/кг каждые 12 ч; ТЛМ','Биапенем':'0,6 — единица не указана; режим требует проверки','Ванкомицин':'1 г каждые 12 ч, инфузия 1–2 ч; индивидуализация и ТЛМ','Доксициклин':'100 мг каждые 12 ч; при ВЗОМТ внутрь','Имипенем/циластатин':'Доза/интервал противоречивы в таблице; проверить','Кларитромицин':'500 мг каждые 12 ч','Клиндамицин':'600 мг каждые 6 или 8 ч','Колистиметат натрия':'Путь в данной схеме не определён; таблица приводит системный и ингаляционный режимы, которые не считать эквивалентными. Проверить выбранную форму; системное применение требует оценки функции почек и единиц препарата','Левофлоксацин':'500 мг каждые 12 или 24 ч; в указанных ветвях максимум 500 мг каждые 12 ч','Линезолид':'600 мг каждые 12 ч','Метронидазол':'500 мг каждые 6 или 8 ч','Меропенем':'1 г каждые 8 ч; при сепсисе по ВК: нагрузочная 2 г, затем 2 г в/в каждые 8 ч, инфузия 3 ч','Моксифлоксацин':'400 мг каждые 24 ч','Полимиксин':'Доза не выводится: проверить конкретное МНН и инструкцию','Тигециклин':'Нагрузочная 100 мг, далее 50 мг каждые 12 ч, по ВК','Цефазолин':'2 г каждые 6 или 8 ч','Цефотаксим':'2 г каждые 6 или 8 ч','Цефотаксим/сульбактам':'1,5–3 г каждые 6 или 8 ч','Цефтриаксон':'2 г 1–2 раза/сут; интервал противоречив — проверить','Цефепим':'2 г 2–3 раза/сут; интервал противоречив — проверить','Цефепим/сульбактам':'2–4 г каждые 12 ч или 2 г каждые 8 ч, инфузия 2 ч','Цефоперазон/сульбактам':'4 г каждые 12 ч','Цефтаролин':'0,6 — единица не указана; режим требует проверки','Цефтазидим':'2 г каждые 8 ч','Цефтазидим/авибактам':'2,5 г каждые 8 ч, инфузия 2 ч, по ВК','Фосфомицин':'2–4 г каждые 6–8 ч (системный режим)','Эртапенем':'1 г каждые 24 ч; специальный режим по ВК требует проверки','Флуконазол':'12 мг/кг в 1-й день, затем 6 мг/кг каждые 24 ч в/в или внутрь','Микафунгин':'100 мг в/в каждые 24 ч','Цефтриаксон/сульбактам':'Самостоятельная доза в таблице отсутствует — проверить инструкцию','Цефуроксим':'Доза в таблице отсутствует — проверить инструкцию','Нитрофурантоин':'Доза в таблице отсутствует — проверить инструкцию','Пазуфлоксацин':'Доза в таблице отсутствует — проверить инструкцию'
};
const labels={SEP:'Сепсис, первичный очаг не установлен',IAI:'Интраабдоминальная инфекция',UTI:'Урологическая инфекция',SSTI:'Инфекция кожи и мягких тканей',LRT:'Инфекция нижних дыхательных путей'};
const riskOptions={community:['Антибиотики за последние 3 месяца','Госпитализация более 2 суток за последние 3 месяца','Лечение в дневном стационаре поликлиники за последние 3 месяца','Проживание в учреждении долговременного ухода','Программный диализ','В семье есть дети, посещающие дошкольные учреждения'],hospital:['Пребывание в стационаре ≥10 суток вне ОРИТ','Пребывание в ОРИТ ≥5 суток','Предшествующая АБТ в текущую госпитализацию','Предшествующая терапия карбапенемами','Высокий уровень Carb-R грамотрицательной флоры в отделении','≥2 госпитализаций за предыдущие 12 месяцев','Колонизация кишечника карбапенемазопродуцирующими грамотрицательными бактериями']};
const mrsaOptions=['Высокий уровень MRSA в отделении','Назальная колонизация MRSA','Ранее перенесённая MRSA-инфекция','Частые госпитализации','Внутривенное употребление наркотиков','Хронические инфекции кожи/мягких тканей/костей','Длительное стояние внутрисосудистого катетера','Выделен MRSA'];
const q=(id,title,opts,extra={})=>({id,title,opts,...extra});
function questions(){
 const a=answers, out=[];
 if(!a.site) return [q('site','Выберите локализацию предполагаемой инфекции',[['SEP',labels.SEP],['IAI',labels.IAI],['UTI',labels.UTI],['SSTI',labels.SSTI],['LRT',labels.LRT],['OTHER','Другая локализация']])];
 if(a.site==='OTHER') return [];
 if(!a.type) return [q('type','Тип инфекции',[['community','Внебольничная — возникла до госпитализации или не позднее 48 ч после поступления'],['hospital','Нозокомиальная — возникла более чем через 48 ч после поступления']])];
 if(!a.risk) return [q('risk','Отметьте факторы риска, затем подтвердите список',riskOptions[a.type].map((x,i)=>[String(i),x]),{kind:'checks',confirm:true})];
 const group=a.type==='community'?(a.risk.length?'II':'I'):(a.risk.length?'IIIb':'IIIa'); a.group=group;
 const add=(...items)=>out.push(...items.filter(Boolean));
 if(a.site==='SEP'&&group==='I') add(!a.focus&&q('focus','Предполагаемый очаг (если известен)',[['skin','Кожа/мягкие ткани или ангиогенный'],['other','Бронхолёгочный, урогенитальный, гинекологический или абдоминальный'],['unknown','Неизвестен']]), a.anaerobe==null&&q('anaerobe','Требуется анаэробное покрытие для цефалоспорина?',yesno));
 if(a.site==='SEP'&&group==='II') add(a.shock==null&&q('shock','Септический шок?',yesno),a.shock==='no'&&a.urosepsis==null&&q('urosepsis','Предполагаемый уросепсис?',yesno));
 if(a.site==='SEP'&&group==='IIIa'&&!a.focus3) add(q('focus3','Предполагаемый очаг?', [['mvp','Мочевыводящие пути'],['soft','Кожа/мягкие ткани'],['abd','Абдоминальный'],['surgery','Область хирургического вмешательства'],['other','Другой или неизвестен']]));
 if(a.site==='IAI'&&['I','II'].includes(group)&&a.pancreatitis==null) add(q('pancreatitis','Деструктивный панкреатит?',yesno));
 if(a.site==='IAI'&&['I','II'].includes(group)&&a.apache==null) add(q('apache','APACHE II', [['na','Не рассчитывался']],{kind:'number',min:0,max:71,placeholder:'Целое число от 0 до 71'}));
 if(a.site==='IAI'&&group==='I'&&a.apache!=null&&(a.apache==='na'||Number(a.apache)<(a.pancreatitis==='yes'?9:15))&&a.pid==null) add(q('pid','ВЗОМТ?',yesno));
 if(a.site==='IAI'&&group==='IIIb'&&a.efaecium==null) add(q('efaecium','Есть риск Enterococcus faecium?',yesno));
 if(a.site==='UTI'&&['I','IIIa'].includes(group)&&a.cystitis==null) add(q('cystitis','Цистит/уретрит без пиелонефрита или системной инфекции?',yesno));
 if(a.site==='UTI'&&group==='II') add(a.shock==null&&q('shock','Септический шок?',yesno),a.shock==='no'&&a.urosepsis==null&&q('urosepsis','Уросепсис?',yesno));
 if(a.site==='SSTI'&&group==='I'&&!a.form) add(q('form','Форма инфекции?', [['necrotic','Некротическая'],['erysipelas','Рожа'],['other','Другая']]));
 if(a.site==='SSTI'&&group==='I'&&a.form==='erysipelas'&&a.betaallergy==null) add(q('betaallergy','Аллергия на β-лактамы?',yesno));
 if(a.site==='SSTI'&&group==='II'&&a.necrotic==null) add(q('necrotic','Некротическая инфекция?',yesno));
 if(a.site==='LRT'&&['I','II'].includes(group)) {
   const crit=['Необходимость ИВЛ (большой критерий)','Септический шок с вазопрессорами (большой критерий)','ЧДД ≥30/мин','PaO₂/FiO₂ ≤250','Мультилобарная инфильтрация','Нарушение сознания','Мочевина >7,1 ммоль/л','Лейкоциты <4×10⁹/л','Тромбоциты <100×10⁹/л','Температура <36 °C','Гипотензия с необходимостью интенсивной инфузии'];
   if(!a.pneumonia) add(q('pneumonia','Оцените критерии тяжёлой ВП. Неизвестные значения отметьте отдельно.',crit.map((x,i)=>[String(i),x]),{kind:'multiCriteria',confirm:true}));
   const pos=(a.pneumonia||[]).filter(i=>Number(i)>=2).length, major=(a.pneumonia||[]).includes('0')||(a.pneumonia||[]).includes('1')||a.shock==='yes', severe=major||pos>=3;
   if(a.pneumonia&&a.pneumonia.includes('1')) a.shock='yes';
   else if(a.pneumonia&&a.shock==null) add(q('shock','Септический шок с вазопрессорами?',yesno));
   if(a.aspiration==null&&!(group==='II'&&a.shock==='yes')) add(q('aspiration','Аспирация предполагаемая или подтверждённая?',yesno));
 }
 if((a.site==='SSTI'&&group==='I')||(a.site==='LRT'&&group==='IIIb')) if(!a.mrsa) add(q('mrsa','Отметьте факторы риска MRSA, затем подтвердите список',mrsaOptions.map((x,i)=>[String(i),x]),{kind:'checks',confirm:true}));
 if(a.site==='LRT'&&group==='IIIb'&&a.colistinRoute==null) add(q('colistinRoute','Путь введения колистиметата натрия в схемах LRT-IIIb', [['iv','В/в'],['inhaled','Ингаляционно']]));
 if(a.site==='LRT'&&group==='IIIa'&&a.line==null) add(q('line','Выберите линию терапии для показа', [['first','1-я линия'],['second','2-я линия']]));
 if(!a.feverUnknown) add(q('feverUnknown','Есть лихорадка неясной этиологии, сохраняющаяся несмотря на адекватную АБТ?',yesno));
 if(a.feverUnknown==='yes'&&!a.neutropenia) add(q('neutropenia','Есть нейтропения?',yesno));
 if(a.feverUnknown==='yes'&&!a.icu) add(q('icu','Пациент находится в ОРИТ?',yesno));
 if(a.feverUnknown==='yes'&&a.feverHours==null) add(q('feverHours','Длительность лихорадки в часах',null,{kind:'number',min:0,step:'any',placeholder:'Часы'}));
 if(a.candida==null) add(q('candida','Candida spp. выявлена в ≥2 нестерильных локусах?',yesno));
 if(!a.candidaRisk) add(q('candidaRisk','Отметьте факторы группы R, затем подтвердите список',['Внутривенный катетер','Повторные абдоминальные операции','Полное парентеральное питание','ГКС/иммуносупрессоры','Перитонеальный диализ/гемодиализ'].map((x,i)=>[String(i),x]),{kind:'checks',confirm:true}));
 const fever=(a.feverUnknown==='yes'&&a.feverHours!=null&&((a.neutropenia==='yes'&&Number(a.feverHours)>48)||(a.icu==='yes'&&Number(a.feverHours)>96)));
 const candRisk=fever||a.candida==='yes'||(a.candidaRisk||[]).length>=2;
 if(candRisk&&!a.antifungalState) add(q('antifungalState','Риск IV типа: состояние пациента', [['stable','Стабильное'],['severe','Тяжёлое']]));
 if(candRisk&&a.antifungalAzole==null) add(q('antifungalAzole','Ранее применялись азолы?',yesno));
 if(candRisk&&!a.nonAlb) add(q('nonAlb','Выделена Candida non-albicans?', [['yes','Да'],['no','Нет'],['unknown','Нет результата']]));
 if(a.pregnancy==null) add(q('pregnancy','Беременность?', [['no','Нет'],['yes','Да'],['unknown','Неизвестно']]));
 if(a.pregnancy==='yes'&&!a.trimester) add(q('trimester','Триместр', [['1','I'],['2','II'],['3','III']]));
 const antifungalIndeterminate=candRisk&&a.antifungalState==='stable'&&a.antifungalAzole==='unknown'&&a.nonAlb!=='yes';
 const antifungalName=candRisk&&!antifungalIndeterminate?((a.antifungalState==='severe'||a.antifungalAzole==='yes'||a.nonAlb==='yes')?'Микафунгин':'Флуконазол'):null;
 if(!a.allergy){const candidates=combos({...a,group}).flat().map(x=>x.name);if(antifungalName)candidates.push(antifungalName);const opts=[...new Set(candidates)].sort((x,y)=>x.localeCompare(y,'ru')).map((name)=>[name,name]);add(q('allergy','Отметьте препараты, на которые у пациента есть аллергия. Если известной аллергии нет, оставьте список пустым и нажмите «Подтвердить и далее».',[['__none','Нет известных аллергий'],['__unknown','Аллергический анамнез неизвестен'],...opts],{kind:'checks',confirm:true}));}
 return out;
}
const yesno=[['yes','Да'],['no','Нет'],['unknown','Неизвестно']];
const drug=(name,override)=>({name,dose:override||doses[name]||'Дозировка требует проверки по официальной инструкции конкретного препарата'});
const group=(...names)=>names.map(n=>drug(n));
function combos(a){
 const G=a.group, site=a.site; let sets=[]; const alt=(...drugs)=>drugs.map(x=>Array.isArray(x)?x:[x]);
 if(site==='SEP'&&G==='I'){
   const anaerobeChoices=a.anaerobe==='unknown'?[false,true]:[a.anaerobe==='yes'];
   const ceph=names=>names.flatMap(x=>anaerobeChoices.map(withAnaerobe=>group(x,...(withAnaerobe?['Метронидазол']:[]))));
   if(a.focus==='skin') sets=ceph(['Цефазолин']).concat(['Амоксициллин/клавуланат','Ампициллин/сульбактам','Левофлоксацин','Моксифлоксацин'].map(x=>group(x)));
   else if(a.focus==='other') sets=ceph(['Цефотаксим','Цефтриаксон','Цефепим']).concat(['Амоксициллин/клавуланат','Ампициллин/сульбактам','Левофлоксацин','Моксифлоксацин'].map(x=>group(x)));
   else sets=ceph(['Цефазолин','Цефотаксим','Цефтриаксон','Цефепим']).concat(['Амоксициллин/клавуланат','Ампициллин/сульбактам','Левофлоксацин','Моксифлоксацин'].map(x=>group(x)));
 }
 else if(site==='SEP'&&G==='II') sets=a.shock==='yes'?[group('Имипенем/циластатин'),group('Меропенем'),group('Биапенем')]:[...['Цефтриаксон/сульбактам','Цефотаксим/сульбактам','Эртапенем'].map(x=>group(x)),...(a.urosepsis==='yes'?[group('Фосфомицин')]:[])];
 else if(site==='SEP'&&G==='IIIa') sets=[...['Цефоперазон/сульбактам','Цефепим/сульбактам','Имипенем/циластатин','Меропенем','Биапенем'].map(x=>group(x)),...(a.focus3==='mvp'?[group('Фосфомицин')]:[]),...['soft','abd','surgery'].includes(a.focus3)?[group('Тигециклин')]:[]];
 else if(site==='SEP'&&G==='IIIb') sets=[group('Полимиксин','Тигециклин'),group('Колистиметат натрия','Тигециклин'),group('Цефтазидим/авибактам'),group('Цефтазидим/авибактам','Азтреонам'),...['Имипенем/циластатин','Меропенем','Биапенем'].flatMap(x=>['Полимиксин','Колистиметат натрия'].flatMap(y=>[group(x,y),group(x,y,'Тигециклин')]))];
 else if(site==='IAI'&&G==='I'){
   const severe=Number(a.apache)>=(a.pancreatitis==='yes'?9:15);
   if(severe) sets=[group('Амоксициллин/клавуланат'),group('Эртапенем')];
   else if(a.pid==='yes') sets=[group('Цефотаксим','Метронидазол','Доксициклин'),group('Цефтриаксон','Метронидазол','Доксициклин'),group('Ампициллин/сульбактам','Доксициклин')];
   else sets=[group('Цефотаксим','Метронидазол'),group('Цефтриаксон','Метронидазол'),group('Левофлоксацин','Метронидазол'),group('Моксифлоксацин'),group('Ампициллин/сульбактам')];
 } else if(site==='IAI'&&G==='II'){
   const severe=Number(a.apache)>=(a.pancreatitis==='yes'?9:15);
   sets=severe?[...['Имипенем/циластатин','Меропенем','Биапенем'].flatMap(x=>['Ванкомицин','Линезолид'].map(y=>group(x,y))),...['Ванкомицин','Линезолид'].map(y=>[drug('Эртапенем','Для этой тяжёлой ветви альтернатива требует клинической проверки'),drug(y)])]:['Цефтриаксон/сульбактам','Цефотаксим/сульбактам','Цефепим/сульбактам','Эртапенем'].map(x=>group(x));
 } else if(site==='IAI'&&G==='IIIa') sets=[group('Цефоперазон/сульбактам'),group('Цефепим/сульбактам'),...['Имипенем/циластатин','Меропенем','Биапенем'].flatMap(x=>[group(x),group(x,'Ванкомицин'),group(x,'Линезолид')]),group('Тигециклин')];
 else if(site==='IAI'&&G==='IIIb') {const base=[group('Полимиксин','Тигециклин'),group('Колистиметат натрия','Тигециклин'),group('Цефтазидим/авибактам','Метронидазол'),group('Цефтазидим/авибактам','Метронидазол','Азтреонам'),...['Имипенем/циластатин','Меропенем','Биапенем'].flatMap(x=>['Колистиметат натрия','Полимиксин'].flatMap(y=>[group(x,y),group(x,y,'Тигециклин')]))];sets=a.efaecium==='yes'?base.map(s=>[...s,drug('Линезолид')]):a.efaecium==='unknown'?[...base,...base.map(s=>[...s,drug('Линезолид')])]:base;}
 else if(site==='UTI'&&G==='I') sets=a.cystitis==='yes'?[group('Нитрофурантоин')]:['Цефтриаксон','Цефотаксим','Цефтазидим','Левофлоксацин','Амикацин'].map(x=>group(x));
 else if(site==='UTI'&&G==='II') sets=a.shock==='yes'?['Имипенем/циластатин','Меропенем','Биапенем'].map(x=>group(x)):['Цефтриаксон/сульбактам','Цефотаксим/сульбактам','Цефепим/сульбактам','Амикацин',...(a.urosepsis==='yes'?['Фосфомицин']:[])].map(x=>group(x));
 else if(site==='UTI'&&G==='IIIa') sets=a.cystitis==='yes'?[group('Нитрофурантоин','Амикацин')]:['Фосфомицин','Амикацин','Цефепим/сульбактам','Эртапенем','Имипенем/циластатин','Меропенем','Биапенем'].map(x=>group(x));
 else if(site==='UTI'&&G==='IIIb') sets=[group('Полимиксин','Фосфомицин'),group('Цефтазидим/авибактам','Азтреонам'),...['Имипенем/циластатин','Меропенем','Биапенем'].flatMap(x=>[group(x,'Колистиметат натрия'),group(x,'Полимиксин')])];
 else if(site==='SSTI'&&G==='I'){
   if(a.form==='necrotic') sets=[group('Ампициллин/сульбактам','Клиндамицин'),group('Цефепим','Клиндамицин'),group('Эртапенем'),group('Цефтаролин','Клиндамицин'),group('Левофлоксацин','Клиндамицин').map(d=>d.name==='Левофлоксацин'?drug(d.name,'500 мг в/в каждые 12 ч'):d)];
   else if(a.form==='erysipelas') sets=a.betaallergy==='yes'?[group('Клиндамицин')]:['Ампициллин/сульбактам','Амоксициллин/клавуланат','Цефазолин','Цефуроксим','Цефтриаксон'].map(x=>group(x));
   else sets=['Амоксициллин/клавуланат','Ампициллин/сульбактам','Цефазолин','Цефуроксим','Клиндамицин','Левофлоксацин','Пазуфлоксацин'].map(x=>group(x));
   if((a.mrsa||[]).length) sets=sets.flatMap(s=>s.some(d=>['Ванкомицин','Линезолид'].includes(d.name))?[s]:[[...s,drug('Ванкомицин')],[...s,drug('Линезолид')]]);
 } else if(site==='SSTI'&&G==='II') sets=a.necrotic==='yes'?['Клиндамицин','Линезолид','Тигециклин'].map(x=>group('Меропенем',x)):['Цефоперазон/сульбактам','Цефепим/сульбактам','Эртапенем','Имипенем/циластатин','Меропенем','Линезолид'].map(x=>group(x));
 else if(site==='SSTI'&&G==='IIIa') sets=['Цефоперазон/сульбактам','Цефепим/сульбактам','Имипенем/циластатин','Меропенем'].flatMap(x=>[group(x),...['Линезолид','Ванкомицин','Тигециклин'].map(y=>group(x,y))]);
 else if(site==='SSTI'&&G==='IIIb') sets=[group('Полимиксин','Тигециклин'),...['Имипенем/циластатин','Меропенем','Биапенем'].flatMap(x=>['Линезолид','Тигециклин'].map(y=>group(x,'Полимиксин',y)))];
 else if(site==='LRT'&&G==='I'){
   const severe=severeLrt(a), asp=a.aspiration==='yes';
   if(!severe) sets=asp?[group('Ампициллин/сульбактам'),group('Амоксициллин/клавуланат')]:['Цефотаксим','Цефтриаксон','Ампициллин/сульбактам','Амоксициллин/клавуланат'].map(x=>group(x));
   else sets=(asp?['Ампициллин/сульбактам','Амоксициллин/клавуланат']:['Цефотаксим','Цефтриаксон','Ампициллин/сульбактам','Амоксициллин/клавуланат']).flatMap(x=>['Азитромицин','Кларитромицин','Левофлоксацин','Моксифлоксацин'].map(y=>group(x,y)));
   sets=sets.map(s=>s.map(d=>d.name==='Цефтриаксон'&&severe?drug(d.name,'4 г/сут'):d).map(d=>d.name==='Левофлоксацин'&&severe?drug(d.name,'500 мг каждые 12 ч'):d));
 } else if(site==='LRT'&&G==='II'){
   if(a.shock==='yes') sets=[...['Имипенем/циластатин','Меропенем','Биапенем'].flatMap(x=>['Азитромицин','Кларитромицин','Левофлоксацин','Моксифлоксацин'].map(y=>y==='Левофлоксацин'?[drug(x),drug(y,'500 мг каждые 12 ч')]:group(x,y)))];
   else if(!severeLrt(a)) sets=a.aspiration==='yes'?[group('Ампициллин/сульбактам'),group('Амоксициллин/клавуланат')]:[group('Цефтриаксон','Сульбактам отдельно'),group('Цефтриаксон'),group('Цефотаксим','Сульбактам отдельно'),group('Цефотаксим'),group('Цефепим','Сульбактам отдельно'),group('Цефепим')].map(s=>s.map(d=>d.name==='Цефтриаксон'?drug(d.name,'4 г/сут'):d));
   else sets=(a.aspiration==='yes'?['Ампициллин/сульбактам','Амоксициллин/клавуланат']:['Ампициллин/сульбактам','Амоксициллин/клавуланат']).flatMap(x=>['Левофлоксацин','Моксифлоксацин'].map(y=>y==='Левофлоксацин'?[drug(x),drug(y,'500 мг каждые 12 ч')]:group(x,y)));
   if(a.shock!=='yes'&&severeLrt(a)&&a.aspiration!=='yes') sets.push(...['Эртапенем','Цефтаролин'].flatMap(x=>['Азитромицин','Кларитромицин','Левофлоксацин','Моксифлоксацин'].map(y=>y==='Левофлоксацин'?[drug(x),drug(y,'500 мг каждые 12 ч')]:group(x,y))));
 } else if(site==='LRT'&&G==='IIIa') sets=(a.line==='second'?['Имипенем/циластатин','Меропенем','Биапенем']:['Цефоперазон/сульбактам','Цефепим/сульбактам','Эртапенем']).map(x=>group(x));
 else if(site==='LRT'&&G==='IIIb'){
   const colist=drug('Колистиметат натрия',a.colistinRoute==='inhaled'?'3 млн МЕ ингаляционно каждые 12 ч; путь введения выбирает врач':'4,5 млн МЕ в/в каждые 12 ч; нагрузочная 9 млн МЕ при жизнеугрожающей инфекции; системный режим только после проверки функции почек и единиц препарата');
   const carb=['Имипенем/циластатин','Меропенем','Биапенем'];
   sets=[group('Полимиксин','Тигециклин'),group('Цефтазидим/авибактам','Метронидазол'),group('Цефтазидим/авибактам','Метронидазол','Азтреонам'),[colist,drug('Тигециклин')]];
   sets.push(...carb.flatMap(x=>[[colist,drug(x)],[colist,drug(x),drug('Тигециклин')]]));
   if((a.mrsa||[]).length) sets=sets.flatMap(s=>[[...s,drug('Линезолид')],[...s,drug('Ванкомицин')]]);
 }
 return sets;
}
function severeLrt(a){const p=a.pneumonia||[];const minor=p.filter(i=>Number(i)>=2).length;return p.includes('0')||p.includes('1')||a.shock==='yes'||minor>=3;}
function eligibility(s,a){let warns=[];const names=s.map(d=>d.name);const allergies=Array.isArray(a.allergy)?a.allergy.filter(x=>!['__none','__unknown'].includes(x)):[];const allergen=names.find(n=>allergies.includes(n));if(allergen)return {ok:false,why:`исключено: отмечена аллергия на ${allergen}.`};if((a.allergy||[]).includes('__unknown'))warns.push('Аллергологический анамнез неизвестен; проверить до назначения.');if(answers.unknownCriteria) warns.push('Часть критериев тяжести ВП неизвестна; уточните клинические данные.');if(a.pregnancy==='unknown') warns.push('Статус беременности неизвестен — уточнить до назначения.');
 if(a.pregnancy==='yes') for(const d of s){const n=d.name;const life=['Амикацин','Имипенем/циластатин','Моксифлоксацин','Тигециклин','Каспофунгин','Флуконазол'];const benefit=['Азитромицин','Ампициллин/сульбактам','Линезолид','Меропенем','Нитрофурантоин','Полимиксин','Фосфомицин','Цефоперазон/сульбактам','Эртапенем'];const avoid=['Кларитромицин','Цефтаролин'];const noKnownHarm=['Амоксициллин/клавуланат','Клиндамицин','Цефазолин','Цефепим','Цефотаксим','Цефуроксим','Цефтазидим/авибактам'];if(n==='Доксициклин')return {ok:false,why:'исключено по локальной таблице: доксициклин противопоказан при беременности.'};if(a.trimester==='1'&&['Ванкомицин','Метронидазол'].includes(n))return {ok:false,why:'исключено по локальной таблице для I триместра.'};if(n==='Ванкомицин')warns.push(a.trimester==='1'?'Ванкомицин: исключён в I триместре.':'Ванкомицин: только по жизненным показаниям.');else if(n==='Метронидазол'&&a.trimester!=='1')warns.push('Метронидазол: осторожность.');if(life.includes(n))warns.push(`${n}: только по жизненным показаниям согласно локальной таблице.`);else if(benefit.includes(n))warns.push(`${n}: оценить превышение пользы над риском.`);else if(avoid.includes(n))warns.push(`${n}: избегать, кроме превышения пользы над риском.`);else if(n==='Азтреонам')warns.push('Азтреонам: осторожность.');else if(noKnownHarm.includes(n))warns.push(`${n}: в локальной таблице нет сведений о вредном влиянии; это не подтверждает безопасность.`);else if(!['Ванкомицин','Метронидазол'].includes(n))warns.push(`${n}: в локальной таблице нет данных; проверить инструкцию и не считать разрешённым по умолчанию.`);}
 return {ok:true,warns};}
function render(){step=history.length;const qs=questions();if(answers.site==='OTHER'){renderOther();return;}if(qs.length===0){renderResult();return;}renderQuestion(qs[0],step+1);}
function renderQuestion(item,index){
 if(!item){renderResult();return;}
 const selected=answers[item.id];const kind=item.kind||'radio';let input='';
 const buttons=opts=>`<div class="choices">${opts.map(([value,label])=>`<button type="button" class="choice choice-option" data-value="${esc(value)}"><span>${esc(label)}</span></button>`).join('')}</div>`;
 if(kind==='checks'||kind==='multiCriteria'){
   const vals=selected||[];
   input=`<div class="choices">${item.opts.map(([value,label])=>`<label class="choice"><input type="checkbox" value="${esc(value)}" ${vals.includes(value)?'checked':''}><span>${esc(label)}</span></label>`).join('')}</div>${kind==='multiCriteria'?`<label class="choice"><input type="checkbox" id="unknownCriteria" ${answers.unknownCriteria?'checked':''}><span>Есть критерии, которые сейчас неизвестны</span></label>`:''}`;
 } else if(kind==='number'){
   input=`${item.opts?buttons(item.opts):''}<div class="field"><label for="numeric">${esc(item.title)}</label><input id="numeric" type="number" min="${item.min??''}" max="${item.max??''}" step="${item.step??1}" inputmode="decimal" placeholder="${esc(item.placeholder||'')}" value="${selected??''}"></div>`;
 } else input=buttons(item.opts);
 const requiresContinue=['checks','multiCriteria','number'].includes(kind);
 app.innerHTML=`<div class="panel"><p class="progress">Шаг ${index}</p><h2 id="questionTitle">${esc(item.title)}</h2>${item.confirm?'<p class="hint">Отметьте все подходящие пункты. Подтверждённый пустой список означает, что все пункты проверены.</p>':''}<div id="inputArea">${input}</div><p class="validation" id="validation" role="alert"></p><div class="actions">${requiresContinue?`<button class="button button-primary" id="continueBtn">${kind==='number'?'Продолжить':'Подтвердить выбор'}</button>`:''}${history.length?'<button class="button button-secondary" id="backBtn">Назад</button>':''}<button class="button button-secondary" id="resetBtn">Сброс</button></div></div>`;
 document.querySelectorAll('.choice-option').forEach(button=>button.addEventListener('click',()=>selectChoice(item,button.dataset.value)));
 document.querySelector('#continueBtn')?.addEventListener('click',()=>save(item));
 document.querySelector('#backBtn')?.addEventListener('click',backOne);
 document.querySelector('#resetBtn').onclick=reset;
 window.scrollTo(0,0);
}
function snapshotAnswers(){return JSON.parse(JSON.stringify(answers));}
function advanceWith(item,value){history.push(snapshotAnswers());answers[item.id]=value;step=history.length;selectedSchemeIndices=null;render();}
function selectChoice(item,value){advanceWith(item,value);}
function save(item){
 const kind=item.kind||'radio';let value;
 if(kind==='checks'||kind==='multiCriteria'){
   value=[...document.querySelectorAll('#inputArea input[type=checkbox]:checked')].filter(x=>x.id!=='unknownCriteria').map(x=>x.value);
   history.push(snapshotAnswers());answers[item.id]=value;
   if(kind==='multiCriteria')answers.unknownCriteria=!!document.querySelector('#unknownCriteria')?.checked;
 } else if(kind==='number'){
   const num=document.querySelector('#numeric')?.value;
   if(num==='')return error('Введите значение или выберите «Не рассчитывался».');
   value=Number(num);
   if(!Number.isFinite(value)||value<item.min||(item.max!=null&&value>item.max)||(item.step!=='any'&&!Number.isInteger(value)))return error('Введите значение в допустимом диапазоне.');
   history.push(snapshotAnswers());answers[item.id]=value;
 } else return;
 step=history.length;selectedSchemeIndices=null;render();
}
function backOne(){
 if(!history.length)return;
 const previous=history.pop();
 for(const key of Object.keys(answers))delete answers[key];
 Object.assign(answers,previous);step=history.length;selectedSchemeIndices=null;render();
}
function error(text){document.querySelector('#validation').textContent=text;}
function renderOther(){app.innerHTML=`<div class="panel"><h2>В алгоритме нет этой локализации</h2><p class="hint">В предоставленном документе схема для выбранной локализации не предусмотрена.</p><div class="actions">${history.length?'<button class="button button-secondary" id="backBtn">Назад</button>':''}<button class="button button-primary" id="homeOnly">На главную</button><button class="button button-secondary" id="resetBtn">Сброс</button></div></div>`;document.querySelector('#backBtn')?.addEventListener('click',backOne);document.querySelector('#homeOnly').onclick=reset;document.querySelector('#resetBtn').onclick=reset;window.scrollTo(0,0);}
function weightDose(d,kg){if(!kg)return d.dose;const f=n=>new Intl.NumberFormat('ru-RU',{maximumFractionDigits:1}).format(n);if(d.name==='Амикацин')return `5 мг/кг каждые 8 ч (${f(5*kg)} мг) или 7,5 мг/кг каждые 12 ч (${f(7.5*kg)} мг); вариант 15–20 мг/кг каждые 24 ч по ВК (${f(15*kg)}–${f(20*kg)} мг); ТЛМ.`;if(d.name==='Флуконазол')return `12 мг/кг в 1-й день (${f(12*kg)} мг), затем 6 мг/кг каждые 24 ч (${f(6*kg)} мг), в/в или внутрь.`;return d.dose;}
function unresolvedBranch(a){
 if(a.site==='SEP'&&a.group==='II'&&(a.shock==='unknown'||a.shock==='no'&&a.urosepsis==='unknown'))return true;
 if(a.site==='IAI'&&['I','II'].includes(a.group)&&a.pancreatitis==='unknown'&&a.apache!=null&&a.apache!=='na'&&Number(a.apache)>=9&&Number(a.apache)<15)return true;
 if(a.site==='IAI'&&a.group==='I'&&a.pid==='unknown')return true;
 if(a.site==='UTI'&&(['I','IIIa'].includes(a.group)&&a.cystitis==='unknown'||a.group==='II'&&(a.shock==='unknown'||a.shock==='no'&&a.urosepsis==='unknown')))return true;
 if(a.site==='SSTI'&&a.group==='I'&&a.form==='erysipelas'&&a.betaallergy==='unknown')return true;
 if(a.site==='SSTI'&&a.group==='II'&&a.necrotic==='unknown')return true;
 if(a.site==='LRT'&&['I','II'].includes(a.group)&&(a.shock==='unknown'||(a.group==='I'||a.shock!=='yes')&&a.aspiration==='unknown'))return true;
 return false;
}
function schemeLineTag(a){if(a.site==='LRT'&&a.group==='IIIa')return a.line==='second'?'2-я линия':'1-я линия';if(['SEP','UTI'].includes(a.site)&&a.group==='II')return a.shock==='yes'?'2-я линия':'1-я линия';return '';}
function renderResult(){
 const sets=combos(answers);
 const risk=(answers.feverUnknown==='yes'&&answers.feverHours!=null&&((answers.neutropenia==='yes'&&Number(answers.feverHours)>48)||(answers.icu==='yes'&&Number(answers.feverHours)>96)))||answers.candida==='yes'||(answers.candidaRisk||[]).length>=2;
 const candidaUnknown=answers.feverUnknown==='unknown'||answers.candida==='unknown'||(answers.feverUnknown==='yes'&&((answers.neutropenia==='unknown'&&!(answers.icu==='yes'&&Number(answers.feverHours)>96))||(answers.icu==='unknown'&&!(answers.neutropenia==='yes'&&Number(answers.feverHours)>48))));
 const antifungalIndeterminate=risk&&answers.antifungalState==='stable'&&answers.antifungalAzole==='unknown'&&answers.nonAlb!=='yes';
 const antifungalName=risk&&!antifungalIndeterminate?((answers.antifungalState==='severe'||answers.antifungalAzole==='yes'||answers.nonAlb==='yes')?'Микафунгин':'Флуконазол'):null;
 const antifungalAllergy=antifungalName&&(answers.allergy||[]).includes(antifungalName);
 const incomplete=unresolvedBranch(answers)||(answers.site==='LRT'&&answers.pneumonia&&(answers.shock==='unknown'||(answers.unknownCriteria&&!severeLrt(answers))));
 const eligible=sets.map((s,i)=>({s,i,check:eligibility(s,answers)}));
 const accepted=incomplete?[]:eligible.filter(x=>x.check.ok);
 const rejected=eligible.filter(x=>!x.check.ok);
 const warnings=[];
 if(answers.group==='IIIb'||answers.shock==='yes'||answers.site==='SEP') warnings.push('Требуется консультация клинического фармаколога / срочное клиническое согласование согласно исходному алгоритму.');
 if(answers.site==='SSTI'&&answers.group==='I'&&answers.form==='necrotic') warnings.push('Некротическая инфекция: срочная оценка хирургом для контроля очага.');
 if(answers.site==='LRT'&&answers.group==='I'&&answers.shock==='yes') warnings.push('При шоке в I типе показана тяжёлая схема I типа; срочно согласовать тактику.');
 if(incomplete) warnings.push('Неопределённость по критериям тяжести/шока может изменить ветвление. Уточните данные.');
 if(candidaUnknown) warnings.push('Оценка риска инвазивного кандидоза содержит неизвестные данные; неизвестное не принято за отрицательное.');
 if(antifungalIndeterminate) warnings.push('Риск инвазивного кандидоза отмечен, но данных о предшествующих азолах недостаточно для выбора антимикотика; уточните анамнез.');
 if(antifungalName&&answers.nonAlb==='unknown') warnings.push('Вид Candida не определён; чувствительность к флуконазолу не считается доказанной.');
 if(selectedSchemeIndices===null){
   app.innerHTML=`<div class="panel"><p class="progress">Результат · выбор схемы</p><h2>Выберите одну или несколько схем</h2><p class="hint">${esc(labels[answers.site])} · группа ${esc(answers.group||'')}. Комбинации с «+» выбираются целиком.</p>${warnings.map(w=>`<div class="alert">${esc(w)}</div>`).join('')}${risk?'<div class="alert">Отмечены критерии риска инвазивного кандидоза. Это не подтверждает диагноз и не является безусловным показанием к антимикотику; требуется клиническая оценка.</div>':''}${incomplete?'<div class="alert alert-danger">Недостаточно данных для ветви тяжести ВП — схемы пока не показаны.</div>':''}${accepted.length?`<div class="choices">${accepted.map(({s,i})=>`<label class="choice scheme-choice"><input class="scheme-check" type="checkbox" value="${i}"><span><b>Вариант ${i+1}${schemeLineTag(answers)?' · '+schemeLineTag(answers):''}</b><small>${s.map(d=>esc(d.name)).join(' + ')}</small></span></label>`).join('')}</div>`:'<p class="empty">Нет допустимых схем по отмеченным ограничениям. Нужна индивидуальная клиническая оценка.</p>'}${rejected.map(x=>`<div class="alert alert-danger">Вариант ${x.i+1}: ${esc(x.check.why)}</div>`).join('')}<p class="validation" id="selectionError" role="alert"></p><div class="actions"><button class="button button-primary" id="showSelected" ${accepted.length?'':'disabled'}>Показать дозы выбранных схем</button><button class="button button-secondary" id="homeOnly">На главную</button><button class="button button-secondary" id="resetBtn">Сброс</button>${step>0?'<button class="button button-secondary" id="backBtn">Назад к вопросам</button>':''}</div></div>`;
   document.querySelector('#showSelected').onclick=()=>{const chosen=[...document.querySelectorAll('.scheme-check:checked')].map(x=>Number(x.value));if(!chosen.length){document.querySelector('#selectionError').textContent='Выберите минимум одну схему.';return;}selectedSchemeIndices=chosen;const needWeight=chosen.some(i=>eligible.find(x=>x.i===i)?.s.some(d=>/мг\/кг/.test(d.dose)))||(antifungalName==='Флуконазол'&&!antifungalAllergy);if(needWeight){renderWeightStep();return;}renderResult();};
   document.querySelector('#homeOnly').onclick=reset;document.querySelector('#resetBtn').onclick=reset;document.querySelector('#backBtn')?.addEventListener('click',backOne);window.scrollTo(0,0);
   return;
 }
 const selected=accepted.filter(x=>selectedSchemeIndices.includes(x.i));
 const selectedNames=selected.flatMap(x=>x.s.map(d=>d.name));
 const resultWarnings=[...warnings];
 if(selectedNames.some(n=>['Тигециклин','Полимиксин','Колистиметат натрия','Цефтазидим/авибактам','Азтреонам','Фосфомицин','Биапенем'].includes(n)))resultWarnings.push('Для выбранных препаратов резерва необходима консультация клинического фармаколога.');
 if(selectedNames.some(n=>['Меропенем','Цефепим/сульбактам','Цефотаксим/сульбактам','Линезолид'].includes(n)))resultWarnings.push('Согласуйте выбранный препарат с клиническим фармакологом в рабочее время.');
 const antifungal=antifungalName?antifungalAllergy?`<div class="alert alert-danger">${esc(antifungalName)} исключён из карточки: отмечена аллергия. Требуется индивидуальная оценка.</div>`:`<article class="scheme"><h3>Отдельно: оценка IV типа</h3><p>После клинической оценки показаний: <b>${esc(antifungalName)}</b> — ${esc(weightDose(drug(antifungalName),answers.weight))}.</p>${answers.pregnancy==='yes'?`<p class="alert">${antifungalName==='Флуконазол'?'Флуконазол: только по жизненным показаниям при беременности согласно локальной таблице.':'Микафунгин отсутствует в локальной таблице беременности; проверить инструкцию конкретного препарата.'}</p>`:''}${answers.pregnancy==='unknown'?'<p class="alert">Статус беременности неизвестен — уточнить до назначения.</p>':''}</article>`:'';
 app.innerHTML=`<div class="panel"><p class="progress">Результат</p><h2>Выбранные схемы и дозы</h2><p class="hint">${esc(labels[answers.site])} · группа ${esc(answers.group||'')}</p>${resultWarnings.map(w=>`<div class="alert">${esc(w)}</div>`).join('')}${selected.map(({s,i,check})=>`<article class="scheme"><h3>Вариант ${i+1}${schemeLineTag(answers)?' · '+schemeLineTag(answers):''}</h3><ul>${s.map(d=>`<li><b>${esc(d.name)}</b> — ${esc(weightDose(d,answers.weight))}${check.warns.map(w=>`<div class="alert">${esc(w)}</div>`).join('')}</li>`).join('')}</ul></article>`).join('')}${antifungal}<div class="alert">Стандартные дозы для взрослых с сохранной функцией почек; при её нарушении проверить коррекцию. Спорные или отсутствующие в таблице режимы не являются готовым назначением.</div><div class="actions"><button class="button button-primary" id="editSchemes">Изменить выбор</button><button class="button button-secondary" id="homeOnly">На главную</button><button class="button button-secondary" id="resetBtn">Новый расчёт</button></div></div>`;
 document.querySelector('#editSchemes').onclick=()=>{selectedSchemeIndices=null;renderResult();};document.querySelector('#homeOnly').onclick=reset;document.querySelector('#resetBtn').onclick=reset;window.scrollTo(0,0);
}
function renderWeightStep(){
 app.innerHTML='<div class="panel"><p class="progress">Результат · доза по массе</p><h2>Введите массу тела</h2><p class="hint">В выбранной схеме есть препарат с дозой в мг/кг. Массу используем только для расчёта указанной дозы; почечную коррекцию калькулятор не выполняет.</p><div class="field"><label for="weightInput">Масса тела, кг</label><input id="weightInput" type="number" min="1" max="300" step="any" inputmode="decimal" placeholder="кг"></div><p class="validation" id="weightError" role="alert"></p><div class="actions"><button class="button button-primary" id="weightContinue">Показать выбранные схемы</button><button class="button button-secondary" id="weightBack">Назад</button><button class="button button-secondary" id="weightHome">На главную</button><button class="button button-secondary" id="weightReset">Сброс</button></div></div>';
 document.querySelector('#weightContinue').onclick=()=>{const v=Number(document.querySelector('#weightInput').value);if(!Number.isFinite(v)||v<1||v>300){document.querySelector('#weightError').textContent='Введите массу от 1 до 300 кг.';return;}answers.weight=v;renderResult();};
 document.querySelector('#weightBack').onclick=()=>renderResult();document.querySelector('#weightHome').onclick=reset;document.querySelector('#weightReset').onclick=reset;window.scrollTo(0,0);
}
function reset(){for(const k of Object.keys(answers))delete answers[k];history=[];selectedSchemeIndices=null;step=0;render();window.scrollTo(0,0);}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
document.querySelector('#homeBtn').addEventListener('click',reset);render();
