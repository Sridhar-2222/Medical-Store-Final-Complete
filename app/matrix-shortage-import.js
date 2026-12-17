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
return {parse};
});
