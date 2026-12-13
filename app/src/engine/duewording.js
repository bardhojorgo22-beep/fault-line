// Plain words for "misses its due date". The engine counts days from the moment the absence starts (day 0):
// slipsOnDay = days from then to the due date (0 when it is already due), lateByDays = how late the item finishes
// (null when it is stalled and never finishes without a backup). "day 10" on its own was read as "a 10-day slip".

const days = n => `${n} day${n === 1 ? '' : 's'}`;

/** The due-date part of an affected item's line, or '' when the item keeps its due date. */
export function dueRiskText(a) {
  if (!a?.atRisk) return '';
  const when = a.slipsOnDay > 0 ? `${days(a.slipsOnDay)} after the absence starts` : 'already due when the absence starts';
  const how = a.lateByDays != null ? `it finishes about ${days(a.lateByDays)} late` : 'it is stalled, so it does not finish by then without a backup';
  return `misses its due date of ${a.slipDate} (due ${when}; ${how})`;
}
