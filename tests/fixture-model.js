module.exports = {
  routes: {
    SEP: {
      title:"Сепсис с неустановленным первичным очагом",
      I:{anaerobic:["metronidazole"],branches:[
        {options:["cefazolin"]},
        {options:["cefotaxime","ceftriaxone","cefepime"]},
        {options:["amoxicillin_clavulanate","ampicillin_sulbactam","levofloxacin","moxifloxacin"]}
      ]},
      II:{firstLine:["cefotaxime_sulbactam","ertapenem"],urosepsisAddOn:["fosfomycin_iv"],secondLineIfSepticShock:["imipenem","meropenem","biapenem"]},
      IIIa:{utiAddOn:["fosfomycin_iv"],tigeAddOn:["tigecycline"],base:["cefoperazone_sulbactam","cefepime_sulbactam","imipenem","meropenem","biapenem"]},
      IIIb:{regimens:["polymyxin_b_tigecycline","colistimethate_tigecycline"]}
    },
    IAI:{
      I:{options:["ampicillin_sulbactam","amoxicillin_clavulanate","cephalosporin_iii_metronidazole"]},
      II:{options:["cefepime_sulbactam","cefotaxime_sulbactam","ertapenem","carbapenem"]},
      IIIa:{options:["cefoperazone_sulbactam","cefepime_sulbactam","imipenem","meropenem","biapenem","tigecycline"]},
      IIIb:{regimens:["polymyxin_b_tigecycline"],conditionalAddOn:{options:["linezolid"]}}
    },
    UTI:{
      I:{other:["cefotaxime","ceftriaxone","levofloxacin"],cystitisOrUrethritis:["nitrofuran"]},
      II:{urosepsisAddOn:["fosfomycin_iv"],shockOptions:["imipenem","meropenem","biapenem"],options:["amikacin","cefepime_sulbactam","cefotaxime_sulbactam"]},
      IIIa:{other:["amikacin","fosfomycin_iv","cefepime_sulbactam","ertapenem","imipenem","meropenem","biapenem"],cystitisOrUrethritis:["nitrofuran_amikacin"]},
      IIIb:{regimens:["carbapenem_colistimethate","polymyxin_b_fosfomycin"]}
    },
    SSTI:{
      I:{general:["amoxicillin_clavulanate","ampicillin_sulbactam","cefazolin","clindamycin","levofloxacin","pazufloxacin"],erysipelas:["ampicillin_sulbactam","ceftriaxone"],betaLactamAllergy:["clindamycin"],necrotizing:["ampicillin_sulbactam_clindamycin","cefepime_clindamycin"]},
      II:{general:["cefepime_sulbactam","imipenem","meropenem","linezolid","tigecycline"],necrotizing:["meropenem_clindamycin","meropenem_linezolid","meropenem_tigecycline"]},
      IIIa:{baseOptions:["cefepime_sulbactam","imipenem","meropenem"],optionalAddOns:["linezolid","vancomycin","tigecycline"]},
      IIIb:{regimens:["polymyxin_b_tigecycline","carbapenem_polymyxin_b_linezolid","carbapenem_polymyxin_b_tigecycline"]}
    },
    LRT:{
      I:{nonsevere:["cefotaxime","ceftriaxone","ampicillin_sulbactam","amoxicillin_clavulanate"],severe:["cefotaxime_macrolide","ceftriaxone_macrolide","levofloxacin","moxifloxacin"]},
      II:{nonsevere:["ceftriaxone_4g_daily","cefotaxime_or_sulbactam","cefepime_or_sulbactam","ceftaroline"],severe:["ceftaroline_macrolide","respiratory_fq_optional_beta_lactam"],septicShock:{options:["carbapenem"]}},
      IIIa:{firstLine:["cefepime_sulbactam","ertapenem"],secondLine:["biapenem","imipenem","meropenem"]},
      IIIb:{regimens:["polymyxin_b_tigecycline","fixture_colistimethate_carbapenem_tigecycline","ceftazidime_avibactam_optional_aztreonam"],MRSAAddOn:["linezolid"]}
    }
  },
  commonPostRoute:{invasiveCandida:{regimenByState:{stable:"fluconazole",severe:"micafungin"},status:"requires_clinical_review"}}
};
const catalog = require('../data/regimens-v1.json');
const fixtureId = 'fixture_colistimethate_carbapenem_tigecycline';
module.exports.catalog = {
  ...catalog,
  regimens: [...catalog.regimens,
    {id:fixtureId,components:[
      {type:'drug',id:'colistimethate',key:'colistimethate'},
      {type:'choice',key:'component_2',options:['imipenem','meropenem','biapenem']}
    ]},
    {id:'linked_ceftriaxone_sulbactam',components:[{type:'combination',key:'component_1',parts:['ceftriaxone','sulbactam']}]},
    {id:'standalone_sulbactam',components:[{type:'unresolved',key:'component_1',reasonCode:'missing_named_local_dose',copyId:'sulbactam'}]},
    {id:'standalone_clavulanate',components:[{type:'unresolved',key:'component_1',reasonCode:'missing_named_local_dose',copyId:'clavulanic_acid'}]},
    {id:'standalone_clavulanate_variant',components:[{type:'unresolved',key:'component_1',reasonCode:'missing_local_dose'}]}
  ],
  display: {
    regimens:{
      ...catalog.display.regimens,[fixtureId]:"Колистиметат натрия + карбапенем 2-й группы и/или тигециклин",
      linked_ceftriaxone_sulbactam:"Цефтриаксон + сульбактам",standalone_sulbactam:"Сульбактам",
      standalone_clavulanate:"Клавулановая кислота",standalone_clavulanate_variant:"Клавулоновая кислота"
    },
    components:{
      ...catalog.display.components,[fixtureId]:{component_2:"Карбапенем 2-й группы"},
      linked_ceftriaxone_sulbactam:{component_1:"Цефтриаксон/сульбактам"},
      standalone_sulbactam:{component_1:"Сульбактам"},
      standalone_clavulanate:{component_1:"Клавулановая кислота"},
      standalone_clavulanate_variant:{component_1:"Клавулоновая кислота"}
    }
  }
};
