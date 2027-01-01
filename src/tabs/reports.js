import { reportCount, reportLabel } from './reportCount.js';
import { localToday, shortDate } from './dates.js';
import { positionBesideTask } from './graph.js';
import { $ } from './layout.js';
import { html, taskReports } from './tasks.js';

const panel = $('#report-panel'),
  list = $('#report-list'),
  form = $('#report-compose'),
  field = $('#report-text'),
  send = $('#report-save'),
  error = $('#report-error');

// A draft belongs to its task until it is sent or the page is reloaded.
export const drafts = new WeakMap();

// Home and task details share history, draft text and the same save/rollback path.
export function saveReport(task, text, save) {
  const now = new Date();
  const time = [now.getHours(), now.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':');
  const reports = (task.reports ??= []);
  reports.push({ day: localToday(), time, text, title: task.title, savedAt: now.getTime() });
  if (!save()) {
    reports.pop();
    return false;
  }
  drafts.delete(task);
  return true;
}

// Keep the panel on screen as the first report appears or the input grows.
new ResizeObserver(() => {
  if (panel.open) positionBesideTask(panel);
}).observe(panel);

function renderHistory(task) {
  const rows = taskReports(task).reverse();
  const year = localToday().slice(0, 4);
  list.innerHTML = rows
    .map((r, i) => {
      const date =
        r.day && rows[i - 1]?.day !== r.day
          ? '<time class="report-date" datetime="' +
            html(r.day) +
            '">' +
            (r.day.startsWith(year) ? '' : html(r.day.slice(0, 4)) + '/') +
            shortDate(r.day) +
            '</time>'
          : '';
      const time = r.time ? '<time>' + html(r.time) + '</time>' : '';
      return '<li>' + date + '<div class="report-message">' + time + '<p>' + html(r.text) + '</p></div></li>';
    })
    .join('');
  list.hidden = !rows.length;
  list.scrollTop = list.scrollHeight;
}

function fitMessage() {
  send.disabled = !field.value.trim();
  field.style.height = 'auto';
  field.style.height = field.scrollHeight + 'px';
}

export function bindReports(task, trigger, save, beforeOpen) {
  function countReports() {
    const count = reportCount(task);
    trigger.setAttribute('aria-label', (trigger.title = reportLabel(count)));
    trigger.querySelector('span').textContent = count;
    trigger.classList.toggle('has-reports', count > 0);
  }
  countReports();

  trigger.onclick = () => {
    beforeOpen();
    trigger.setAttribute('aria-expanded', 'true');
    field.value = drafts.get(task) ?? '';
    error.hidden = true;
    renderHistory(task);
    panel.showModal();
    fitMessage();
    positionBesideTask(panel);
    list.scrollTop = list.scrollHeight;
    field.focus({ preventScroll: true });
    field.setSelectionRange(field.value.length, field.value.length);

    function close() {
      panel.close();
      trigger.setAttribute('aria-expanded', 'false');
      trigger.focus({ preventScroll: true });
    }
    $('#report-close').onclick = close;
    panel.oncancel = (event) => {
      event.preventDefault();
      close();
    };
    panel.onclick = (event) => {
      if (event.target !== panel) return;
      const rect = panel.getBoundingClientRect();
      if (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      )
        close();
    };
    field.oninput = () => {
      drafts.set(task, field.value);
      fitMessage();
    };
    field.onkeydown = (event) => {
      if (event.key !== 'Enter' || event.isComposing || event.shiftKey || event.keyCode === 229) return;
      event.preventDefault();
      if (!send.disabled) form.requestSubmit();
    };
    form.onsubmit = (event) => {
      event.preventDefault();
      const text = field.value.trim();
      if (!panel.open || !text) return;
      if (!saveReport(task, text, save)) {
        error.hidden = false;
        field.focus();
        return;
      }
      field.value = '';
      error.hidden = true;
      fitMessage();
      countReports();
      renderHistory(task);
      field.focus({ preventScroll: true });
    };
  };
}
