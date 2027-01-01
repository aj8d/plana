import { reportBadge, reportCount } from './reportCount.js';
import './home.css';
import { $, items } from './layout.js';
import { shortDate } from './dates.js';
import { data, down, entry, html, isGoal, notifyDay, projectName, stash, taskReports } from './tasks.js';
import { openEditor } from './editor.js';
import { rebuildTree } from './graph.js';
import { drafts, saveReport } from './reports.js';
import { homePlan } from './homePlan.ts';

const home = $('#home');
const content = $('#home-content');
const error = $('#home-error');
const button = (id, label, kind = '') =>
  '<button type="button" data-action="' + id + '" class="' + kind + '">' + label + '</button>';
const back = button('back', '@ArrowLeft[14]@戻る');
const dayLink = button('day', '今日の予定へ@ArrowRight[14]@');
let checkTimer;
let undo;
let screen = 'work';

function showError() {
  error.textContent = '保存できませんでした。ブラウザの保存設定や別のタブでの変更を確認してください。';
  error.hidden = false;
}

// Only an open, visible work screen accrues time. Never interrupt typing or a dialog.
function scheduleCheck() {
  clearTimeout(checkTimer);
  const interval = data.preferences?.checkInMinutes;
  const check = $('#check-in');
  if (!check || home.hidden || document.hidden || !Number.isInteger(interval) || interval < 1 || interval > 240) return;
  checkTimer = setTimeout(() => {
    if (document.querySelector('dialog[open]')) return scheduleCheck();
    check.hidden = false;
  }, interval * 60000);
}

function context(task) {
  const parents = [];
  for (let p = entry(task.parent); p && !isGoal(p); p = entry(p.parent)) parents.unshift(html(p.title));
  return '<div class="home-context">' +
    [html(projectName(task)), ...parents].map((name, i) =>
      '<span>' + (i ? '@ChevronRight[12]@' : '@Flag[14]@') + name + '</span>').join('') +
    '</div>';
}

function lastNote(task) {
  const reports = taskReports(task);
  const report = reports[0];
  if (report && data.preferences?.showLastReport === false) return '';
  if (!report && !task.memo) return '';
  const label = !report ? 'メモ' : report.day === data.journal.day ? '直近の報告' : '前回 ' + shortDate(report.day);
  return '<p id="home-last"><span>' + label + '</span>' + reportBadge(reports.length) +
    html(report?.text ?? task.memo) + '</p>';
}

function planList(queue, selected) {
  return '<div class="home-row"><h2>今日の予定</h2>' + back + '</div><div class="home-list">' +
    queue.map(({ task, slot }, i) =>
      '<button type="button" data-pick="' + i + '" aria-pressed="' + (task === selected) + '">' +
      '<small>' + html(slot.name) + '</small><span>' + html(task.title) + '</span>' +
      reportBadge(reportCount(task)) + (task === selected ? '@CircleDot[15]@' : '@ChevronRight[14]@') + '</button>').join('') +
    '</div>' + button('day', '@ListTodo[15]@予定を編集');
}

function resumeView(task) {
  if (!task) {
    const finished = data.groups.some(g => g.ids.some(id => {
      const t = entry(id);
      return t?.day && t.done && !t.bin;
    }));
    return '<div class="home-empty">@CalendarDays[20]@</div>' +
      '<h1>' + (finished ? '今日の予定はすべて完了しました' : '今日の予定はまだありません') + '</h1>' +
      button('day', (finished ? '今日の予定へ' : '今日の予定を決める') + '@ArrowRight[15]@', 'home-primary');
  }
  const header = context(task) + '<h1>' + html(task.title) + '</h1>' + lastNote(task);
  if (screen === 'slots') {
    return header + '<div class="home-row"><h2>いつ再開しますか？</h2>' + back +
      '</div><div class="home-list">' +
      data.groups.map((slot, i) => '<button type="button" data-slot-index="' + i + '"><span>' +
        html(slot.name) + '</span><small>' + html(slot.start && slot.start + ' – ' + slot.end) +
        '</small>@ChevronRight[14]@</button>').join('') + '</div>';
  }
  return header + '<div class="home-actions">' +
    (data.groups.length ? button('resume', '続きから始める@ArrowRight[15]@', 'home-primary') : '') + dayLink + '</div>';
}

