/* Owner research workspace: read-only, session-memory import; never a clinical lookup source. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.PharmaResearchBank=api;
})(typeof globalThis==='object'?globalThis:this,function(){
'use strict';
const MAX_BYTES=20*1024*1024, MAX_RECORDS=50000;
const str=v=>typeof v==='string'?v.trim():'';
const norm=v=>str(v).normalize('NFKC').toLowerCase();
function csvRows(raw){
  const rows=[];let row=[],field='',quoted=false,closed=false;
  const push=()=>{row.push(field);field='';closed=false;};
  const finish=()=>{push();if(row.some(v=>v!==''))rows.push(row);row=[];};
  for(let i=0;i<raw.length;i++){
    const c=raw[i];
    if(quoted){if(c==='"'){if(raw[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=c;continue;}
    if(c===','){push();continue;}
    if(c==='\n'||c==='\r'){if(c==='\r'&&raw[i+1]==='\n')i++;finish();if(rows.length>MAX_RECORDS+1)throw Error('limit');continue;}
    if(closed)throw Error('csv');
    if(c==='"'){if(field!=='')throw Error('csv');quoted=true;}else field+=c;
  }
  if(quoted)throw Error('csv');
  if(field!==''||row.length||closed)finish();
  const head=rows.shift()?.map(x=>x.trim())||[];
  if(!head.includes('record_id')||!head.includes('category')||head.some(x=>!x)||new Set(head).size!==head.length)throw Error('schema');
  return rows.map(r=>{if(r.length!==head.length)throw Error('csv');return Object.fromEntries(head.map((k,i)=>[k,r[i]]));});
}
function parse(raw,filename){
  if(typeof raw!=='string'||new TextEncoder().encode(raw).length>MAX_BYTES)throw Error('limit');
  const clean=raw.replace(/^\uFEFF/,'');
  let rows;
  if(/\.json$/i.test(filename)){let o;try{o=JSON.parse(clean);}catch{throw Error('json');}rows=Array.isArray(o)?o:o?.records;}
  else if(/\.csv$/i.test(filename))rows=csvRows(clean);
  else throw Error('format');
  if(!Array.isArray(rows)||!rows.length||rows.length>MAX_RECORDS)throw Error('schema');
  const ids=new Set();
  return rows.map(r=>{
    if(!r||typeof r!=='object'||Array.isArray(r))throw Error('schema');
    const id=str(r.record_id),category=str(r.category);
    if(!id||id.length>160||!category||category.length>4000)throw Error('schema');
    if(ids.has(norm(id)))throw Error('duplicate');ids.add(norm(id));
    const generic=str(r.official_information).match(/^Generic:\s*([^|]+)/i)?.[1]?.trim()||'';
    const title=str(r.drug_name)||str(r.condition_name)||str(r.title)||generic||category;
    const status=str(r.independent_status)||'unknown';
    const domain=str(r.package_domain)||'unknown';
    // Keep the minimal inventory fields; never ingest the clinical narrative or inherited release flag.
    return Object.freeze({id,title,category,domain,status,source:str(r.evidence_url)||str(r.regulatory_evidence_url)||str(r.original_source_url),section:str(r.evidence_section)||str(r.regulatory_evidence_section)||str(r.rule_or_page_ref),approval:'not_reviewed',live_retrieval_allowed:false});
  });
}
function search(rows,{query='',domain='',status=''}={}){
  const q=norm(query).split(/\s+/).filter(Boolean);
  return rows.filter(r=>(!domain||r.domain===domain)&&(!status||r.status===status)&&q.every(word=>norm([r.id,r.title,r.category,r.domain,r.status].join(' ')).includes(word)));
}
function allowed({stage=false,owner=false,pharmacy=false,eligible=false,account=false}={}){return !!(stage&&owner&&pharmacy&&eligible&&account);}
return {MAX_BYTES,MAX_RECORDS,parse,search,allowed};
});
// Dedicated work page; file never leaves this page, and navigation discards the imported index.
function renderResearchBank(){
  const ctx=hubCtx();if(!ctx)return;
  const account=state.session?.user?.id, shop=ctx.b.id, api=window.PharmaResearchBank;
  const eligible=()=>{
    const c=bizCtx();return api.allowed({stage:MATRIX_STAGE,owner:c?.m.role==='owner',pharmacy:c?.b.business_type==='pharmacy',eligible:!!c&&canBill(c.b),account:!!state.session?.user?.id});
  };
  if(!eligible()){state.view='business';return render();}
  const te=lang==='te', L=(a,b)=>te?a:b;
  app.innerHTML=hubHead(L('మందుల పరిశోధన','Medicine research bank'),'business')+
    '<div id="researchBank"></div>'+navBar('stockhub');
  const host=app.querySelector('#researchBank');
  const live=()=>host.isConnected&&state.view==='researchbank'&&state.selected===shop&&state.session?.user?.id===account&&eligible();
  host.innerHTML=`<div class="notice warn">${esc(L('యజమాని పరిశోధన మాత్రమే. రోగులకు ఉపయోగించరాదు. ఫైల్ ఈ స్క్రీన్‌లో మాత్రమే ఉంటుంది.','Owner research only. Not for patient use. File stays in this screen.'))}</div>
    <div class="card"><label for="rbFile">${esc(L('Master JSON / CSV','Master JSON / CSV'))}</label><input id="rbFile" type="file" accept=".json,.csv">
    <p id="rbStatus" role="status" aria-live="polite">${esc(L('ఫైల్ ఎంచుకోండి','Choose a research file'))}</p></div>
    <div class="card"><label for="rbQuery">${esc(L('మందు / వ్యాధి / ID వెతకండి','Search medicine / condition / ID'))}</label><input id="rbQuery" type="search" autocomplete="off">
    <label for="rbDomain">${esc(L('విభాగం','Category'))}</label><select id="rbDomain"></select>
    <label for="rbFilter">${esc(L('పరిశోధన స్థితి','Research status'))}</label><select id="rbFilter"></select></div>
    <p id="rbCount" role="status" aria-live="polite"></p><div id="rbResults"></div>
    <section class="matrix-bottom-actions"><button class="btn secondary" id="rbMore" type="button" hidden>${esc(L('మరిన్ని','More'))}</button>
    <button class="btn secondary" id="rbExport" type="button" disabled>${esc(L('పూర్తి జాబితా డౌన్‌లోడ్','Download complete manual index'))}</button>
    <button class="btn secondary" id="rbClear" type="button">${esc(L('ఫైల్ తీసివేయండి','Remove file'))}</button></section>`;
  finish();
  let records=[],rows=[],cap=30,seq=0,filename='';
  const get=id=>host.querySelector('#'+id);
  const status=get('rbStatus'), query=get('rbQuery'), domain=get('rbDomain'), filter=get('rbFilter'),results=get('rbResults');
  const messages={limit:L('ఫైల్ పరిమితి 20 MB / 50,000 రికార్డులు.','Limit: 20 MB / 50,000 records.'),schema:L('record_id, category ఉన్న Master ఫైల్ అవసరం.','Master file with record_id and category required.'),duplicate:L('ఒకే Record ID పునరావృతమైంది.','Duplicate record ID.'),csv:L('CSV నిర్మాణం తప్పుగా ఉంది.','Invalid CSV structure.'),json:L('JSON నిర్మాణం తప్పుగా ఉంది.','Invalid JSON structure.'),format:L('JSON లేదా CSV మాత్రమే.','JSON or CSV only.')};
  const options=(el,key)=>{
    el.replaceChildren(new Option(L('అన్నీ','All'),''));
    [...new Set(records.map(r=>r[key]))].sort().forEach(v=>el.add(new Option(v,v)));
  };
  const redraw=()=>{
    if(!live())return;
    rows=api.search(records,{query:query.value,domain:domain.value,status:filter.value});
    get('rbCount').textContent=rows.length+' / '+records.length+' '+L('రికార్డులు','records');
    results.innerHTML=rows.slice(0,cap).map(r=>'<div class="card"><h3>'+esc(r.title)+'</h3><p>'+esc(r.id)+' · '+esc(r.domain)+'</p><p>'+esc(r.category)+'</p><p class="muted">'+esc(r.status)+' · '+esc(L('రోగులకు విడుదల చేయలేదు','Not released for patient use'))+'</p><details><summary>'+esc(L('ఆధార సమాచారం','Evidence information'))+'</summary><p>'+esc(r.source||L('తెలియదు','Unknown'))+'</p><p>'+esc(r.section)+'</p></details></div>').join('');
    if(records.length&&!rows.length)results.textContent=L('సరిపోలే రికార్డులు లేవు','No matching records');
    get('rbMore').hidden=cap>=rows.length;get('rbExport').disabled=!records.length;
  };
  const clear=()=>{seq++;records=[];filename='';query.value='';options(domain,'domain');options(filter,'status');cap=30;redraw();};
  get('rbFile').addEventListener('change',async e=>{
    if(!live())return;clear();const request=seq,file=e.target.files?.[0];
    if(!file){status.textContent=L('ఫైల్ ఎంచుకోండి','Choose a research file');return;}
    status.textContent=L('పరిశీలిస్తోంది…','Checking…');
    try{
      if(file.size>api.MAX_BYTES)throw Error('limit');
      const raw=await file.text();if(!live()||request!==seq)return;
      records=api.parse(raw,file.name);filename=file.name;options(domain,'domain');options(filter,'status');
      status.textContent=filename+' · '+records.length+' '+L('రికార్డులు లోడ్ అయ్యాయి','records loaded for review');
      redraw();
    }catch(err){if(live()&&request===seq){status.textContent=messages[err.message]||L('ఫైల్ చదవలేకపోయాం','Unable to read file');redraw();}}
  });
  [query,domain,filter].forEach(el=>el.addEventListener(el===query?'input':'change',()=>{cap=30;redraw();}));
  get('rbMore').addEventListener('click',()=>{cap+=30;redraw();});
  get('rbClear').addEventListener('click',()=>{if(!live())return;get('rbFile').value='';clear();status.textContent=L('ఫైల్ తీసివేశాం','File removed');});
  get('rbExport').addEventListener('click',()=>{
    if(!live()||!records.length)return;
    const body=['Research inventory only; not for patient use.',filename,'Records: '+records.length,'',...records.map(r=>[r.id,r.title,r.category,r.domain,r.status].join(' | '))].join('\n');
    const url=URL.createObjectURL(new Blob([body],{type:'text/plain;charset=utf-8'}));
    const link=document.createElement('a');link.href=url;link.download='Bharose_Research_Manual_Index.txt';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  });
  clear();
}
