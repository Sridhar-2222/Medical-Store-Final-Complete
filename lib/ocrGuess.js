'use strict';

/**
 * Medicine name guesses from on-device text reading (ML Kit) of a strip or box.
 * Input: { lines: [{ text, x, y, w, h }] } as returned by BharoseNative.readText.
 * Output: up to 3 search texts, best first. The brand name is usually the
 * biggest print, so lines are ranked by letter height; a strength printed on
 * the next line ("650 mg") is joined to its name. Packaging words, batch,
 * expiry, price and manufacturer lines are dropped.
 */

(() => {
const NOISE = /\b(batch|b\.?\s?no|lot|mfg|mfd|exp|expiry|use before|m\.?r\.?p|rs\.?|price|incl|inclusive|taxes|manufactured|marketed|mfd\.? by|mkt|distributed|ltd|limited|pvt|pharma(ceutica)?ls?|laborator(y|ies)|store|keep|protect|children|reach|dosage|directed|physician|prescription|warning|caution|schedule|retail|sale|only|each|contains?|composition|colou?r|excipients|film.?coated|uncoated|strip|blister|lic(ence)?|reg|www|\.com)\b/i;
const STRENGTH = /^\s*\d+(\.\d+)?\s*(mg|mcg|µg|g|ml|iu|%)(\s*[/+]\s*\d+(\.\d+)?\s*(mg|mcg|g|ml|iu|%)?)*\s*$/i;
const FORMS = /\b(tablets?|tabs?|capsules?|caps?|syrup|suspension|injection|drops|cream|ointment|gel|i\.?p\.?|b\.?p\.?|u\.?s\.?p\.?)\b/gi;

function clean(text) {
  return String(text || '')
    .replace(/[®™©*|_~"'`]/g, ' ')
    .replace(/[^A-Za-z0-9 .\-+/%]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function medicineGuesses(result, max = 3) {
  const lines = ((result && result.lines) || [])
    .map((l) => ({ ...l, text: clean(l.text), h: Number(l.h) || 0, y: Number(l.y) || 0 }))
    .filter((l) => l.text);
  const used = new Set();
  const picks = [];
  for (const l of lines) {
    const letters = (l.text.match(/[A-Za-z]/g) || []).length;
    if (letters < 3 || NOISE.test(l.text) || STRENGTH.test(l.text)) continue;
    let name = l.text.replace(FORMS, ' ').replace(/\s+/g, ' ').trim();
    if ((name.match(/[A-Za-z]/g) || []).length < 3) continue;
    // A strength just below the name belongs to it.
    const below = lines
      .filter((s) => STRENGTH.test(s.text) && s.y > l.y && s.y - l.y < Math.max(l.h, 1) * 3)
      .sort((a, b) => a.y - b.y)[0];
    if (below && !/\d/.test(name)) name += ' ' + below.text.replace(/\s+/g, '');
    name = name.slice(0, 40).trim();
    const key = name.toLowerCase();
    if (used.has(key)) continue;
    used.add(key);
    picks.push({ name, h: l.h });
  }
  return picks.sort((a, b) => b.h - a.h).slice(0, max).map((p) => p.name);
}

// Same file runs in Node (tests) and in the browser app (window.OcrGuess).
if (typeof module !== 'undefined' && module.exports) module.exports = { medicineGuesses };
else globalThis.OcrGuess = { medicineGuesses };
})(); // own scope: the app's scripts share one global space