function reportForm(task) {
  const text = drafts.get(task) ?? '';
  return '<form id="home-form"><textarea aria-label="作業報告の本文" placeholder="どこまで進んだ？" rows="1" maxlength="2000">' +
    html(text) + '</textarea><button type="submit" class="home-primary" aria-label="報告を保存"' +
    (text.trim() ? '' : ' disabled') + '>@ArrowUp[16]@</button></form>' + back;
}

function completionList(task) {
  return '<h2>子タスクも同時に完了しますか？</h2><div class="home-kids">' +
    down(task).filter(t => !t.done).map(t =>
      '<label><input type="checkbox" value="' + html(t.key) + '">' + html(t.title) + '</label>').join('') +
    '</div><div class="home-actions">' + button('cancel', 'キャンセル') + button('apply', '完了', 'home-primary') + '</div>';
}

function workView(task, next) {
  const heading = context(task) + '<h1><button type="button" data-action="detail" title="タスクの詳細">' +
    html(task.title) + '@ChevronRight[16]@</button></h1>';
  if (screen === 'confirm') return heading + completionList(task);
  if (screen === 'report') return heading + lastNote(task) + reportForm(task);
  const after = next
    ? '<span>次　' + html(next.slot.name) + '</span>' + html(next.task.title)
    : '予定を編集';
  return heading + lastNote(task) +
    (screen === 'saved' ? '<div class="home-saved" role="status">@Check[14]@報告を保存しました</div>' : '') +
    '<div id="check-in" role="status" hidden>どこまで進みましたか？' + button('later', 'あとで') + '</div>' +
    '<div class="home-actions">' + button('report', '@NotebookPen[15]@作業を報告', 'home-primary') +
    button('finish', '@CircleCheck[15]@完了') + '</div>' +
    button(next ? 'list' : 'day', '@Clock3[14]@' + after + '@ChevronRight[13]@', 'home-next');
}

function show(state = 'work', focus) {
  screen = state;
  error.hidden = true;
  const { queue, current, next, resume } = homePlan(data);
  if (state === 'finished' && undo) {
    content.innerHTML = '<div class="home-saved" role="status">@CircleCheck[16]@完了</div><h1>' +
      html(undo.tasks[0].title) + '</h1><div class="home-actions">' +
      (current ? button('advance', '次の作業へ@ArrowRight[15]@', 'home-primary') : dayLink) +
      button('undo', '@Undo2[14]@取り消す') + '</div>';
  } else if (!current) {
    content.innerHTML = resumeView(resume);
  } else if (state === 'list') {
    content.innerHTML = planList(queue, current.task);
  } else {
    content.innerHTML = workView(current.task, next);
    if (state === 'report') bindComposer(current.task);
  }
  if (focus) content.querySelector(focus)?.focus({ preventScroll: true });
  scheduleCheck();
}

function bindComposer(task) {
  const form = $('#home-form');
  const field = form.querySelector('textarea');
  const send = form.querySelector('button');
  field.oninput = () => {
    drafts.set(task, field.value);
    send.disabled = !field.value.trim();
    field.style.height = 'auto';
    field.style.height = field.scrollHeight + 'px';
  };
  field.onkeydown = e => {
    if (e.key !== 'Enter' || e.isComposing || e.shiftKey || e.keyCode === 229) return;
    e.preventDefault();
    if (!send.disabled) form.requestSubmit();
  };
  form.onsubmit = e => {
    e.preventDefault();
    const text = field.value.trim();
    if (!text || !form.isConnected) return;
    if (!saveReport(task, text, stash)) {
      field.focus();
      return showError();
    }
    refreshTask(task);
    show('saved', '[data-action=report]');
  };
  field.oninput();
  field.focus();
  field.setSelectionRange(field.value.length, field.value.length);
}

