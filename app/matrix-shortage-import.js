/* Explicit text import: never infer strength or quantity from a medicine name. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MatrixShortageImport=api;})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
function parse(text){
 const input=String(text||'');
 if(input.length>30000)throw Error('size');
 const lines=input.replace(/^\uFEFF/,'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 if(lines.length>50)throw Error('limit');
 return lines.map((line,index)=>{
   const fields=line.includes('\t')?line.split('\t'):line.split(',');
   const name=fields[0].trim(), raw=(fields[1]||'').trim(), qty=/^[1-9]\d{0,5}$/.test(raw)?Number(raw):null;
   return {index:index+1,name,qty,valid:fields.length===2&&name.length>0&&name.length<=120&&qty!==null};
 });
}
// Dictation is never parsed for medicine strength or quantity. User supplies qty.
function appendReviewedLine(text,name,quantity){
 const n=String(name||'').trim(),q=String(quantity||'').trim();
 if(!n||n.length>120||/[,\t\r\n]/.test(n)||!/^[1-9]\d{0,5}$/.test(q))throw Error('invalid');
 const result=[String(text||'').trim(),n+', '+q].filter(Boolean).join('\n');
 if(result.length>30000||result.split(/\r?\n/).filter(x=>x.trim()).length>50)throw Error('limit');
 return result;
}
return {parse,appendReviewedLine};
});
