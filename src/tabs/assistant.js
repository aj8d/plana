// Home and the board share live task objects. A preview is a private clone.
// Copy only schedule fields back, never task text, completion or reporting history.
import { data, entry, html, notifyDay, stash, taskReports } from './tasks.js';
import { homePlan } from './homePlan.ts';
import { clock, minutesOfDay, reschedule, schedule } from './timePlan.ts';
import { readReport, explicitEstimate, suggestPlan } from './assistantNano.ts';
import { candidates, propose } from './dayProposal.ts';
import { editFixed, editTime } from './day.js';
import { localToday } from './dates.js';
import { rebuildTree } from './graph.js';
import { $, items as tabs } from './layout.js';

const action = (id, label, kind = '') =>
  '<button type="button" data-assist="' + id + '" class="' + kind + '">' + label + '</button>';
const busy = '<div class="assist-wait" role="status"><span>整理中…</span><i></i>' +
  action('stop', '中止') + '</div>';
const version = () => JSON.stringify([data.journal.day, data.currentWork, data.groups, data.timing, data.fixed, data.tasks]);
function setSchedule(plan) {
  data.groups.forEach((g, i) => { g.ids = plan.groups[i].ids.slice(); });
  data.timing = structuredClone(plan.timing);
  data.tasks.forEach((t, i) => { t.day = plan.tasks[i].day; });
  data.currentWork = plan.currentWork;
}

function changes(before, after) {
  const prior = new Map(schedule(before).map(t => [t.task.key, t.start]));
  return schedule(after).filter(t => t.start !== prior.get(t.task.key));
}