function refreshTask(task) {
  rebuildTree(task.id);
  notifyDay();
}

// Keep the current task across visits without rearranging any slots.
function selectWork(task, slot) {
  const previous = data.currentWork;
  if (slot) slot.ids.push(task.key);
  data.currentWork = { key: task.key, day: data.journal.day };
  if (!stash()) {
    data.currentWork = previous;
    if (slot) slot.ids.pop();
    return showError();
  }
  refreshTask(task);
  show('work', '[data-action=report]');
}

function finish(tasks) {
  const previous = data.currentWork;
  const { queue, current } = homePlan(data);
  const start = queue.indexOf(current);
  const following = queue.slice(start + 1).concat(queue.slice(0, start)).find(w => !tasks.includes(w.task));
  for (const task of tasks) task.done = true;
  data.currentWork = following ? { key: following.task.key, day: data.journal.day } : undefined;
  if (!stash()) {
    for (const task of tasks) task.done = false;
    data.currentWork = previous;
    return showError();
  }
  undo = { tasks, previous };
  refreshTask(tasks[0]);
  show('finished', '.home-actions button');
}

function undoFinish() {
  const { tasks, previous } = undo;
  const cursor = data.currentWork;
  for (const task of tasks) task.done = false;
  data.currentWork = previous;
  if (!stash()) {
    for (const task of tasks) task.done = true;
    data.currentWork = cursor;
    return showError();
  }
  undo = null;
  refreshTask(tasks[0]);
  show('work', '[data-action=finish]');
}

content.onclick = e => {
  const target = e.target.closest('button');
  if (!target || target.type === 'submit') return;
  const { current, resume, queue } = homePlan(data);
  const task = current?.task;
  if (target.dataset.pick != null) return selectWork(queue[target.dataset.pick].task);
  if (target.dataset.slotIndex != null) return selectWork(resume, data.groups[target.dataset.slotIndex]);
  switch (target.dataset.action) {
    case 'day': items[1].click(); items[1].focus(); break;
    case 'resume': show('slots', '[data-slot-index]'); break;
    case 'detail':
      openEditor(task, target);
      $('#detail').addEventListener('close', () => {
        if (home.hidden) return;
        const writing = screen === 'report' && homePlan(data).current?.task === task;
        if (writing) show('report');
        else show('work', '[data-action=detail]');
      }, { once: true });
      break;
    case 'report': show('report'); break;
    case 'list': show('list', '[aria-pressed=true]'); break;
    case 'cancel': show('work', '[data-action=finish]'); break;
    case 'back': show('work', screen === 'list' ? '.home-next' : '.home-primary'); break;
    case 'advance': undo = null; show('work', '[data-action=report]'); break;
    case 'later': $('#check-in').hidden = true; scheduleCheck(); break;
    case 'finish':
      if (down(task).some(t => !t.done)) show('confirm', '[data-action=cancel]');
      else finish([task]);
      break;
    case 'apply': finish([task, ...Array.from(content.querySelectorAll('input:checked'), c => entry(c.value))]); break;
    case 'undo': undoFinish(); break;
  }
};
home.onkeydown = e => {
  if (e.key === 'Escape' && !e.isComposing) content.querySelector('[data-action=back],[data-action=cancel]')?.click();
};
items.forEach((item, index) => item.addEventListener('click', () => {
  home.hidden = index !== 0;
  clearTimeout(checkTimer);
  undo = null;
  if (!home.hidden) show();
}));
window.addEventListener('day-changed', () => {
  undo = null;
  if (!home.hidden) show();
});
window.addEventListener('preferences-changed', () => {
  // A preference change must not discard the user's selection or caret.
  if (home.hidden || screen === 'confirm' || screen === 'list' || screen === 'finished') return;
  if (screen === 'report') {
    const { current } = homePlan(data);
    $('#home-last')?.remove();
    if (current) $('#home-form').insertAdjacentHTML('beforebegin', lastNote(current.task));
    return;
  }
  show(screen);
});
document.addEventListener('visibilitychange', scheduleCheck);
if (data.preferences?.startPage === 'home') items[0].click();
