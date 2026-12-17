const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {menu}=require('../app/matrix-nav.js');
const read=n=>fs.readFileSync(path.join(__dirname,'..','app',n),'utf8');
test('catalog route is visible only in eligible chemist menus',()=>{
 const has=(role,opts)=>menu(role,opts).some(g=>g.items.some(i=>i.view==='drugcatalog'));
 assert.equal(has('chemist',{}),true);
 assert.equal(has('chemist',{stockOnly:true}),true);
 assert.equal(has('chemist',{blocked:true}),false);
 assert.equal(has('patient',{}),false);
 assert.equal(has('distributor',{}),false);
});
test('catalog route rejects blocked or wrong role before search and does not request stock',()=>{
 const hub=read('hub.js').split('function renderDrugCatalog()')[1].split('function renderShortageEntry()')[0];
 assert.match(hub,/!MATRIX_STAGE\|\|ctx.b.business_type!=='pharmacy'\|\|!canBill\(ctx.b\)/);
 assert.match(hub,/withStock:false,businessId:shop/);
 assert.match(hub,/state.selected===shop/);
 assert.match(hub,/state.session\?\.user\?\.id===account/);
 assert.match(hub,/Not current MRP research or verified substitution/);
 assert.match(read('index.html'),/drugcatalog: renderDrugCatalog/);
 assert.match(read('billing.js'),/clear: \(\) => \{ clearTimeout\(timer\); seq\+\+/);
});
