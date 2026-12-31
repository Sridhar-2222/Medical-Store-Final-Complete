// Browser test of the free audio (app/audio.js) on every screen, with the phone's speech and
// microphone simulated. Run: npm run test:audio (needs Playwright + Chromium).
const { chromium } = require('playwright');
const http = require('http'); const fs = require('fs'); const path = require('path'); const assert = require('assert');
const ROOT = path.resolve(__dirname, '..'); const OUT = process.env.SHOTS;
const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'text/plain' }); fs.createReadStream(p).pipe(res);
});
const fakeSpeech = (o) => {
  const said = window.__said = []; const heard = window.__mics = []; let queue = []; let gen = 0;
  const synth = { getVoices: () => o.voices.map((lang) => ({ lang })), cancel() { const q = queue; queue = []; gen++; q.forEach((u) => u.onerror && u.onerror({ error: 'canceled' })); }, speak(u) { queue.push(u); said.push({ text: u.text, lang: u.lang }); } };
  window.__finish = () => { const q = queue; queue = []; q.forEach((u) => u.onend && u.onend({})); };
  Object.defineProperty(window, 'speechSynthesis', { value: o.speech ? synth : undefined });
  window.SpeechSynthesisUtterance = o.speech ? class { constructor(t) { this.text = t; } } : undefined;
  class SR { start() { heard.push(this); } abort() { this.aborted = true; } say(t) { this.onresult({ results: [[{ transcript: t }]] }); this.onend(); } }
  window.SpeechRecognition = window.webkitSpeechRecognition = o.mic ? SR : undefined;
  if (o.app) window.Capacitor = { isNativePlatform: () => true, registerPlugin: () => new Proxy({}, { get: () => async () => ({ files: [] }) }) };
  localStorage.setItem('bharose_lang', o.lang || 'te');
};
(async () => {
  await new Promise((r) => server.listen(8766, r));
  const browser = await chromium.launch();
  const errors = [];
  async function open(o) {
    const ctx = await browser.newContext({ viewport: { width: o.width || 390, height: 844 } });
    const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
    await page.addInitScript(fakeSpeech, { voices: ['te_IN', 'en-IN'], speech: true, mic: true, ...o });
    await page.route('https://*.supabase.co/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: r.request().url().includes('id=eq.p1') ? '{"id":"p1","kind":"prescription","path":"b1/p.jpg","created_at":"2026-12-01T00:00:00Z"}' : '[]' }));
    await page.route(/openstreetmap|youtube/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '' }));
    await page.goto('http://localhost:8766/app/index.html'); await page.waitForSelector('#otpForm');
    return page;
  }
  const login = (page) => page.evaluate(() => {
    state.session = { user: { id: 'u1' } };
    state.memberships = [{ role: 'owner', business: { id: 'b1', business_type: 'pharmacy', trade_name: 'Test Medicals', status: 'approved', app_mode: 'full', created_at: '2026-01-01', gst_billing: false, state_code: '36' } }];
    state.circles = [{ id: 'b1', business_id: 'b1', trade_name: 'Test Medicals', name: 'Test', phone: '9123456780', lat: 18.43, lng: 79.13 }]; state.circleShop = 'b1'; state.photoId = 'p1';
    state.selected = 'b1'; state.view = 'business'; render();
  });
  const go = async (page, view) => { await page.evaluate((v) => { state.view = v; render(); }, view); await page.waitForTimeout(120); };
  const label = (page) => page.getAttribute('#soundBtn', 'aria-label');
  const ok = (s) => console.log('✔', s);

  let page = await open({});
  assert(await page.isVisible('#soundBtn')); assert.equal(await page.locator('.micbtn').count(), 0);
  ok('sign-in page: read aloud shown, no mic on mobile number or PIN');
  await page.click('#soundBtn');
  let said = await page.evaluate(() => __said); assert(said.length > 2 && said.some((x) => x.lang === 'te-IN')); assert.match(await label(page), /ఆపు/);
  await page.click('#soundBtn'); assert.match(await label(page), /వినిపించు/); assert(await page.isHidden('#audioNote')); ok('reads in Telugu; second tap stops, with no error shown');
  await page.click('#soundBtn'); await page.evaluate(() => __finish()); assert.match(await label(page), /వినిపించు/); ok('button returns when reading ends');

  await login(page);
  const views = await page.evaluate(() => [...new Set([...render.toString().matchAll(/state\.view === '(\w+)'/g)].map((m) => m[1]).concat([...render.toString().match(/const hub = \{([^}]*)\}/)[1].matchAll(/(\w+):/g)].map((m) => m[1]), Object.keys(CIRCLE_VIEWS)))].filter((v) => v !== 'helpdesk'));
  let mics = 0; const moved = new Set(); const silent = []; const wide = []; const numeric = [];
  for (const width of [390, 340]) {
    await page.setViewportSize({ width, height: 844 });
    for (const v of views) {
      await go(page, v); assert(await page.isVisible('#soundBtn'), v);
      const now = await page.evaluate(() => state.view); if (now !== v) moved.add(v);
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) wide.push(`${v}@${width}`);
      await page.evaluate(() => { BharoseAudio.quiet(); __said.length = 0; }); await page.click('#soundBtn');
      if (!(await page.evaluate(() => __said.length))) silent.push(v);
      mics += await page.locator('.micbtn').count();
      numeric.push(...await page.evaluate(() => [...document.querySelectorAll('.micbox > [inputmode], .micbox > [type=tel], .micbox > [type=password]')].map((e) => e.id).filter((id) => !/yt/i.test(id))));
      if (OUT && width === 390) await page.screenshot({ path: `${OUT}/${v}.png` });
    }
  }
  console.log(`  ${views.length} screens, ${mics / 2} mic boxes; nothing to read on: ${silent.join() || 'none'}; too wide: ${wide.join() || 'none'}; opened another page: ${[...moved].join() || 'none'}`);
  assert.deepEqual(wide, []); assert.deepEqual(numeric, []); assert.deepEqual(silent, []); assert(mics > 10);
  ok('every screen has read aloud, fits the phone, and has no mic on number boxes');

  await page.setViewportSize({ width: 390, height: 844 });
  await go(page, 'bill'); await page.click('#soundBtn'); await go(page, 'sales'); assert.match(await label(page), /వినిపించు/); ok('changing page stops the reading');
  await go(page, 'bill');
  const search = page.locator('.micbox:has(#skuSearch) .micbtn');
  await search.click(); assert.equal(await page.evaluate(() => __mics.at(-1).lang), 'en-IN');
  const asked = page.waitForRequest(/supabase/); await page.evaluate(() => __mics.at(-1).say('Dolo 650.'));
  assert.equal(await page.inputValue('#skuSearch'), 'Dolo 650'); await asked; ok('medicine search: spoken in English, fills the box and searches');
  const name = page.locator('.micbox:has(#cName) .micbtn'); await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  await name.click(); assert.equal(await page.evaluate(() => __mics.at(-1).lang), 'te-IN'); await page.evaluate(() => __mics.at(-1).say('రాజు'));
  assert.equal(await page.evaluate(() => state.bill.customer.name), 'రాజు'); ok('customer name: spoken in Telugu and kept in the bill');
  await name.click(); await page.evaluate(() => { const m = __mics.at(-1); m.onerror({ error: 'not-allowed' }); m.onend(); }); assert(await page.isVisible('#audioNote')); assert.equal(await page.locator('.micbtn.on').count(), 0); ok('blocked mic: clear message, button resets');
  await name.click(); await go(page, 'sales'); assert(await page.evaluate(() => __mics.at(-1).aborted)); ok('changing page turns the mic off');

  page = await open({ voices: ['en-IN'] }); await page.click('#soundBtn'); assert.match(await page.textContent('#audioNote'), /తెలుగు వాయిస్/); ok('no Telugu voice on the phone: says so');
  page = await open({ lang: 'en' }); await page.click('#soundBtn'); assert((await page.evaluate(() => __said)).every((x) => x.lang === 'en-IN')); ok('English app reads in English');
  page = await open({ speech: false, mic: false }); await login(page); await go(page, 'bill'); assert(await page.isHidden('#soundBtn')); assert.equal(await page.locator('.micbtn').count(), 0); ok('browser without speech: buttons hidden');
  page = await open({ app: true }); await login(page); await go(page, 'bill'); assert(await page.isHidden('#soundBtn')); assert.equal(await page.locator('.micbtn').count(), 0); ok('Android app: buttons hidden');
  assert.deepEqual(errors, []); ok('no page errors');
  await browser.close(); server.close();
})().catch((e) => { console.error('FAILED:', e.message, e.stack.split('\n').find((l) => l.includes('audio-e2e'))); process.exit(1); });
