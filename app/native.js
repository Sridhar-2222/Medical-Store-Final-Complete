'use strict';
// Bridge to the Bharose Android app (Capacitor). In a normal browser isApp is
// false and every function returns nothing, so the web app works as before.
const BharoseNative = (() => {
  const C = window.Capacitor;
  const isApp = !!(C && typeof C.isNativePlatform === 'function' && C.isNativePlatform());
  const cache = {};
  const plug = (n) => (isApp && C.registerPlugin ? (cache[n] = cache[n] || C.registerPlugin(n)) : null);
  const toFile = (f) => {
    const bin = atob(f.data || ''); const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return new File([u8], f.name || 'file', { type: f.type || '' });
  };
  // Files shared into the app (WhatsApp → Share → Bharose).
  async function takeShared() {
    const p = plug('BharoseNative'); if (!p) return [];
    try { const r = await p.takeShared(); return (r.files || []).map(toFile); } catch { return []; }
  }
  function onShared(cb) {
    const p = plug('BharoseNative'); if (!p) return;
    p.addListener('shared', () => { takeShared().then((files) => { if (files.length) cb(files); }); });
  }
  // On-device text reading (offline). Returns { text, lines:[{text,x,y,w,h}], width, height } or null.
  async function readText(blob) {
    const p = plug('BharoseNative'); if (!p) return null;
    const b64 = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(blob); });
    return p.read({ base64: b64 });
  }
  // Barcode on a medicine strip. Returns the code text, or null.
  async function scanBarcode() {
    const s = plug('BarcodeScanner'); if (!s) return null;
    const ok = await s.isGoogleBarcodeScannerModuleAvailable().catch(() => ({ available: true }));
    if (!ok.available) { await s.installGoogleBarcodeScannerModule().catch(() => {}); return null; }
    const r = await s.scan();
    return r && r.barcodes && r.barcodes[0] ? r.barcodes[0].rawValue : null;
  }
  // Phone Back button: the screen's own ← first, then Home, then leave the app in the background.
  function wireBack() {
    const a = plug('App'); if (!a) return;
    a.addListener('backButton', () => {
      const back = document.querySelector('[data-back]');
      if (back) { back.click(); return; }
      if (typeof state !== 'undefined' && state.session && !['home', 'chome', 'start'].includes(state.view)) {
        state.view = (state.memberships || []).length ? 'home' : ((state.circles || []).length ? 'chome' : 'start');
        render(); return;
      }
      a.minimizeApp();
    });
  }
  wireBack();
  return { isApp, takeShared, onShared, readText, scanBarcode };
})();
if (BharoseNative.isApp) document.documentElement.classList.add('native-app');
