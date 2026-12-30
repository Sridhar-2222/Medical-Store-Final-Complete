// Builds one private trial page of the distributor menu: the real screens (app/menu.*) with made-up
// data (tools/menu-trial/api.js). Run: node tools/build-menu-trial.cjs <out.html>
const fs = require('fs'); const path = require('path');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8').replace(/<\/script/gi, '<\\/script');
const js = (p) => `<script>${read(p)}</script>`;
const out = process.argv[2]; if (!out) throw new Error('Give the output file');
fs.writeFileSync(out, `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Distributor menu trial</title>
<meta name="claude:search" content="A trial of a distributor's product menu opened by one QR code. As a chemist: scan, tick items with quantity, log in once and send the order. As the distributor: see the QR, turn prices on or off and see the order arrive. On a computer the full list of 5,000 products sits beside the order. Made-up shops, products and prices; nothing is really sent. Light mint and sky colours.">
<meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;700;800&display=swap">
<style>${read('app/menu.css')}
body{--off:66px}#trial{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:center;padding:10px 16px;background:#1C4878;color:#fff;font-size:15px}
#trial button{min-height:44px;padding:0 18px;border:1px solid #9FC0E6;font-weight:700}#trial [aria-pressed=true]{background:#fff;color:#1C4878}
</style></head><body>
<div id="trial" class="noprint"><span>Trial, all made up. You are the:</span><button data-who="chemist" aria-pressed="true">Chemist</button><button data-who="distributor" aria-pressed="false">Distributor</button></div>
<main id="menu"></main><div id="toast" role="status" hidden></div>
${js('tools/menu-trial/api.js')}
<script>try { if (!localStorage.getItem('bharose_lang')) localStorage.setItem('bharose_lang', 'en'); } catch (e) { /* fine */ }</script>
${js('lib/registration.js')}
${js('lib/distributorMenu.js')}
${js('app/vendor/qrcode.js')}
${js('app/menu.js')}
<script>{
const b = document.querySelectorAll('#trial button');
b.forEach((x) => { x.onclick = () => { b.forEach((y) => y.setAttribute('aria-pressed', String(y === x))); window.menuTrialApi.be(x.dataset.who); window.menuTrialStart(x.dataset.who === 'distributor' ? '?my=qr' : ''); }; });
window.menuTrialStart('');
}</script></body></html>`);
console.log('wrote', out, fs.statSync(out).size);
