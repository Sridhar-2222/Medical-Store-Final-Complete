const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '..', 'app', 'matrix-preview.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const end = script.indexOf('\n(function runPreview');
assert.ok(end > 0);
const ctx = vm.createContext({});
vm.runInContext(script.slice(0,end) + '\nthis.model = { matrices, localAnswer };',ctx);
const { matrices, localAnswer } = ctx.model;
const features = matrices.flatMap(r => r.groups.flatMap(g => g.features));
test('three roles and five distinct matrices', () => {
  assert.equal(matrices.length,3);
  assert.equal(matrices.find(r=>r.id==='chemist').groups.length,1);
  assert.equal(matrices.find(r=>r.id==='patient').groups.length,2);
  assert.equal(matrices.find(r=>r.id==='distributor').groups.length,2);
  assert.equal(new Set(features.map(f=>f[0])).size,features.length);
});
test('every feature has description, missing checklist, suggestion and edit draft', () => {
  for(const f of features) {
    for(const mode of ['describe','missing','ideas','edit']) assert.ok(localAnswer(f,mode,'').length);
    assert.match(localAnswer(f,'missing',''),/మీ రికార్డులు చదవలేదు/);
  }
});
test('unknown questions do not pretend a model is connected',()=>{
  assert.match(localAnswer(features[0],'ask','xyz'),/ఇంకా అనుసంధానం కాలేదు/);
});
test('preview has no application-data network or persistence calls',()=>{
  assert.doesNotMatch(script,/\bfetch\s*\(|\bXMLHttpRequest\b|\blocalStorage\b|\bindexedDB\b|\bsupabase\b/);
});
