'use strict';

/**
 * Chemist registration checks: GSTIN (format, state code, check digit) and
 * drug licence numbers. The database enforces the same rules (supabase-chemist-circle-schema.sql),
 * so the phone can show errors instantly and the server can never be bypassed.
 */

const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** GST state codes (01-38), 97 Other Territory, 99 Centre Jurisdiction. */
const GST_STATES = Object.freeze({
  '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand',
  '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', '10': 'Bihar', '11': 'Sikkim',
  '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya',
  '18': 'Assam', '19': 'West Bengal', '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh',
  '24': 'Gujarat', '25': 'Daman and Diu', '26': 'Dadra and Nagar Haveli and Daman and Diu', '27': 'Maharashtra',
  '28': 'Andhra Pradesh (old)', '29': 'Karnataka', '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu',
  '34': 'Puducherry', '35': 'Andaman and Nicobar Islands', '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh',
  '97': 'Other Territory', '99': 'Centre Jurisdiction',
});

function normalizeGstin(value) {
  return String(value ?? '').toUpperCase().replace(/[\s-]/g, '');
}

/** Check character for the first 14 characters of a GSTIN. */
function gstinCheckChar(first14) {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const v = GSTIN_CHARS.indexOf(first14[i]);
    if (v < 0) return null;
    const p = v * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return GSTIN_CHARS[(36 - (sum % 36)) % 36];
}

/**
 * @returns {{ ok: true, gstin, stateCode, stateName, pan } | { ok: false, error, message }}
 */
function validateGstin(value) {
  const g = normalizeGstin(value);
  if (g.length !== 15) return { ok: false, error: 'GSTIN_LENGTH', message: 'GSTIN must be 15 characters' };
  if (!GSTIN_PATTERN.test(g)) return { ok: false, error: 'GSTIN_FORMAT', message: 'GSTIN format is wrong (example: 36ABCDE1234F1Z5)' };
  const stateCode = g.slice(0, 2);
  if (!GST_STATES[stateCode]) return { ok: false, error: 'GSTIN_STATE', message: `GSTIN state code ${stateCode} is not valid` };
  if (gstinCheckChar(g.slice(0, 14)) !== g[14]) return { ok: false, error: 'GSTIN_CHECKSUM', message: 'GSTIN last character does not match; please re-check the number' };
  return { ok: true, gstin: g, stateCode, stateName: GST_STATES[stateCode], pan: g.slice(2, 12) };
}

function normalizeDrugLicence(value) {
  return String(value ?? '').toUpperCase().replace(/\s+/g, ' ').trim();
}

/** Drug licence numbers differ by state; require a plausible number with at least 3 digits. */
function validateDrugLicence(value) {
  const d = normalizeDrugLicence(value);
  if (d.length < 5 || d.length > 60) return { ok: false, error: 'DL_LENGTH', message: 'Drug licence number must be 5-60 characters' };
  if (!/^[A-Z0-9][A-Z0-9 /().,-]*$/.test(d)) return { ok: false, error: 'DL_FORMAT', message: 'Drug licence number has invalid characters' };
  if ((d.match(/[0-9]/g) ?? []).length < 3) return { ok: false, error: 'DL_FORMAT', message: 'Drug licence number must contain the licence digits' };
  return { ok: true, number: d };
}

function validateIndianMobile(value) {
  const digits = String(value ?? '').replace(/\D/g, '').replace(/^(91|0)(?=\d{10}$)/, '');
  if (!/^[6-9]\d{9}$/.test(digits)) return { ok: false, error: 'PHONE_FORMAT', message: 'Enter a 10-digit mobile number' };
  return { ok: true, phone: digits };
}

const BUSINESS_TYPES = Object.freeze(['pharmacy', 'distributor', 'bakery', 'restaurant', 'hotel', 'retail']);
const DRUG_SELLERS = Object.freeze(['pharmacy', 'distributor']);

/**
 * Validate the whole registration form; returns { ok, value, errors: {field: message} }.
 * Pharmacies and distributors must give GSTIN and drug licence; other businesses may skip them.
 */
// Validate only the licence fields (used by "add GSTIN / licence later").
function validateIds(form) {
  const r = validateRegistration({ tradeName: 'xxx', phone: '9876543210', address: 'xxxxxxxxxx', businessType: 'pharmacy', ...form });
  return r;
}

function validateRegistration(form) {
  const f = form ?? {};
  const errors = {};
  const businessType = String(f.businessType ?? 'pharmacy').toLowerCase();
  if (!BUSINESS_TYPES.includes(businessType)) errors.businessType = 'Choose a business type';
  const drugSeller = DRUG_SELLERS.includes(businessType);
  const name = String(f.tradeName ?? '').trim();
  if (name.length < 3 || name.length > 120) errors.tradeName = 'Business name must be 3-120 characters';

  let gstin = null;
  let stateCode = null;
  const gstGiven = String(f.gstin ?? '').trim() !== '';
  // GSTIN and drug licence are optional (100-day trial: nothing is filed for GST);
  // when typed they must be valid, and they can be added later with a note.
  if (gstGiven) {
    const gst = validateGstin(f.gstin);
    if (!gst.ok) errors.gstin = gst.message;
    else {
      gstin = gst.gstin;
      stateCode = gst.stateCode;
    }
  }

  let dl1 = null;
  const dl1Given = String(f.drugLicence1 ?? '').trim() !== '';
  if (dl1Given) {
    const r = validateDrugLicence(f.drugLicence1);
    if (!r.ok) errors.drugLicence1 = r.message;
    else dl1 = r.number;
  }
  let dl2 = null;
  if (String(f.drugLicence2 ?? '').trim() !== '') {
    const r = validateDrugLicence(f.drugLicence2);
    if (!r.ok) errors.drugLicence2 = r.message;
    else if (!dl1) errors.drugLicence2 = 'Enter the first licence number first';
    else if (r.number === dl1) errors.drugLicence2 = 'Second licence is the same as the first';
    else dl2 = r.number;
  }
  const gstBilling = f.gstBilling === true;
  if (gstBilling && !gstin && !errors.gstin) errors.gstin = 'GST billing needs a GSTIN';
  const idsNote = String(f.idsNote ?? '').trim();
  if (idsNote.length > 300) errors.idsNote = 'Note must be under 300 characters';
  // Pharmacies that skip the licence are reminded to add it (not an error).
  const missingIds = drugSeller ? [!gstin && 'gstin', !dl1 && 'drugLicence1'].filter(Boolean) : [];
  const phone = validateIndianMobile(f.phone);
  if (!phone.ok) errors.phone = phone.message;
  const address = String(f.address ?? '').trim();
  if (address.length < 10 || address.length > 300) errors.address = 'Enter the full shop address';
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    errors: {},
    value: { businessType, tradeName: name, gstin, stateCode, drugLicence1: dl1, drugLicence2: dl2, phone: phone.phone, address, gstBilling, idsNote: idsNote || null },
    missingIds,
  };
}

const api = { BUSINESS_TYPES, DRUG_SELLERS, GST_STATES, normalizeGstin, gstinCheckChar, validateGstin, validateDrugLicence, validateIndianMobile, validateRegistration, validateIds };
// Same file runs in Node (tests, server) and in the browser app (window.Registration).
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else globalThis.Registration = api;
