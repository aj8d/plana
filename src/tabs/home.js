import { reportBadge, reportCount } from './reportCount.js';
import './home.css';
import './assistant.css';
import { createAssistant } from './assistant.js';
import { clock, minutesOfDay, schedule } from './timePlan.ts';
import { $, items } from './layout.js';
import { shortDate } from './dates.js';
import { data, down, entry, html, isGoal, notifyDay, projectName, stash, taskReports, newChild } from './tasks.js';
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
const assist = createAssistant(show, showError);

function showError() {
  error.textContent = '保存できませんでした。ブラウザの保存設定や別のタブでの変更を確認してください。';
  error.hidden = false;
}

// Only an open, visible work screen accrues time. Never interrupt typing or a dialog.
function scheduleCheck() {
  clearTimeout(checkTimer);
  const interval = data.preferences?.checkInMinutes;
  const check = $('#check-in');
  if (screen !== 'work' || !check || home.hidden || document.hidden || !Number.isInteger(interval) || interval < 1 || interval > 240) return;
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
  if (report && screen !== 'saved' && data.preferences?.showLastReport === false) return '';
  if (!report && !task.memo) return '';
  const label = !report ? 'メモ' : report.day === data.journal.day ? '直近の報告' : '前回 ' + shortDate(report.day);
  return '<p id="home-last"><span>' + label + '</span>' + reportBadge(reports.length) +
    (screen === 'saved' && report ? assist.annotated(report) : html(report?.text ?? task.memo)) + '</p>';
}

function planList(queue, selected) {
  const times = schedule(data);
  return '<div class="home-row"><h2>今日の予定</h2>' + back + '</div><div class="home-list">' +
    queue.map(({ task, slot }, i) =>
      '<button type="button" data-pick="' + i + '" aria-pressed="' + (task === selected) + '">' +
      '<small>' + (times[i]?.start != null ? clock(times[i].start) : html(slot.name)) + '</small><span>' + html(task.title) + '</span>' +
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
      assist.morningPreview() + '<div class="home-actions">' + assist.planButton + dayLink + assist.fixedButton + '</div>';
  }
  const header = context(task) + '<h1>' + html(task.title) + '</h1>' + lastNote(task) + assist.stepView(task);
  if (screen === 'slots') {
    return header + '<div class="home-row"><h2>いつ再開しますか？</h2>' + back +
      '</div><div class="home-list">' +
      data.groups.map((slot, i) => '<button type="button" data-slot-index="' + i + '"><span>' +
        html(slot.name) + '</span><small>' + html(slot.start && slot.start + ' – ' + slot.end) +
        '</small>@ChevronRight[14]@</button>').join('') + '</div>';
  }
  return header + assist.morningPreview() + '<div class="home-actions">' +
    (data.groups.length ? button('resume', '続きから始める@ArrowRight[15]@', 'home-primary') : '') + assist.planButton + dayLink + '</div>';
}

function reportForm(task) {
  const editing = screen === 'correct';
  const text = editing ? assist.editValue() : drafts.get(task) ?? '';
  const opener = screen === 'work' ? '<button type="button" data-action="report" title="作業を報告" aria-label="作業を報告">@MessageCircle[16]@</button>' : '';
  const cancel = editing ? '<button type="button" data-assist="cancel-edit">キャンセル</button>' : screen === 'report' ? back : '';
  return '<form id="home-form">' + opener +
    '<textarea aria-label="作業報告の本文" placeholder="どこまで進んだ？" rows="1" maxlength="2000">' +
    html(text) + '</textarea><button type="submit" class="home-primary" aria-label="報告を保存" title="報告を保存"' +
    (text.trim() ? '' : ' disabled') + '>@ArrowUp[16]@</button></form>' + cancel;
}

function wrapView() {
  const reports = data.tasks.filter(t => !t.bin).flatMap(t =>
    (t.reports || []).filter(r => r.day === data.journal.day).map(r => ({ task: t, report: r })))
    .sort((a, b) => b.report.time.localeCompare(a.report.time) || (b.report.savedAt || 0) - (a.report.savedAt || 0));
  const done = data.tasks.filter(t => !t.bin && t.done && t.doneOn === data.journal.day);
  const carry = reports.find(({task}) => task.day && !task.done);
  return '<div class="home-row"><h1>今日の記録</h1>' + back + '</div><div class="day-summary">' +
    done.map(t => '<p>@CircleCheck[14]@' + html(t.title) + '</p>').join('') +
    reports.map(({task, report}) => '<div><small>' + html(report.time) + '　' + html(task.title) +
      '</small><p>' + html(report.text) + '</p></div>').join('') +
    (!done.length && !reports.length ? '<p>今日の記録はまだありません。</p>' : '') +
    '</div>' + (carry ? '<p class="wrap-next">次回　' + html(carry.report.next || carry.task.title) + '</p>' : '');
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
  if (screen === 'correct') return heading + reportForm(task);
  const saved = screen === 'saved';
  const tools = '<div class="assist-tools">' + (saved ? button('report', '@MessageCircle[14]@作業を報告') : '') +
    button('finish', '@CircleCheck[15]@完了', saved && assist.canComplete() ? 'home-primary' : '') +
    (!saved && assist.hasUndo() ? assist.undoButton : '') + '</div>';
  const body = heading + lastNote(task) + assist.stepView(task) +
    '<div id="check-in" role="status" hidden>どこまで進みましたか？' + button('later', 'あとで') + '</div>' +
    (saved ? assist.summary() : reportForm(task)) + (screen === 'report' ? '' : tools);
  return assist.timeline(task, body, next);
}

