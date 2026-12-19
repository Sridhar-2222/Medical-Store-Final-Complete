'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const api=require('../app/matrix-research-bank.js'),nav=require('../app/matrix-nav.js');
const row={record_id:'SAMPLE-1',category:'Research example',independent_status:'partial_evidence',package_domain:'clinical',live_retrieval_allowed:true,patient_counselling_te:'excluded'};
test('JSON import preserves identity, ignores inherited release flag and clinical narrative',()=>{
 const [r]=api.parse(JSON.stringify({records:[row]}),'master.json');assert.equal(r.id,'SAMPLE-1');assert.equal(r.live_retrieval_allowed,false);assert.equal(r.approval,'not_reviewed');assert.equal(r.patient_counselling_te,undefined);
});
test('CSV handles BOM, commas, newlines and escaped quotes',()=>{
 const [r]=api.parse('\uFEFFrecord_id,category,package_domain\r\nR-1,"A, ""B""\nC",clinical\r\n','master.csv');assert.equal(r.category,'A, "B"\nC');
});
test('reject duplicate ids, malformed files, missing schema and unsupported formats',()=>{
 assert.throws(()=>api.parse(JSON.stringify([row,{...row,record_id:'sample-1'}]),'m.json'),/duplicate/);
 assert.throws(()=>api.parse('record_id,category\nR,"bad','m.csv'),/csv/);
 assert.throws(()=>api.parse('{"records":[{}]}','m.json'),/schema/);
 assert.throws(()=>api.parse('[]','m.xlsx'),/format/);
});
test('search query and filters combine',()=>{
 const rows=api.parse(JSON.stringify([row,{...row,record_id:'R-2',category:'వైద్య పరిశోధన',package_domain:'regulatory'}]),'m.json');
 assert.equal(api.search(rows,{query:'వైద్య',domain:'regulatory'}).length,1);assert.equal(api.search(rows,{query:'example',domain:'regulatory'}).length,0);
});
test('owner access only, even in direct route',()=>{
 const opts={stage:true,owner:true,pharmacy:true,eligible:true,account:true};assert.equal(api.allowed(opts),true);
 for(const k of Object.keys(opts))assert.equal(api.allowed({...opts,[k]:false}),false);
 const has=(role,opts)=>nav.menu(role,opts).some(g=>g.items.some(i=>i.view==='researchbank'));
 assert.equal(has('chemist',{owner:true}),true);assert.equal(has('chemist',{}),false);assert.equal(has('chemist',{owner:true,blocked:true}),false);assert.equal(has('patient',{owner:true}),false);assert.equal(has('distributor',{owner:true}),false);
 assert.match(fs.readFileSync(path.join(__dirname,'../app/index.html'),'utf8'),/researchbank: renderResearchBank/);
});

test('purpose and generic CSV adapters preserve research-only status',()=>{
 const purpose=api.parse('ingredient_or_combination,therapeutic_area,record_type,route_scope,review_status\nSample,Area,ingredient,oral,pending','purpose.csv')[0];
 const generic=api.parse('Formulation_ID,Salt,Strength,Form,Known_Brands\nFRM-1,Sample,1 mg,Tablet,Brand','generic.csv')[0];
 assert.match(purpose.id,/^PURPOSE-/);assert.equal(generic.id,'FRM-1');assert.equal(generic.live_retrieval_allowed,false);
 assert.equal(api.merge([purpose],[purpose]).duplicates,1);
 assert.equal(api.merge([purpose],[{...purpose,title:'Changed'}]).conflicts,1);
 assert.equal(api.merge([purpose],[generic]).rows.length,2);
});
