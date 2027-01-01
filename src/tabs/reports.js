import { localToday, shortDate } from './dates.js';
import { html, taskReports } from './tasks.js';
import { click, currentEdit, ed, fitFields, iconButton, saveTask } from './editor.js';

// Drafts are isolated by task and survive switching between a parent and a child.
// Only an explicit save puts text into the shared task and calendar.
const reportDrafts = new WeakMap();
function renderReports(t, expanded = false) {
  const box = ed('.record-note'),
    rows = taskReports(t),
    latest = rows[0];
  const stamp = (r) => {
    if (!r.day) return '';
    const y = r.day.slice(0, 4);
    return (
      '<time datetime="' +
      html(r.day) +
      '">' +
      (y === localToday().slice(0, 4) ? '' : html(y) + '/') +
      shortDate(r.day) +
      (r.time ? '　' + html(r.time) : '') +
      '</time>'
    );
  };
  box.innerHTML =
    '<div class="report-head">' +
    '<button id="report-toggle" aria-expanded="' +
    expanded +
    '" aria-controls="report-list"' +
    (latest ? '' : ' disabled') +
    '>' +
    '@NotebookPen[14]@作業報告' +
    (latest ? '<span>' + rows.length + '件</span>@ChevronDown[13]@' : '') +
    '</button>' +
    iconButton('report-add', '作業報告を追加', '@Plus[15]@') +
    '</div>' +
    '<form id="report-compose" hidden><textarea id="report-text" aria-label="作業報告の本文" placeholder="どこまで進んだ？" rows="2" maxlength="2000" required></textarea>' +
    iconButton('report-cancel', 'キャンセル', '@X[15]@') +
    iconButton('report-save', '報告を保存', '@ArrowUp[16]@') +
    '</form>' +
    '<button id="report-latest" aria-label="過去の報告を開く">' +
    (latest ? stamp(latest) + '<span>' + html(latest.text) + '</span>' : '') +
    '</button>' +
    '<ol id="report-list" aria-label="このタスクの報告" aria-live="polite" hidden></ol>';
  const add = ed('#report-add'),
    toggle = ed('#report-toggle'),
    peek = ed('#report-latest');
  const list = ed('#report-list'),
    form = ed('#report-compose'),
    text = ed('#report-text'),
    save = ed('#report-save');
  save.type = 'submit';
  function reveal(open) {
    expanded = !!open && !!latest;
    if (expanded && !list.childElementCount) {
      list.innerHTML = rows
        .map((r) => '<li class="report-item">' + stamp(r) + '<p>' + html(r.text) + '</p></li>')
        .join('');
    }
    toggle.setAttribute('aria-expanded', String(expanded));
    list.hidden = !expanded;
    peek.hidden = expanded || !latest;
    if (expanded) list.scrollTop = 0;
    fitFields();
  }
  function compose(show) {
    form.hidden = !show;
    add.hidden = show;
    if (show) text.value = reportDrafts.get(t) || '';
    save.disabled = !text.value.trim();
    fitFields();
    if (show) text.focus();
  }
  toggle.onclick = () => reveal(!expanded);
  peek.onclick = () => {
    reveal(true);
    toggle.focus({ preventScroll: true });
  };
  add.onclick = () => compose(true);
  text.oninput = () => {
    reportDrafts.set(t, text.value);
    save.disabled = !text.value.trim();
    fitFields();
  };
  click('#report-cancel', () => {
    reportDrafts.delete(t);
    text.value = '';
    compose(false);
    add.focus({ preventScroll: true });
  });
  form.onsubmit = (e) => {
    e.preventDefault();
    if (form.hidden || t !== currentEdit || !text.value.trim()) return;
    const now = new Date(),
      day = localToday(),
      time = [now.getHours(), now.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':');
    (t.reports ??= []).push({ day, time, text: text.value.trim(), title: t.title });
    reportDrafts.delete(t);
    saveTask();
    renderReports(t, true);
    ed('#report-toggle').focus({ preventScroll: true });
    ed('#report-list').scrollIntoView({ block: 'nearest' });
  };
  reveal(expanded);
  if (reportDrafts.get(t)?.trim()) compose(true);
}

export { renderReports };