function positions() {
  return new Map([...content.querySelectorAll('[data-flow]')].map(row => [row.dataset.flow, row.getBoundingClientRect().top]));
}

function show(state = 'work', focus) {
  const before = positions();
  screen = state;
  error.hidden = true;
  const { queue, current, next, resume } = homePlan(data);
  if (state === 'planning') {
    content.innerHTML = assist.planning();
    assist.bind();
  } else if (state === 'wrap') {
    content.innerHTML = wrapView();
  } else if (state === 'finished' && undo) {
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
    if ($('#home-form')) bindComposer(current.task);
  }
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    for (const row of content.querySelectorAll('[data-flow]')) {
      const dy = before.get(row.dataset.flow) - row.getBoundingClientRect().top;
      if (Math.abs(dy) > 2) row.animate([{ translate: '0 ' + dy + 'px' }, { translate: '0 0' }],
        { duration: 370, easing: 'cubic-bezier(.18,.82,.24,1)' });
    }
  }
  if (focus) content.querySelector(focus)?.focus({ preventScroll: true });
  if (screen === 'work' && document.activeElement !== $('#home-form textarea')) scheduleCheck();
  else clearTimeout(checkTimer);
}

function bindComposer(task) {
  const form = $('#home-form');
  const field = form.querySelector('textarea');
  const send = form.querySelector('[type=submit]');
  field.onfocus = () => {
    clearTimeout(checkTimer);
    if ($('#check-in')) $('#check-in').hidden = true;
  };
  field.onblur = scheduleCheck;
  field.oninput = () => {
    if (screen !== 'correct') drafts.set(task, field.value);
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
    if (screen === 'correct') return assist.replaceReport(task, text);
    if (!saveReport(task, text, stash)) {
      field.focus();
      return showError();
    }
    assist.clear();
    refreshTask(task);
    assist.analyze(task, task.reports.at(-1));
  };
  field.oninput();
  if (screen !== 'work') field.focus();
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
  const task = current?.task || resume;
  if (!target.dataset.action && target.dataset.pick == null && target.dataset.slotIndex == null)
    return assist.click(target, task);
  if (!['later','wrap','back'].includes(target.dataset.action)) assist.clear();
  if (target.dataset.pick != null) return selectWork(queue[target.dataset.pick].task);
  if (target.dataset.slotIndex != null) return selectWork(resume, data.groups[target.dataset.slotIndex]);
  switch (target.dataset.action) {
    case 'wrap': assist.clear(); show('wrap'); break;
    case 'day': items[1].click(); items[1].focus(); break;
    case 'resume': show('slots', '[data-slot-index]'); break;
    case 'child':
    case 'detail': {
      const child = target.dataset.action === 'child';
      const draft = child ? { ...newChild(task, true), title: assist.stepText(task) } : task;
      openEditor(draft, target);
      $('#detail').addEventListener('close', () => {
        if (home.hidden) return;
        const writing = screen === 'report' && homePlan(data).current?.task === task;
        if (writing) show('report');
        else show('work', '[data-action=detail]');
      }, { once: true });
      break;
    }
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
  if (e.key === 'Escape' && !e.isComposing) content.querySelector('[data-action=back],[data-action=cancel],[data-assist=close],[data-assist=cancel-edit]')?.click();
};
items.forEach((item, index) => item.addEventListener('click', () => {
  assist.clear();
  home.hidden = index !== 0;
  clearTimeout(checkTimer);
  undo = null;
  if (!home.hidden) { show(); assist.prepareMorning(); }
}));
window.addEventListener('day-changed', () => {
  assist.clear();
  undo = null;
  if (!home.hidden) { show(); assist.prepareMorning(); }
});
window.addEventListener('preferences-changed', () => {
  // A preference change must not discard the user's selection or caret.
  if (home.hidden || ['planning','correct','wrap'].includes(screen) || screen === 'confirm' || screen === 'list' || screen === 'finished') return;
  if (screen === 'report' || screen === 'work') {
    clearTimeout(checkTimer);
    if ($('#check-in')) $('#check-in').hidden = true;
    if (document.activeElement !== $('#home-form textarea')) scheduleCheck();
    const { current } = homePlan(data);
    $('#home-last')?.remove();
    $('#home-step')?.remove();
    if (current) $('#check-in').insertAdjacentHTML('beforebegin', lastNote(current.task) + assist.stepView(current.task));
    else show();
    return;
  }
  show(screen);
});
document.addEventListener('visibilitychange', scheduleCheck);
setInterval(() => {
  const now = $('#now-clock');
  if (!home.hidden && now) now.textContent = clock(minutesOfDay());
}, 15000);
if (data.preferences?.startPage === 'home') items[0].click();
