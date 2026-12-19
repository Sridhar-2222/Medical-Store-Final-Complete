/* Staged navigation: only existing views, no new data access. Role menus are not authorization. */
(function(root,factory){const api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.PharmaMatrix=api;})(typeof globalThis==="object"?globalThis:this,function(){
"use strict";
const tile=(view,te,en)=>({view,te,en});
const groups={
 chemist:[
 {id:"independent",te:"నా ఫార్మసీ",en:"My pharmacy",items:[tile("shortage","షార్టేజ్ బుక్","Shortage book"),tile("stockhub","స్టాక్ నిర్వహణ","Inventory"),tile("sales","సేల్స్ బిల్స్","Sales bills"),tile("accounts","ఖర్చులు & లెక్కలు","Accounts"),tile("alerts","స్టాక్ అలర్ట్స్","Stock alerts"),tile("drugcatalog","మందుల కేటలాగ్","Medicine catalog"),tile("medknowledge","మందుల సమాచారం","Medicine information"),tile("researchbank","మందుల పరిశోధన","Medicine research bank"),tile("schedule","ప్రత్యేక మందులు","Scheduled medicines")]},
 {id:"patient",te:"పేషెంట్ సేవలు",en:"Patient services",items:[tile("patients","పేషెంట్ వివరాలు","Patients"),tile("photos","ప్రిస్క్రిప్షన్ ఫోటోలు","Prescription photos"),tile("sorders","కస్టమర్ అభ్యర్థనలు","Customer requests")]},
 {id:"distributor",te:"డిస్ట్రిబ్యూటర్ అనుసంధానం",en:"Distributor connect",items:[tile("distmine","మందుల అందుబాటు","Availability"),tile("shortage","ఆర్డర్లు & రాని సరుకు","Shortage and orders"),tile("purchase","కొనుగోలు బిల్లులు","Purchase bills"),tile("ddues","బకాయిలు","Distributor dues")]}],
 distributor:[
 {id:"independent",te:"నా వ్యాపారం",en:"My business",items:[tile("stockhub","స్టాక్ నిర్వహణ","Inventory"),tile("sales","సేల్స్ బిల్స్","Sales"),tile("accounts","ఖర్చులు & లెక్కలు","Accounts"),tile("alerts","స్టాక్ అలర్ట్స్","Stock alerts")]},
 {id:"chemist",te:"కెమిస్ట్ నెట్‌వర్క్",en:"Chemist network",items:[tile("distshare","స్టాక్ లిస్ట్ షేర్","Share stock list")]}],
 patient:[
 {id:"independent",te:"నా ఆరోగ్యం",en:"My health",items:[tile("cfiles","నా ఫైల్స్","My files"),tile("cknowledge","మందుల సమాచారం","Medicine information")]},
 {id:"chemist",te:"నా ఫార్మసీ",en:"My pharmacy",items:[tile("cfind","ఫార్మసీ అనుసంధానం","Connect pharmacy"),tile("csend","ప్రిస్క్రిప్షన్ పంపండి","Send prescription"),tile("csearch","మందుల కోసం అడగండి","Ask for medicines"),tile("corders","నా అభ్యర్థనలు","My requests"),tile("cer","అత్యవసర సేవలు","Emergency"),tile("cmap","సమీప సేవలు","Nearby services")]}]
};
function menu(role,{owner=false,stockOnly=false,blocked=false,connected=true}={}){
 if(blocked||!Object.hasOwn(groups,role))return [];
 return groups[role].map(g=>({...g,items:g.items.filter(i=>(!["schedule","researchbank"].includes(i.view)||owner)&&(!stockOnly||i.view!=="sales")&&(role!=="patient"||connected||["cfiles","cfind","cknowledge"].includes(i.view))).map(i=>({...i}))}));
}
const help={
 medknowledge:["సమీక్షించి విడుదల చేసిన మందుల సమాచారం మాత్రమే.","Search released, reviewed medicine information."],
 cknowledge:["సమీక్షించి విడుదల చేసిన తెలుగు మందుల సమాచారం మాత్రమే.","Search reviewed medicine information for patients."],
 researchbank:["Master JSON/CSV లోని రికార్డుల జాబితాను పరిశీలించండి. రోగులకు విడుదల కాదు.","Load a Master JSON/CSV and review its record inventory. Not for patient use."],
 drugcatalog:["ప్రస్తుత మందుల కేటలాగ్‌లో పేరు, కూర్పు, ప్యాక్, ధర చూడండి. ఇది తాజా MRP పరిశోధన కాదు.","Search the existing medicine catalog for composition, pack and price. This is not current MRP research."],
 shortage:["షార్టేజ్ బుక్: అవసరాలు, ఆర్డర్లు, ఇంకా రాని మందులు పరిశీలించండి.","Shortage book: review requirements, orders and outstanding supplies."],
 stockhub:["స్టాక్ నిర్వహణ: కొనుగోలు బిల్లులు, స్టాక్, ఎక్స్‌పైరీ అలర్ట్స్.","Inventory: purchase bills, stock and expiry alerts."],
 sales:["సేల్స్ బిల్స్: బిల్లులు, అమ్మకాల రికార్డులు.","Sales bills: billing and sales records."],
 purchase:["కొనుగోలు బిల్లు వివరాలు నిర్ధారించి నమోదు చేయండి.","Check and enter purchase invoice details."],
 accounts:["ఖర్చులు, చెల్లింపులు, బకాయిలు, అమ్మకాల లెక్కలు.","Expenses, payments, dues and sales accounts."],
 distmine:["డిస్ట్రిబ్యూటర్ షేర్ చేసిన తేదీతో కూడిన స్టాక్ లిస్ట్.","Dated stock lists shared by your distributors; not live stock."],
 distshare:["స్టాక్ లిస్ట్ పరిశీలించి అనుమతి ఉన్న షాపులతో షేర్ చేయండి.","Review a stock list and share only with authorized shops."],
 patients:["అనుమతి ఉన్న పేషెంట్ రికార్డులు మాత్రమే ఉపయోగించండి.","Use only authorized patient records."],
 cfiles:["మీకు సంబంధించిన ఫైల్స్ నిర్వహించండి.","Manage your own files."],
 csend:["ఎంపిక చేసిన ఫార్మసీకి అనుమతితో ప్రిస్క్రిప్షన్ పంపండి.","Share the prescription with the selected pharmacy with consent."],
 schedule:["ప్రత్యేక మందుల రికార్డులను ఫార్మసిస్ట్ నిర్ధారించాలి.","A pharmacist must verify required scheduled-medicine records."],
 sorders:["కస్టమర్ అభ్యర్థన స్థితిని పరిశీలించండి.","Review customer request status."],
 alerts:["చర్య అవసరమైన స్టాక్ అలర్ట్స్ పరిశీలించండి.","Review stock alerts requiring action."],
 cfind:["మీకు నమ్మకమైన ఫార్మసీని అనుసంధానం చేయండి.","Connect a pharmacy you trust."],
 csearch:["మందుల అందుబాటు గురించి ఫార్మసీని అడగండి.","Ask your pharmacy about availability."],
 corders:["మీ అభ్యర్థనల స్థితిని చూడండి.","Review the status of your requests."]
};
function describe(view,lang){return (Object.hasOwn(help,view)?help[view]:["ఈ పేజీలోని బటన్ల ద్వారా మీ పని చేయండి. వివరాలు పరిశీలించి నిర్ధారించండి.","Use the page buttons to complete your task. Check details before confirming."])[lang==="en"?1:0];}
function reply(view,lang,question){const q=String(question||"").trim();if(!q||/\b(what|how|describe)\b|ఏమి|ఎలా|ఏంటి|వివర/i.test(q))return describe(view,lang);return lang==="en"?"Live AI is not connected in this staged version.":"ఈ పరీక్ష వెర్షన్‌లో పూర్తి AI ఇంకా అనుసంధానం కాలేదు.";}
return {menu,describe,reply};
});