// Any navigation, manual edit or new request invalidates a pending interpretation.
// The source report has already been saved, independently of the model.
export function createAssistant(show, fail) {
  let job, result, review, undo, editing, preparedOn, note = '', writing = false;
  const home = $('#home');
  function cancel() {
    if (job) job.abort();
    job = undefined;
  }
  function clear() {
    cancel();
    result = review = undo = editing = undefined;
  }
  function fresh(base) {
    return localToday() === data.journal.day && version() === base;
  }
  function sync() {
    writing = true;
    try {
      notifyDay();
      rebuildTree();
    } finally { writing = false; }
  }
  function commit(plan, before) {
    const previous = structuredClone(data);
    setSchedule(plan);
    if (!stash()) {
      setSchedule(previous);
      data.journal.entries = previous.journal.entries;
      fail();
      return false;
    }
    sync();
    undo = before && { plan: before, version: version() };
    return true;
  }
  function applyReport(confirm = false) {
    const r = result;
    if (!r || !fresh(r.version)) return;
    r.proposal = null;
    r.otherMoves = [];
    const { minutes, base, task, at } = r;
    const patch = minutes ? reschedule(base, task.key, at, minutes) : null;
    const moved = patch ? changes(base, patch.plan).filter(t => t.task.key !== task.key) : [];
    if (patch?.blocked) {
      r.message = '時間帯に収まりません。予定はそのままです。';
    } else if (patch?.confirm && !confirm) {
      r.proposal = moved[0];
      r.otherMoves = moved.slice(1);
      r.message = '固定予定か時間帯をまたぎます。';
    } else if (patch) {
      if (!commit(patch.plan, base)) return;
      r.message = moved.length
        ? moved[0].task.title + 'を' + clock(moved[0].start) + 'に移しました。' +
          (moved.length > 1 ? 'ほか' + (moved.length - 1) + '件も調整しました。' : '')
        : 'この作業は' + clock(at + minutes) + 'までの予定です。';
      r.version = version();
    } else if (r.complete) r.message = 'この作業を完了にしますか？';
    show('saved');
  }

  async function analyze(task, report) {
    cancel();
    const controller = job = new AbortController();
    const base = structuredClone(data);
    const r = result = { task, report, base, at: minutesOfDay(), version: version(), message: '' };
    show('saved');
    let fields;
    try {
      fields = await readReport({ title: task.title, memo: task.memo, text: report.text }, controller.signal);
    } catch {
      if (controller.signal.aborted) return;
      fields = explicitEstimate(report.text) || {};
      r.offline = true;
    }
    if (controller !== job || controller.signal.aborted) return;
    job = undefined;
    if (!fresh(r.version) || task.reports.at(-1) !== report) return reset();
    Object.assign(r, fields);
    if (fields.next && !report.manualNext) {
      const old = report.next;
      report.next = fields.next;
      if (!stash()) {
        report.next = old;
        show('saved');
        return fail();
      }
      r.version = version();
    }
    applyReport();
  }

  function reset() {
    clear();
    if (!home.hidden) show();
  }

  function summary() {
    const r = result;
    if (!r) return '';
    const prompt = r.proposal
      ? '<div class="assist-conflict"><p>' + html(r.proposal.task.title) + 'を移しますか？</p>' +
        r.otherMoves.map(w => '<small>' + clock(w.start) + '　' + html(w.task.title) + ' も移動</small>').join('') +
        action('accept', clock(r.proposal.start) + 'に移す', 'home-primary') + action('keep', 'そのままにする') + '</div>'
      : '';
    return '<div class="home-saved" role="status">@Check[14]@報告を保存しました</div>' +
      (job ? busy : '<div class="assist-result" role="status">' + html(r.message) + '</div>' + prompt +
       '<div class="assist-tools">' + (undo ? action('undo', '@Undo2[14]@予定を戻す') : '') +
       action('edit', '@Pencil[13]@報告を直す') +
       (!r.evidence ? action('minutes', r.minutes ? '残り' + r.minutes + '分' : '残り時間を入れる') : '') +
       (!stepText(r.task) && !r.complete ? action('step', '次の一手を書く') : '') +
       (r.offline ? '<small title="端末のモデルから回答を得られませんでした">端末での解析なし</small>' : '') +
       '</div>');
  }

  function annotated(report) {
    const r = result;
    const text = report.text;
    const quote = r?.report === report && r.evidence;
    if (!quote || !text.includes(quote)) return html(text);
    const at = text.indexOf(quote);
    const label = r.corrected ? '残り' + r.minutes + '分' : quote;
    return html(text.slice(0, at)) + '<button type="button" data-assist="minutes" class="inline-estimate" ' +
      'aria-label="残り時間を修正" title="' + html(quote) + '">' + html(label) +
      '@ChevronDown[12]@</button>' + html(text.slice(at + quote.length));
  }

  function stepText(task) {
    const latest = taskReports(task)[0];
    if (latest?.manualNext) return latest.next || '';
    return latest?.next || data.timing?.[task.key]?.step || '';
  }
  function stepView(task) {
    const last = taskReports(task)[0];
    const step = stepText(task);
    if (!step || (last?.next && data.preferences?.showLastReport === false)) return '';
    const exists = data.tasks.some(t => t.parent === task.key && t.title === step && !t.bin);
    return '<div id="home-step"><span>次の一手</span>' + action('step', html(step) + '@Pencil[12]@') +
      (exists ? '' : '<button type="button" data-action="child" title="子タスクにする" aria-label="次の一手を子タスクにする">@Plus[14]@</button>') + '</div>';
  }

  function timeline(task, body, next) {
    const now = minutesOfDay();
    const rows = schedule(data);
    const from = rows.findIndex(row => row.task === task);
    const after = rows.slice(from + 1, from + 3);
    const events = (data.fixed || []).filter(event => event.end > now);
    const prior = undo ? schedule(undo.plan) : [];
    const lines = [...after, ...events].sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity));
    const later = lines.slice(0, 3).map(row => {
      const when = row.start === null ? '未定' : clock(row.start);
      if (!row.task) return '<div class="flow-row appointment"><time>' + when + '</time>' +
        action('fixed', '@LockKeyhole[12]@' + html(row.title) + '<small>' + clock(row.end) + 'まで</small>') + '</div>';
      const key = row.task.key;
      const old = prior.find(s => s.task.key === key)?.start;
      const changed = old != null && old !== row.start;
      return '<div class="flow-row' + (changed ? ' shifted' : '') + '" data-flow="' + key + '">' +
        '<button type="button" data-time-key="' + key + '" title="時間を編集" aria-label="' + html(row.task.title) +
        'の時間を編集">' + when + (changed ? '<s>' + clock(old) + '</s>' : '') + '</button>' +
        action('list', html(row.task.title) + '<small>' + row.minutes + '分</small>@ChevronRight[13]@', 'home-next') + '</div>';
    }).join('');
    return '<div class="work-flow"><div class="flow-row flow-current">' +
      '<time id="now-clock">' + clock(now) + '</time><div>' + body + '</div></div>' + later + '</div>' +
      '<div class="assist-bar">' + action('plan', '@ListPlus[15]@今日を組む') +
      (next ? (!after.length ? action('list', '@ListTodo[14]@今日の予定') : '') :
        '<button type="button" data-action="day">@ListTodo[14]@予定を編集</button>') +
      action('fixed', '@CalendarClock[14]@固定予定') +
      '<button type="button" data-action="wrap">@Moon[14]@今日はここまで</button></div>';
  }
  // On an empty morning precompute a suggestion while leaving yesterday's
  // handoff usable. No placement is saved until the user accepts the preview.
  function prepareMorning() {
    if (preparedOn === data.journal.day || homePlan(data).current ||
        data.groups.some(g => g.ids.length) || !candidates(data).length) return;
    preparedOn = data.journal.day;
    plan(true);
  }
  function morningPreview() {
    if (!review?.morning) return '';
    if (job) return busy;
    const rows = schedule(review.plan);
    if (!rows.length) return '';
    return '<div class="morning"><p>今日の案</p>' + rows.slice(0, 3).map(row =>
      '<div><time>' + clock(row.start) + '</time>' + html(row.task.title) + '</div>').join('') +
      (rows.length > 3 ? '<small>ほか' + (rows.length - 3) + '件</small>' : '') +
      action('review', '予定を確認@ChevronRight[13]@') + '</div>';
  }

  async function plan(morning = false) {
    clear();
    const items = candidates(data);
    const controller = job = new AbortController();
    const draft = review = { version: version(), picks: [], items, now: minutesOfDay(), morning };
    show(morning ? 'work' : 'planning');
    try {
      draft.picks = await suggestPlan({ note, items }, controller.signal);
    } catch {
      if (controller.signal.aborted) return;
      draft.offline = true;
      draft.picks = items.slice(0, 3).map(t => ({
        key: t.key, minutes: data.timing?.[t.key]?.minutes ?? 30, step: '',
      }));
    }
    if (controller !== job || controller.signal.aborted) return;
    job = undefined;
    if (!fresh(draft.version)) return reset();
    if (morning) {
      draft.plan = propose(data, draft.picks, draft.now).plan;
      if (draft.offline || !schedule(draft.plan).length) review = undefined;
    }
    show(morning ? 'work' : 'planning');
  }

  function planning() {
    const r = review;
    if (!r) return '';
    const heading = '<div class="home-row"><h1>今日の予定</h1>' + action('close', '@X[16]@戻る') + '</div>';
    if (job) return heading + busy + '<div class="proposal-loading" aria-hidden="true"><i></i><i></i><i></i></div>';
    const old = new Set(homePlan(data).queue.map(w => w.task.key));
    const { plan, skipped } = propose(data, r.picks, r.now);
    r.plan = plan;
    const rows = [...schedule(plan), ...(plan.fixed || [])].sort((a,b) => (a.start ?? Infinity) - (b.start ?? Infinity));
    const list = rows.map(w => {
      const time = '<time>' + (w.start === null ? '未定' : clock(w.start)) + '</time>';
      if (!w.task) return '<div class="proposal-line appointment">' + time + '@LockKeyhole[12]@' +
        html(w.title) + '<small>' + clock(w.end) + 'まで</small></div>';
      const i = r.picks.findIndex(p => p.key === w.task.key);
      const step = plan.timing?.[w.task.key]?.step || '';
      const name = html(w.task.title);
      const controls = i < 0 || old.has(w.task.key) ? '<small>' + w.minutes + '分</small>' :
        '<button type="button" data-min="' + i + '" aria-label="' + name + 'の所要時間">' + w.minutes +
        '分@ChevronDown[12]@</button><button type="button" data-skip="' + i + '" aria-label="' +
        name + 'を提案から外す">@X[14]@</button>';
      return '<div class="proposal-line">' + time + '<div class="pick-name">' + name +
        (step ? '<small>' + html(step) + '</small>' : '') + '</div>' + controls + '</div>';
    }).join('');
    const add = r.items.filter(t => !old.has(t.key) && !r.picks.some(p => p.key === t.key));
    return heading + '<form id="plan-note"><input maxlength="500" aria-label="今日の希望" value="' + html(note) +
      '" placeholder="今日は設計書を優先したい、など"><button type="submit">@RefreshCw[14]@組み直す</button></form>' +
      (r.offline ? '<p class="assist-hint">端末のモデルを使えないため、候補順に仮置きしました。</p>' : '') +
      '<div class="proposal-list">' + list +
      (skipped.length ? '<p class="assist-hint">未配置　' + skipped.map(k => html(entry(k)?.title)).join('、') + '</p>' : '') +
      (add.length ? '<details><summary>ほかの候補　' + add.length + '</summary>' + add.map(t =>
        '<button type="button" data-include="' + t.key + '">@Plus[13]@' + html(t.title) + '</button>').join('') + '</details>' : '') +
      '</div>' + (!schedule(plan).length ? '<p class="assist-hint">' +
        (r.items.length ? '空き時間と候補を確認してください。' : '今すぐ取り組める候補がありません。') + '</p>' : '') +
      '<div class="home-actions">' + (schedule(plan).length ? action('start', 'この予定で始める@ArrowRight[14]@', 'home-primary') : '') +
      '<button type="button" data-action="day">予定を編集</button></div>';
  }

  function smallEdit(name, value, max, apply) {
    const dialog = document.createElement('dialog');
    dialog.className = 'assist-edit window-frame';
    dialog.setAttribute('aria-label', name);
    dialog.innerHTML = '<form><label>' + name + '<input ' + (max ? 'type="number" min="1" max="' + max +
      '" required' : 'type="text" maxlength="160"') + '></label><div>' +
      '<button type="button">キャンセル</button><button type="submit">反映する</button></div></form>';
    document.body.append(dialog);
    dialog.onclose = () => dialog.remove();
    const input = dialog.querySelector('input');
    input.value = value;
    const guard = version();
    dialog.querySelector('button').onclick = () => dialog.close();
    if (max) {
      const presets = document.createElement('div');
      presets.className = 'time-presets';
      for (const minutes of [15, 30, 45, 60]) {
        const option = document.createElement('button');
        option.type = 'button';
        option.textContent = minutes + '分';
        option.onclick = () => {
          input.value = minutes;
          input.form.requestSubmit();
        };
        presets.append(option);
      }
      dialog.querySelector('label').after(presets);
    }
    dialog.querySelector('form').onsubmit = e => {
      e.preventDefault();
      dialog.close();
      if (!fresh(guard)) return reset();
      apply(max ? Number(input.value) : input.value.trim());
    };
    dialog.showModal();
    input.select();
  }

  function click(target, task) {
    const { assist, skip, include, min, timeKey } = target.dataset;
    // A manual edit takes priority over an outstanding model response.
    if (job && (timeKey || assist === 'fixed' || assist === 'step')) {
      cancel();
      review = undefined;
      if (result) result.message = '予定はそのままです。';
      show(result ? 'saved' : 'work');
      target = timeKey ? home.querySelector('[data-time-key="' + timeKey + '"]') :
        home.querySelector('[data-assist="' + assist + '"]');
    }
    if (timeKey) return editTime(timeKey, target);
    if (review && !job) {
      if (skip != null) {
        review.picks.splice(Number(skip), 1);
        return show('planning');
      }
      if (min != null) {
        const pick = review.picks[Number(min)];
        return smallEdit('所要時間（分）', pick.minutes, 480, n => {
          pick.minutes = n;
          show('planning');
        });
      }
      if (include) {
        review.picks.push({ key: include, minutes: 30, step: '' });
        return show('planning');
      }
    }
    switch (assist) {
      case 'fixed': return editFixed(target);
      case 'review': return show('planning');
      case 'plan':
        tabs[1].click();
        $('#compose-day').click();
        return;
      case 'close': return reset();
      case 'list': clear(); return show('list', '[aria-pressed=true]');
      case 'stop':
        cancel();
        if (review) return reset();
        result.message = '予定はそのままです。';
        return show('saved');
      case 'start': {
        if (!review || !fresh(review.version)) return reset();
        const before = structuredClone(data);
        if (!commit(review.plan, before)) return;
        review = undefined;
        note = '';
        show();
        break;
      }
      case 'undo': {
        if (!undo || !fresh(undo.version)) return reset();
        if (!commit(undo.plan)) return;
        if (result) {
          result.message = '予定だけ戻しました。';
          result.proposal = null;
          result.version = version();
        }
        show(result ? 'saved' : 'work');
        break;
      }
      case 'accept': return applyReport(true);
      case 'keep':
        result.proposal = null;
        result.message = '予定はそのままです。';
        return show('saved');
      case 'minutes':
        return smallEdit('残り時間（分）', result.minutes ?? 30, 480, n => {
          result.corrected = true;
          result.minutes = n;
          result.complete = false;
          applyReport();
        });
      case 'step': {
        const last = taskReports(task)[0];
        const field = last ? 'next' : 'step';
        const owner = field === 'next' ? last : data.timing[task.key];
        if (!owner) return;
        const old = owner[field];
        return smallEdit('次の一手', stepText(task), null, value => {
          const manual = owner.manualNext;
          owner[field] = value;
          if (field === 'next') owner.manualNext = true;
          if (!stash()) {
            owner[field] = old;
            if (field === 'next') owner.manualNext = manual;
            return fail();
          }
          // Undo concerns time only. Carry a subsequent manual instruction
          // across any schedule snapshot that still owns this task.
          for (const snapshot of [result?.base, undo?.plan]) {
            if (field === 'step' && snapshot?.timing?.[task.key]) snapshot.timing[task.key].step = value;
          }
          if (review) review.version = version();
          if (result) result.version = version();
          if (undo) undo.version = version();
          show(result ? 'saved' : 'work');
        });
      }
      case 'edit':
        if (!result || !fresh(result.version)) return reset();
        editing = result;
        return show('correct', 'textarea');
      case 'cancel-edit':
        editing = undefined;
        return show('saved');
    }
  }

  function replaceReport(task, text) {
    const r = editing;
    if (!r || !fresh(r.version) || task.reports.at(-1) !== r.report) return reset();
    const old = structuredClone(data);
    const prior = task.reports.pop();
    const report = { ...prior, text, next: prior.manualNext ? prior.next : undefined };
    task.reports.push(report);
    setSchedule(r.base);
    if (!stash()) {
      setSchedule(old);
      data.journal.entries = old.journal.entries;
      task.reports.splice(-1, 1, prior);
      return fail();
    }
    clear();
    sync();
    analyze(task, report);
  }

  window.addEventListener('todo-updated', () => {
    if (writing || home.hidden || !$('#time-editor')) return;
    if ($('#time-editor').open) reset();
  });
  function bind() {
    const form = $('#plan-note');
    if (form) {
      form.oninput = () => { note = form.querySelector('input').value; };
      form.onsubmit = e => { e.preventDefault(); plan(); };
    }
  }
  return {
    clear, analyze, summary, annotated, timeline, click, planning, bind, replaceReport, stepView, stepText, prepareMorning, morningPreview,
    editValue: () => editing?.report.text, hasUndo: () => undo && fresh(undo.version),
    get planButton() {
      return review?.morning && !job ? action('start', 'この予定で始める@ArrowRight[14]@', 'home-primary')
        : action('plan', '@ListPlus[15]@今日を組む', 'home-primary');
    },
    fixedButton: action('fixed', '@CalendarClock[14]@固定予定'),
    canComplete: () => result?.complete,
    undoButton: action('undo', '@Undo2[14]@予定を戻す'),
  };
}
