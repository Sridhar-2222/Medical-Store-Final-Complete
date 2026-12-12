'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const s = require('../lib/salary');

test('salary: per day, earned, net (matches the database formula)', () => {
  const r = s.calculateSalary({ monthlySalaryPaise: 1200000, workingDays: 26, presentDays: 23.5, paidLeaveDays: 1, additionsPaise: 50000, deductionsPaise: 200000 });
  assert.equal(r.ok, true);
  assert.equal(r.perDayPaise, 46154);
  assert.equal(r.earnedPaise, 1130769);
  assert.equal(r.netPaise, 980769);
  assert.equal(r.absentDays, 1.5);
  const full = s.calculateSalary({ monthlySalaryPaise: 1000000, workingDays: 26, presentDays: 28 });
  assert.equal(full.earnedPaise, 1000000); // never more than the month's salary
  assert.equal(full.overLimit, true);
  assert.equal(s.calculateSalary({ monthlySalaryPaise: 1000000, workingDays: 0, presentDays: 2 }).ok, false);
  assert.equal(s.calculateSalary({ monthlySalaryPaise: 1000000, workingDays: 26, presentDays: 2.3 }).errors.presentDays !== undefined, true);
});

test('month helpers and attendance text from a register or another system', () => {
  assert.equal(s.daysInMonth('2026-02'), 28);
  assert.equal(s.daysInMonth('2028-02'), 29);
  assert.equal(s.sundaysInMonth('2026-11'), 5);
  const { rows, problems } = s.parseAttendanceText('Name, Present, Leave, Bonus, Advance\nRamesh, 24, 1, 500, 2000\nSuma\t25.5\n\nbad line, x\n');
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { name: 'Ramesh', presentDays: 24, paidLeaveDays: 1, additionsPaise: 50000, deductionsPaise: 200000 });
  assert.equal(rows[1].presentDays, 25.5);
  assert.equal(problems.length, 1);
});
