const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {parse,appendReviewedLine}=require('../app/matrix-shortage-import.js');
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

test('dictation only appends a pharmacist-reviewed name and an explicit integer quantity',()=>{
 assert.equal(appendReviewedLine('Product A 500 mg, 2',' Product B 10 mg ','3'),'Product A 500 mg, 2\nProduct B 10 mg, 3');
 for(const [name,qty] of [['Product 10 mg',''],['Product 10 mg','0'],['Product 10 mg','1.5'],['Product, 2','3'],['A\nB','3'],['','3']]) assert.throws(()=>appendReviewedLine('',name,qty));
 assert.throws(()=>appendReviewedLine(Array(50).fill('Product, 1').join('\n'),'Product B','1'));
});
test('voice action requires disclosure, respects scope and stops before review and save',()=>{
 const hub=read('hub.js');
 assert.match(hub,/Audio may be processed by the browser speech service/);
 assert.match(hub,/token!==voiceGeneration/);
 assert.match(hub,/observer\.observe\(app,\{childList:true\}\)/);
 assert.match(hub,/stopVoice\(\);invalidate\(\);/);
 assert.match(hub,/busy=true;stopVoice\(\);/);
 assert.match(hub,/appendReviewedLine\(\$\('miText'\)\.value,\$\('miVoiceName'\)\.value,\$\('miVoiceQty'\)\.value\)/);
});
