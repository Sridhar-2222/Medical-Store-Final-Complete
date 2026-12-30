'use strict';
/* Distributor QR menu. One page for both sides:
 *   menu.html            chemist: Scan, or a distributor opened before
 *   menu.html?d=<code>   the page inside every QR: that distributor's list
 *   menu.html?my=qr      distributor: My QR        (&b=<business id> picks the shop)
 *   menu.html?my=orders  distributor: orders received
 * Database: supabase-bharose-distributor-menu.sql. Everything goes through its functions.
 * Shares the app's sign-in, so a shop that is signed in there is signed in here. */
(() => {
  const TEXT = {
    en: {
      title: 'Distributor menu', scan: 'Scan', mine: 'My distributors', sent: 'Orders sent', got: 'Orders', login: 'Log in', app: 'App',
      dist: 'Distributor', today: 'Today\'s list', listOf: 'List of', search: 'Search', none: 'No such product in this list', noList: 'No list yet. Ask the distributor to send one.',
      in: 'In', out: 'Out', unknown: 'Not stated', tick: 'Tick items', next: 'Next', item: 'item', items: 'items', back: 'Back',
      loginTitle: 'Log in once', loginSub: 'Then never again on this phone', mobile: 'Mobile number', pin: 'PIN (6 digits)', badPin: 'Wrong number or PIN.', other: 'New shop, or log in with email',
      order: 'Your order', to: 'To', from: 'For', total: 'Total', noPrice: 'without price', send: 'Send', sending: 'Sending…', goes: 'Your shop name and mobile number go with it.',
      done: 'Order sent', again: 'See the list again', scanAgain: 'Start from Scan', loginToSend: 'Log in to send', hint: 'Type a name, Enter, quantity, Enter.',
      gone: 'now out, taken off', changed: 'The list changed. Check your order again.', stopped: 'This distributor has stopped orders from your shop.', notChemist: 'Only a chemist shop can order.',
      badQr: 'This is not a distributor\'s QR.', notFound: 'This QR does not open any list now.', noCam: 'The camera did not open. Use your phone\'s own camera on the QR.', close: 'Close',
      myQr: 'My QR', scanSee: 'Scan to see today\'s list', same: 'Same QR every day', save: 'Save picture', print: 'Print', prices: 'Show my prices to shops', newN: 'new',
      sendList: 'You have not sent a stock list yet.', sendListBtn: 'Send stock list', askPrices: 'Shops that log in will see these prices.', askPrices2: 'Is this the price you sell at?', yesShow: 'Yes, show', no: 'No',
      noRates: 'Your stock list has no Rate column. Add it and send the list again.', markDone: 'Done', isDone: 'Done', call: 'Call', noOrders: 'No orders yet', notDist: 'Only a distributor has a QR.',
      tooMany: 'Too many orders today. Call the distributor.', bad: 'Something went wrong. Try again.', offline: 'No internet. Try again.', loading: 'Opening…', many: 'At most 1,000 items in one order.', lang: 'తెలుగు',
    },
    te: {
      title: 'డిస్ట్రిబ్యూటర్ మెనూ', scan: 'స్కాన్', mine: 'నా డిస్ట్రిబ్యూటర్లు', sent: 'పంపిన ఆర్డర్లు', got: 'ఆర్డర్లు', login: 'లాగిన్', app: 'యాప్',
      dist: 'డిస్ట్రిబ్యూటర్', today: 'ఈ రోజు లిస్ట్', listOf: 'లిస్ట్ తేదీ', search: 'వెతకండి', none: 'ఈ లిస్ట్‌లో ఆ వస్తువు లేదు', noList: 'ఇంకా లిస్ట్ లేదు. డిస్ట్రిబ్యూటర్‌ను అడగండి.',
      in: 'ఉంది', out: 'లేదు', unknown: 'చెప్పలేదు', tick: 'టిక్ చేయండి', next: 'తర్వాత', item: 'వస్తువు', items: 'వస్తువులు', back: 'వెనక్కి',
      loginTitle: 'ఒక్కసారి లాగిన్', loginSub: 'ఈ ఫోన్‌లో మళ్లీ అడగదు', mobile: 'మొబైల్ నంబర్', pin: 'PIN (6 అంకెలు)', badPin: 'నంబర్ లేదా PIN తప్పు.', other: 'కొత్త షాప్, లేదా ఈమెయిల్‌తో లాగిన్',
      order: 'మీ ఆర్డర్', to: 'ఎవరికి:', from: 'ఏ షాప్‌కు', total: 'మొత్తం', noPrice: 'ధర లేదు', send: 'పంపండి', sending: 'పంపుతోంది…', goes: 'మీ షాప్ పేరు, మొబైల్ నంబర్ కూడా వెళ్తాయి.',
      done: 'ఆర్డర్ పంపాం', again: 'లిస్ట్ మళ్లీ చూడండి', scanAgain: 'స్కాన్ నుంచి మొదలు', loginToSend: 'పంపడానికి లాగిన్', hint: 'పేరు టైప్ చేసి Enter, సంఖ్య టైప్ చేసి Enter.',
      gone: 'ఇప్పుడు లేవు, తీసేశాం', changed: 'లిస్ట్ మారింది. మీ ఆర్డర్ మళ్లీ చూడండి.', stopped: 'ఈ డిస్ట్రిబ్యూటర్ మీ షాప్ ఆర్డర్లు ఆపారు.', notChemist: 'మందుల షాప్ మాత్రమే ఆర్డర్ చేయగలదు.',
      badQr: 'ఇది డిస్ట్రిబ్యూటర్ QR కాదు.', notFound: 'ఈ QR ఇప్పుడు ఏ లిస్ట్‌నూ తెరవదు.', noCam: 'కెమెరా తెరుచుకోలేదు. మీ ఫోన్ కెమెరాతో QR చూపండి.', close: 'మూసేయండి',
      myQr: 'నా QR', scanSee: 'ఈ రోజు లిస్ట్ కోసం స్కాన్ చేయండి', same: 'ప్రతి రోజూ ఇదే QR', save: 'ఫోటో సేవ్', print: 'ప్రింట్', prices: 'నా ధరలు షాపులకు చూపించు', newN: 'కొత్త',
      sendList: 'మీరు ఇంకా స్టాక్ లిస్ట్ పంపలేదు.', sendListBtn: 'స్టాక్ లిస్ట్ పంపండి', askPrices: 'లాగిన్ అయిన షాపులు ఈ ధరలు చూస్తాయి.', askPrices2: 'మీరు అమ్మే ధర ఇదేనా?', yesShow: 'అవును, చూపించు', no: 'వద్దు',
      noRates: 'మీ స్టాక్ లిస్ట్‌లో Rate కాలమ్ లేదు. అది చేర్చి లిస్ట్ మళ్లీ పంపండి.', markDone: 'అయింది', isDone: 'అయింది', call: 'కాల్', noOrders: 'ఇంకా ఆర్డర్లు లేవు', notDist: 'QR డిస్ట్రిబ్యూటర్‌కు మాత్రమే.',
      tooMany: 'ఈ రోజు చాలా ఆర్డర్లు పంపారు. డిస్ట్రిబ్యూటర్‌కు కాల్ చేయండి.', bad: 'ఏదో తప్పు జరిగింది. మళ్లీ ప్రయత్నించండి.', offline: 'ఇంటర్నెట్ లేదు. మళ్లీ ప్రయత్నించండి.', loading: 'తెరుస్తోంది…', many: 'ఒక ఆర్డర్‌లో 1,000 వస్తువులు మాత్రమే.', lang: 'English',
    },
  };
  const M = globalThis.DistMenu;
  const main = document.getElementById('menu');
  const toastEl = document.getElementById('toast');
  const store = { // storage can be blocked: the page works without it
    get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set(k, v) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (_) { /* fine */ } },
  };
  let lang = store.get('bharose_lang') === 'en' ? 'en' : 'te'; // the app's own choice; Telugu first, as in the app
  const t = (k) => TEXT[lang][k] || TEXT.en[k];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rs = (paise) => { const n = paise / 100; return '₹' + n.toLocaleString('en-IN', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); };
  const count = (n) => `${n.toLocaleString('en-IN')} ${t(n === 1 ? 'item' : 'items')}`;
  const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const day = (iso) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const when = (iso) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const wide = window.matchMedia ? window.matchMedia('(min-width:900px)') : { matches: false, addEventListener() {} };
  const menuUrl = (code) => { const u = new URL('menu.html', location.href); u.hash = ''; u.search = code ? `?d=${code}` : ''; return u.href; };

  // ------------------------------------------------------------------ server
  // window.menuTrialApi: the private trial page puts made-up data here. The app never sets it.
  const api = window.menuTrialApi || (() => {
    const cfg = window.BHAROSE_CONFIG;
    const db = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true } });
    return {
      async signedIn() { const { data } = await db.auth.getSession(); return !!data.session; },
      async shops() {
        const { data: s } = await db.auth.getSession();
        if (!s.session) return [];
        const { data, error } = await db.from('business_members').select('role, active, business:businesses(id,business_type,trade_name,status,trial_ends_at)')
          .eq('user_id', s.session.user.id).eq('active', true);
        if (error) throw error;
        return (data || []).map((m) => m.business).filter((b) => b && (b.status === 'approved' || (b.status === 'trial' && new Date(b.trial_ends_at) > new Date())))
          .map((b) => ({ id: b.id, name: b.trade_name, type: b.business_type }));
      },
      // Same Mobile + PIN as the app: the PIN set in the app first, then a PIN from the WhatsApp bot.
      async signIn(phone, pin) {
        const own = await db.auth.signInWithPassword({ email: `91${phone}@phone.rxfingertip.app`, password: pin });
        if (!own.error) return true;
        const { data, error } = await db.functions.invoke('redeem-signin', { body: { phone, pin } });
        if (error || !data || !data.token_hash) return false;
        const v = await db.auth.verifyOtp({ token_hash: data.token_hash, type: 'magiclink' });
        return !v.error;
      },
      async rpc(name, args) { const { data, error } = await db.rpc(name, args); if (error) throw error; return data; },
    };
  })();

  function errText(e) {
    const m = String((e && e.message) || '');
    const known = { menu_stopped: 'stopped', menu_not_chemist: 'notChemist', menu_changed: 'changed', menu_not_found: 'notFound', menu_too_many: 'tooMany', menu_not_distributor: 'notDist' };
    for (const [k, v] of Object.entries(known)) if (m.includes(k)) return t(v);
    return navigator.onLine === false || /fetch|network/i.test(m) ? t('offline') : t('bad');
  }
  let toastTimer;
  function toast(text) { toastEl.textContent = text; toastEl.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { toastEl.hidden = true; }, 4500); }

  // ------------------------------------------------------------------ state
  // v: home, list, login, order, sent, orders, qr
  const fresh = () => ({ v: 'home', code: null, name: '', asOf: null, items: [], prices: null, stopped: false, cart: {}, q: '', client: null, signed: false, shops: [], shop: null, after: null, my: null });
  let s = fresh();
  let shown = []; // the rows after search
  const cartKey = () => `bhMenuCart:${s.code}`;
  const lines = () => M.order(s.cart, s.items, s.prices);
  const ticked = () => Object.keys(s.cart).length;

  function setQty(k, n) {
    if (n && !s.cart[k] && ticked() >= M.MAX_LINES) { toast(t('many')); return; }
    if (n) s.cart[k] = n; else delete s.cart[k];
    s.client = null; // a changed order is a new order
    store.set(cartKey(), ticked() ? JSON.stringify(s.cart) : null);
  }

  // The phone's Back button goes to the screen before.
  function go(v, replace) {
    s.v = v;
    try { history[replace ? 'replaceState' : 'pushState']({ v }, ''); } catch (_) { /* not allowed here */ }
    show();
  }
  window.addEventListener('popstate', (e) => {
    stopCamera();
    const v = e.state && e.state.v; if (!v) return;
    s.v = ['order', 'sent', 'login'].includes(v) && !ticked() ? (s.code ? 'list' : 'home') : v;
    show();
  });

  // ------------------------------------------------------------------ loading
  async function loadShops() {
    s.signed = await api.signedIn();
    s.shops = s.signed ? await api.shops() : [];
    const want = s.want || store.get('bhMenuShop');
    const mine = s.shops.filter((b) => b.type === (s.my ? 'distributor' : 'pharmacy'));
    s.shop = mine.find((b) => b.id === want) || mine[0] || null;
  }
  async function loadList() {
    const d = await api.rpc('menu_open', { p_code: s.code });
    if (!d) { s.items = []; s.name = ''; return false; }
    s.name = d.name; s.asOf = d.as_of; s.items = M.toItems(d.items);
    const k = M.keep(s.cart, s.items); s.cart = k.cart;
    if (k.gone) { s.client = null; toast(`${count(k.gone)} ${t('gone')}`); }
    return true;
  }
  async function loadPrices() {
    s.prices = null; s.stopped = false;
    if (!s.shop) return;
    try { s.prices = (await api.rpc('menu_join', { p_code: s.code, p_chemist: s.shop.id })).prices; }
    catch (e) { if (/menu_stopped/.test(e.message)) s.stopped = true; else throw e; }
  }
  async function openList(code) {
    Object.assign(s, { code, my: null, items: [], prices: null, q: '', client: null });
    try { s.cart = JSON.parse(store.get(cartKey()) || '{}') || {}; } catch (_) { s.cart = {}; }
    main.className = ''; main.innerHTML = `<p class="note">${esc(t('loading'))}</p>`;
    const ready = s.ready = loadShops().catch(() => {});
    try {
      if (!await loadList()) { toast(t('notFound')); await ready; s.code = null; return go('home', true); }
    } catch (e) { toast(errText(e)); await ready; s.code = null; return go('home', true); }
    go('list');            // names and In / Out at once
    await ready;
    if (!s.signed) return;
    try { await loadPrices(); } catch (e) { toast(errText(e)); }
    if (s.v === 'list') { if (s.stopped) show(); else { filter(); totals(); } } // then the prices, without disturbing the search box
  }

  // ------------------------------------------------------------------ screens
  const langBtn = () => `<button class="link" id="lang">${esc(t('lang'))}</button>`;
  const appLink = () => (api.trialOnly ? '<span></span>' : `<a class="link back" data-back href="./">‹ ${esc(t('app'))}</a>`);
  const backBtn = (to) => `<button class="link back" data-back data-to="${to}">‹ ${esc(t('back'))}</button>`;
  const $ = (id) => document.getElementById(id);

  function show() {
    document.documentElement.lang = lang;
    main.className = s.v === 'list' ? 'wide' : '';
    ({ home, list, login, order, sent, orders, qr }[s.v] || home)();
    const l = $('lang'); if (l) l.onclick = () => { lang = lang === 'te' ? 'en' : 'te'; store.set('bharose_lang', lang); show(); };
    main.querySelectorAll('[data-to]').forEach((b) => { b.onclick = () => go(b.dataset.to); });
    window.scrollTo(0, 0);
    if (s.v === 'list') paint(); // again, now that the page is back at the top
  }

  function home() {
    main.innerHTML = `<div class="top noprint">${appLink()}${langBtn()}</div>
      <h1>${esc(t('title'))}</h1>
      <button class="big" id="scan" style="margin-top:22px">${esc(t('scan'))}</button>
      <div id="mine"></div>`;
    $('scan').onclick = openCamera;
    const el = $('mine');
    if (!s.signed) { el.innerHTML = `<button class="second" id="in">${esc(t('login'))}</button>`; $('in').onclick = () => { s.after = 'home'; go('login'); }; return; }
    if (!s.shop) { el.innerHTML = `<p class="note">${esc(t('notChemist'))}</p>`; return; }
    el.innerHTML = `<ul class="rows" style="margin-top:28px"><li><button data-to="orders">${esc(t('sent'))}</button></li></ul>`;
    api.rpc('menu_mine', { p_chemist: s.shop.id }).then((rows) => {
      if (!el.isConnected || !rows || !rows.length) return;
      el.insertAdjacentHTML('afterbegin', `<h2>${esc(t('mine'))}</h2><ul class="rows">${rows.map((r) => `<li><button data-code="${esc(r.code)}">${esc(r.name)}</button></li>`).join('')}</ul>`);
      el.querySelectorAll('[data-code]').forEach((b) => { b.onclick = () => openList(b.dataset.code); });
    }).catch((e) => toast(errText(e)));
  }

  // ---- the list
  const rowH = () => (wide.matches ? 48 : 76);
  const nodes = new Map(); // k -> its row, for the rows on the screen
  const label = (a) => t(a === 'in' ? 'in' : a === 'out' ? 'out' : 'unknown');

  function list() {
    nodes.clear();
    main.innerHTML = `<section><div class="top"><button class="link back" data-back data-to="home">‹ ${esc(t('scan'))}</button>${langBtn()}</div>
      <h1>${esc(s.name)}</h1><p class="soft">${esc(s.asOf ? (s.asOf === today() ? `${t('today')} · ${day(s.asOf)}` : `${t('listOf')} ${day(s.asOf)}`) : t('noList'))}</p>
      ${s.stopped ? `<p class="warn">${esc(t('stopped'))}</p>` : ''}
      <div class="find"><input id="q" type="search" placeholder="${esc(t('search'))}" aria-label="${esc(t('search'))}" autocomplete="off" enterkeyhint="search" value="${esc(s.q)}"></div>
      <p class="hint soft">${esc(t('hint'))}</p>
      <ul id="list"></ul><p id="none" class="note" hidden>${esc(t('none'))}</p></section>
      <aside class="side" id="side"></aside>
      <div class="bar"><button class="big" id="next"></button></div>`;
    const q = $('q'); const ul = $('list');
    ul.style.setProperty('--row', `${rowH()}px`);
    q.oninput = () => { s.q = q.value; filter(); };
    q.onkeydown = (e) => { if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); if (wide.matches) focusQty(-1, 1); else q.blur(); } };
    ul.onclick = (e) => {
      const b = e.target.closest('button'); if (!b || b.disabled) return;
      const k = b.closest('li').dataset.k; const d = Number(b.dataset.d || 0);
      setQty(k, d ? M.qty((s.cart[k] || 0) + d) : s.cart[k] ? 0 : 1);
      row(k); totals();
    };
    ul.oninput = (e) => { const k = e.target.closest('li').dataset.k; const n = M.qty(e.target.value); if (!n && !wide.matches) return; setQty(k, n); row(k, true); totals(); };
    ul.onchange = (e) => row(e.target.closest('li').dataset.k);
    ul.onkeydown = (e) => {
      if (e.target.tagName !== 'INPUT') return;
      const at = shown.findIndex((i) => i.k === e.target.closest('li').dataset.k);
      if (e.key === 'ArrowDown') { e.preventDefault(); focusQty(at, 1); }
      if (e.key === 'ArrowUp') { e.preventDefault(); focusQty(at, -1); }
      if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); q.focus(); q.select(); }
    };
    $('next').onclick = async () => { await s.ready; if (s.signed) go('order'); else { s.after = 'order'; go('login'); } };
    filter(); totals();
    if (wide.matches) q.focus({ preventScroll: true });
  }
  function filter() {
    shown = M.search(s.items, s.q);
    const ul = $('list');
    ul.style.height = `${shown.length * rowH()}px`;
    $('none').hidden = shown.length > 0 || !s.items.length;
    for (const li of nodes.values()) li.remove();
    nodes.clear(); paint();
  }
  // Draws only the rows on the screen. A row being typed in stays, wherever it is.
  function paint() {
    const ul = $('list'); if (!ul) return;
    const H = rowH();
    const { from, to } = M.rowsInView(shown.length, H, ul.getBoundingClientRect().top, window.innerHeight);
    const want = new Set(); for (let i = from; i < to; i++) want.add(shown[i].k);
    for (const [k, li] of nodes) if (!want.has(k) && !li.contains(document.activeElement)) { li.remove(); nodes.delete(k); }
    let after = null; // keep the page order the same as the list, for the Tab key and screen readers
    for (let i = to - 1; i >= from; i--) {
      const it = shown[i]; let li = nodes.get(it.k);
      if (!li) {
        li = document.createElement('li'); li.dataset.k = it.k; li.style.top = `${i * H}px`;
        li.setAttribute('aria-setsize', shown.length); li.setAttribute('aria-posinset', i + 1);
        li.className = it.a === 'out' ? 'out' : it.a === 'in' ? '' : 'ask';
        const p = s.prices && s.prices[it.k] != null ? rs(s.prices[it.k]) : '';
        li.innerHTML = `<button class="t" ${it.a === 'out' ? 'disabled' : ''}><i></i><span><b title="${esc(it.label)}">${esc(it.label)}</b><small><span class="st">${esc(label(it.a))}</span>${p && !wide.matches ? ` · ${esc(p)}` : ''}</small></span></button>
          <span class="p">${esc(p)}</span>
          <div class="n"><button data-d="-1" aria-label="Less ${esc(it.label)}">−</button><input type="number" inputmode="numeric" min="0" max="${M.MAX_QTY}" ${it.a === 'out' ? 'disabled' : ''} aria-label="Quantity ${esc(it.label)}"><button data-d="1" aria-label="More ${esc(it.label)}">+</button></div>`;
        nodes.set(it.k, li); ul.insertBefore(li, after); row(it.k);
      }
      after = li;
    }
  }
  function row(k, typing) {
    const li = nodes.get(k); if (!li) return;
    const n = s.cart[k] || 0; const b = li.querySelector('.t');
    b.classList.toggle('on', !!n); if (!b.disabled) b.setAttribute('aria-pressed', String(!!n));
    li.querySelector('.n').hidden = !n && !wide.matches;
    const box = li.querySelector('.n input');
    box.tabIndex = 0;
    if (!typing) box.value = n || '';
  }
  function focusQty(at, step) {
    let i = at + step;
    while (shown[i] && shown[i].a === 'out') i += step;
    if (!shown[i]) { if (step < 0) $('q').focus(); return; }
    const H = rowH(); const top = $('list').getBoundingClientRect().top + i * H;
    if (top < 100 || top > window.innerHeight - 2 * H) window.scrollBy(0, top - window.innerHeight / 2);
    paint();
    const li = nodes.get(shown[i].k); if (li) { const b = li.querySelector('.n input'); b.focus({ preventScroll: true }); b.select(); }
  }
  let waiting = false;
  const repaint = () => { if (waiting || s.v !== 'list') return; waiting = true; requestAnimationFrame(() => { waiting = false; if (s.v === 'list') paint(); }); };
  window.addEventListener('scroll', repaint, { passive: true });
  window.addEventListener('resize', repaint);
  wide.addEventListener('change', () => { if (s.v === 'order' && wide.matches) go('list', true); else if (s.v === 'list') show(); });

  // ---- the order: a screen on a phone, always in view on a computer
  const linesHtml = (o) => `<ul class="lines">${o.lines.map((l) => `<li><span>${esc(l.label)} <b>× ${l.qty}</b></span>${l.sum === null ? '' : `<b>${esc(rs(l.sum))}</b>`}</li>`).join('')}</ul>`;
  const totalHtml = (o) => (s.prices ? `<p class="sum"><span>${esc(t('total'))}</span><span>${esc(rs(o.known))}${o.noPrice ? ` + ${o.noPrice} ${esc(t('noPrice'))}` : ''}</span></p>` : '');
  const shopHtml = () => { const l = s.shops.filter((b) => b.type === 'pharmacy'); return l.length > 1 ? `<label class="field">${esc(t('from'))}<select id="shop">${l.map((b) => `<option value="${esc(b.id)}" ${s.shop && b.id === s.shop.id ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select></label>` : ''; };
  function wireShop() {
    const el = $('shop'); if (!el) return;
    el.onchange = async () => { s.shop = s.shops.find((b) => b.id === el.value); s.client = null; store.set('bhMenuShop', s.shop.id); try { await loadPrices(); } catch (e) { toast(errText(e)); } show(); };
  }
  function totals() {
    const n = ticked(); const nx = $('next');
    nx.disabled = !n || s.stopped; nx.textContent = n ? `${t('next')} · ${count(n)}` : t('tick');
    if (!wide.matches) return;
    const o = lines(); const side = $('side'); const old = side.querySelector('ul'); const at = old ? old.scrollTop : 0;
    side.innerHTML = `<h2>${esc(t('order'))}</h2><p class="soft">${n ? esc(count(n)) : esc(t('tick'))}</p>${linesHtml(o)}${s.signed ? shopHtml() : ''}${totalHtml(o)}
      <button class="big" id="send" ${n && !s.stopped && (!s.signed || s.shop) ? '' : 'disabled'}>${esc(t(s.signed ? 'send' : 'loginToSend'))}</button>
      <p class="note" style="margin-top:12px">${esc(t(s.signed && !s.shop ? 'notChemist' : 'goes'))}</p>`;
    side.querySelector('ul').scrollTop = at;
    wireShop();
    $('send').onclick = async () => { await s.ready; if (s.signed && s.shop) send(); else if (s.signed) toast(t('notChemist')); else { s.after = 'list'; go('login'); } };
  }
  function order() {
    const o = lines();
    if (!o.lines.length) return go('list', true);
    main.innerHTML = `<div class="top">${backBtn('list')}</div><h1>${esc(t('order'))}</h1><p class="soft">${esc(t('to'))} ${esc(s.name)}</p>
      ${shopHtml()}${linesHtml(o)}${totalHtml(o)}<p class="note">${esc(s.stopped ? t('stopped') : !s.shop ? t('notChemist') : t('goes'))}</p>
      <div class="bar"><button class="big" id="send" ${s.shop && !s.stopped ? '' : 'disabled'}>${esc(t('send'))}</button></div>`;
    wireShop();
    $('send').onclick = send;
  }
  async function send() {
    const b = $('send'); const o = lines();
    b.disabled = true; b.textContent = t('sending');
    s.client = s.client || crypto.randomUUID(); // the same order tapped twice, or tried again after a bad network, is sent once
    try {
      const r = await api.rpc('menu_send', { p_code: s.code, p_chemist: s.shop.id, p_items: o.lines.map((l) => ({ k: l.k, qty: l.qty })), p_total: o.total, p_client: s.client });
      s.sentItems = r.items; s.cart = {}; s.client = null; s.q = ''; store.set(cartKey(), null);
      go('sent', true);
    } catch (e) {
      let text = errText(e);
      if (/menu_changed/.test(e.message)) { try { await loadList(); await loadPrices(); } catch (e2) { text = errText(e2); } }
      if (/JWT|not authenticated|permission denied/i.test(e.message)) { s.signed = false; s.after = wide.matches ? 'list' : 'order'; go('login'); return; }
      if (/menu_stopped/.test(e.message)) s.stopped = true;
      show(); toast(text);
    }
  }
  function sent() {
    main.innerHTML = `<div class="done"><div class="tick"></div><h1>${esc(t('done'))}</h1><p class="soft">${esc(`${count(s.sentItems || 0)} · ${s.name}`)}</p>
      <button class="big" data-to="list">${esc(t('again'))}</button><button class="link" data-to="orders" style="margin-top:14px">${esc(t('sent'))}</button><button class="link" data-to="home" style="margin-top:14px">${esc(t('scanAgain'))}</button></div>`;
  }

  // ---- log in: once on a phone; the session is the app's own
  function login() {
    main.innerHTML = `<div class="top">${s.my ? '<span></span>' : backBtn(s.after === 'home' ? 'home' : 'list')}${langBtn()}</div>
      <form class="done" style="padding-top:4vh" id="f" novalidate><h1>${esc(t('loginTitle'))}</h1><p class="soft">${esc(t('loginSub'))}</p>
      <label class="field">${esc(t('mobile'))}<input id="mob" type="tel" inputmode="numeric" autocomplete="tel" maxlength="16" value="${esc(s.mob || '')}"></label>
      <label class="field">${esc(t('pin'))}<input id="pin" type="password" inputmode="numeric" autocomplete="current-password" maxlength="6"></label>
      <p class="err" id="err" role="alert"></p><button class="big" style="margin-top:8px">${esc(t('login'))}</button>
      <button type="button" class="link" id="other" style="margin-top:18px">${esc(t('other'))}</button></form>`;
    if (api.trialLogin) { $('mob').value = api.trialLogin.mobile; $('pin').value = api.trialLogin.pin; }
    // The app has sign-up and email; it brings the person back here (menuReturn in distributor.js).
    $('other').onclick = () => { if (api.trialOnly) { toast(api.trialOnly); return; } store.set('bhMenuBack', JSON.stringify({ q: s.my ? `?my=${s.my}` : s.code ? `?d=${s.code}` : '', at: Date.now() })); location.href = './'; };
    $('f').onsubmit = async (e) => {
      e.preventDefault();
      const err = $('err'); const b = e.target.querySelector('.big');
      const p = window.Registration.validateIndianMobile($('mob').value); const pin = $('pin').value.replace(/\D/g, '');
      err.textContent = '';
      if (!p.ok || pin.length !== 6) { err.textContent = t('badPin'); return; }
      s.mob = p.phone; b.disabled = true;
      try {
        if (!await api.signIn(p.phone, pin)) { err.textContent = t(navigator.onLine === false ? 'offline' : 'badPin'); b.disabled = false; return; }
        await loadShops();
        if (s.my) return openMine(s.my);
        if (s.code) await loadPrices();
        const v = s.after === 'order' && (!ticked() || wide.matches) ? 'list' : s.after || 'home';
        s.after = null; go(v, true);
        if (s.code && !s.shop) toast(t('notChemist'));
      } catch (e2) { b.disabled = false; err.textContent = errText(e2); }
    };
  }

  // ------------------------------------------------------------------ the distributor's side
  async function openMine(my) {
    Object.assign(s, { my, code: null });
    main.className = ''; main.innerHTML = `<p class="note">${esc(t('loading'))}</p>`;
    try { await loadShops(); } catch (e) { toast(errText(e)); }
    if (!s.signed) return go('login', true);
    go(my === 'orders' ? 'orders' : 'qr', true);
  }
  function qrSvg(text) {
    const q = window.qrcode(0, 'M'); q.addData(text); q.make();
    const n = q.getModuleCount(); let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
    return { d, size: n + 8 };
  }
  async function qr() {
    const top = `<div class="top noprint">${appLink()}${langBtn()}</div>`;
    main.innerHTML = `${top}<p class="note">${esc(s.shop ? t('loading') : t('notDist'))}</p>`;
    if (!s.shop) return;
    let m;
    try { m = await api.rpc('menu_my_qr', { p_distributor: s.shop.id }); } catch (e) { toast(errText(e)); return; }
    if (s.v !== 'qr') return;
    const g = qrSvg(menuUrl(m.code));
    main.innerHTML = `${top}<div class="qr"><h1>${esc(m.name)}</h1><p class="soft">${esc(t('dist'))}</p>
      <div class="card"><p><b>${esc(t('scanSee'))}</b></p><svg viewBox="0 0 ${g.size} ${g.size}" role="img" aria-label="${esc(t('myQr'))}" shape-rendering="crispEdges"><path d="${g.d}" fill="#182729"/></svg><p class="soft">${esc(t('same'))}</p></div></div>
      <div class="noprint">${m.as_of ? '' : `<p class="warn">${esc(t('sendList'))} <a href="./?open=stocklist">${esc(t('sendListBtn'))}</a></p>`}
      <button class="big" id="save">${esc(t('save'))}</button><button class="second" id="print">${esc(t('print'))}</button>
      <ul class="rows" style="margin-top:22px"><li><button data-to="orders">${esc(t('got'))}${m.new_orders ? `<span class="count">${m.new_orders} ${esc(t('newN'))}</span>` : ''}</button></li></ul>
      ${m.owner ? `<label class="switch"><span>${esc(t('prices'))}</span><input type="checkbox" id="prices" ${m.show_prices ? 'checked' : ''}></label>` : ''}</div>`;
    const l = $('lang'); l.onclick = () => { lang = lang === 'te' ? 'en' : 'te'; store.set('bharose_lang', lang); show(); };
    main.querySelector('[data-to]').onclick = () => go('orders');
    $('print').onclick = () => (api.trialOnly ? toast(api.trialOnly) : window.print());
    $('save').onclick = () => (api.trialOnly ? toast(api.trialOnly) : savePicture(m.name, g));
    const p = $('prices');
    if (p) p.onchange = async () => {
      const on = p.checked;
      if (on && !await askPrices(m.rates)) { p.checked = false; return; }
      p.disabled = true;
      try { await api.rpc('menu_set_prices', { p_distributor: s.shop.id, p_on: on }); } catch (e) { p.checked = !on; toast(errText(e)); }
      p.disabled = false;
    };
  }
  // Before prices go out: a look at real lines, because some lists carry the buying price.
  function askPrices(rates) {
    if (!rates.length) { toast(t('noRates')); return Promise.resolve(false); }
    return new Promise((done) => {
      const d = document.createElement('dialog');
      d.innerHTML = `<h2>${esc(t('askPrices2'))}</h2><p class="soft">${esc(t('askPrices'))}</p><ul>${rates.map(([n, r]) => `<li><span>${esc(n)}</span><b>${esc(rs(r))}</b></li>`).join('')}</ul>
        <button class="big" value="y">${esc(t('yesShow'))}</button><button class="second" value="n">${esc(t('no'))}</button>`;
      const end = (yes) => { d.remove(); done(yes); };
      d.querySelectorAll('button').forEach((b) => { b.onclick = () => end(b.value === 'y'); });
      d.addEventListener('cancel', () => end(false));
      document.body.append(d);
      if (d.showModal) d.showModal(); else d.setAttribute('open', '');
    });
  }
  function savePicture(name, g) {
    const c = document.createElement('canvas'); c.width = 1000; c.height = 1280;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1000, 1280);
    x.fillStyle = '#182729'; x.textAlign = 'center';
    const font = "'Plus Jakarta Sans','Noto Sans Telugu',sans-serif";
    let px = 64; do { x.font = `800 ${px}px ${font}`; px -= 4; } while (x.measureText(name).width > 900 && px > 24);
    x.fillText(name, 500, 110);
    x.font = `500 38px ${font}`; x.fillText(t('scanSee'), 500, 180); x.fillText(t('same'), 500, 1220);
    const cell = Math.floor(940 / g.size); const at = (1000 - cell * g.size) / 2;
    x.setTransform(cell, 0, 0, cell, at, 215); x.fill(new Path2D(g.d)); x.setTransform(1, 0, 0, 1, 0, 0);
    c.toBlob((blob) => {
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'distributor-qr.png';
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    }, 'image/png');
  }

  // ---- orders: received (distributor) or sent (chemist)
  let poll;
  function orders() {
    main.innerHTML = `<div class="top">${backBtn(s.my ? 'qr' : 'home')}${langBtn()}</div><h1>${esc(t(s.my ? 'got' : 'sent'))}</h1><div id="os"><p class="note">${esc(t('loading'))}</p></div>`;
    if (!s.shop) { $('os').innerHTML = `<p class="note">${esc(t(s.my ? 'notDist' : 'notChemist'))}</p>`; return; }
    let last = '';
    const load = async () => {
      let rows;
      try { rows = await api.rpc('menu_orders', { p_business: s.shop.id }); } catch (e) { toast(errText(e)); return; }
      const el = $('os'); if (!el) return;
      const now = JSON.stringify(rows); if (now === last) return; last = now;
      el.innerHTML = rows.map((o) => `<article class="o ${o.received && o.status === 'new' ? 'new' : ''}"><header><b>${esc(o.name)}</b><span class="soft">${esc(when(o.at))}</span></header>
        <ul>${o.items.map((i) => `<li><span>${esc([i.name, i.strength, i.pack].filter(Boolean).join(' '))}</span><b>× ${esc(i.qty)}</b></li>`).join('')}</ul>
        ${o.total_paise == null ? '' : `<p class="sum" style="padding-bottom:0"><span>${esc(t('total'))}</span><span>${esc(rs(o.total_paise))}</span></p>`}
        ${o.received ? `<footer>${o.phone ? `<a href="tel:+91${esc(o.phone)}">${esc(t('call'))}</a>` : ''}${o.status === 'new' ? `<button class="big" data-done="${esc(o.id)}">${esc(t('markDone'))}</button>` : `<span class="soft" style="align-self:center">✓ ${esc(t('isDone'))}</span>`}</footer>` : ''}</article>`).join('') || `<p class="note">${esc(t('noOrders'))}</p>`;
      el.querySelectorAll('[data-done]').forEach((b) => { b.onclick = async () => { b.disabled = true; try { await api.rpc('menu_order_done', { p_order: b.dataset.done }); } catch (e) { toast(errText(e)); b.disabled = false; } load(); }; });
    };
    load();
    clearInterval(poll); // new orders show by themselves while this screen is open
    poll = setInterval(() => { if (s.v !== 'orders') clearInterval(poll); else if (!document.hidden) load(); }, 30000);
  }

  // ------------------------------------------------------------------ the camera
  let cam = null;
  function stopCamera() { if (!cam) return; cam.on = false; if (cam.stream) cam.stream.getTracks().forEach((x) => x.stop()); cam.el.remove(); cam = null; }
  function scanned(text) {
    const code = M.codeFromQr(text, menuUrl());
    stopCamera();
    if (code) openList(code); else toast(t('badQr'));
  }
  const script = (src) => new Promise((ok, no) => { const x = document.createElement('script'); x.src = src; x.onload = ok; x.onerror = no; document.head.append(x); });
  async function openCamera() {
    if (api.trialScan) return openList(api.trialScan);
    if (window.BharoseNative && BharoseNative.isApp) { const c = await BharoseNative.scanBarcode().catch(() => null); if (c) scanned(c); return; }
    if (cam) return;
    const el = document.createElement('div'); el.className = 'cam';
    el.innerHTML = `<video playsinline muted></video><div></div><button>${esc(t('close'))}</button>`;
    el.querySelector('button').onclick = stopCamera;
    document.body.append(el);
    const me = cam = { el, on: true, stream: null };
    try {
      me.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      if (!me.on) { me.stream.getTracks().forEach((x) => x.stop()); return; }
      const v = el.querySelector('video'); v.srcObject = me.stream; await v.play();
      let read; // the phone's own reader where it has one, else jsQR (loaded only then)
      const own = 'BarcodeDetector' in window && (await window.BarcodeDetector.getSupportedFormats().catch(() => [])).includes('qr_code');
      if (own) { const d = new window.BarcodeDetector({ formats: ['qr_code'] }); read = async () => { const r = await d.detect(v); return r[0] && r[0].rawValue; }; }
      else {
        if (!window.jsQR) await script('vendor/jsqr.min.js');
        const c = document.createElement('canvas'); const x = c.getContext('2d', { willReadFrequently: true });
        read = async () => {
          const k = Math.min(1, 800 / Math.max(v.videoWidth, v.videoHeight, 1)); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
          if (!c.width) return null;
          x.drawImage(v, 0, 0, c.width, c.height);
          const r = window.jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' }); return r && r.data;
        };
      }
      while (me.on) {
        const text = await read().catch(() => null);
        if (text && me.on) return scanned(text);
        await new Promise((r) => setTimeout(r, 150));
      }
    } catch (_) { if (me.on) { stopCamera(); toast(t('noCam')); } }
  }

  // ------------------------------------------------------------------ start
  async function start(search) {
    stopCamera(); clearInterval(poll);
    s = fresh();
    const q = new URLSearchParams(search);
    const d = q.get('d'); const my = q.get('my'); const b = q.get('b');
    if (b && /^[0-9a-f-]{36}$/i.test(b)) s.want = b;
    if (my === 'qr' || my === 'orders') return openMine(my);
    if (d && M.CODE.test(d)) return openList(d);
    main.innerHTML = `<p class="note">${esc(t('loading'))}</p>`;
    try { await loadShops(); } catch (e) { toast(errText(e)); }
    if (d) toast(t('badQr'));
    go('home', true);
  }
  if (window.menuTrialApi) window.menuTrialStart = start; else start(location.search);
})();
