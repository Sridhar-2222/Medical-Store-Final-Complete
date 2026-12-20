const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {menu,describe,reply}=require('../app/matrix-nav.js');
const read=name=>fs.readFileSync(path.join(__dirname,'..','app',name),'utf8');
test('existing roles and stock/owner constraints',()=>{
 assert.deepEqual(menu('unknown'),[]);
 assert.deepEqual(menu('chemist',{blocked:true}),[]);
 const views=(r,o)=>menu(r,o).flatMap(g=>g.items.map(i=>i.view));
 assert.ok(views('chemist',{owner:true}).includes('schedule'));
 assert.ok(!views('chemist',{owner:false}).includes('schedule'));
 assert.ok(!views('chemist',{stockOnly:true}).includes('sales'));
 assert.ok(!views('distributor',{}).includes('distmine'));
 assert.ok(!views('chemist',{}).includes('distshare'));
 assert.deepEqual(views('patient',{connected:false}),['cfiles','cknowledge','cfind']);
 assert.ok(!views('patient',{owner:true}).includes('researchbank'));
 assert.ok(!views('distributor',{owner:true}).some(v=>['cknowledge','medknowledge','researchbank'].includes(v)));
});
test('page help stays honest, bilingual, and limited to screen descriptions',()=>{
 assert.match(describe('distmine','en'),/not live stock/);
 assert.match(reply('shortage','en','what is it'),/Shortage/);
 assert.match(reply('shortage','en','show my real pending orders'),/not connected/);
 assert.match(reply('shortage','te','xyz'),/అనుసంధానం కాలేదు/);
});
test('staged page helper never reads records or uses database/network APIs',()=>{
 const js=read('matrix-page-help.js');
 assert.doesNotMatch(js,/\bfetch\s*\(|\bXMLHttpRequest\b|\blocalStorage\b|\bindexedDB\b|\bsupabase\b|\.innerHTML/);
 assert.match(js,/generation\+\+/);
 assert.match(js,/context\.account,context\.business,context\.circle/);
 new vm.Script(js);
});
test('existing screens are opt-in, scripts compile, helper not printed',()=>{
 const html=read('index.html');
 assert.match(html,/get\('matrix'\) === '1'/);
 assert.match(html,/id="matrixHelp" class="noprint" hidden/);
 assert.match(html,/b\.business_type === 'pharmacy' \? 'chemist'/);
 assert.match(html,/data-matrix-count/);
 for(const match of html.matchAll(/<script>([\s\S]*?)<\/script>/g))new vm.Script(match[1]);
 new vm.Script(read('circle.js'));
});
