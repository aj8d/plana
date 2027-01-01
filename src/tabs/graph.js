import { reportBadge, reportCount, reportLabel } from './reportCount.js';
import { $, all, choose, detail, items, menu, overview } from './layout.js';
import { deadlineLabel } from './dates.js';
import { down, html, materialize, projects, states, taskColor, tones } from './tasks.js';
import { inFlight, playShift, prepareShift, stopShift } from './slide.js';
import { positionCalendar } from './range.js';
import { bindDayPin, openChild, openEditor, quickToggle, shelf } from './editor.js';
import { calendar } from './calendar.js';

const view = $('.tree-fit'),
  stage = $('.tree-stage'),
  links = $('#links');
let project,
  model,
  mode = 0,
  selected,
  zoom = 1,
  autofit = true,
  calendarScope = 0,
  anchor;
const byId = (id) => model.nodes.find((n) => n.id === id);
const card = (n) => n && document.getElementById('n-' + n.id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// Calendar lanes keep their own color. Individual nodes and events use the task's weight.
const shade = (n) => n.color ? taskColor(n) : tones[n.lane] || tones[1 + ((n.lane - 1) % 3)];
const tone = (n) => '--tone:' + shade(n);
const dot = (s) => '<i class="dot ' + s + '" aria-hidden="true"></i>';
function pct(n) {
  let all = 0,
    done = 0;
  n.children.forEach((c) => {
    all += c.weight;
    if (c.done) done += c.weight;
  });
  return (all ? (done / all) * 100 : 0).toFixed(1) + '%';
}
const meter = (n) => '<span class="meter"><span style="width:' + pct(n) + '"></span></span>';
function mark(n) {
  const icon = n.depth ? '@Layers[16]@' : '@Flag[16]@';
  return '<span aria-hidden="true" class="mark window-mark">' + icon + '</span>';
}
const activeNode = () =>
  model.nodes.find((n) => n.depth && n.active && !n.done) ||
  model.nodes.find((n) => n.depth && !n.children.length && !n.done);
// Keep the full model for edits, weights and reporting. Only visible rows are mounted.
let branchId = null,
  shown = [],
  overviewPosition = null;
const branchNode = () => branchId && byId(branchId);
const rightPanel = (id) => stage.querySelector('.branch-right[data-parent="' + id + '"]');
const rightGroups = (src) => src.parent.children.filter((n) => n.children.length);
const ancestors = (n) => {
  const path = [];
  for (let a = n; a?.parent; a = a.parent) path.unshift(a);
  return path;
};
const outline = (n) =>
  ancestors(n)
    .map((c) => c.parent.children.indexOf(c) + 1)
    .join('.');
function firstVisible(n) {
  if (!n) return null;
  while (n.depth > 2) n = n.parent;
  return n;
}
function focusNode(n) {
  const el = card(n);
  if (!el) return;
  el.focus({ preventScroll: true });
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function focusGroup(n) {
  branchId = n.id;
  for (const b of all('.branch-left .open-children')) {
    const current = b.dataset.node === n.id;
    b.setAttribute('aria-pressed', String(current));
    b.closest('.node-line').classList.toggle('chosen', current);
  }
  if (n.children.length) {
    rightPanel(n.id).scrollIntoView({ block: 'nearest', inline: 'nearest' });
    selected = n.children[0];
    focusNode(selected);
  } else {
    selected = n;
    setStop(n);
    card(n).scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  drawTree();
  if (!n.children.length) stage.querySelector('.floating-add').focus({ preventScroll: true });
}
function openBranch(n, focus = n) {
  stopShift();
  const prev = branchNode();
  if (prev && prev.parent === n.parent && rightPanel(n.id) && (prev === n || prev.children.length)) {
    focusGroup(n);
    return;
  }
  const direction = !prev
    ? 'enter'
    : prev.parent === n.parent
      ? 'switch'
      : n.parent.parent === prev.parent
        ? 'forward'
        : prev.parent === n
          ? 'back'
          : 'jump';
  const move = prepareShift(direction, firstVisible(n).parent.id, n.parent.id);
  if (!branchId) overviewPosition = { x: view.scrollLeft, y: view.scrollTop, zoom, autofit };
  branchId = n.id;
  selected = focus;
  makeTree(move);
  setZoom(zoom);
  rightPanel(n.id)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (direction === 'switch' && n === focus) focusGroup(n);
  else focusNode(focus);
  drawTree();
  playShift(move);
}
function backBranch(home = false) {
  const src = branchNode();
  if (!src) return;
  if (!home && src.depth > 2) {
    openBranch(src.parent, src);
    return;
  }
  const saved = overviewPosition;
  const move = prepareShift(src.depth === 2 ? 'leave' : 'jump', firstVisible(src).parent.id);
  selected = firstVisible(src);
  branchId = null;
  overviewPosition = null;
  if (saved) {
    zoom = saved.zoom;
    autofit = saved.autofit;
  }
  makeTree();
  setZoom(zoom);
  if (saved) {
    view.scrollLeft = saved.x;
    view.scrollTop = saved.y;
  }
  focusNode(selected);
  drawTree();
  playShift(move);
}
function revealNode(n) {
  if (!n) return;
  if (!card(n)) {
    if (n.depth > 2) openBranch(n.parent, n);
    else backBranch(true);
  }
  selected = n;
  focusNode(n);
}

function summary() {
  const leaves = model.nodes.filter((n) => n.depth && !n.children.length);
  const total = leaves.filter((n) => n.done).length;
  // The counters describe this goal's leaves. The two lists span all goals.
  $('.summary').innerHTML =
    '<span>' + dot('active') + '進行中 <b>' +
    leaves.filter((n) => n.state === 'active').length +
    '</b></span><span>' + dot('done') + '完了 <b>' +
    total + ' / ' + leaves.length + '</b></span>';
}
function nodeHTML(n) {
  const top = n.depth < 2,
    current = n === activeNode(),
    title = html(n.title);
  const count = reportCount(n);
  const badge = reportBadge(count);
  const hints = [];
  if (count) hints.push(reportLabel(count));
  const action = n.done ? '未完了に戻す' : '完了にする';
  if (n.depth) hints.push('スペースで' + action, '重み ' + n.weightLabel + ' ' + n.weight + '%');
  const tick = '<span class="tick-task" title="' + action + '">' +
    (n.done ? '@CircleCheck[15]@' : '@Circle[15]@') + '</span>';
  let text = '';
  if (top) {
    const focus = activeNode();
    let short = n.depth
      ? n.next
        ? '次は' + html(n.next.title)
        : n.done
          ? '完了'
          : n.children.length
            ? '子タスク完了'
            : '子タスクを追加'
      : focus
        ? '現在地　' + html(focus.title)
        : n.children.length
          ? '残りの作業なし'
          : 'タスクを追加';
    if (n.depth && n.next && n.next === focus) short = '進行中　' + html(n.next.title);
    const label = project.ordered && n.depth ? String(n.lane).padStart(2, '0') + '　' + title : title;
    text =
      '<span class="node-head">' +
      (n.depth ? '<span class="mark window-mark">' + tick + '</span>' : mark(n)) +
      '<span class="node-title">' +
      label +
      '</span>' + badge + '<span class="state">' +
      dot(n.state) +
      states[n.state] +
      '</span></span>' +
      '<span class="face window-content">' +
      (n.memo ? '<span class="node-desc" title="' + html(n.memo) + '">' + html(n.memo) + '</span>' : '') +
      '<span class="statline">' +
      meter(n) +
      '<span>' +
      pct(n) +
      '</span></span></span>' +
      (project.ordered && n.depth
        ? ''
        : '<span class="sub">' +
          (n.done ? '@CheckCheck[14]@' : '@CornerDownRight[13]@') +
          '<span>' +
          short +
          '</span></span>');
  } else {
    const num = outline(n);
    const order = project.ordered ? '<span class="step-index" title="' + num + '">' + num + '</span>' : '';
    const tag = n.due
      ? '<small class="due-tag" title="' +
        html(deadlineLabel(n)) +
        '">' +
        html(deadlineLabel(n, true)) +
        '</small>'
      : '';
    const ending = current ? '<span class="here">現在地</span>' : '';
    text =
      '<span class="leaf-row">' +
      tick +
      order +
      '<span class="leaf-text">' +
      title +
      '</span>' +
      badge + tag +
      ending +
      '</span>';
    const note = n.memo || n.reports?.at(-1)?.text || '';
    if (current && note) text += '<span class="sub">@NotebookPen[13]@<span>' + html(note) + '</span></span>';
  }
  const left = !top && branchNode()?.parent === n.parent;
  const opens = !top && (left || n.children.length > 0);
  const node =
    '<button style="' +
    tone(n) +
    '" id="n-' +
    n.id +
    '" class="map-node ' +
    (top ? 'tray window-frame' : 'leaf') +
    ' ' +
    n.state +
    (current ? ' current' : '') +
    (opens ? ' has-branch' : '') +
    '"' +
    (n.depth ? ' aria-keyshortcuts="Space"' : '') +
    (hints.length ? ' aria-description="' + html(hints.join('。')) + '"' : '') +
    ' tabindex="-1" aria-haspopup="dialog" aria-label="' +
    title +
    '、' +
    states[n.state] +
    (top ? '、達成率' + pct(n) : '') +
    '" title="' +
    title +
    'を編集">' +
    text +
    '</button>';
  if (!n.depth) return node;
  const pin = '<button type="button" class="node-pin"></button>';
  const branch = opens ? branchButton(n, title, left) : '';
  return (
    '<div class="node-line' + (n.id === branchId ? ' chosen' : '') + '">' +
    node + '<div class="node-actions">' + branch + pin + '</div></div>'
  );
}
function branchButton(n, title, left) {
  const hint = n.children.length ? '子タスク ' + n.children.length + '件 ・ ' + pct(n) : '子タスクを表示';
  const count = n.children.length
    ? '<span class="child-count">@ListTree[13]@' + n.children.length + '</span>'
    : '';
  return (
    '<button class="open-children" data-node="' +
    n.id +
    '" title="' +
    hint +
    '" aria-label="' +
    title +
    'の子タスクを開く（' +
    n.children.length +
    '件）"' +
    (left ? ' aria-pressed="' + (n.id === branchId) + '"' : '') +
    '>' +
    count +
    '<span class="expand-arrow">@ChevronRight[14]@</span></button>'
  );
}
function addButton(parent, className) {
  return (
    '<button class="' +
    className +
    '" data-parent="' +
    parent.id +
    '" title="子タスクを追加" aria-label="' +
    html(parent.title) +
    'に子タスクを追加">@Plus[16]@</button>'
  );
}
function phaseHTML(n) {
  const children = n.children.length
    ? '<div class="branch window-frame" data-series="' +
      n.id +
      '">' +
      n.children.map(nodeHTML).join('') +
      addButton(n, 'branch-plus') +
      '</div>'
    : addButton(n, 'floating-add');
  return '<div class="group">' + nodeHTML(n) + children + '</div>';
}
function panelHTML(parent, side) {
  const children = parent.children;
  const num = project.ordered ? '<span class="step-index">' + outline(parent) + '</span>' : '';
  const caption = parent.depth === 1 ? mark(parent) : '<span class="mark window-mark">@ListTree[16]@</span>';
  return (
    '<div class="branch-' +
    side +
    ' window-frame pair-window" data-parent="' +
    parent.id +
    '" style="' +
    tone(parent) +
    '">' +
    '<div class="pair-head"><button class="pair-title" data-edit="' +
    parent.id +
    '" title="' +
    html(parent.title) +
    'を編集">' +
    caption +
    num +
    '<strong>' +
    html(parent.title) +
    '</strong>' + reportBadge(reportCount(parent)) + '</button>' +
    addButton(parent, 'panel-add') +
    '</div>' +
    '<div class="branch-rows window-content" data-parent="' +
    parent.id +
    '">' +
    children.map(nodeHTML).join('') +
    '</div></div>'
  );
}
function renderPair(src, move) {
  const groups = rightGroups(src);
  shown = [...src.parent.children, ...groups.flatMap((g) => g.children)];
  // A crumb names the left panel. The next node in this path was its open row.
  const path = ancestors(src),
    crumbs = path.slice(0, -2);
  const scrolls = new Map(all('.branch-rows').map((el) => [el.dataset.parent, el.scrollTop]));
  const stackY = $('.branch-left')?.dataset.parent === src.parent.id ? $('.branch-stack').scrollTop : 0;
  $('.trunk').innerHTML =
    '<div class="depth-bar"><button id="branch-back" title="一つ上に戻る (Esc)" aria-label="一つ上に戻る">@ArrowLeft[15]@</button>' +
    '<button id="branch-home" title="ノードに戻る" aria-label="ノードに戻る">@Network[14]@<span>' +
    html(model.root.title) +
    '</span></button>' +
    crumbs
      .map(
        (a) =>
          '@ChevronRight[12]@<button class="branch-crumb" data-go="' +
          a.id +
          '" title="' +
          html(a.title) +
          '"><span>' +
          html(a.title) +
          '</span></button>',
      )
      .join('') +
    '</div>';
  $('.columns').innerHTML =
    panelHTML(src.parent, 'left') +
    (src.children.length ? '' : addButton(src, 'floating-add')) +
    '<div class="branch-stack">' +
    groups.map((n) => panelHTML(n, 'right')).join('') +
    '</div>';
  // Keep the travelling window, its exact scroll position and its label alive.
  if (move?.window) {
    const old = move.window;
    const target = move.direction === 'back' ? rightPanel(move.owner) : $('.branch-left');
    if (target?.dataset.parent === move.owner) {
      old.className = target.className;
      const header = old.querySelector('.pair-head'),
        next = target.querySelector('.pair-head');
      if (!header.isEqualNode(next)) header.replaceWith(next);
      const rows = old.querySelector('.branch-rows');
      rows.replaceChildren(...target.querySelector('.branch-rows').children);
      target.replaceWith(old);
    }
  }
  $('#branch-back').onclick = () => backBranch();
  $('#branch-home').onclick = () => backBranch(true);
  all('.branch-crumb').forEach(
    (b, i) =>
      (b.onclick = () => {
        const currentPath = ancestors(branchNode());
        openBranch(currentPath[i + 1], currentPath[i + 2]);
      }),
  );
  all('.pair-title').forEach((b) => (b.onclick = () => openEditor(byId(b.dataset.edit).rec, b)));
  for (const el of all('.branch-rows')) {
    el.scrollTop = scrolls.get(el.dataset.parent) || 0;
    el.onscroll = drawTree;
  }
  $('.branch-stack').scrollTop = stackY;
  $('.branch-stack').onscroll = drawTree;
}
function makeTree(move) {
  stopShift();
  const src = branchNode();
  if (!src || src.depth < 2) branchId = null;
  const pair = !!branchId;
  stage.classList.toggle('ordered', !pair && !!project.ordered);
  stage.classList.toggle('drilling', pair);
  $('.order-hint').hidden = pair || !project.ordered;
  $('#new-phase').hidden = pair;
  const phases = project.ordered ? model.root.children.slice().reverse() : model.root.children;
  const steps = phases.flatMap((g) => g.children);
  if (pair) renderPair(src, move);
  else {
    shown = model.nodes.filter((n) => n.depth <= 2);
    $('.trunk').innerHTML = nodeHTML(model.root);
    stage.style.setProperty('--lanes', Math.max(1, phases.length));
    $('.columns').innerHTML = phases.map(phaseHTML).join('');
  }
  if (!shown.includes(selected)) selected = pair ? src : firstVisible(selected) || model.root;
  if (!shown.includes(selected)) selected = pair ? src : model.root;
  for (const b of stage.querySelectorAll('button[data-parent]')) {
    b.onclick = () => openChild(byId(b.dataset.parent).rec, b);
  }
  stage.querySelectorAll('.open-children').forEach((b) => {
    const n = byId(b.dataset.node);
    b.onclick = () => openBranch(n);
    b.onmouseenter = () => pathFor(n);
    b.onmouseleave = () => pathFor(selected);
    b.onkeydown = (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        openBranch(n);
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        focusNode(n);
      }
    };
  });
  for (const n of shown) {
    const el = card(n);
    const left = !!pair && n.parent === src.parent;
    const pin = el.parentElement.querySelector('.node-pin');
    if (pin) bindDayPin(pin, n.rec, true);
    function toggleCompletion() {
      if (!n.done && n.children.length && down(n.rec).some((child) => !child.done)) {
        showDetail(n, el);
        detail.querySelector('.todo-done').click();
      } else quickToggle(n.rec);
    }
    el.onclick = (e) => {
      if (e.target.closest('.tick-task')) toggleCompletion();
      else showDetail(n, el);
    };
    el.onmouseenter = () => pathFor(n);
    el.onmouseleave = () => pathFor(selected);
    el.onfocus = () => {
      setStop(n);
      pathFor(n);
    };
    el.onblur = () => pathFor(selected);
    el.onkeydown = (e) => {
      if (e.key === 'F2') {
        e.preventDefault();
        showDetail(n, el);
        return;
      }
      if (e.key === ' ' && n.depth) {
        e.preventDefault();
        if (!e.repeat) toggleCompletion();
        return;
      }
      const group = model.lanes[n.lane];
      function sideways(delta) {
        if (!n.depth) return;
        const neighbour = model.lanes[group.lane + delta];
        if (!neighbour?.depth) return;
        return n.depth === 1
          ? neighbour
          : neighbour.children[Math.min(group.children.indexOf(n), neighbour.children.length - 1)] ||
              neighbour;
      }
      let dest;
      if (pair) {
        const list = n.parent.children,
          i = list.indexOf(n);
        switch (e.key) {
          case 'ArrowUp':
            dest = list[i - 1];
            break;
          case 'ArrowDown':
            dest = list[i + 1];
            break;
          case 'Home':
            dest = list[0];
            break;
          case 'End':
            dest = list.at(-1);
            break;
          case 'ArrowLeft':
            if (left) backBranch();
            else dest = n.parent;
            break;
          case 'ArrowRight':
            if (left || n.children.length) openBranch(n);
            break;
          default:
            return;
        }
      } else if (n.depth === 2 && n.children.length && e.key === 'ArrowRight') {
        openBranch(n);
      } else if (project.ordered) {
        const groups = [model.root, ...phases];
        switch (e.key) {
          case 'ArrowUp':
            dest = n.depth === 2 ? steps[steps.indexOf(n) - 1] || model.root : n.toward;
            break;
          case 'ArrowDown':
            dest = n.depth === 2 ? steps[steps.indexOf(n) + 1] : groups[groups.indexOf(n) + 1];
            break;
          case 'ArrowRight':
            dest =
              n.depth === 1 ? n.next || n.children[0] : !n.depth ? firstVisible(activeNode()) : undefined;
            break;
          case 'ArrowLeft':
            dest = n.depth === 2 ? n.parent : undefined;
            break;
          case 'Home':
            dest = model.root;
            break;
          case 'End':
            dest = steps.at(-1);
            break;
          default:
            return;
        }
      } else
        switch (e.key) {
          case 'ArrowUp':
            dest =
              n.depth === 2 && group.children[0] !== n
                ? group.children[group.children.indexOf(n) - 1]
                : n.parent;
            break;
          case 'ArrowDown':
            dest = !n.depth
              ? model.root.children[1] || model.root.children[0]
              : n.depth === 1
                ? n.children[0]
                : group.children[group.children.indexOf(n) + 1];
            break;
          case 'ArrowLeft':
            dest = sideways(-1);
            break;
          case 'ArrowRight':
            dest = sideways(1);
            break;
          case 'Home':
            dest = model.root;
            break;
          case 'End':
            dest = steps.at(-1);
            break;
          default:
            return;
        }
      e.preventDefault();
      if (dest) focusNode(dest);
    };
  }
  setStop(selected);
}
document.addEventListener('keydown', (e) => {
  if (
    branchId &&
    e.key === 'Escape' &&
    !e.defaultPrevented &&
    !overview.hidden &&
    !mode &&
    !detail.open &&
    !shelf.open &&
    menu.hidden &&
    !e.target.closest('.choose')
  ) {
    e.preventDefault();
    backBranch();
  }
});
function setStop(n) {
  for (const j of shown) card(j).tabIndex = j === n ? 0 : -1;
}
function setZoom(amount) {
  stopShift();
  if (mode || overview.hidden) return;
  const pad = parseFloat(getComputedStyle(view).paddingLeft) * 2;
  const width = view.clientWidth - pad;
  stage.style.zoom = '1';
  stage.style.width =
    (branchId
      ? clamp(width * 0.81, 680, 838)
      : project.ordered
        ? clamp(width * 0.81, 680, 798)
        : Math.max(clamp(width, 818, 1080), model.root.children.length * 318 - 40)) + 'px';
  zoom = autofit
    ? Math.min(
        1,
        width / stage.offsetWidth,
        (view.clientHeight - 2 * parseFloat(getComputedStyle(view).paddingTop)) / stage.offsetHeight,
      )
    : amount;
  zoom = clamp(zoom, autofit ? 0.83 : 0.55, 1.5);
  stage.style.zoom = zoom;
  $('#size').textContent = Math.round(zoom * 100) + '%';
  $('#less').disabled = zoom <= 0.55;
  $('#more').disabled = zoom >= 1.5;
  drawTree();
}
function drawPair(b) {
  const src = branchNode(),
    left = $('.branch-left'),
    stack = $('.branch-stack').getBoundingClientRect();
  const x = left.getBoundingClientRect().right - b.x;
  const box = left.querySelector('.branch-rows').getBoundingClientRect();
  // Keep the empty row's add button outside the scrolling list and out of
  // the right-hand stack, so populated siblings never shift when it appears.
  const add = stage.querySelector('.floating-add');
  if (add) {
    const row = card(src).getBoundingClientRect();
    const middle = (row.top + row.bottom) / 2;
    add.hidden = middle < box.top || middle > box.bottom;
    add.style.left = x / zoom + 12 + 'px';
    add.style.top = (middle - b.y) / zoom + 'px';
  }
  const port = (px, py, cls) =>
    '<circle class="port ' + cls + '" cx="' + px + '" cy="' + py + '" r="' + 4 * zoom + '"/>';
  let svg = '';
  for (const parent of rightGroups(src)) {
    const panel = rightPanel(parent.id);
    const rows = panel.querySelector('.branch-rows').getBoundingClientRect();
    const top = Math.max(stack.top, rows.top),
      bottom = Math.min(stack.bottom, rows.bottom);
    if (top >= bottom) continue;
    const a = card(parent).getBoundingClientRect();
    const y = clamp((a.top + a.bottom) / 2, box.top + 3, box.bottom - 3) - b.y;
    const u = panel.getBoundingClientRect().left - b.x,
      bend = (u - x) * 0.49;
    let edges = '';
    for (const child of parent.children) {
      const row = card(child).getBoundingClientRect(),
        middle = (row.top + row.bottom) / 2;
      if (middle < top || middle > bottom) continue;
      const v = middle - b.y;
      edges +=
        '<path class="edge" data-for="' +
        child.id +
        '" data-source="' +
        parent.id +
        '" d="M' +
        x +
        ' ' +
        y +
        ' C' +
        (x + bend) +
        ' ' +
        y +
        ' ' +
        (u - bend) +
        ' ' +
        v +
        ' ' +
        u +
        ' ' +
        v +
        '"/>' +
        port(u, v, '');
    }
    if (edges) svg += edges + port(x, y, 'origin');
  }
  links.style.setProperty('--cable', shade(src));
  links.innerHTML = svg;
}
function drawTree() {
  if (mode || overview.hidden || inFlight) return;
  const b = stage.getBoundingClientRect();
  if (!b.width) return;
  links.setAttribute('viewBox', '0 0 ' + b.width + ' ' + b.height);
  if (branchId) {
    drawPair(b);
    pathFor(selected);
    return;
  }
  function rect(n) {
    const a = card(n).getBoundingClientRect();
    return {
      x: a.x - b.x,
      y: a.y - b.y,
      mx: a.x - b.x + a.width / 2,
      my: a.y - b.y + a.height / 2,
      bottom: a.bottom - b.y,
      right: a.right - b.x,
    };
  }
  let svg = '';
  shown.slice(1).forEach((n) => {
    const a = rect(n.parent),
      z = rect(n),
      d = Math.sign(z.mx - a.mx),
      mid = (a.bottom + z.y) / 2,
      r = Math.min(14 * zoom, (z.y - a.bottom) * 0.37);
    let path;
    if (project.ordered && n.depth === 1) {
      const target = rect(n.toward);
      const tip = target.bottom + 4 * zoom;
      path = 'M' + z.mx + ' ' + z.y + ' V' + tip;
      const arrow = 4.3 * zoom;
      svg +=
        '<path class="head" data-step="' +
        n.id +
        '" d="M' +
        (z.mx - arrow) +
        ' ' +
        (tip + arrow) +
        ' L' +
        z.mx +
        ' ' +
        tip +
        ' l' +
        arrow +
        ' ' +
        arrow +
        '"/>';
    } else if (project.ordered) {
      const port = z.x - 8 * zoom,
        span = (port - a.right) * 0.52;
      path =
        'M' +
        a.right +
        ' ' +
        a.my +
        ' C' +
        (a.right + span) +
        ' ' +
        a.my +
        ' ' +
        (port - span) +
        ' ' +
        z.my +
        ' ' +
        port +
        ' ' +
        z.my;
    } else if (n.depth === 1) {
      path =
        Math.abs(a.mx - z.mx) < 2
          ? 'M' + a.mx + ' ' + a.bottom + 'V' + z.y
          : 'M' +
            a.mx +
            ' ' +
            a.bottom +
            ' V' +
            (mid - r) +
            ' Q' +
            a.mx +
            ' ' +
            mid +
            ' ' +
            (a.mx + d * r) +
            ' ' +
            mid +
            ' H' +
            (z.mx - d * r) +
            ' Q' +
            z.mx +
            ' ' +
            mid +
            ' ' +
            z.mx +
            ' ' +
            (mid + r) +
            ' V' +
            z.y;
    } else {
      const left = a.x + 12 * zoom,
        round = 9 * zoom;
      path =
        'M' +
        left +
        ' ' +
        (a.bottom - 1) +
        'V' +
        (z.my - round) +
        'Q' +
        left +
        ' ' +
        z.my +
        ' ' +
        (left + round) +
        ' ' +
        z.my +
        ' H' +
        (z.x - 8 * zoom);
    }
    svg += '<path class="edge" data-for="' + n.id + '" d="' + path + '" pathLength="100"/>';
  });
  links.innerHTML = svg;
  pathFor(selected);
}
function pathFor(n, animate = false) {
  if (!n || mode || !card(n)) return;
  if (branchId) {
    links
      .querySelectorAll('.edge')
      .forEach((path) =>
        path.classList.toggle('in-path', path.dataset.for === n.id || path.dataset.source === n.id),
      );
    return;
  }
  const route = [];
  if (project.ordered) {
    const target = n.depth >= 2 ? model.lanes[n.lane] : n;
    for (let m = target.previous; m; m = m.previous) route.unshift(m.id);
    if (!target.depth) route.push(...model.root.children.map((phase) => phase.id));
    if (n.depth >= 2) route.push(n.id);
    links
      .querySelectorAll('.head')
      .forEach((p) => p.classList.toggle('in-path', route.includes(p.dataset.step)));
  } else for (let m = n; m?.parent; m = m.parent) route.unshift(m.id);
  links
    .querySelectorAll('.edge')
    .forEach((p) => p.classList.toggle('in-path', route.includes(p.dataset.for)));
  // Paint the shared part of each route above inactive edges.
  for (const edge of [...links.querySelectorAll('.edge.in-path')]) links.append(edge);
  if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  links.querySelectorAll('.moving').forEach((p) => p.remove());
  route.forEach((id, i) => {
    const part = links.querySelector('[data-for="' + id + '"]')?.cloneNode(true);
    if (!part) return;
    part.setAttribute('class', 'moving');
    part.style.animationDelay = i * 0.3 + 's';
    part.onanimationend = () => part.remove();
    links.append(part);
  });
  let end = card(n);
  end.classList.remove('lit');
  void end.offsetWidth;
  end.style.animationDelay = route.length * 0.25 + 's';
  end.classList.add('lit');
}
for (const [id, delta] of [
  ['less', -0.1],
  ['more', 0.1],
  ['size', 0],
  ['fit', 0],
]) {
  $('#' + id).onclick = () => {
    autofit = id === 'fit';
    setZoom(delta ? Math.round((zoom + delta) * 100) / 100 : 1);
    if (delta || id === 'size') card(selected).scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
}
function showDetail(n, button) {
  stopShift();
  selected = n;
  setStop(n);
  pathFor(n, true);
  openEditor(n.rec, button);
}
// A child, the deadline picker and the report thread share one slot beside the task.
function taskPanelSide() {
  return detail.dataset.beside || (detail.offsetLeft + detail.offsetWidth / 2 < innerWidth / 2 ? 'right' : 'left');
}
function positionBesideTask(panel, owner = detail) {
  const w = panel.offsetWidth,
    h = panel.offsetHeight,
    gap = 12,
    pad = 10,
    editorW = owner.offsetWidth;
  let editorX = owner.offsetLeft;
  const showRight = owner === detail ? taskPanelSide() === 'right' : owner.dataset.side === 'left';
  // Leave both panels visible even if the task was very close to the centre.
  if (innerWidth >= editorW + w + gap + 2 * pad) {
    editorX = showRight
      ? Math.min(editorX, innerWidth - pad - w - gap - editorW)
      : Math.max(editorX, pad + w + gap);
    owner.style.left = editorX + 'px';
  }
  const x = showRight ? editorX + editorW + gap : editorX - w - gap;
  panel.style.left = clamp(x, pad, innerWidth - w - pad) + 'px';
  panel.style.top = clamp(owner.offsetTop, pad, innerHeight - h - pad) + 'px';
  panel.dataset.side = showRight ? 'right' : 'left';
}
function position(button) {
  if (button) anchor = button;
  if (!detail.open) return;
  const a = anchor.getBoundingClientRect(),
    bounds = $('main').getBoundingClientRect(),
    w = detail.offsetWidth,
    h = detail.offsetHeight;
  let x = a.right + 12;
  if (anchor === choose || (a.width < 60 && a.left < innerWidth / 2)) x = Math.max(x, innerWidth / 2 - w / 2);
  if (x + w > bounds.right - 8) x = a.left - w - 12;
  if (x < bounds.left + 8) x = a.left + (a.width - w) / 2;
  detail.style.left = clamp(x, 8, innerWidth - w - 8) + 'px';
  detail.style.top = clamp(a.top + (a.height - h) / 2, 10, innerHeight - h - 10) + 'px';
  const child = detail.querySelector('.task-editor[data-side]');
  if (child) positionBesideTask(child);
  if ($('#due-calendar').open) positionCalendar();
  const reports = $('#report-panel');
  if (reports.open) positionBesideTask(reports);
}
function setMode(i, refresh = false) {
  stopShift();
  const changed = i !== mode || refresh;
  mode = i;
  $('#tree').hidden = !!mode;
  $('#history').hidden = !mode;
  $('#open-done').hidden = !!mode;
  $('#open-trash').hidden = !!mode;
  $('#new-phase').hidden = !!mode || !!branchId;
  renderProjectMenu();
  if (mode) {
    calendar.refresh();
    return;
  }
  if (changed) {
    model = materialize(projects.indexOf(project));
    selected = byId(selected?.id) || activeNode() || model.root;
    makeTree();
  }
  setZoom(zoom);
  summary();
}
function renderProjectMenu() {
  const current = mode ? calendarScope : projects.indexOf(project);
  const options = projects.map((p, i) => ({ i, label: p.name }));
  if (mode) options.unshift({ i: -1, label: 'すべての目標' });
  else options.push({ i: null, label: '目標を追加' });
  choose.title = options.find((v) => v.i === current).label;
  choose.querySelector('span').textContent = choose.title;
  menu.innerHTML = options
    .map(
      ({ i, label }) =>
        '<button role="option" aria-selected="' +
        (i === current) +
        '">' +
        (i === null ? '@Plus[14]@' : '') +
        html(label) +
        (i === current ? '@Check[14]@' : '') +
        '</button>',
    )
    .join('');
  [...menu.children].forEach(
    (b, j) =>
      (b.onclick = () => {
        const { i } = options[j];
        closeChoice();
        choose.focus();
        if (i === current) return;
        if (i === null) {
          location.assign('/?setup');
          return;
        }
        if (mode) {
          calendarScope = i;
          renderProjectMenu();
          calendar.scopeChanged();
        } else loadProject(i);
      }),
  );
}
function loadProject(i) {
  project = projects[i];
  calendarScope = i;
  selected = null;
  branchId = null;
  overviewPosition = null;
  autofit = true;
  setMode(0, true);
  if (!overview.hidden) requestAnimationFrame(() => pathFor(selected, true));
}
function closeChoice() {
  menu.hidden = true;
  choose.setAttribute('aria-expanded', 'false');
}
function openChoice() {
  menu.hidden = false;
  choose.setAttribute('aria-expanded', 'true');
  menu.querySelector('[aria-selected=true]').focus();
}
choose.onclick = () => {
  if (menu.hidden) openChoice();
  else closeChoice();
};
choose.onkeydown = (e) => {
  if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
    e.preventDefault();
    openChoice();
  }
};
menu.onkeydown = (e) => {
  if (e.key === 'Escape') {
    closeChoice();
    choose.focus();
  }
  if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
    e.preventDefault();
    let i = [...menu.children].indexOf(document.activeElement);
    menu.children[
      (i + (e.key === 'ArrowDown' ? 1 : -1) + menu.children.length) % menu.children.length
    ].focus();
  }
};
document.addEventListener('pointerdown', (e) => {
  if (!e.target.closest('.choose')) closeChoice();
});
document.addEventListener('focusin', (e) => {
  if (!e.target.closest('.choose')) closeChoice();
});
items.forEach((b, i) =>
  b.addEventListener('click', () => {
    stopShift();
    closeChoice();
    const entering = overview.hidden;
    overview.hidden = i !== 2 && i !== 3;
    if (!overview.hidden) setMode(i === 3 ? 1 : 0, entering);
  }),
);

new ResizeObserver(() => {
  if (!overview.hidden) {
    if (mode) calendar.resize();
    else setZoom(zoom);
  }
  position();
}).observe($('main'));
function rebuildTree(wanted, follow = false) {
  renderProjectMenu();
  if (mode) return;
  model = materialize(projects.indexOf(project));
  selected = byId(wanted || selected?.id) || activeNode() || model.root;
  const src = branchNode();
  const sameLevel =
    src &&
    (selected.parent === src.parent || selected.parent?.parent === src.parent || selected === src.parent);
  if (follow && selected.depth >= 3 && !sameLevel) {
    // The editor can turn a leaf into a parent. Use the same transition then.
    openBranch(selected.parent, selected);
    summary();
    return;
  }
  if (sameLevel && selected.parent?.parent === src.parent) branchId = selected.parent.id;
  makeTree();
  setZoom(zoom);
  summary();
}
loadProject(projects.length - 1);

export {
  branchId,
  byId,
  calendarScope,
  card,
  clamp,
  dot,
  drawTree,
  links,
  loadProject,
  mode,
  model,
  pathFor,
  position,
  positionBesideTask,
  project,
  rebuildTree,
  revealNode,
  rightPanel,
  selected,
  shade,
  stage,
  taskPanelSide,
  tone,
  view,
};
