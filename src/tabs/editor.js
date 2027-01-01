import { $, detail, overview } from './layout.js';
import { deadlineLabel } from './dates.js';
import {
  childrenOf,
  data,
  down,
  entry,
  html,
  isGoal,
  insertTask,
  newChild,
  notifyDay,
  projectName,
  projects,
  states,
  reaches,
  rootTask,
  stash,
  tallies,
} from './tasks.js';
import { stopShift } from './slide.js';
import { editWeights, showWeights } from './weights.js';
import { bindReports } from './reports.js';
import { openCalendar } from './range.js';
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
const iconButton = (name, label, icon, extra = '') =>
  '<button type="button" class="mini ' +
  [name, extra].filter(Boolean).join(' ') +
  '" title="' +
  html(label) +
  '" aria-label="' +
  html(label) +
  '">' +
  icon +
  '</button>';
const closeIcon = () => iconButton('', '閉じる', '@X[16]@', 'close');
const circle = (t) => (t.done ? '@CircleCheck[17]@' : '@Circle[17]@');
let primary = null,
  returnTo = null,
  saveTimer,
  returnParent = null;

function createEditor(task) {
  const root = document.createElement('section');
  root.className = 'task-editor';
  root.setAttribute('aria-label', task.title || '新しいタスク');
  const ed = (selector) => root.querySelector(selector);
  const click = (selector, handler) => {
    const el = ed(selector);
    if (el) el.onclick = handler;
  };
  const pane = { root, task, ed, click };
  renderEditor(pane);
  return pane;
}

