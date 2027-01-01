// The existing deadline stays the last day. With no startDate, it is a single day.
function deadlineLabel(task, compact = false) {
  const { startDate: start, due: end } = task;
  if (!end) return '';
  const year = (day) => day.slice(0, 4);
  const full = (day) => year(day) + '/' + shortDate(day);
  if (!start || start === end) return compact ? shortDate(end) : full(end);
  if (compact) return shortDate(start) + '–' + shortDate(end);
  return full(start) + ' – ' + (year(start) === year(end) ? shortDate(end) : full(end));
}
// Use the user's local day for "today", then calculate whole dates in UTC.
// This avoids gaps or duplicated dates at daylight saving boundaries.
function localToday() {
  const now = new Date();
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
}
function isoDay(date) {
  return date.toISOString().slice(0, 10);
}
function dateValue(iso) {
  return new Date(iso + 'T00:00:00Z');
}
function plusDays(iso, count) {
  const d = dateValue(iso);
  d.setUTCDate(d.getUTCDate() + count);
  return d.getUTCFullYear() < 1 || d.getUTCFullYear() > 9999 ? iso : isoDay(d);
}
function monthLength(date) {
  const end = new Date(date);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  return end.getUTCDate();
}
function weekdayIndex(date) {
  return (date.getUTCDay() + 6) % 7;
}
function moveMonth(iso, offset) {
  const d = dateValue(iso),
    day = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() + offset, 1);
  if (d.getUTCFullYear() < 1 || d.getUTCFullYear() > 9999) return iso;
  d.setUTCDate(Math.min(day, monthLength(d)));
  return isoDay(d);
}
function orderDates(a, b) {
  return a <= b ? [a, b] : [b, a];
}
function shortDate(date) {
  return Number(date.slice(5, 7)) + '/' + Number(date.slice(-2));
}

export {
  dateValue,
  deadlineLabel,
  localToday,
  monthLength,
  moveMonth,
  orderDates,
  plusDays,
  shortDate,
  weekdayIndex,
};
