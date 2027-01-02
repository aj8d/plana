import './settings.css';
import { $ } from './layout.js';
import { planner } from './session.ts';
import { editWeights } from './weights.js';

const dialog = $('#settings');
const options = $('#planner-options');
const summary = $('#local-data');
const prompt = $('#reset-prompt');
const error = prompt.querySelector('[role=alert]');
const cancel = $('#cancel-reset');
const reset = $('#confirm-reset');
const { data } = planner;

options.innerHTML = `
  <div id="preferences" class="window-content">
    <div class="pref-row" role="radiogroup" aria-labelledby="start-label">
      <span id="start-label">起動時の画面</span>
      <div class="start-options">
        <label><input type="radio" name="start-page" value="day">@ListTodo[14]@今日の予定</label>
        <label><input type="radio" name="start-page" value="home">@House[14]@ホーム</label>
      </div>
    </div>
    <div class="pref-home" role="group" aria-labelledby="pref-home-title">
      <div id="pref-home-title">ホーム</div>
      <label class="pref-row">前回の報告を表示<input class="pref-switch" id="show-last" type="checkbox"></label>
      <div class="pref-row">
        <label for="check-in-enabled">進捗確認</label>
        <div id="check-in-period" hidden>
          <input id="check-in-minutes" aria-label="確認間隔（分）" type="number" min="1" max="240" required value="30">分ごと
        </div>
        <input class="pref-switch" id="check-in-enabled" type="checkbox">
      </div>
    </div>
    <button type="button" class="pref-row" id="settings-weights">
      重みの設定<span class="weight-colors" aria-hidden="true"></span>@ChevronRight[14]@
    </button>
    ${planner.logout ? '<button type="button" class="pref-row" id="account-logout">ログアウト@LogOut[14]@</button>' : ''}
  </div>
  <section id="settings-levels" class="window-content" aria-label="重みの設定" hidden>
    <div class="panel-head"><button type="button" id="leave-weights" aria-label="設定に戻る">@ArrowLeft[14]@重みの設定</button></div>
    <div class="custom-list"></div>
    <div class="confirm-line">
      <button type="button" class="add-weight" aria-label="重みを追加" title="重みを追加">@Plus[16]@</button>
      <button type="button" class="weights-reset">初期値</button>
      <button type="button" class="apply-weights">設定を保存</button>
    </div>
  </section>
  <p id="preference-error" role="alert" hidden></p>
`;

const preferences = $('#preferences');
const message = $('#preference-error');
const showLast = $('#show-last');
const checkIn = $('#check-in-enabled');
const minutes = $('#check-in-minutes');
const levels = $('#settings-levels');
const weights = $('#settings-weights');

$('#account-logout')?.addEventListener('click', async () => {
  try { await planner.logout(); }
  catch {
    message.textContent = 'ログアウトできませんでした。もう一度お試しください。';
    message.hidden = false;
  }
});

function syncPreferences() {
  const { startPage, showLastReport, checkInMinutes } = data.preferences || {};
  const page = startPage === 'home' ? 'home' : 'day';
  preferences.querySelector('input[value="' + page + '"]').checked = true;
  showLast.checked = showLastReport !== false;
  checkIn.checked = Number.isInteger(checkInMinutes) && checkInMinutes >= 1 && checkInMinutes <= 240;
  $('#check-in-period').hidden = !checkIn.checked;
  if (checkIn.checked) minutes.value = checkInMinutes;
  else if (!minutes.validity.valid) minutes.value = 30;
  const colors = data.levels.slice().sort((a, b) => a.value - b.value).map(level => {
    const dot = document.createElement('i');
    dot.style.background = level.color;
    return dot;
  });
  weights.querySelector('.weight-colors').replaceChildren(...colors);
}

// Publish settings to the live model only once the current planner has been saved.
function saveOptions(changes) {
  try {
    planner.save({ ...data, ...changes });
  } catch (reason) {
    message.textContent = reason instanceof DOMException
      ? '設定を保存できませんでした。ブラウザの保存設定や空き容量を確認してください。'
      : reason.message;
    message.hidden = false;
    syncPreferences();
    return false;
  }
  Object.assign(data, changes);
  message.hidden = true;
  syncPreferences();
  window.dispatchEvent(new Event('preferences-changed'));
  return true;
}

preferences.onchange = () => {
  if (checkIn.checked && !minutes.validity.valid) {
    message.textContent = '確認間隔は1〜240分の整数で入力してください。';
    message.hidden = false;
    syncPreferences();
    return;
  }
  saveOptions({ preferences: {
    startPage: preferences.querySelector('input[name=start-page]:checked').value,
    showLastReport: showLast.checked,
    checkInMinutes: checkIn.checked ? minutes.valueAsNumber : 0,
  } });
};
minutes.onkeydown = event => {
  if (event.key === 'Enter') minutes.blur();
};

function showOptions() {
  preferences.hidden = false;
  levels.hidden = true;
  levels.querySelector('.custom-list').replaceChildren();
  summary.parentElement.hidden = false;
  message.hidden = true;
}
function leaveWeights() {
  showOptions();
  weights.focus();
}
weights.onclick = () => {
  preferences.hidden = true;
  levels.hidden = false;
  summary.parentElement.hidden = true;
  message.hidden = true;
  editWeights(levels, next => {
    if (saveOptions({ levels: next })) leaveWeights();
  });
};
$('#leave-weights').onclick = leaveWeights;
dialog.oncancel = event => {
  if (levels.hidden) return;
  event.preventDefault();
  leaveWeights();
};

$('[aria-controls=settings]').onclick = () => {
  const tasks = data.tasks;
  const goals = tasks.filter(t => t.id === 'root').length;
  const reports = tasks.reduce((sum, task) => sum + (task.reports?.length ?? 0), 0);
  summary.querySelector('small').textContent =
    '目標 ' + goals + '件　タスク ' + (tasks.length - goals) + '件　報告 ' + reports + '件';
  options.hidden = false;
  showOptions();
  syncPreferences();
  summary.hidden = false;
  prompt.hidden = true;
  error.hidden = true;
  dialog.showModal();
};
dialog.querySelector('.mini').onclick = () => dialog.close();
dialog.onkeydown = event => event.stopPropagation();
$('#request-reset').onclick = () => {
  options.hidden = true;
  summary.hidden = true;
  prompt.hidden = false;
  cancel.focus();
};
cancel.onclick = () => dialog.close();
reset.onclick = () => {
  try {
    planner.reset();
  } catch (reason) {
    error.textContent = reason instanceof DOMException
      ? '削除できませんでした。ブラウザの保存設定を確認してください。'
      : reason.message;
    error.hidden = false;
    return;
  }
  location.replace('/');
};