function setEditor(task) {
  primary = createEditor(task);
  detail.replaceChildren(primary.root);
  const label = isGoal(entry(task.parent)) ? 'タスクを追加' : '子タスクを追加';
  detail.setAttribute('aria-label', task.key ? 'タスクの詳細' : label);
  fitFields();
}
function saveTask() {
  if (primary && !primary.task.key) return;
  if (stash()) return true;
  const msg = $('#save-status');
  msg.hidden = false;
  msg.textContent = 'この画面を開いている間だけ変更を保持します。';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => (msg.hidden = true), 3000);
  return false;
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
  returnTo = button;
  returnParent = null;
  detail.className = 'editing';
  detail.style.setProperty(
    '--tone',
    t.pi === projects.indexOf(project) && byId(t.id) ? shade(byId(t.id)) : 'var(--main)',
  );
  setEditor(t);
  detail.showModal();
  fitFields();
  position(button);
  if (!t.key) primary.ed('.new-child').focus();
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
function getTitle(pane) {
  const title = pane.ed('.todo-title');
  if (title) title.value = pane.task.title;
}
function closeEditor() {
  if (primary && !primary.task.key) {
    detail.setAttribute('aria-label', 'タスクの詳細');
    if (returnParent) {
      setEditor(returnParent);
      returnParent = null;
      primary.ed('.add-child').focus();
      return;
    }
    primary = null;
    detail.close();
    returnTo?.focus({ preventScroll: true });
    return;
  }
  if (!primary) {
    detail.close();
    return;
  }
  const t = primary.task,
    from = returnTo;
  primary = null;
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
  if (primary?.ed('.extra-panel:not([hidden])')) {
    hidePanel(primary);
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
    if (primary && !primary.task.key) addChild();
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
function renderEditor(pane) {
  const { task: t, root, ed, click } = pane;
  const draft = !t.key,
    goal = isGoal(t),
    inTree = t.pi >= 0,
    hasParent = !!t.parent,
    parent = entry(t.parent);
  const heading = draft
    ? '<span class="window-mark">@ListPlus[16]@</span>'
    : goal
      ? '<span class="window-mark">@Flag[15]@</span>'
      : iconButton('todo-done', t.done ? '未完了に戻す' : '完了にする', circle(t), 'window-mark');
  root.innerHTML =
    '<div class="detail-head">' +
    heading +
    (draft
      ? '<input class="new-child" maxlength="160" aria-label="新しいタスク名" placeholder="' +
        (isGoal(parent) ? 'タスク名' : '子タスク名') +
        '" autocomplete="off" autofocus>'
      : '<input class="todo-title" maxlength="160" aria-label="' +
        (goal ? '目標名' : 'タスク名') +
        '" value="' +
        html(t.title) +
        '" autocomplete="off">') +
    (draft
      ? ''
      : '<button type="button" class="mini report-toggle" aria-haspopup="dialog" aria-controls="report-panel" aria-expanded="false">@MessageCircle[17]@<span aria-hidden="true"></span></button>') +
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
        ? '<button class="pick-parent" title="親タスクを変更">@FolderOpen[13]@<span>' +
          html(parent.title) +
          '</span>@ChevronDown[11]@</button>'
        : '<span>@FolderOpen[13]@' + html(projectName(t)) + '</span>') +
    '<button class="due todo-due" aria-haspopup="dialog" aria-expanded="false" aria-controls="due-calendar">@CalendarDays[13]@<span></span></button>' +
    iconButton('clear-due', '期限を外す', '@X[11]@') +
    '</div>' +
    '<div class="edit-body window-content">' +
    '<div class="draft-text">@StickyNote[15]@<textarea class="todo-memo" rows="1" maxlength="4000" aria-label="メモ" placeholder="メモ"></textarea></div>' +
    (hasParent && !draft
      ? '<button class="pick-before" title="前提タスクを変更">@GitPullRequest[14]@<span>前提</span><span class="prereqs"></span>@ChevronDown[11]@</button>'
      : '') +
    (goal
      ? ''
      : '<div class="level-area"><div class="level-tools">重み' +
        (draft ? '' : iconButton('edit-levels', '重みの設定', '@SlidersHorizontal[14]@')) +
        '</div><div class="levels" role="group" aria-label="重み"></div><div class="weight-readout"></div></div>') +
    '<div class="parent-meter"></div></div>' +
    (draft
      ? '<div class="confirm-line"><button class="cancel-child">キャンセル</button>' +
        '<button class="save-child" disabled>追加@CornerDownLeft[13]@</button></div>'
      : '<div class="extra-panel window-content" hidden></div>' +
        '<div class="edit-context">' +
        (inTree ? '<div class="child-tasks"></div>' : '') +
        '</div>' +
        '<div class="edit-foot">' +
        (inTree ? '<button class="add-child">@Plus[15]@' + (goal ? 'タスク' : '子タスク') + '</button>' : '') +
        '<span class="progress-label"></span>' +
        (goal ? '' : iconButton('todo-remove', 'ゴミ箱へ移動', '@Trash2[15]@')) +
        '</div>');
  click('.close', closeEditor);
  click('.cancel-child', closeEditor);
  click('.save-child', addChild);
  click('.todo-done', () => complete(pane, t));
  click('.todo-remove', () => removePrompt(pane));
  click('.add-child', () => openChild(t));
  click('.pick-parent', () => pickParent(pane));
  click('.pick-before', () => pickPrior(pane));
  click('.edit-levels', () => customize(pane));
  click('.pin-today', () => {
    t.day = !t.day;
    saveTask();
    updateEditor(pane);
  });
  const title = ed(draft ? '.new-child' : '.todo-title');
  title.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      if (draft) return addChild();
      title.blur();
    }
  };
  title.oninput = () => {
    if (draft) {
      ed('.save-child').disabled = !title.value.trim();
      return;
    }
    if (title.value.trim()) {
      t.title = title.value.trim();
      root.setAttribute('aria-label', t.title);
      saveTask();
    }
  };
  title.onblur = () => getTitle(pane);
  const memo = ed('.todo-memo');
  memo.value = t.memo;
  memo.oninput = () => {
    t.memo = memo.value;
    saveTask();
    fitFields();
  };
  function saveDeadline(start, end) {
    t.startDate = start === end ? '' : start;
    t.due = end;
    saveTask();
    updateDue(pane);
  }
  click('.todo-due', (event) => openCalendar(t, event.currentTarget, saveDeadline));
  click('.clear-due', () => {
    saveDeadline('', '');
    ed('.todo-due').focus();
  });
  if (!draft) {
    bindReports(t, ed('.report-toggle'), saveTask);
    renderChildren(pane);
  }
  updateEditor(pane);
}
function updateDue({ task: t, ed }) {
  const label = deadlineLabel(t);
  ed('.due span').textContent = label || '期限';
  ed('.due').title = label ? '期限を変更　' + label : '期限を設定';
  ed('.due').setAttribute('aria-label', label ? '期限　' + label : '期限');
  ed('.clear-due').hidden = !t.due;
  ed('.due').classList.toggle('has-date', !!t.due);
}
function updateEditor(pane) {
  const { task: t, root, ed } = pane;
  const state = statusOf(t),
    completeBtn = ed('.todo-done'),
    pin = ed('.pin-today');
  root.classList.toggle('is-done', !!t.done);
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
  updateDue(pane);
  if (t.key) ed('.progress-label').innerHTML = dot(state) + states[state];
  const prior = ed('.prereqs');
  if (prior) {
    const refs = t.before.map(entry).filter(Boolean);
    prior.innerHTML = refs.length
      ? refs.map((n) => html(n.title) + (n.bin ? '（ゴミ箱）' : n.done ? ' ✓' : '')).join('、')
      : 'なし';
    prior.title = prior.textContent;
  }
  if (ed('.levels')) {
    showWeights(ed('.levels'), t, () => {
      saveTask();
      updateEditor(pane);
    });
  }
  ed('.parent-meter').innerHTML = t.key && t.parent ? meterLine(entry(t.parent)) : '';
}
function renderChildren(pane) {
  const { task: t, ed } = pane;
  const section = ed('.child-tasks');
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
      setEditor(kids[i]);
      primary.ed('.todo-title').focus();
    };
    row.querySelector('.child-done').onclick = () => complete(pane, kids[i]);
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
  setEditor(draft);
  primary.ed('.new-child').focus();
}
function addChild() {
  if (!primary || primary.task.key) return;
  const field = primary.ed('.new-child');
  if (!field.value.trim()) return field.focus();
  primary.task.title = field.value.trim();
  primary.task = insertTask(primary.task);
  returnParent = null;
  detail.setAttribute('aria-label', 'タスクの詳細');
  closeEditor();
}
function hidePanel({ ed }) {
  const panel = ed('.extra-panel');
  if (!panel) return;
  const weights = panel.dataset.kind === 'weights';
  panel.hidden = true;
  panel.textContent = '';
  panel.dataset.kind = '';
  ed('.edit-context').hidden = false;
  ed('.edit-foot').hidden = false;
  if (weights) ed('.edit-levels').focus({ preventScroll: true });
  fitFields();
}
function showPanel(pane, kind, title, content) {
  const { ed, click } = pane;
  const panel = ed('.extra-panel');
  if (!panel.hidden && panel.dataset.kind === kind) {
    hidePanel(pane);
    return false;
  }
  panel.dataset.kind = kind;
  panel.innerHTML =
    '<div class="panel-head">' + title + iconButton('back-panel', '閉じる', '@X[13]@') + '</div>' + content;
  panel.hidden = false;
  ed('.edit-context').hidden = true;
  ed('.edit-foot').hidden = true;
  click('.back-panel', () => hidePanel(pane));
  fitFields();
  return true;
}
function complete(pane, t) {
  const { click, root } = pane;
  const kids = t.done ? [] : down(t).filter((c) => !c.done);
  const apply = (chosen) => {
    t.done = !t.done;
    for (const k of chosen) k.done = true;
    saveTask();
    hidePanel(pane);
    renderChildren(pane);
    updateEditor(pane);
    fitFields();
  };
  if (!kids.length) {
    apply([]);
    return;
  }
  if (
    !showPanel(
      pane,
      'complete',
      '子タスクも同時に完了しますか？',
      '<div class="multi-list">' +
        kids
          .map((c) => '<label><input type="checkbox" value="' + c.key + '">' + html(c.title) + '</label>')
          .join('') +
        '</div><div class="confirm-line"><button class="cancel">キャンセル</button><button class="confirm-done">完了</button></div>',
    )
  )
    return;
  click('.cancel', () => hidePanel(pane));
  click('.confirm-done', () =>
    apply([...root.querySelectorAll('.multi-list :checked')].map((c) => entry(c.value))),
  );
}
function removePrompt(pane) {
  const { task: t, click } = pane;
  const rows = [t, ...down(t)];
  if (
    !showPanel(
      pane,
      'remove',
      'ゴミ箱へ移動しますか？',
      '<div class="multi-list">' +
        rows.map((c) => '<div>' + html(c.title) + '</div>').join('') +
        '</div><div class="confirm-line"><button class="cancel">キャンセル</button><button class="danger confirm-remove">' +
        rows.length +
        '件を移動</button></div>',
    )
  )
    return;
  click('.cancel', () => hidePanel(pane));
  click('.confirm-remove', () => {
    const batch = ++data.serial;
    rows.forEach((c) => (c.bin = batch));
    closeEditor();
  });
}
function pickParent(pane) {
  const { task: t, ed, root } = pane;
  const omit = new Set([t, ...down(t)]);
  const opts = data.tasks.filter((c) => c.pi === t.pi && !c.bin && !omit.has(c) && !reaches(c, t.key));
  if (
    !showPanel(
      pane,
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
  root.querySelectorAll('.parent-choice').forEach(
    (b, i) =>
      (b.onclick = () => {
        t.parent = opts[i].key;
        saveTask();
        renderEditor(pane);
        fitFields();
        ed('.pick-parent').focus();
      }),
  );
}
function pickPrior(pane) {
  const { task: t, ed, root } = pane;
  const opts = data.tasks.filter(
    (c) =>
      c.pi === t.pi && !isGoal(c) && c !== t && (t.before.includes(c.key) || (!c.bin && !reaches(c, t.key))),
  );
  if (
    !showPanel(
      pane,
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
    t.before = [...root.querySelectorAll('.multi-list :checked')].map((el) => el.value);
    saveTask();
    updateEditor(pane);
  };
}
function customize(pane) {
  const { ed } = pane;
  const content =
    '<div class="custom-list"></div><div class="confirm-line">' +
    iconButton('add-weight', '重みを追加', '@Plus[16]@') +
    '<button class="weights-reset">初期値</button><button class="apply-weights">設定を保存</button></div>';
  if (!showPanel(pane, 'weights', '重みの設定', content)) return;
  editWeights(ed('.extra-panel'), (levels) => {
    data.levels = levels;
    saveTask();
    hidePanel(pane);
    updateEditor(pane);
    ed('.edit-levels').focus();
  });
  fitFields();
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

export { openChild, openEditor, quickToggle, shelf };
