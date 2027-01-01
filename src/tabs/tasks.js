import { reportCount } from './reportCount.js';
import { localToday } from './dates.js';
import { changeDay, draftTask, taskRecord } from './personal.ts';
import { homePlan } from './homePlan.ts';
import { planner } from './session.ts';

const data = planner.data;
const states = { active: '進行中', idle: '未着手', done: '完了' };
const tones = ['#4F6D9F', '#288576', '#5278b4', '#8868aa'];
const isGoal = (t) => t?.id === 'root';
// A task keeps its chosen color even after its weight preset is edited or removed.
const taskColor = (t) => !isGoal(t) && /^#[0-9a-f]{6}$/i.test(t?.color) ? t.color : tones[0];
const projects = data.tasks.filter(isGoal).map((root) => ({
  get name() { return root.title; },
  ordered: true,
}));
const entry = (key) => data.tasks.find((t) => t.key === key);
const html = (s) =>
  String(s ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
const childrenOf = (t) => data.tasks.filter((x) => !x.bin && x.parent === t.key);
const down = (t) => childrenOf(t).flatMap((c) => [c, ...down(c)]);
const projectName = (t) => projects[t.pi]?.name || '個人';
const rootTask = (pi) => entry('g' + pi + '-root');
// Reverse first so that later submissions in the same minute stay on top.
function taskReports(t) {
  return (t.reports || []).slice().reverse()
    .sort((a, b) => b.day.localeCompare(a.day) || b.time.localeCompare(a.time));
}

const savedDone = new WeakMap(data.tasks.map((t) => [t, !!t.done]));
function stash() {
  const today = localToday();
  const previous = new Map();
  for (const task of data.tasks) {
    const done = !!task.done;
    if (done === (savedDone.get(task) ?? false)) continue;
    previous.set(task, task.doneOn);
    task.doneOn = done ? today : '';
  }
  try {
    planner.save(data);
    for (const task of previous.keys()) savedDone.set(task, !!task.done);
    return true;
  } catch (error) {
    for (const [task, date] of previous) task.doneOn = date;
    if (!(error instanceof DOMException)) {
      const warning = document.getElementById('sync-warning');
      warning.textContent = error.message;
      warning.hidden = false;
    }
    return false;
  }
}
function newChild(parent, forToday = false) {
  return { ...draftTask(data, '', parent, localToday()), day: forToday };
}
function insertTask(draft) {
  const task = taskRecord(data, draft);
  data.tasks.push(task);
  return task;
}
function makeTask(title, parent, plannedOn) {
  const t = insertTask(draftTask(data, title, parent, localToday()));
  if (plannedOn) {
    t.plannedOn = plannedOn;
    t.day = plannedOn === localToday();
  }
  stash();
  return t;
}
function todoDayRows() {
  return data.tasks
    .filter((t) => t.day)
    .map((t) => {
      const last = taskReports(t)[0];
      return {
        key: t.key,
        title: t.title,
        pi: t.pi,
        project: projectName(t),
        color: taskColor(t),
        done: !!t.done,
        trashed: !!t.bin,
        reportCount: reportCount(t),
        note: last?.text || '',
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
// Reflect the work chosen for today without rewriting other goals' positions.
const homeFocus = () => homePlan(data).current?.task;
function activeFor(task, focus) {
  return focus?.pi === task.pi && task.pi >= 0 ? task === focus : !!task.active;
}
function materialize(pi) {
  const focus = homeFocus();
  const list = [],
    idx = new Map();
  function visit(rec, parent, depth, lane) {
    const n = { ...rec, active: activeFor(rec, focus), rec, parent, children: [], depth, lane, events: [] };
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
  activeFor,
  homeFocus,
  changeDay,
  projects,
  states,
  tones,
  childrenOf,
  data,
  down,
  entry,
  html,
  isGoal,
  insertTask,
  makeTask,
  newChild,
  materialize,
  notifyDay,
  projectName,
  reaches,
  rootTask,
  stash,
  tallies,
  taskColor,
  taskReports,
  todoAddPersonal,
  todoDayRows,
};
