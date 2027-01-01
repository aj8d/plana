import { $, detail, overview } from './layout.js';
import { deadlineLabel } from './dates.js';
import {
  childrenOf,
  data,
  defaultLevels,
  down,
  entry,
  html,
  isGoal,
  insertTask,
  newChild,
  notifyDay,
  palette,
  projectName,
  projects,
  states,
  reaches,
  rootTask,
  stash,
  tallies,
} from './tasks.js';
import { stopShift } from './slide.js';
import { renderReports } from './reports.js';
import { openCalendar, saveDeadline } from './range.js';
import {
  byId,
  card,
  dot,
  loadProject,
  mode,
  model,
  position,
  project,
  rebuildTree,
  revealNode,
  selected,
  shade,
} from './graph.js';

// Editing is always live. Only a new name, an irreversible action or a choice
// affecting more than one task needs its own confirmation.
const shelf = $('#shelf');
const iconButton = (id, label, icon, extra = '') =>
  '<button type="button" ' +
  (id ? 'id="' + id + '" ' : '') +
  'class="mini ' +
  extra +
  '" title="' +
  html(label) +
  '" aria-label="' +
  html(label) +
  '">' +
  icon +
  '</button>';
const closeIcon = () => iconButton('', '閉じる', '@X[16]@', 'close');
const circle = (t) => (t.done ? '@CircleCheck[17]@' : '@Circle[17]@');
const ed = (s) => detail.querySelector(s);
const click = (sel, cb) => {
  const el = ed(sel);
  if (el) el.onclick = cb;
};
let currentEdit = null,
  returnTo = null,
  saveTimer,
  returnParent = null;
function isDraft() {
  return currentEdit && !currentEdit.key;
}
function saveTask() {
  if (isDraft()) return;
  if (stash()) return;
  const msg = $('#save-status');
  msg.hidden = false;
  msg.textContent = 'この画面を開いている間だけ変更を保持します。';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => (msg.hidden = true), 3000);
}
function quickToggle(t) {
  t.done = !t.done;
  saveTask();
  rebuildTree(t.id);
  notifyDay();
  card(selected)?.focus({ preventScroll: true });
}
function statusOf(t) {
  if (t.done) return 'done';
  return t.active || childrenOf(t).some((x) => statusOf(x) !== 'idle') ? 'active' : 'idle';
}
function openEditor(t, button) {
  stopShift();
  currentEdit = t;
  returnTo = button;
  returnParent = null;
  detail.className = 'editing';
  detail.style.setProperty(
    '--tone',
    t.pi === projects.indexOf(project) && byId(t.id) ? shade(byId(t.id)) : 'var(--main)',
  );
  renderEditor(t);
  detail.showModal();
  fitFields();
  position(button);
  if (isDraft()) ed('#new-child').focus();
}
function fitFields() {
  for (const a of detail.querySelectorAll('textarea')) {
    a.style.height = 'auto';
    a.style.height = Math.min(103, Math.max(21, a.scrollHeight)) + 'px';
  }
  if (!detail.open) return;
  const b = detail.getBoundingClientRect();
  if (b.bottom > innerHeight - 12) detail.style.top = Math.max(12, innerHeight - b.height - 12) + 'px';
}
function getTitle() {
  const title = ed('#todo-title');
  if (!title || !currentEdit) return;
  title.value = title.value.trim() || currentEdit.title;
  currentEdit.title = title.value;
}
function closeEditor() {
  if (isDraft()) {
    detail.setAttribute('aria-label', 'タスクの詳細');
    if (returnParent) {
      renderEditor(returnParent);
      returnParent = null;
      ed('#add-child').focus();
      return;
    }
    currentEdit = null;
    detail.close();
    returnTo?.focus({ preventScroll: true });
    return;
  }
  if (!currentEdit) {
    detail.close();
    return;
  }
  getTitle();
  const t = currentEdit,
    from = returnTo;
  currentEdit = null;
  saveTask();
  detail.close();
  const onTree = !overview.hidden && !mode;
  const targetId = t.bin ? entry(t.parent)?.id : t.id;
  rebuildTree(targetId, onTree && !t.bin);
  notifyDay();
  if (onTree) {
    const target = card(selected);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  } else if (from?.isConnected) from.focus({ preventScroll: true });
  else ($('.source:enabled') || $('.add-work'))?.focus({ preventScroll: true });
}
detail.addEventListener('cancel', (e) => {
  e.preventDefault();
  escapeEditor();
});
function escapeEditor() {
  if (ed('#extra-panel:not([hidden])')) {
    hidePanel();
    return;
  }
  if (ed('#report-compose:not([hidden])')) {
    ed('#report-cancel').click();
    return;
  }
  closeEditor();
}
detail.addEventListener('keydown', (e) => {
  if (e.isComposing) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    escapeEditor();
  }
  if (e.key === 'Enter' && !e.isComposing && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    if (isDraft()) addChild();
    else if (e.target.id === 'report-text') ed('#report-save').click();
    else closeEditor();
  }
});
for (const d of [detail, shelf])
  d.addEventListener('click', (e) => {
    if (e.target !== d) return;
    const b = d.getBoundingClientRect();
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) {
      if (d === detail) closeEditor();
      else d.close();
    }
  });
