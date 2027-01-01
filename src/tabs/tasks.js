import { dateValue, localToday, plusDays } from './dates.js';
import { duration, parseProject, projects } from './projects.js';

// The editable tree, the daily board and the calendar share task IDs.
const taskStoreKey = 'plana.tabs.todo.1';
// Anchor the example records once, so yesterday's work stays on yesterday.
const calendarBase = (() => {
  const key = 'plana.tabs.calendar.base',
    base = plusDays(localToday(), -duration);
  try {
    const stored = localStorage.getItem(key);
    if (stored && Number.isFinite(+dateValue(stored))) return stored;
    localStorage.setItem(key, base);
  } catch {}
  return base;
})();
const html = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
const palette = ['#32957e', '#5278b4', '#9770c2', '#cf8752', '#d16c83', '#78808d'];
const defaultLevels = ['簡単', '普通', '難しい'].map((label, i) => ({
  label,
  value: [25, 50, 100][i],
  color: palette[i],
}));
function initialTasks() {
  const levels = structuredClone(defaultLevels),
    tasks = [];
  const aliases = { '0p1-1': 'send', '0p1-2': 'error', '1p1-1': 'print' };
  projects.forEach((project, pi) => {
    const { nodes } = parseProject(project);
    const key = (n) => n && (aliases[pi + n.id] || 'g' + pi + '-' + n.id);
    nodes.forEach((n) => {
      const id = key(n),
        level = n.weight === 25 ? 0 : n.weight === 100 ? 2 : 1;
      tasks.push({
        key: id,
        pi,
        id: n.id,
        parent: key(n.parent) || null,
        title: n.title,
        aim: n.aim,
        memo: '',
        due: '',
        level,
        weight: n.weight || 50,
        weightLabel: levels[level].label,
        color: levels[level].color,
        done: !!n.done,
        day: !!aliases[pi + n.id],
        before: n.after ? [key(n.after)] : [],
        active: !!(n.event && n.depth && !n.done),
        note: n.event?.note || '',
        record: n.event?.e || null,
      });
    });
  });
  // Only the first launch gets examples. Existing tasks and earlier day plans remain intact.
  const samples = [
    ['p2-1-0', 'p2-1', '正しい情報でログインする', 'ログイン後にホームが表示されることを確認する', 25],
    ['p2-3', 'p2', 'テスト結果をまとめる', '検証で見つけた問題をチームに伝える', 50],
    ['p2-3-0', 'p2-3', '失敗した項目を確認する', 'テスト結果と想定した動作を比べる', 50],
    ['p2-3-1', 'p2-3', '再現手順を書き出す', '入力した値と操作の順番を記録する', 50],
    ['p2-3-2', 'p2-3', '結果をチームに共有する', '修正が必要な項目に印を付ける', 25],
    ['p2-3-0-0', 'p2-3-0', '検証ログを開く', 'エラーの出た時刻を探す', 25],
    ['p2-3-0-1', 'p2-3-0', '想定した動作と比べる', '違いが出た箇所をメモする', 50],
  ];
  for (const [id, parent, title, aim, weight] of samples) {
    const level = weight === 25 ? 0 : 1;
    tasks.push({
      key: 'g0-' + id,
      id,
      pi: 0,
      parent: 'g0-' + parent,
      title,
      aim,
      day: false,
      level,
      weight,
      weightLabel: levels[level].label,
      color: levels[level].color,
      before: [],
      done: false,
    });
  }
  for (const [key, title, pi, project] of [
    ['demo', 'デモの流れを考える', -1, '卒業制作'],
    ['team', 'チームミーティング', -1, '卒業制作'],
    ['walk', '散歩をする', -1, '自由時間'],
  ]) {
    tasks.push({
      key,
      title,
      pi,
      project,
      day: true,
      level: 1,
      weight: 50,
      weightLabel: levels[1].label,
      color: levels[1].color,
      before: [],
    });
  }
  for (const [id, first, last] of [
    ['p1-0', 11, 13],
    ['p2-2', 21, 23],
  ]) {
    const t = tasks.find((t) => t.pi === 0 && t.id === id);
    t.startDate = plusDays(calendarBase, first);
    t.due = plusDays(calendarBase, last);
  }
  tasks.find((t) => t.key === 'send').reports = [
    {
      day: plusDays(calendarBase, 15),
      time: '14:10',
      text: '送信ボタンを押すと、処理が呼ばれるところまで確認した。',
      sample: true,
    },
    {
      day: plusDays(calendarBase, 17),
      time: '16:35',
      text: 'メール欄をつないだ。送信すると値が空になるので、取得するタイミングを見直す。',
      sample: true,
    },
  ];
  return { tasks, levels, serial: 1 };
}
function readTasks() {
  try {
    const stored = JSON.parse(localStorage.getItem(taskStoreKey));
    if (
      stored &&
      Array.isArray(stored.tasks) &&
      stored.levels?.length === 3 &&
      projects.every((p, i) => stored.tasks.some((t) => t.key === 'g' + i + '-root'))
    )
      return stored;
  } catch {}
  return initialTasks();
}
const data = readTasks(),
  entry = (key) => data.tasks.find((t) => t.key === key);
