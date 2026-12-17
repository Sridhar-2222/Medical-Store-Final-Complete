const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {parse}=require('../app/matrix-shortage-import.js');
const read=n=>fs.readFileSync(path.join(__dirname,'..','app',n),'utf8');
test('shortage import keeps strength in the product name and requires explicit quantity',()=>{
 const r=parse('Product A 500 mg, 2\nProduct B 10 mg\t3');
 assert.deepEqual(r.map(x=>[x.name,x.qty,x.valid]),[['Product A 500 mg',2,true],['Product B 10 mg',3,true]]);
});
test('reject missing, negative, fractional and extra columns, no guessed quantities',()=>{
 for(const line of ['Product A','Product A,0','Product A,-2','Product A,1.5','Product A,2,3',',2']) assert.equal(parse(line)[0].valid,false);
 assert.throws(()=>parse(Array(51).fill('Product A,1').join('\n')));
});
test('real routes and review-before-save wired into staged application',()=>{
 const index=read('index.html'),hub=read('hub.js'),photos=read('photos.js');
 assert.match(index,/shortageentry: renderShortageEntry, shortageimport: renderShortageImport/);
 assert.match(hub,/shopFn\('addShortage',\{skuId:null,name:row.name,qty:row.qty/);
 assert.match(hub,/rows.every\(r=>r.valid\)/);
 assert.match(hub,/matrixActions\(tabs/);
 assert.match(hub,/generation!==fileGeneration/);
 assert.match(photos,/MATRIX_STAGE \? matrixActions\(uploadActions\)/);
});
