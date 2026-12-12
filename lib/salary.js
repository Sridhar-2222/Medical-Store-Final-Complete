(function () {
'use strict';
/* Simple salary from monthly attendance (same formula as supabase-bharose-staff-salary.sql).
 *   per-day = monthly salary / working days
 *   earned  = monthly salary x min(present + paid leave, working days) / working days
 *   net     = earned + additions - deductions
 * Money is integer paise; days may be halves (0.5). */

function isHalfStep(n) {
  return Number.isFinite(n) && n >= 0 && Math.round(n * 2) === n * 2;
}

function calculateSalary({ monthlySalaryPaise, workingDays, presentDays, paidLeaveDays = 0, additionsPaise = 0, deductionsPaise = 0 }) {
  const errors = {};
  if (!Number.isInteger(monthlySalaryPaise) || monthlySalaryPaise < 0) errors.monthlySalaryPaise = 'Enter the monthly salary';
  if (!(Number(workingDays) > 0 && Number(workingDays) <= 31)) errors.workingDays = 'Working days must be 1 to 31';
  if (!isHalfStep(Number(presentDays)) || Number(presentDays) > 31) errors.presentDays = 'Present days: whole or half days';
  if (!isHalfStep(Number(paidLeaveDays)) || Number(paidLeaveDays) > 31) errors.paidLeaveDays = 'Paid leave: whole or half days';
  if (!Number.isInteger(additionsPaise) || additionsPaise < 0) errors.additionsPaise = 'Additions must be 0 or more';
  if (!Number.isInteger(deductionsPaise) || deductionsPaise < 0) errors.deductionsPaise = 'Deductions must be 0 or more';
  if (Object.keys(errors).length) return { ok: false, errors };
  const wd = Number(workingDays);
  const paidDays = Math.min(Number(presentDays) + Number(paidLeaveDays), wd);
  const perDayPaise = Math.round(monthlySalaryPaise / wd);
  const earnedPaise = Math.round((monthlySalaryPaise * paidDays) / wd);
  const absentDays = Math.max(0, wd - paidDays);
  return {
    ok: true,
    errors: {},
    perDayPaise,
    paidDays,
    absentDays,
    earnedPaise,
    netPaise: earnedPaise + additionsPaise - deductionsPaise,
    overLimit: Number(presentDays) + Number(paidLeaveDays) > wd,
  };
}

/* Days in a month (for the default working days). month = 'YYYY-MM'. */
function daysInMonth(month) {
  const [y, m] = String(month).split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/* Sundays in a month, so "working days = days - Sundays" can be suggested. */
function sundaysInMonth(month) {
  const [y, m] = String(month).split('-').map(Number);
  let n = 0;
  for (let d = 1; d <= daysInMonth(month); d++) if (new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0) n++;
  return n;
}

/* Attendance copied from another system or typed from the register:
 * one line per person: name, present days[, paid leave[, additions[, deductions]]]
 * (comma, tab or semicolon separated; a header line is skipped). */
function parseAttendanceText(text) {
  const rows = [];
  const problems = [];
  String(text || '').split(/\r?\n/).forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const cells = line.split(/[,;\t]/).map((c) => c.trim());
    if (i === 0 && cells[1] !== undefined && !/\d/.test(cells[1])) return; // header
    const [name, present, leave = '0', add = '0', ded = '0'] = cells;
    const nums = [present, leave, add, ded].map((x) => Number(String(x).replace(/[₹,\s]/g, '') || 0));
    if (!name || !isHalfStep(nums[0]) || !isHalfStep(nums[1]) || !(nums[2] >= 0) || !(nums[3] >= 0)) {
      problems.push({ line: i + 1, text: line });
      return;
    }
    rows.push({ name, presentDays: nums[0], paidLeaveDays: nums[1], additionsPaise: Math.round(nums[2] * 100), deductionsPaise: Math.round(nums[3] * 100) });
  });
  return { rows, problems };
}

const api = { calculateSalary, daysInMonth, sundaysInMonth, parseAttendanceText };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else globalThis.Salary = api;
})();