function meterLine(t) {
  const { pct, kids, done, value, total } = tallies(t);
  return (
    '<div class="live-progress" title="完了した重み ' +
    value +
    ' / ' +
    total +
    '"><span>' +
    html(t.title) +
    '</span>' +
    '<i class="meter"><span style="width:' +
    pct +
    '"></span></i><b>' +
    pct +
    '</b><small>' +
    done.length +
    ' / ' +
    kids.length +
    '</small></div>'
  );
}
function levelButtons(t) {
  return data.levels
    .map((level, i) => {
      const checked =
        t.level === i && t.weight === level.value && t.weightLabel === level.label && t.color === level.color;
      const scale =
        '<span class="strength" aria-hidden="true">' +
        [0, 1, 2].map((j) => '<i class="' + (j <= i ? 'lit-bar' : '') + '"></i>').join('') +
        '</span>';
      return (
        '<button data-weight="' +
        level.value +
        '" data-index="' +
        i +
        '" style="--level:' +
        level.color +
        '" title="' +
        html(level.label) +
        ' ' +
        level.value +
        '%" aria-pressed="' +
        checked +
        '">' +
        scale +
        '<span>' +
        html(level.label) +
        '</span><small>' +
        level.value +
        '%</small></button>'
      );
    })
    .join('');
}
function renderEditor(t) {
  currentEdit = t;
  const draft = isDraft(),
    goal = isGoal(t),
    inTree = t.pi >= 0,
    hasParent = !!t.parent,
    parent = entry(t.parent);
  const heading = draft
    ? '<span class="window-mark">@ListPlus[16]@</span>'
    : goal
      ? '<span class="window-mark">@Flag[15]@</span>'
      : iconButton('todo-done', t.done ? '未完了に戻す' : '完了にする', circle(t), 'window-mark');
  const draftLabel = isGoal(parent) ? 'タスクを追加' : '子タスクを追加';
  detail.setAttribute('aria-label', draft ? draftLabel : 'タスクの詳細');
  detail.innerHTML =
    '<div class="detail-head">' +
    heading +
    (draft
      ? '<input id="new-child" maxlength="160" aria-label="新しいタスク名" placeholder="' +
        (isGoal(parent) ? 'タスク名' : '子タスク名') +
        '" autocomplete="off" autofocus>'
      : '<input id="todo-title" maxlength="160" aria-label="' +
        (goal ? '目標名' : 'タスク名') +
        '" value="' +
        html(t.title) +
        '" autocomplete="off">') +
    (hasParent ? iconButton('pin-today', '今日の予定候補', '@ListTodo[16]@') : '') +
    closeIcon() +
    '</div>' +
    '<div class="crumbs">' +
    (draft
      ? '<span class="draft-parent" title="' +
        html(parent.title) +
        '">@CornerDownRight[13]@<span>' +
        html(parent.title) +
        '</span></span>'
      : hasParent
        ? '<button id="pick-parent" title="親タスクを変更">@FolderOpen[13]@<span>' +
          html(parent.title) +
          '</span>@ChevronDown[11]@</button>'
        : '<span>@FolderOpen[13]@' + html(projectName(t)) + '</span>') +
    '<button class="due" id="todo-due" aria-haspopup="dialog" aria-expanded="false" aria-controls="due-calendar">@CalendarDays[13]@<span></span></button>' +
    iconButton('clear-due', '期限を外す', '@X[11]@') +
    '</div>' +
    '<div class="edit-body window-content">' +
    '<div class="draft-text">@AlignLeft[15]@<textarea id="todo-aim" rows="1" maxlength="1000" aria-label="作業内容" placeholder="作業内容">' +
    html(t.aim) +
    '</textarea></div>' +
    '<div class="draft-text">@StickyNote[15]@<textarea id="todo-memo" rows="1" maxlength="2000" aria-label="メモ" placeholder="メモ">' +
    html(t.memo) +
    '</textarea></div>' +
    (hasParent && !draft
      ? '<button id="pick-before" title="前提タスクを変更">@GitPullRequest[14]@<span>前提</span><span class="prereqs"></span>@ChevronDown[11]@</button>'
      : '') +
    (goal
      ? ''
      : '<div class="level-area"><div class="level-tools"><div id="levels" role="group" aria-label="重み"></div>' +
        (draft ? '' : iconButton('edit-levels', '重みの設定', '@SlidersHorizontal[14]@')) +
        '</div><div id="weight-readout"></div></div>') +
    '<div id="parent-meter"></div></div>' +
    (draft
      ? '<div class="confirm-line"><button id="cancel-child">キャンセル</button>' +
        '<button id="save-child" disabled>追加@CornerDownLeft[13]@</button></div>'
      : '<div id="extra-panel" class="window-content" hidden></div>' +
        '<div id="edit-context"><section class="record-note" aria-label="作業報告"></section>' +
        (inTree ? '<div id="child-tasks"></div>' : '') +
        '</div>' +
        '<div class="edit-foot">' +
        (inTree ? '<button id="add-child">@Plus[15]@' + (goal ? 'タスク' : '子タスク') + '</button>' : '') +
        '<span id="progress-label"></span>' +
        (goal ? '' : iconButton('todo-remove', 'ゴミ箱へ移動', '@Trash2[15]@')) +
        '</div>');
  click('.close', closeEditor);
  click('#cancel-child', closeEditor);
  click('#save-child', addChild);
  click('#todo-done', () => complete(t));
  click('#todo-remove', () => removePrompt(t));
  click('#add-child', () => openChild(t));
  click('#pick-parent', () => pickParent(t));
  click('#pick-before', () => pickPrior(t));
  click('#edit-levels', () => customize(t));
  click('#pin-today', () => {
    t.day = !t.day;
    saveTask();
    updateEditor(t);
  });
  const title = ed(draft ? '#new-child' : '#todo-title');
  title.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      if (draft) return addChild();
      getTitle();
      title.blur();
    }
  };
  title.oninput = () => {
    if (draft) {
      ed('#save-child').disabled = !title.value.trim();
      return;
    }
    if (title.value.trim()) {
      t.title = title.value.trim();
      saveTask();
    }
  };
  title.onblur = getTitle;
  for (const k of ['aim', 'memo']) {
    const field = ed('#todo-' + k);
    field.value = t[k] || '';
    field.oninput = () => {
      t[k] = field.value;
      saveTask();
      fitFields();
    };
  }
  click('#todo-due', () => openCalendar(t));
  click('#clear-due', () => {
    saveDeadline(t, '', '');
    ed('#todo-due').focus();
  });
  if (!draft) {
    renderReports(t);
    renderChildren(t);
  }
  updateEditor(t);
  fitFields();
}
function updateDue(t) {
  const label = deadlineLabel(t);
  ed('.due span').textContent = label || '期限';
  ed('.due').title = label ? '期限を変更　' + label : '期限を設定';
  ed('.due').setAttribute('aria-label', label ? '期限　' + label : '期限');
  ed('#clear-due').hidden = !t.due;
  ed('.due').classList.toggle('has-date', !!t.due);
}
function updateEditor(t) {
  const state = statusOf(t),
    completeBtn = ed('#todo-done'),
    pin = ed('#pin-today');
  detail.classList.toggle('is-done', !!t.done);
  if (completeBtn) {
    completeBtn.setAttribute('aria-pressed', !!t.done);
    completeBtn.setAttribute('aria-label', (completeBtn.title = t.done ? '未完了に戻す' : '完了にする'));
    completeBtn.innerHTML = circle(t);
  }
  if (pin) {
    pin.setAttribute('aria-pressed', !!t.day && !t.done);
    pin.disabled = !!t.done;
    pin.setAttribute(
      'aria-label',
      (pin.title = t.done ? '完了済み' : t.day ? '今日の予定候補から外す' : '今日の予定候補に追加'),
    );
  }
  updateDue(t);
  if (!isDraft()) ed('#progress-label').innerHTML = dot(state) + states[state];
  const prior = ed('.prereqs');
  if (prior) {
    const refs = t.before.map(entry).filter(Boolean);
    prior.innerHTML = refs.length
      ? refs.map((n) => html(n.title) + (n.bin ? '（ゴミ箱）' : n.done ? ' ✓' : '')).join('、')
      : 'なし';
    prior.title = prior.textContent;
  }
  if (ed('#levels')) {
    ed('#levels').innerHTML = levelButtons(t);
    ed('#weight-readout').textContent = ed('#levels [aria-pressed=true]')
      ? ''
      : '設定中　' + t.weightLabel + ' ' + t.weight + '%';
    detail.querySelectorAll('#levels button').forEach(
      (b) =>
        (b.onclick = () => {
          const i = Number(b.dataset.index),
            w = data.levels[i];
          Object.assign(t, { level: i, weight: w.value, weightLabel: w.label, color: w.color });
          saveTask();
          updateEditor(t);
          ed('[data-index="' + i + '"]').focus({ preventScroll: true });
        }),
    );
  }
  ed('#parent-meter').innerHTML = !isDraft() && t.parent ? meterLine(entry(t.parent)) : '';
}
function renderChildren(t) {
  const section = ed('#child-tasks');
  if (!section) return;
  const kids = childrenOf(t);
  section.innerHTML =
    (kids.length ? meterLine(t) : '') +
    kids
      .map(
        (c) =>
          '<div class="child-line" data-key="' +
          c.key +
          '">' +
          iconButton(
            '',
            c.done ? '未完了に戻す' : '完了にする',
            circle(c),
            c.done ? 'child-done checked' : 'child-done',
          ) +
          '<button class="child-open" title="' +
          html(c.title) +
          '"><span>' +
          html(c.title) +
          '</span><small style="color:' +
          c.color +
          '">' +
          c.weight +
          '%</small>@ChevronRight[13]@</button></div>',
      )
      .join('');
  section.querySelectorAll('.child-line').forEach((row, i) => {
    row.querySelector('.child-open').onclick = () => {
      renderEditor(kids[i]);
      ed('#todo-title').focus();
    };
    row.querySelector('.child-done').onclick = () => complete(kids[i]);
  });
}
function openChild(parent, trigger) {
  const draft = newChild(parent);
  if (!detail.open) {
    openEditor(draft, trigger);
    return;
  }
  // The parent stays available on cancel, without sharing any editable fields.
  returnParent = parent;
  renderEditor(draft);
  ed('#new-child').focus();
}
function addChild() {
  if (!isDraft()) return;
  const field = ed('#new-child');
  if (!field.value.trim()) return field.focus();
  currentEdit.title = field.value.trim();
  currentEdit = insertTask(currentEdit);
  returnParent = null;
  detail.setAttribute('aria-label', 'タスクの詳細');
  closeEditor();
}
function hidePanel() {
  const panel = ed('#extra-panel');
  if (!panel) return;
  panel.hidden = true;
  panel.textContent = '';
  panel.dataset.kind = '';
  ed('#edit-context').hidden = false;
  ed('.edit-foot').hidden = false;
  fitFields();
}
function showPanel(kind, title, content) {
  const panel = ed('#extra-panel');
  if (!panel.hidden && panel.dataset.kind === kind) {
    hidePanel();
    return false;
  }
  panel.dataset.kind = kind;
  panel.innerHTML =
    '<div class="panel-head">' + title + iconButton('back-panel', '閉じる', '@X[13]@') + '</div>' + content;
  panel.hidden = false;
  ed('#edit-context').hidden = true;
  ed('.edit-foot').hidden = true;
  click('#back-panel', hidePanel);
  fitFields();
  return true;
}
function complete(t) {
  const kids = t.done ? [] : down(t).filter((c) => !c.done);
  const apply = (chosen) => {
    t.done = !t.done;
    for (const k of chosen) k.done = true;
    saveTask();
    hidePanel();
    renderChildren(currentEdit);
    updateEditor(currentEdit);
    fitFields();
  };
  if (!kids.length) {
    apply([]);
    return;
  }
  if (
    !showPanel(
      'complete',
      '子タスクも同時に完了しますか？',
      '<div class="multi-list">' +
        kids
          .map((c) => '<label><input type="checkbox" value="' + c.key + '">' + html(c.title) + '</label>')
          .join('') +
        '</div><div class="confirm-line"><button class="cancel">キャンセル</button><button id="confirm-done">完了</button></div>',
    )
  )
    return;
  click('.cancel', hidePanel);
  click('#confirm-done', () =>
    apply([...detail.querySelectorAll('.multi-list :checked')].map((c) => entry(c.value))),
  );
}
function removePrompt(t) {
  const rows = [t, ...down(t)];
  if (
    !showPanel(
      'remove',
      'ゴミ箱へ移動しますか？',
      '<div class="multi-list">' +
        rows.map((c) => '<div>' + html(c.title) + '</div>').join('') +
        '</div><div class="confirm-line"><button class="cancel">キャンセル</button><button class="danger" id="confirm-remove">' +
        rows.length +
        '件を移動</button></div>',
    )
  )
    return;
  click('.cancel', hidePanel);
  click('#confirm-remove', () => {
    const batch = ++data.serial;
    rows.forEach((c) => (c.bin = batch));
    closeEditor();
  });
}
function pickParent(t) {
  const omit = new Set([t, ...down(t)]);
  const opts = data.tasks.filter((c) => c.pi === t.pi && !c.bin && !omit.has(c) && !reaches(c, t.key));
  if (
    !showPanel(
      'parent',
      '親タスク',
      '<div class="multi-list">' +
        opts
          .map(
            (c) =>
              '<button class="parent-choice" aria-pressed="' +
              (t.parent === c.key) +
              '">' +
              (isGoal(c) ? '@Flag[14]@' : '@CornerDownRight[14]@') +
              '<span>' +
              html(c.title) +
              '</span>' +
              (t.parent === c.key ? '@Check[13]@' : '') +
              '</button>',
          )
          .join('') +
        '</div>',
    )
  )
    return;
  detail.querySelectorAll('.parent-choice').forEach(
    (b, i) =>
      (b.onclick = () => {
        t.parent = opts[i].key;
        saveTask();
        renderEditor(t);
        ed('#pick-parent').focus();
      }),
  );
}
function pickPrior(t) {
  const opts = data.tasks.filter(
    (c) =>
      c.pi === t.pi && !isGoal(c) && c !== t && (t.before.includes(c.key) || (!c.bin && !reaches(c, t.key))),
  );
  if (
    !showPanel(
      'prior',
      '前提タスク',
      '<div class="multi-list">' +
        (opts
          .map(
            (c) =>
              '<label><input type="checkbox" value="' +
              c.key +
              '" ' +
              (t.before.includes(c.key) ? 'checked' : '') +
              '>' +
              html(c.title) +
              (c.bin ? '（ゴミ箱）' : '') +
              '</label>',
          )
          .join('') || '<div>選べるタスクはありません</div>') +
        '</div>',
    )
  )
    return;
  ed('.multi-list').onchange = () => {
    t.before = [...detail.querySelectorAll('.multi-list :checked')].map((el) => el.value);
    saveTask();
    updateEditor(t);
  };
}
function customize(t) {
  if (
    !showPanel(
      'weights',
      '重みの設定',
      '<div class="custom-list">' +
        data.levels
          .map(
            (w, i) =>
              '<div class="custom-level">' +
              '<button title="色を変更" aria-label="' +
              (i + 1) +
              '番目の色を変更" style="--level:' +
              w.color +
              '"><i></i></button>' +
              '<input type="text" aria-label="' +
              (i + 1) +
              '番目の名称" maxlength="20" value="' +
              html(w.label) +
              '"><input type="number" required aria-label="' +
              (i + 1) +
              '番目の重み" min="0" step="any" value="' +
              w.value +
              '">%</div>',
          )
          .join('') +
        '</div><div class="confirm-line"><button id="weights-reset">初期値</button><button id="apply-weights">設定を保存</button></div>',
    )
  )
    return;
  const lines = [...detail.querySelectorAll('.custom-level')];
  for (const row of lines) {
    const chip = row.querySelector('button');
    chip.onclick = () =>
      chip.style.setProperty(
        '--level',
        palette[(palette.indexOf(chip.style.getPropertyValue('--level').trim()) + 1) % palette.length],
      );
  }
  click('#weights-reset', () =>
    lines.forEach((row, i) => {
      const w = defaultLevels[i];
      row.querySelector('button').style.setProperty('--level', w.color);
      row.querySelector('[type=text]').value = w.label;
      row.querySelector('[type=number]').value = w.value;
    }),
  );
  click('#apply-weights', () => {
    const next = [];
    for (const row of lines) {
      const label = row.querySelector('[type=text]'),
        number = row.querySelector('[type=number]');
      if (!label.value.trim()) {
        label.focus();
        return;
      }
      if (!number.reportValidity() || !Number.isFinite(+number.value)) {
        number.focus();
        return;
      }
      next.push({
        label: label.value.trim(),
        value: +number.value,
        color: row.querySelector('button').style.getPropertyValue('--level').trim(),
      });
    }
    data.levels = next;
    saveTask();
    hidePanel();
    updateEditor(t);
    ed('#edit-levels').focus();
  });
}
function openShelf(kind) {
  const trash = kind === 'trash';
  const title = trash ? 'ゴミ箱' : '完了タスク';
  shelf.innerHTML =
    '<div class="detail-head"><span class="window-mark">' +
    (trash ? '@Trash2[15]@' : '@CircleCheck[16]@') +
    '</span><h2 id="shelf-title">' +
    title +
    '</h2>' +
    closeIcon() +
    '</div>' +
    '<div class="shelf-content window-content"><div class="search">@Search[14]@<input type="search" placeholder="検索" aria-label="' +
    title +
    'を検索"></div><div id="stored-items"></div></div>';
  shelf.querySelector('.close').onclick = () => shelf.close();
  const search = shelf.querySelector('input'),
    host = shelf.querySelector('#stored-items');
  function populate() {
    const query = search.value.toLowerCase().trim();
    const matches = (t) => (t.title + ' ' + projectName(t)).toLowerCase().includes(query);
    const rows = data.tasks.filter((t) => !isGoal(t) && (trash ? t.bin : t.done && !t.bin));
    const groups = trash
      ? [...new Set(rows.map((t) => t.bin))]
          .sort((a, b) => b - a)
          .map((id) => rows.filter((t) => t.bin === id))
      : rows.sort((a, b) => (b.doneOn || '').localeCompare(a.doneOn || '')).map((t) => [t]);
    const shown = groups.filter((g) => g.some(matches));
    host.innerHTML =
      shown
        .map((g) => {
          const t = g.find((c) => entry(c.parent)?.bin !== c.bin) || g[0];
          const full = g.map((c) => c.title).join('、');
          return (
            '<div class="saved-item"><button class="saved-label" title="' +
            html(full) +
            '" ' +
            (trash ? 'disabled' : '') +
            '><span>' +
            html(t.title) +
            (g.length > 1 ? ' ほか' + (g.length - 1) + '件' : '') +
            '</span><small>' +
            html(projectName(t)) +
            (!trash && t.doneOn ? ' ・ ' + html(t.doneOn.replaceAll('-', '/')) : '') +
            (g.length > 1
              ? ' ・ ' +
                html(
                  g
                    .filter((c) => c !== t)
                    .map((c) => c.title)
                    .join('、'),
                )
              : '') +
            '</small></button>' +
            '<button class="restore-task">@Undo2[13]@' +
            (trash ? '復元' : '未完了に戻す') +
            '</button>' +
            (trash ? iconButton('', '完全に削除', '@Trash2[14]@', 'purge') : '') +
            '</div>'
          );
        })
        .join('') ||
      '<p>' +
        (query ? '一致するタスクがありません' : trash ? 'ゴミ箱は空です' : '完了したタスクはありません') +
        '</p>';
    host.querySelectorAll('.saved-item').forEach((row, i) => {
      const batch = shown[i],
        t = batch[0];
      if (!trash)
        row.querySelector('.saved-label').onclick = () => {
          shelf.close();
          if (t.pi >= 0) loadProject(t.pi);
          if (t.pi >= 0) revealNode(byId(t.id));
          const a = t.pi < 0 ? $('#open-done') : card(byId(t.id));
          a.scrollIntoView({ block: 'nearest', inline: 'nearest' });
          openEditor(t, a);
        };
      function question(purge, accept) {
        const count = batch.length + '件';
        const brief = purge ? '完全に削除しますか？' : 'まとめて復元しますか？';
        const warning = purge ? '<small>この操作は取り消せません。</small>' : '';
        row.className = 'shelf-check';
        row.innerHTML =
          '<strong>' +
          brief +
          '</strong><div class="multi-list">' +
          batch.map((q) => '<div>' + html(q.title) + '</div>').join('') +
          '</div>' +
          warning +
          '<div class="confirm-line"><button>キャンセル</button><button class="accept-batch ' +
          (purge ? 'danger' : '') +
          '">' +
          count +
          (purge ? 'を削除' : 'を復元') +
          '</button></div>';
        const cancel = row.querySelector('.confirm-line button');
        cancel.onclick = () => {
          populate();
          search.focus();
        };
        cancel.focus();
        row.querySelector('.accept-batch').onclick = accept;
      }
      const restore = () => {
        if (trash) recover(t.bin);
        else {
          t.done = false;
          saveTask();
          rebuildTree();
          notifyDay();
        }
        populate();
        search.focus();
      };
      row.querySelector('.restore-task').onclick = () =>
        batch.length > 1 ? question(false, restore) : restore();
      if (trash)
        row.querySelector('.purge').onclick = () =>
          question(true, () => {
            const ids = new Set(batch.map((c) => c.key));
            data.tasks = data.tasks.filter((c) => !ids.has(c.key));
            for (const group of data.groups) group.ids = group.ids.filter((key) => !ids.has(key));
            for (const c of data.tasks) {
              if (ids.has(c.parent)) c.parent = rootTask(c.pi)?.key || null;
              c.before = c.before.filter((k) => !ids.has(k));
            }
            saveTask();
            rebuildTree();
            notifyDay();
            populate();
            search.focus();
          });
    });
  }
  search.oninput = populate;
  populate();
  shelf.showModal();
  search.focus();
}
$('#open-done').onclick = () => openShelf('done');
$('#open-trash').onclick = () => openShelf('trash');
$('#new-phase').onclick = (event) => openChild(model.root.rec, event.currentTarget);

function recover(batch) {
  const rows = data.tasks.filter((t) => t.bin === batch);
  for (const t of rows) {
    if (entry(t.parent)?.bin && entry(t.parent).bin !== batch) t.parent = rootTask(t.pi)?.key ?? null;
    delete t.bin;
  }
  saveTask();
  rebuildTree();
  notifyDay();
}

export {
  click,
  currentEdit,
  ed,
  fitFields,
  iconButton,
  openChild,
  openEditor,
  quickToggle,
  saveTask,
  shelf,
  updateDue,
};
