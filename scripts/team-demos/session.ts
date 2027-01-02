import { addRoadmap, blankPlanner, draftTask, openPlanner, taskRecord, type Personal } from '../../src/tabs/personal';
import { localToday, plusDays } from '../../src/tabs/dates.js';

type Task = Personal['tasks'][number];
const today = localToday();
const date = (offset: number) => plusDays(today, offset);
export const goalTitle = '卒業制作でPlanaを完成させる';
export const parentTitle = 'ログイン画面を実装する';
export const taskTitle = '入力欄と送信ボタンをつなぐ';

// Real planner records, with dates relative to the day of the presentation.
function example() {
  const data = addRoadmap(blankPlanner(today), today, {
    goal: goalTitle, purpose: '作業を中断しても、迷わず再開できるようにする。',
    steps: ['設計書', 'コーディング', 'テスト'], current: 1, action: parentTitle,
    target: 'メールアドレスでログインできる', closeEarlier: false, period: 'morning',
  });
  const find = (title: string) => data.tasks.find(task => task.title === title)!;
  const design = find('設計書'), code = find('コーディング'), test = find('テスト');
  const login = find(parentTitle);
  login.active = login.day = false;
  Object.assign(design, { startDate: date(-8), due: date(-4), done: true, doneOn: date(-4) });
  Object.assign(code, { startDate: date(-3), due: date(2) });
  Object.assign(test, { startDate: date(3), due: date(6) });
  function add(parent: Task, title: string, level: number, props: Partial<Task> = {}) {
    const weight = data.levels[level];
    const task = taskRecord(data, draftTask(data, title, parent, today));
    Object.assign(task, { day: false, level, weight: weight.value, weightLabel: weight.label, color: weight.color }, props);
    data.tasks.push(task);
    return task;
  }
  function report(task: Task, offset: number, time: string, text: string) {
    (task.reports ??= []).push({ day: date(offset), time, title: task.title, text });
  }
  function done(parent: Task, title: string, level: number, offset: number, note: string) {
    const task = add(parent, title, level, { done: true, doneOn: date(offset) });
    report(task, offset, '15:10', note);
  }
  done(design, '画面の流れを描く', 0, -7, 'ログインからホームまでの画面遷移を描いた。');
  done(design, '内部設計をまとめる', 2, -4, 'ログインに必要な項目をチームで確認した。');
  report(code, -3, '10:30', '開発環境を準備した。');
  report(code, -3, '15:00', '起動直後にログイン画面を開けるようにした。');
  done(login, 'ログイン画面の見た目を整える', 0, -2, 'メールの入力欄と送信ボタンを配置した。');
  const current = add(login, taskTitle, 2, { day: true, active: true, memo: '送信ボタンを押したときに、入力したメールアドレスを取得できる。' });
  report(current, -2, '16:25', '画面の見た目ができた。次はメール入力欄の値を読み取る。');
  report(current, -1, '17:05', window.demo.ai
    ? 'メール欄を用意した。次は入力値を取り出して、送信ボタンの処理に渡す。'
    : 'メール欄から入力値を取得できた。次は送信ボタンの処理に渡す。');
  const next = add(login, window.demo.ai ? 'ログインの動作確認' : '未入力時にメッセージを出す', 1,
    { day: true, before: [current.key] });
  const preview = add(code, 'ホームに前回の報告を表示する', 1, { day: true, due: date(2) });
  const change = add(code, 'ノードの矢印を調整する', 0, { day: true });
  report(change, -1, '11:40', '矢印の向きを揃えた。子タスクが増えたときの間隔を確認する。');
  const checks = add(test, 'ログインのテスト項目を整理する', 0, { day: true });
  add(test, '表示と送信結果を確認する', 1, { before: [checks.key] });
  const old = add(code, '別案のログイン画面を作る', 1, { bin: 2 });
  add(old, '配置を比較する', 0, { bin: 2 });
  add(test, '古い検証手順を整理する', 0, { bin: 1 });
  data.tasks.forEach(task => task.createdOn = date(-8));
  if (window.demo.variant === 'plan') {
    for (const group of data.groups) group.ids = [];
    data.fixed = [{ id: 'out', title: '外出', start: 840, end: 1020 }];
  } else if (window.demo.variant !== 'resume') {
    const [morning, afternoon, night] = data.groups;
    morning.ids = [current.key, next.key];
    if (window.demo.ai) {
      data.preferences = { startPage: 'home', checkInMinutes: 0, showLastReport: true };
      data.timing = {
        [current.key]: { start: 630, minutes: 30 },
        [next.key]: { start: 660, minutes: 30 },
      };
      data.fixed = [{ id: 'out', title: '外出', start: 720, end: 840 }];
    } else {
      afternoon.ids = [preview.key];
      night.ids = [checks.key];
    }
    data.currentWork = { day: today, key: current.key };
  }
  data.journal.entries[date(-1)] = [current, change].map(task => ({
    key: task.key, pi: task.pi, title: task.title, planned: true, done: false, slot: '午後',
  }));
  return data;
}

// Never read or write browser storage, even when a demo is hosted on the same origin.
let snapshot: string | null = null;
const memory = {
  getItem: () => snapshot,
  setItem: (_key: string, value: string) => { snapshot = value; },
  removeItem: () => { snapshot = null; },
};
openPlanner(memory).save(window.demo.data ?? example());
export const planner = openPlanner(memory);
window.demo.data = planner.data!;
