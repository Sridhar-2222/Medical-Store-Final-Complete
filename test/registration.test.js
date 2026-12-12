'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const r = require('../lib/registration');

test('GSTIN: check digit, format, state code', () => {
  assert.equal(r.validateGstin('27AAPFU0939F1ZV').ok, true); // widely published sample GSTIN
  const ok = r.validateGstin(' 36abcde1234f1z1 ');
  assert.equal(ok.ok, true);
  assert.equal(ok.stateName, 'Telangana');
  assert.equal(ok.pan, 'ABCDE1234F');
  assert.equal(r.validateGstin('36ABCDE1234F1Z2').error, 'GSTIN_CHECKSUM');
  assert.equal(r.validateGstin('36ABCDE1234F1Y1').error, 'GSTIN_FORMAT');
  assert.equal(r.validateGstin('36ABCDE1234').error, 'GSTIN_LENGTH');
  assert.equal(r.validateGstin(`40ABCDE1234F1Z${r.gstinCheckChar('40ABCDE1234F1Z')}`).error, 'GSTIN_STATE');
});

test('drug licence and mobile number', () => {
  assert.equal(r.validateDrugLicence('ts/hyd/2024-12345').number, 'TS/HYD/2024-12345');
  assert.equal(r.validateDrugLicence('ABC').ok, false);
  assert.equal(r.validateDrugLicence('TS/HYD/AB').ok, false);
  assert.equal(r.validateIndianMobile('+91 98765 43210').phone, '9876543210');
  assert.equal(r.validateIndianMobile('09876543210').phone, '9876543210');
  assert.equal(r.validateIndianMobile('5876543210').ok, false);
});

test('registration: pharmacy needs GSTIN + DL; bakery may skip them', () => {
  const base = { tradeName: 'Sri Sai Medicals', phone: '9876543210', address: 'Main Road, Kukatpally, Hyderabad' };
  const missing = r.validateRegistration({ ...base, businessType: 'pharmacy' });
  assert.equal(missing.ok, false);
  assert.ok(missing.errors.gstin.includes('required'));
  assert.ok(missing.errors.drugLicence1.includes('required'));
  const ok = r.validateRegistration({ ...base, businessType: 'pharmacy', gstin: '36ABCDE1234F1Z1', drugLicence1: 'TS/HYD/2024-12345', drugLicence2: 'TS/HYD/2024-12346' });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.gstBilling, false); // composition unless asked
  assert.equal(r.validateRegistration({ ...base, businessType: 'pharmacy', gstin: '36ABCDE1234F1Z1', drugLicence1: 'TS/HYD/2024-12345', drugLicence2: 'ts/hyd/2024-12345' }).errors.drugLicence2, 'Second licence is the same as the first');
  const bakery = r.validateRegistration({ ...base, tradeName: 'Fresh Bakes', businessType: 'bakery' });
  assert.equal(bakery.ok, true);
  assert.equal(bakery.value.gstin, null);
  assert.equal(r.validateRegistration({ ...base, businessType: 'bakery', gstin: 'WRONG' }).errors.gstin, 'GSTIN must be 15 characters');
});
