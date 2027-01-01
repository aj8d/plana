import { $, detail } from './layout.js';
import {
  dateValue,
  deadlineLabel,
  localToday,
  monthLength,
  moveMonth,
  orderDates,
  plusDays,
  weekdayIndex,
} from './dates.js';
import { html } from './tasks.js';
import { ed, saveTask, updateDue } from './editor.js';
import { clamp } from './graph.js';

function saveDeadline(t, start, end) {
  t.startDate = start === end ? '' : start;
  t.due = end;
  saveTask();
  updateDue(t);
}
const dueCalendar = $('#due-calendar'),
  dueDays = $('#due-days');
const weekdays = '月火水木金土日'.split('');
$('.due-weekdays').innerHTML = weekdays.map((s) => '<span role="columnheader">' + s + '</span>').join('');

let rangeDraft = null;
function openCalendar(task) {
  const today = localToday(),
    cursor = task.startDate || task.due || today;
  startPicker({ task, today, cursor, trigger: ed('#todo-due') });
}
function jumpCalendar(trigger, day, onPick) {
  startPicker({ today: localToday(), task: { due: day }, cursor: day, trigger, onPick });
}
function startPicker(opts) {
  rangeDraft = { ...opts, anchor: null, preview: null };
  opts.trigger.setAttribute('aria-expanded', 'true');
  dueCalendar.setAttribute('aria-label', opts.onPick ? '日付を選択' : '期限を選択');
  renderMonth();
  dueCalendar.showModal();
  positionCalendar();
  focusDate();
}
function positionCalendar() {
  if (!dueCalendar.open) return;
  const w = dueCalendar.offsetWidth,
    h = dueCalendar.offsetHeight;
  const gap = 12,
    pad = 10,
    editorW = detail.offsetWidth;
  if (rangeDraft.onPick) {
    const a = rangeDraft.trigger.getBoundingClientRect();
    dueCalendar.style.left = clamp(a.left, pad, innerWidth - w - pad) + 'px';
    dueCalendar.style.top = clamp(a.bottom + 6, pad, innerHeight - h - pad) + 'px';
    dueCalendar.dataset.side = 'right';
    return;
  }
  let editorX = detail.offsetLeft;
  const showRight = editorX + editorW / 2 < innerWidth / 2;
  // Leave both panels visible even if the task was very close to the centre.
  if (innerWidth >= editorW + w + gap + 2 * pad) {
    editorX = showRight
      ? Math.min(editorX, innerWidth - pad - w - gap - editorW)
      : Math.max(editorX, pad + w + gap);
    detail.style.left = editorX + 'px';
  }
  const x = showRight ? editorX + editorW + gap : editorX - w - gap;
  dueCalendar.style.left = clamp(x, pad, innerWidth - w - pad) + 'px';
  dueCalendar.style.top = clamp(detail.offsetTop, pad, innerHeight - h - pad) + 'px';
  dueCalendar.dataset.side = showRight ? 'right' : 'left';
}
function closeCalendar() {
  if (!rangeDraft) return;
  const { trigger } = rangeDraft;
  rangeDraft = null;
  dueCalendar.close();
  trigger.setAttribute('aria-expanded', 'false');
  trigger.focus({ preventScroll: true });
}
function pickDate(day) {
  const draft = rangeDraft;
  if (draft.onPick) {
    closeCalendar();
    draft.onPick(day);
    return;
  }
  draft.cursor = day;
  draft.preview = null;
  // Every click is saved. An unpaired date can also start a range in this session.
  saveDeadline(draft.task, ...orderDates(draft.anchor || day, day));
  draft.anchor = draft.anchor ? null : day;
  paintDates();
}
function focusDate() {
  dueDays.querySelector('[data-date="' + rangeDraft.cursor + '"]').focus({ preventScroll: true });
}
function visitDate(day, focus = true) {
  const draft = rangeDraft;
  const monthChanged = draft.cursor.slice(0, 7) !== day.slice(0, 7);
  draft.preview = focus && draft.anchor ? day : null;
  draft.cursor = day;
  if (monthChanged) {
    renderMonth();
    positionCalendar();
  } else paintDates();
  if (focus) focusDate();
}
function renderMonth() {
  const { today, cursor } = rangeDraft;
  const month = cursor.slice(0, 7),
    first = dateValue(month + '-01');
  const y = first.getUTCFullYear(),
    m = first.getUTCMonth() + 1;
  const count = monthLength(first),
    offset = weekdayIndex(first);
  $('#due-month').textContent = y + '年 ' + m + '月';
  $('#due-prev').disabled = month === '0001-01';
  $('#due-next').disabled = month === '9999-12';
  let rows = '';
  for (let week = 0; week * 7 < count + offset; week++) {
    let line = '';
    for (let col = 0; col < 7; col++) {
      const day = week * 7 + col + 1 - offset;
      if (day < 1 || day > count) {
        line += '<span role="gridcell" aria-disabled="true"></span>';
        continue;
      }
      const iso = month + '-' + String(day).padStart(2, '0');
      line +=
        '<div role="gridcell"><button type="button" data-date="' +
        iso +
        '" aria-label="' +
        y +
        '年' +
        m +
        '月' +
        day +
        '日 ' +
        weekdays[col] +
        '曜日"' +
        (iso === today ? ' aria-current="date"' : '') +
        '><span>' +
        day +
        '</span></button></div>';
    }
    rows += '<div class="due-week" role="row">' + line + '</div>';
  }
  dueDays.innerHTML = rows;
  paintDates();
}
function paintDates() {
  const { task, anchor, preview, cursor } = rangeDraft;
  const [start, end] =
    anchor && preview ? orderDates(anchor, preview) : [task.startDate || task.due, task.due];
  for (const btn of dueDays.querySelectorAll('button')) {
    const day = btn.dataset.date;
    const inside = !!start && day >= start && day <= end;
    const edge = day === start || day === end;
    btn.tabIndex = day === cursor ? 0 : -1;
    btn.parentElement.setAttribute('aria-selected', String(anchor ? day === anchor : inside));
    btn.classList.toggle('in-period', inside);
    btn.classList.toggle('continues-left', inside && day > start);
    btn.classList.toggle('continues-right', inside && day < end);
    btn.classList.toggle('endpoint', anchor ? day === anchor : edge);
    btn.classList.toggle('prospect', day === preview && day !== anchor);
  }
  const status = $('#due-interval');
  if (!start) {
    status.textContent = '';
    return;
  }
  const label = deadlineLabel({ startDate: start, due: end }, start.slice(0, 4) === end.slice(0, 4));
  const days = (dateValue(end) - dateValue(start)) / 86400000 + 1;
  const duration = days > 1 ? '　' + days + '日間' : '';
  if (status.textContent !== label + duration)
    status.innerHTML = html(label) + '<span>' + duration + '</span>';
}
dueDays.addEventListener('click', (e) => {
  const button = e.target.closest('button[data-date]');
  if (button) pickDate(button.dataset.date);
});
dueDays.addEventListener('pointerover', (e) => {
  const day = e.target.closest('[data-date]')?.dataset.date;
  if (!rangeDraft?.anchor || rangeDraft.preview === day) return;
  rangeDraft.preview = day || null;
  paintDates();
});
dueDays.addEventListener('pointerleave', () => {
  if (rangeDraft?.preview) {
    rangeDraft.preview = null;
    paintDates();
  }
});
$('#due-prev').onclick = () => visitDate(moveMonth(rangeDraft.cursor, -1), false);
$('#due-next').onclick = () => visitDate(moveMonth(rangeDraft.cursor, 1), false);
$('#due-today').onclick = () =>
  rangeDraft.onPick ? pickDate(rangeDraft.today) : visitDate(rangeDraft.today);
$('#due-close').onclick = closeCalendar;
dueCalendar.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    closeCalendar();
    return;
  }
  const day = e.target.dataset.date;
  if (!day || e.ctrlKey || e.metaKey || e.altKey) return;
  const col = weekdayIndex(dateValue(day));
  const shifts = { ArrowUp: -7, ArrowDown: 7, ArrowLeft: -1, ArrowRight: 1, Home: -col, End: 6 - col };
  if (Object.hasOwn(shifts, e.key)) {
    e.preventDefault();
    visitDate(plusDays(day, shifts[e.key]));
  } else if (e.key === 'PageUp' || e.key === 'PageDown') {
    e.preventDefault();
    visitDate(moveMonth(day, (e.key === 'PageUp' ? -1 : 1) * (e.shiftKey ? 12 : 1)));
  }
});
dueCalendar.addEventListener('cancel', (e) => {
  e.preventDefault();
  closeCalendar();
});
dueCalendar.addEventListener('click', (e) => {
  if (e.target !== dueCalendar) return;
  const box = dueCalendar.getBoundingClientRect();
  if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
    closeCalendar();
});

export { dueCalendar, jumpCalendar, openCalendar, positionCalendar, saveDeadline, weekdays };
