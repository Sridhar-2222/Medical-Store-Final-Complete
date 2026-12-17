/* Optional staged page helper. Only public screen descriptions; no DOM record scraping or network. */
(function(root){
"use strict";
let active=null,scope=null,generation=0,recognition=null;
const node=(tag,txt)=>{const e=document.createElement(tag);if(txt)e.textContent=txt;return e};
function stop(){generation++;if(recognition){try{recognition.abort()}catch{}recognition=null}if(root.speechSynthesis)root.speechSynthesis.cancel()}
function reset(){stop();if(active){active.question.value="";active.answer.textContent="";active.detail.open=false;}scope=null;}
function button(text,label,fn){const b=node("button",text);b.type="button";b.setAttribute("aria-label",label);b.title=label;b.addEventListener("click",fn);return b;}
function iconButton(path,label,fn){const b=button("",label,fn);const ns="http://www.w3.org/2000/svg";const svg=document.createElementNS(ns,"svg");svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("aria-hidden","true");const p=document.createElementNS(ns,"path");p.setAttribute("d",path);svg.append(p);b.append(svg);return b}
function mount(host,context){
 const key=context?JSON.stringify([context.account,context.business,context.circle,context.view,context.lang]):null;
 if(!context){reset();host.replaceChildren();active=null;host.hidden=true;return;}
 if(active&&scope===key)return;
 reset();host.replaceChildren();host.hidden=false;scope=key;
 const te=context.lang!=="en",L=(a,b)=>te?a:b;
 const form=node("form");form.className="matrix-compose";const q=node("textarea");q.rows=1;q.maxLength=600;q.placeholder=L("యాప్ గురించి ఏదైనా అడగండి","Ask anything about the app");q.setAttribute("aria-label",q.placeholder);
 const answer=node("p");answer.className="matrix-answer";answer.setAttribute("role","status");
 const detail=node("details");const summary=node("summary",L("వివరాలు","Details"));detail.append(summary);
 const msg=s=>{answer.textContent=s};
 const describe=()=>root.PharmaMatrix.describe(context.view,context.lang);
 const ask=()=>msg(root.PharmaMatrix.reply(context.view,context.lang,q.value));
 const mic=iconButton("M9 3h6v11H9z M5 10v2a7 7 0 0 0 14 0v-2 M12 19v3 M9 22h6",L("మాట్లాడండి","Speak"),()=>{
   const SR=root.SpeechRecognition||root.webkitSpeechRecognition;
   if(!SR){msg(L("మైక్ అందుబాటులో లేదు. టైప్ చేయండి.","Voice input unavailable. Type instead."));return;}
   if(recognition){stop();return;}
   if(!root.confirm(L("బ్రౌజర్ వాయిస్ సేవకు ఆడియో వెళ్లవచ్చు. వ్యక్తిగత వివరాలు చెప్పవద్దు. కొనసాగించాలా?","Browser speech service may receive audio. Do not include personal details. Continue?")))return;
   stop();const token=generation;
   try{const r=new SR();recognition=r;r.lang=te?"te-IN":"en-IN";r.interimResults=false;r.onresult=e=>{if(token===generation)q.value=e.results[0][0].transcript.slice(0,600)};r.onerror=()=>{if(token===generation)msg(L("వాయిస్ అందలేదు. టైప్ చేయండి.","Voice input failed. Type instead."))};r.onend=()=>{if(token===generation)recognition=null};r.start()}catch{recognition=null;msg(L("మైక్ ప్రారంభం కాలేదు.","Microphone did not start."))}
 });
 const speak=iconButton("M3 9h4l5-4v14l-5-4H3z M16 9a4 4 0 0 1 0 6 M19 6a8 8 0 0 1 0 12",L("వినండి","Read aloud"),()=>{if(!root.speechSynthesis||!root.SpeechSynthesisUtterance){msg(L("స్పీకర్ అందుబాటులో లేదు.","Speech playback unavailable."));return}stop();const u=new root.SpeechSynthesisUtterance(answer.textContent||describe());u.lang=te?"te-IN":"en-IN";root.speechSynthesis.speak(u)});
 const send=iconButton("M12 19V5 M6 11l6-6 6 6",L("అడగండి","Ask"),ask);
 form.append(q,mic,speak,send);form.addEventListener("submit",e=>{e.preventDefault();ask()});q.addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();ask()}});
 const terms=node("div");terms.className="matrix-help-terms";
 terms.append(button(L("వివరణ","Description"),L("వివరణ","Description"),()=>msg(describe())),button(L("తనిఖీ","Check"),L("తనిఖీ","Check"),()=>msg(L("నిర్ధారణకు ముందు వివరాలు చూడండి. ఈ సహాయకుడు మీ రికార్డులు చదవలేదు.","Review details before confirming. This helper has not inspected your records."))),button(L("సూచనలు / మార్పులు","Suggestions / changes"),L("సూచనలు / మార్పులు","Suggestions / changes"),()=>{q.focus();msg(L("మీ సూచన టైప్ చేయండి. ఇంకా ఆటోమేటిక్ మార్పు లేదా పంపడం లేదు.","Type your suggestion. Automatic edits and submission are not connected yet."))}));
 detail.append(terms,node("small",L("పరీక్ష వెర్షన్: స్థానిక సహాయం మాత్రమే. ప్రైవేట్ వివరాలు ఇవ్వవద్దు.","Staged version: local help only. Do not enter private details.")));
 host.append(form,answer,detail);active={question:q,answer,detail};
}
root.addEventListener("pagehide",reset);
root.PharmaPageHelp={mount,reset};
})(window);
