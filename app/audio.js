'use strict';
// Free audio on every page: 🔊 reads the open page aloud, 🎤 fills a text box by speaking.
// Uses only the phone browser's own speech, so there is no key, server or cost here.
// The Android app's web view has no browser speech; both buttons stay hidden there.
const BharoseAudio = (() => {
  const TXT = {
    te: { listen: 'ఈ పేజీ చదివి వినిపించు', stop: 'చదవడం ఆపు', mic: 'మాట్లాడి నింపండి', micStop: 'వినడం ఆపు', noVoice: 'ఈ ఫోన్‌లో తెలుగు వాయిస్ లేదు. ఫోన్ సెట్టింగ్స్ → Text-to-speech లో తెలుగు వాయిస్ డౌన్‌లోడ్ చేయండి.', failed: 'చదవడం కుదరలేదు. మళ్లీ ప్రయత్నించండి.', blocked: 'మైక్ అనుమతి లేదు. బ్రౌజర్ సెట్టింగ్స్‌లో మైక్ అనుమతించండి.', heardNothing: 'వినిపించలేదు. మళ్లీ మాట్లాడండి.', micFailed: 'మైక్ పనిచేయలేదు. ఇంటర్నెట్ చూసి మళ్లీ ప్రయత్నించండి.' },
    en: { listen: 'Read this page aloud', stop: 'Stop reading', mic: 'Speak to fill', micStop: 'Stop listening', noVoice: 'This phone has no voice for this language. Download it in phone Settings → Text-to-speech.', failed: 'Could not read aloud. Please try again.', blocked: 'Microphone is blocked. Allow it in the browser settings.', heardNothing: 'Nothing heard. Please speak again.', micFailed: 'The mic did not work. Check the internet and try again.' },
  };
  const say = (k) => (TXT[lang] || TXT.en)[k];
  const synth = !BharoseNative.isApp && window.SpeechSynthesisUtterance ? window.speechSynthesis : null;
  const SR = BharoseNative.isApp ? null : window.SpeechRecognition || window.webkitSpeechRecognition;
  const main = document.getElementById('app');
  const soundBtn = document.getElementById('soundBtn');
  const note = document.getElementById('audioNote');

  let noteTimer = null;
  function tell(msg) {
    clearTimeout(noteTimer); note.textContent = msg; note.classList.toggle('hidden', !msg);
    if (msg) noteTimer = setTimeout(() => tell(''), 7000);
  }

  // ---- read aloud ----
  let reading = 0; // number of the reading in progress; 0 = silent
  let runs = 0;
  let keep = []; // Chrome can drop an utterance that nothing refers to, and then onend never comes
  function face() {
    soundBtn.classList.toggle('hidden', !synth);
    soundBtn.textContent = reading ? '⏹️' : '🔊';
    soundBtn.setAttribute('aria-label', say(reading ? 'stop' : 'listen'));
  }
  function quiet() { if (!reading) return; reading = 0; keep = []; synth.cancel(); face(); }
  const SKIP = 'select,option,textarea,input,script,style,iframe,video,audio,.bnav,.micbtn,.pback,[data-back],[aria-hidden="true"]';
  // The page's visible words, one entry per line on screen.
  function pageLines() {
    const lines = []; let box = null;
    const walk = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const el = walk.currentNode.parentElement;
      if (el.closest(SKIP) || !el.getClientRects().length) continue;
      const words = walk.currentNode.data.replace(/\p{Extended_Pictographic}|[\u200d\ufe0f→←›•●─═]|[-=_*]{3,}/gu, ' ').replace(/\s+/g, ' ').trim();
      if (!/[\p{L}\p{N}]/u.test(words)) continue;
      let block = el; while (block !== main && getComputedStyle(block).display.startsWith('inline')) block = block.parentElement;
      if (block === box) lines[lines.length - 1] += ' ' + words; else lines.push(words);
      box = block;
    }
    // Short pieces: Chrome stops a single long utterance after about 15 seconds.
    return lines.flatMap((l) => l.match(/.{1,160}(?=\s|$)|\S+/gu) || []).slice(0, 120);
  }
  const langOf = (s) => (/[\u0c00-\u0c7f]/.test(s) ? 'te-IN' : /[a-z]/i.test(s) || lang !== 'te' ? 'en-IN' : 'te-IN');
  function voiceFor(tag, voices) {
    const is = (v, x) => v.lang.replace('_', '-').toLowerCase().startsWith(x);
    return voices.find((v) => is(v, tag.toLowerCase())) || voices.find((v) => is(v, tag.slice(0, 2)));
  }
  function read() {
    if (reading) return quiet();
    stopMic(); tell('');
    const lines = pageLines(); if (!lines.length) return;
    const voices = synth.getVoices(); // can still be empty on the first tap; then the phone chooses
    const my = ++runs; reading = my; synth.cancel(); face();
    let missing = false;
    const done = () => { if (reading === my) { reading = 0; keep = []; face(); } };
    const queue = [];
    for (const line of lines) {
      const u = new SpeechSynthesisUtterance(line); u.lang = langOf(line); u.rate = 0.95;
      const v = voiceFor(u.lang, voices);
      if (v) u.voice = v; else if (voices.length) { missing = true; continue; }
      queue.push(u);
    }
    if (missing) tell(say('noVoice'));
    if (!queue.length) return done();
    queue[queue.length - 1].onend = done;
    for (const u of queue) u.onerror = (e) => {
      if (reading !== my) return; // our own stop also ends in an error event
      quiet(); tell(say(/language|voice/.test(e.error || '') ? 'noVoice' : 'failed'));
    };
    keep = queue; queue.forEach((u) => synth.speak(u));
  }

  // ---- speak to fill ----
  // Only for names, searches, notes and addresses. Amounts, quantities, phone numbers, batch and
  // licence numbers, PINs and sign-in are typed: one wrongly heard digit there would do harm.
  const NO_MIC = '#email,#pbNo,#dsCode,#phPatient,#pasteBox,[data-f="batch_no"],[autocapitalize="characters"],[readonly],[disabled]';
  const wantsMic = (el) => (el.tagName === 'TEXTAREA' || ['text', 'search'].includes(el.type)) && ['', 'text', 'search'].includes(el.inputMode) && !el.matches(NO_MIC);
  // Medicine names are stored in English letters, so those boxes always listen in English.
  const ENGLISH = '#skuSearch,#mName,#mSalt,#pMeds,#dmSearch,#cqInput';
  let rec = null;
  function stopMic() { if (rec) { const r = rec; rec = null; r.button.classList.remove('on'); r.button.setAttribute('aria-label', say('mic')); r.abort(); } }
  function listen(box, button) {
    const again = rec && rec.button === button;
    stopMic(); if (again) return;
    quiet(); tell('');
    const r = new SR(); rec = r; r.button = button;
    r.lang = lang === 'te' && !box.matches(ENGLISH) ? 'te-IN' : 'en-IN';
    button.classList.add('on'); button.setAttribute('aria-label', say('micStop'));
    r.onresult = (e) => {
      if (rec !== r || !box.isConnected) return;
      const heard = e.results[0][0].transcript.trim().replace(/[.。]$/, ''); if (!heard) return;
      const search = box.type === 'search' || /search|cqInput/i.test(box.id);
      const all = search || !box.value.trim() ? heard : `${box.value.trim()} ${heard}`;
      box.value = box.maxLength > 0 ? all.slice(0, box.maxLength) : all;
      box.dispatchEvent(new Event('input', { bubbles: true }));
      box.dispatchEvent(new Event('change', { bubbles: true }));
    };
    r.onerror = (e) => { if (rec === r) tell(say(/not-allowed|service-not-allowed/.test(e.error) ? 'blocked' : e.error === 'no-speech' ? 'heardNothing' : 'micFailed')); };
    r.onend = () => { if (rec === r) stopMic(); };
    try { r.start(); } catch { stopMic(); tell(say('micFailed')); }
  }
  function addMics() {
    if (!SR) return;
    main.querySelectorAll('input:not([data-mic]),textarea:not([data-mic])').forEach((box) => {
      if (!wantsMic(box)) return;
      box.dataset.mic = '1';
      const focused = document.activeElement === box;
      const wrap = document.createElement('span'); wrap.className = 'micbox';
      const b = document.createElement('button'); b.type = 'button'; b.className = 'micbtn'; b.textContent = '🎤'; b.setAttribute('aria-label', say('mic'));
      b.addEventListener('click', () => listen(box, b));
      box.replaceWith(wrap); wrap.append(box, b);
      if (focused) box.focus(); // moving a box drops the cursor
    });
  }

  // Every screen is drawn into #app, so watching it covers all pages, today's and later ones.
  const place = () => [lang, state.view, state.selected, !!state.session, state.authTab].join('|');
  let at = '';
  function changed() {
    if (place() !== at) { at = place(); quiet(); stopMic(); tell(''); face(); }
    if (rec && !rec.button.isConnected) stopMic();
    addMics();
  }
  new MutationObserver(changed).observe(main, { childList: true, subtree: true });
  soundBtn.addEventListener('click', read);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { quiet(); stopMic(); } });
  window.addEventListener('pagehide', quiet);
  if (synth) synth.getVoices(); // starts loading the voice list
  changed();
  return { quiet };
})();
