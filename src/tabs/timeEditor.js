import { localToday } from './dates.js';
import { data, html, notifyDay, stash } from './tasks.js';
import { clock, schedule } from './timePlan.ts';
import './timeEditor.css';

// Shared by Home and Today. Neither tab should need to be visible behind it.
const dialog = document.createElement('dialog');
dialog.id = 'time-editor';
dialog.setAttribute('aria-labelledby', 'time-heading');
document.body.append(dialog);
const find = selector => dialog.querySelector(selector);
dialog.onclick = event => {
  if (event.target !== dialog) return;
  const box = dialog.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom)
    dialog.close();
};
window.addEventListener('day-changed', () => dialog.close());

function error(message, field) {
  find('.time-error').textContent = message;
  field?.focus();
}

function editor(trigger, title, content, read, previewSave) {
  dialog.innerHTML = `<form novalidate>
    <div class="time-heading">
      <span class="window-mark">@Clock3[15]@</span><h2 id="time-heading">${html(title)}</h2>
      <button type="button" class="time-close" aria-label="閉じる">@X[15]@</button>
    </div>
    <div class="window-content time-controls">${content}</div>
    <p role="alert" class="time-error"></p>
    <div class="time-footer"><span class="time-preview"></span><button type="submit" class="time-save">${previewSave ? '案に反映' : '保存'}</button></div>
  </form>`;
  const day = data.journal.day;
  find('.time-close').onclick = () => dialog.close();
  find('form').oninput = () => error('');
  find('form').onsubmit = event => {
    event.preventDefault();
    if (day !== data.journal.day || day !== localToday()) return error('日付が変わりました。開き直してください。');
    const change = read();
    if (!change) return;
    if (previewSave) {
      previewSave(change);
      dialog.close();
      return;
    }
    const previous = { timing: data.timing, fixed: data.fixed };
    const entries = data.journal.entries[day];
    Object.assign(data, change);
    if (!stash()) {
      Object.assign(data, previous);
      data.journal.entries[day] = entries;
      return error('保存できませんでした。入力は残っています。');
    }
    notifyDay();
    dialog.close();
  };
  dialog.showModal();
  function position() {
    const box = trigger.getBoundingClientRect();
    const left = Math.max(12, Math.min(innerWidth - dialog.offsetWidth - 12, box.left));
    const top = Math.max(12, Math.min(innerHeight - dialog.offsetHeight - 12, box.bottom + 7));
    dialog.style.left = left + 'px';
    dialog.style.top = top + 'px';
  }
  // The list grows when an appointment is added, also from Home's footer.
  const observer = new ResizeObserver(position);
  observer.observe(dialog);
  window.addEventListener('resize', position);
  dialog.addEventListener('close', () => {
    observer.disconnect();
    window.removeEventListener('resize', position);
  }, { once: true });
  position();
}

// Accept typed clock times as well as 930 / 0930. Only the end can be 24:00.
function minute(input, end = false) {
  const text = input.value.trim().normalize('NFKC');
  if (end && /^24:?00$/.test(text)) return 1440;
  const match = /^([01]?\d|2[0-3]):?([0-5]\d)$/.exec(text);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function editTime(key, trigger, board = data, refresh) {
  const row = schedule(board).find(item => item.task.key === key);
  if (!row || dialog.open) return;
  const saved = board.timing?.[key];
  editor(trigger, row.task.title, `
    <div class="timing-row">
      <label>開始希望<input id="time-start" placeholder="自動" maxlength="5" inputmode="numeric" autocomplete="off"></label>
      <button class="clear-start" type="button" title="自動に戻す" aria-label="開始希望を外す">@X[12]@</button>
      <label>所要時間<input id="time-minutes" type="number" min="1" max="1440" step="1" required>分</label>
    </div>`, () => {
    if (start.value.trim() && minute(start) === null) return error('開始希望は 09:30 のように入力してください。', start);
    if (!minutes.validity.valid) return error('所要時間は1〜1440分の整数で入力してください。', minutes);
    return { timing: values() };
  }, board === data ? null : change => {
    board.timing = change.timing;
    refresh();
  });
  const start = find('#time-start');
  const minutes = find('#time-minutes');
  const clear = find('.clear-start');
  start.value = saved?.start == null ? '' : clock(saved.start);
  minutes.value = row.minutes;
  function values() {
    const next = { ...saved, minutes: minutes.valueAsNumber };
    if (start.value.trim()) next.start = minute(start);
    else delete next.start;
    return { ...board.timing, [key]: next };
  }
  function preview() {
    clear.hidden = !start.value;
    const line = find('.time-preview');
    line.textContent = '';
    if (!minutes.validity.valid || (start.value.trim() && minute(start) === null)) return;
    const item = schedule({ ...board, timing: values() }).find(item => item.task.key === key);
    if (!item) return;
    line.textContent = item.start !== null
      ? item.slot.name + '　' + clock(item.start) + ' – ' + clock(item.start + item.minutes)
      : item.slot.start ? '時間帯に収まりません' : '時間帯の時刻が未設定です';
  }
  clear.onclick = () => { start.value = ''; start.focus(); error(''); preview(); };
  start.oninput = minutes.oninput = preview;
  preview();
  start.select();
}

export function editFixed(trigger) {
  if (dialog.open) return;
  editor(trigger, '固定予定', '<div class="fixed-list"></div>', () => {
    const fixed = [];
    for (const row of dialog.querySelectorAll('.fixed-line')) {
      const [name, from, to] = row.querySelectorAll('input');
      const title = name.value.trim();
      const start = minute(from), end = minute(to, true);
      if (!title) return error('予定名を入力してください。', name);
      if (start === null || end === null)
        return error('時刻は 09:30 のように入力してください。', start === null ? from : to);
      if (end <= start) return error('終了は開始より後の時刻にしてください。', to);
      const conflict = fixed.find(item => item.start < end && start < item.end);
      if (conflict) return error('「' + conflict.title + '」と時間が重なっています。', from);
      fixed.push({ id: row.dataset.id, title, start, end });
    }
    return { fixed: fixed.sort((a, b) => a.start - b.start) };
  });
  const list = find('.fixed-list');
  function add(item) {
    const row = document.createElement('div');
    row.className = 'fixed-line';
    row.dataset.id = item?.id ?? crypto.getRandomValues(new Uint32Array(3)).join('-');
    row.innerHTML = `<input class="fixed-title" aria-label="予定名" placeholder="予定名" maxlength="100">
      <input class="fixed-start" aria-label="開始時刻" placeholder="開始" maxlength="5" inputmode="numeric">–
      <input class="fixed-end" aria-label="終了時刻" placeholder="終了" maxlength="5" inputmode="numeric">
      <button type="button" aria-label="固定予定を外す" title="外す">@Trash2[14]@</button>`;
    const [name, from, to] = row.querySelectorAll('input');
    if (item) {
      name.value = item.title;
      from.value = clock(item.start);
      to.value = clock(item.end);
    }
    row.querySelector('button').onclick = () => {
      row.remove();
      error('');
      button.focus();
    };
    list.append(row);
    return name;
  }
  const plus = find('.time-preview');
  plus.innerHTML = '<button type="button" class="fixed-add" aria-label="固定予定を追加">@Plus[15]@ 追加</button>';
  const button = plus.querySelector('button');
  button.onclick = () => { error(''); add().focus(); };
  if (data.fixed?.length) data.fixed.forEach(add);
  else add();
  find('.fixed-title').focus();
}
