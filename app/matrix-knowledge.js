/* Shared, released knowledge catalogue. Unreviewed imported research never enters this catalogue. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;else root.PharmaKnowledge=api;
})(typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 // Empty until pharmacist/physician-approved public content is supplied through a reviewed release.
 const release=Object.freeze({version:'unreleased',records:Object.freeze([])});
 const norm=s=>String(s??'').normalize('NFKC').trim().toLowerCase();
 function approved(pack){
   if(!pack||!Array.isArray(pack.records))return [];
   return pack.records.filter(r=>r&&r.review_status==='approved'&&r.live_retrieval_allowed===true&&
      typeof r.record_id==='string'&&r.record_id.trim()&&typeof r.title==='string'&&r.title.trim()&&
      typeof r.category==='string'&&typeof r.patient_te==='string'&&r.patient_te.trim()&&
      typeof r.source_url==='string'&&/^https:\/\//i.test(r.source_url)&&
      typeof r.review_reference==='string'&&r.review_reference.trim()).map(r=>Object.freeze({
        id:r.record_id,title:r.title,category:r.category,patient_te:r.patient_te,patient_en:typeof r.patient_en==='string'?r.patient_en:'',
        professional_en:typeof r.professional_en==='string'?r.professional_en:'',source_url:r.source_url,review_reference:r.review_reference
      }));
 }
 function search(pack,{query='',category='',role='patient'}={}){
   const tokens=norm(query).split(/\s+/).filter(Boolean);
   return approved(pack).filter(r=>(!category||r.category===category)&&tokens.every(t=>norm([r.id,r.title,r.category,r.patient_te,r.patient_en,role==='chemist'?r.professional_en:''].join(' ')).includes(t))).map(r=>role==='chemist'?r:Object.freeze({id:r.id,title:r.title,category:r.category,patient_te:r.patient_te,patient_en:r.patient_en,source_url:r.source_url,review_reference:r.review_reference}));
 }
 function current(options){return search(release,options);}
 return Object.freeze({approved,search,current});
});
// Same released-only catalogue for both roles. No use of browser research imports.
function mountReleasedKnowledge(host,{chemist=false,live=()=>true,te=true}={}){
 const L=(a,b)=>te?a:b,api=window.PharmaKnowledge;
 host.innerHTML=`<div class="card"><label for="kQuery">${esc(L('మందు లేదా వ్యాధి పేరు','Medicine or condition'))}</label>
 <input id="kQuery" type="search" autocomplete="off" placeholder="${esc(L('వెతకండి','Search'))}">
 <label for="kCategory">${esc(L('విభాగం','Category'))}</label><select id="kCategory"></select></div>
 <div id="kCount" role="status" aria-live="polite"></div><div id="kResults"></div>
 <section class="matrix-bottom-actions"><button id="kClear" class="btn secondary" type="button">${esc(L('శోధన తొలగించండి','Clear search'))}</button></section>`;
 const get=id=>host.querySelector('#'+id),query=get('kQuery'),category=get('kCategory'),result=get('kResults');
 const role=chemist?'chemist':'patient';
 category.append(new Option(L('అన్నీ','All'),''));
 for(const c of [...new Set(api.current({role}).map(r=>r.category))].sort())category.append(new Option(c,c));
 function draw(){
   if(!live())return;
   const records=api.current({query:query.value,category:category.value,role});
   get('kCount').textContent=records.length+' '+L('రికార్డులు','records');
   result.replaceChildren();
   if(!records.length){result.textContent=api.current({role}).length?L('సరిపోలే సమాచారం లేదు','No matching information'):L('నిపుణులు సమీక్షించి విడుదల చేసిన మందుల సమాచారం ఇంకా అందుబాటులో లేదు.','Reviewed medicine information has not been released yet.');return;}
   for(const r of records.slice(0,100)){
      const card=document.createElement('div');card.className='card';
      const title=document.createElement('h3');title.textContent=r.title;card.append(title);
      const text=document.createElement('p');text.textContent=te?r.patient_te:(r.patient_en||r.patient_te);card.append(text);
      if(chemist&&r.professional_en){const detail=document.createElement('p');detail.textContent=r.professional_en;card.append(detail);}
      const src=document.createElement('p');src.className='muted';src.textContent=r.source_url;card.append(src);result.append(card);
   }
 }
 query.addEventListener('input',draw);category.addEventListener('change',draw);get('kClear').onclick=()=>{query.value='';category.value='';draw();};draw();
}
function renderPatientKnowledge(){
 if(!MATRIX_STAGE||!state.session?.user?.id){state.view='start';return render();}
 const account=state.session.user.id,back=(state.circles||[]).length?'chome':'start';
 app.innerHTML=chead(lang==='te'?'మందుల సమాచారం':'Medicine information',back)+'<div id="knowledgeHost"></div>';wireC();
 const host=app.querySelector('#knowledgeHost');
 mountReleasedKnowledge(host,{te:lang==='te',live:()=>host.isConnected&&state.view==='cknowledge'&&state.session?.user?.id===account});
}
function renderChemistKnowledge(){
 const ctx=hubCtx();if(!ctx)return;
 const account=state.session?.user?.id,shop=ctx.b.id;
 if(!MATRIX_STAGE||!account||ctx.b.business_type!=='pharmacy'||!canBill(ctx.b)){state.view='business';return render();}
 app.innerHTML=hubHead(lang==='te'?'మందుల సమాచారం':'Medicine information','business')+'<div id="knowledgeHost"></div>'+navBar('stockhub');finish();
 const host=app.querySelector('#knowledgeHost');
 mountReleasedKnowledge(host,{chemist:true,te:lang==='te',live:()=>host.isConnected&&state.view==='medknowledge'&&state.selected===shop&&state.session?.user?.id===account&&canBill(bizCtx()?.b||{})});
}
