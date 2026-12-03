// Leave rules as pure functions (no database), so they are easy to test.

export const LEAVE_TYPES = {
  vacation: 'Urlop wypoczynkowy',
  on_demand: 'Urlop na żądanie',
  sick: 'Zwolnienie lekarskie (L4)',
  unpaid: 'Urlop bezpłatny',
};

// On-demand leave is at most 4 days a year and counts towards the annual vacation balance.
export const ON_DEMAND_LIMIT = 4;

// Types that use the annual leave balance.
export const COUNTS_TO_BALANCE = ['vacation', 'on_demand'];

/**
 * Returns an error message, or null when the request follows the rules.
 * usedTotal / usedOnDemand: days already used or reserved (pending + approved requests).
 */
export function validateLeave({ type, startDate, endDate, workingDays, annualDays, usedTotal, usedOnDemand }) {
  if (endDate < startDate) return 'Data końca jest wcześniejsza niż data początku';
  if (workingDays === 0 && type !== 'sick') return 'W wybranym okresie nie ma dni roboczych';

  if (COUNTS_TO_BALANCE.includes(type)) {
    if (startDate.slice(0, 4) !== endDate.slice(0, 4)) {
      return 'Urlop przechodzący na kolejny rok złóż jako dwa osobne wnioski';
    }
    if (type === 'on_demand' && usedOnDemand + workingDays > ON_DEMAND_LIMIT) {
      const left = Math.max(0, ON_DEMAND_LIMIT - usedOnDemand);
      return `Urlop na żądanie to maksymalnie ${ON_DEMAND_LIMIT} dni w roku (zostało: ${left})`;
    }
    if (usedTotal + workingDays > annualDays) {
      const left = Math.max(0, annualDays - usedTotal);
      return `Za mało dni urlopu: wniosek na ${workingDays}, do wykorzystania ${left}`;
    }
  }
  return null;
}
