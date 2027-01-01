// Count saved messages on this task, independently of completion and children.
export const reportCount = task => Array.isArray(task.reports) ? task.reports.length : 0;
export const reportLabel = count => '作業報告（' + count + '件）';

export function reportBadge(count) {
  if (!count) return '';
  const label = reportLabel(count);
  return '<span class="report-count" role="img" aria-label="' + label + '" title="' + label + '">' +
    '@MessageCircle[13]@' + count + '</span>';
}
