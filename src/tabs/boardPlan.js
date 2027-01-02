import { data, notifyDay, stash } from './tasks.js';
import { localToday } from './dates.js';
import { minutesOfDay, schedule } from './timePlan.ts';
import { unassignedCandidates, proposeDay } from './dayProposal.ts';
import { suggestDay } from './assistantNano.ts';
import { $ } from './layout.js';

// Other screens keep references to the live task objects and the groups array.
function copySchedule(source) {
  data.groups.splice(0, data.groups.length, ...structuredClone(source.groups));
  data.timing = structuredClone(source.timing);
  data.dayTemplate = structuredClone(source.dayTemplate);
  data.tasks.forEach((task, i) => { task.day = source.tasks[i].day; });
}

export function boardPlan(showBoard) {
  const opener = $('#compose-day');
  const form = $('#day-conditions');
  const note = form.querySelector('input');
  const submit = form.querySelector('button[type=submit]');
  const message = $('#board-plan-message');
  const review = $('#board-review');
  const apply = $('#accept-board');
  const undo = $('#undo-board');
  let request, draft, previous, version;
  const fresh = () => data.journal.day === localToday() && version === JSON.stringify(data);

  function status(text = '') {
    message.textContent = text;
    message.hidden = !text;
  }
  function busy(active) {
    note.readOnly = active;
    submit.disabled = active;
    form.setAttribute('aria-busy', active);
    $('#stop-board').hidden = !active;
    submit.hidden = active;
  }
  function reset() {
    request?.abort();
    request = previous = version = undefined;
    busy(false);
    form.hidden = review.hidden = undo.hidden = true;
    opener.hidden = false;
    opener.setAttribute('aria-expanded', 'false');
    status();
    if (draft) {
      draft = undefined;
      showBoard(data);
    }
  }
  function cancel() {
    reset();
    opener.focus({ preventScroll: true });
  }
  function compose() {
    reset();
    form.hidden = false;
    opener.setAttribute('aria-expanded', 'true');
    note.focus();
  }
  opener.onclick = () => form.hidden ? compose() : cancel();
  $('#cancel-board').onclick = cancel;
  $('#discard-board').onclick = cancel;
  $('#revise-board').onclick = compose;
  $('#stop-board').onclick = compose;
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (request) return;
    const controller = request = new AbortController();
    version = JSON.stringify(data);
    const items = unassignedCandidates(data);
    const now = minutesOfDay();
    status();
    busy(true);
    $('#stop-board').focus({ preventScroll: true });
    let suggestion;
    try {
      suggestion = await suggestDay({
        note: note.value.trim(), items, now, groups: data.groups, fixed: data.fixed ?? [],
      }, controller.signal);
    } catch {
      if (controller.signal.aborted) return;
      status('案を作れませんでした。入力は残っています。');
    } finally {
      if (request === controller) {
        request = undefined;
        busy(false);
      }
    }
    if (controller.signal.aborted) return;
    if (!suggestion) return note.focus();
    // An editor may already hold a reference to a live slot. Don't replace it
    // underneath an edit or a drag even when it hasn't been saved yet.
    if (!fresh() || document.querySelector('dialog[open],.day.dragging')) {
      return status('予定を確認してから、もう一度お試しください。');
    }
    let result;
    try {
      result = proposeDay(data, suggestion, now);
    } catch (error) {
      status(error.message);
      return note.focus();
    }
    if (!suggestion.slots.length && suggestion.items.length === result.skipped.length) {
      status('追加できる予定はありません。');
      return note.focus();
    }
    draft = result.plan;
    form.hidden = opener.hidden = true;
    review.hidden = false;
    showBoard(draft);
    if (result.skipped.length) status('時間帯に収まらなかった作業が' + result.skipped.length + '件あります。');
    $('#discard-board').focus({ preventScroll: true });
  };

  function save(plan) {
    if (!fresh()) {
      reset();
      status('予定が変わったため、変更しませんでした。');
      return;
    }
    const before = structuredClone(data);
    copySchedule(plan);
    if (!stash()) {
      copySchedule(before);
      data.journal.entries = before.journal.entries;
      if (!draft) showBoard(data);
      status('保存できませんでした。予定は元のままです。');
      return;
    }
    draft = undefined;
    reset();
    showBoard(data);
    notifyDay();
    return before;
  }
  apply.onclick = () => {
    if (!draft) return;
    const untimed = new Set(schedule(data).filter(r => r.start === null).map(r => r.task.key));
    const conflict = schedule(draft).find(r => r.start === null && !untimed.has(r.task.key));
    if (conflict) return status('「' + conflict.task.title + '」が時間帯に収まりません。');
    const before = save(draft);
    if (!before) return;
    previous = before;
    version = JSON.stringify(data);
    undo.hidden = false;
    undo.focus({ preventScroll: true });
  };
  undo.onclick = () => {
    if (previous && save(previous)) opener.focus({ preventScroll: true });
  };
  function changed() {
    if (previous && !fresh()) reset();
    if (draft) status();
  }
  return {
    changed,
    leave() {
      reset();
      note.value = '';
    },
    escape() {
      if (form.hidden && review.hidden) return;
      cancel();
    },
  };
}