const childrenOf = (t) => data.tasks.filter((x) => !x.bin && x.parent === t.key);
const down = (t) => childrenOf(t).flatMap((c) => [c, ...down(c)]);
const projectName = (t) => projects[t.pi]?.name || t.project || '個人';
const isGoal = (t) => t?.id === 'root';
const rootTask = (pi) => entry('g' + pi + '-root');
// Keep the v16 record readable without writing to or rewriting older tasks.
// Reverse before sorting to put the latest entry first within the same minute.
function taskReports(t) {
  const rows = (t.reports || []).slice().reverse();
  if (t.note)
    rows.push({
      day: t.record ? plusDays(calendarBase, Math.ceil(t.record) - 1) : '',
      time: '',
      text: t.note,
      sample: true,
    });
  return rows.sort((a, b) => b.day.localeCompare(a.day) || b.time.localeCompare(a.time));
}
// Keep undated completions from the previous version undated. Only a change
// in state, including bulk completion of children, sets a completion day.
const savedDone = new WeakMap(data.tasks.map((t) => [t, !!t.done]));
function stash() {
  const today = localToday();
  for (const task of data.tasks) {
    const done = !!task.done;
    if (done !== (savedDone.get(task) ?? false)) task.doneOn = done ? today : '';
    savedDone.set(task, done);
  }
  window.dispatchEvent(new Event('tasks-saved'));
  try {
    localStorage.setItem(taskStoreKey, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}
function makeTask(title, parent, plannedOn) {
  const key = 'u' + data.serial++,
    w = data.levels[1];
  const t = {
    key,
    id: key,
    pi: parent?.pi ?? -1,
    parent: parent?.key || null,
    title,
    aim: '',
    memo: '',
    due: '',
    createdOn: localToday(),
    level: 1,
    weight: w.value,
    weightLabel: w.label,
    color: w.color,
    day: true,
    done: false,
    before: [],
  };
  if (plannedOn) {
    t.plannedOn = plannedOn;
    t.day = plannedOn === localToday();
  }
  data.tasks.push(t);
  stash();
  return t;
}
function todoDayRows() {
  const pinned = ['send', 'demo', 'team', 'error', 'print', 'walk'];
  const rows = [...pinned.map(entry), ...data.tasks.filter((t) => !pinned.includes(t.key))];
  return rows
    .filter((t) => t && t.day)
    .map((t) => {
      const last = taskReports(t)[0];
      const show = last && (!last.sample || ['send', 'print'].includes(t.key));
      return {
        key: t.key,
        title: t.title,
        project: projectName(t),
        done: !!t.done,
        trashed: !!t.bin,
        note: show ? last.text : '',
        reportDay: last?.day,
      };
    });
}
function todoAddPersonal(title) {
  return makeTask(title, null).key;
}
function notifyDay() {
  window.dispatchEvent(new Event('todo-updated'));
}
function tallies(t) {
  const kids = childrenOf(t),
    done = kids.filter((c) => c.done),
    sum = (a) => a.reduce((s, c) => s + c.weight, 0);
  const total = sum(kids),
    value = sum(done);
  return { kids, done, total, value, pct: (total ? (100 * value) / total : 0).toFixed(1) + '%' };
}
function materialize(pi) {
  const list = [],
    idx = new Map();
  function visit(rec, parent, depth, lane) {
    const n = { ...rec, rec, parent, children: [], depth, lane, events: [] };
    list.push(n);
    idx.set(n.key, n);
    n.children = childrenOf(rec).map((c, i) => visit(c, n, depth + 1, depth ? lane : i + 1));
    n.state = n.done ? 'done' : n.active || n.children.some((c) => c.state !== 'idle') ? 'active' : 'idle';
    n.next = n.children.find((c) => c.state === 'active') || n.children.find((c) => !c.done);
    return n;
  }
  const root = visit(rootTask(pi), null, 0, 0),
    lanes = [root, ...root.children];
  for (const n of list) {
    n.after = idx.get(n.before[0]);
    if (n.depth === 1 && projects[pi].ordered) {
      n.toward = lanes[n.lane + 1] || root;
      n.previous = lanes[n.lane - 1]?.depth ? lanes[n.lane - 1] : null;
    }
  }
  return { nodes: list, root, lanes, events: [] };
}
// A prerequisite stays attached to its original task when the task moves.
function reaches(from, key, seen = new Set()) {
  if (!from || seen.has(from.key)) return false;
  seen.add(from.key);
  return from.key === key || from.before.some((k) => reaches(entry(k), key, seen));
}

export {
  calendarBase,
  childrenOf,
  data,
  defaultLevels,
  down,
  entry,
  html,
  isGoal,
  makeTask,
  materialize,
  notifyDay,
  palette,
  projectName,
  reaches,
  rootTask,
  stash,
  tallies,
  taskReports,
  todoAddPersonal,
  todoDayRows,
};
