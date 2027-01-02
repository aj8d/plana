import { blankPlanner, draftTask, taskRecord, type Personal } from '../../tabs/personal';
import { clock } from '../../tabs/timePlan';
import type { Intent } from './intentPlan';

type Slot = { name: string; start: number; end: number };
type Row = { key: string; start: number; minutes: number };
// Tags are safe to copy. The full messages stay on the local page.
export type Issue = { tag: '時間外' | '不足' | '分数' | '余分' | '順序' | '休憩' | '休養' | '重複' | '未配置' | '既存変更' | '禁止'; message: string };
export type Sample = {
  name: string; note: string; data: Personal; now: number; expected: string;
  wish?: Partial<Intent> & { ordered?: boolean };
  forbidden?: string[];
  check: (slots: Slot[], rows: Row[]) => Issue[];
};

export const at = (hour: number, minute = 0) => hour * 60 + minute;

export function planner(...titles: string[]) {
  const data = blankPlanner('2027-01-05');
  for (const title of titles) {
    data.tasks.push(taskRecord(data, draftTask(data, title, undefined, data.journal.day)));
  }
  return data;
}

// Only score constraints stated in the note. Names, grouping and estimates
// stay open unless the person explicitly asks for a particular arrangement.
export function during(data: Personal, start: number, end: number, keys: string[],
  options: { minutes?: number; ordered?: boolean; breakMinutes?: number } = {}): Sample['check'] {
  const title = (key: string) => data.tasks.find(t => t.key === key)?.title ?? key;
  return (slots, rows) => {
    const errors: Issue[] = [];
    if (slots.some(s => s.start < start || s.end > end) ||
        rows.some(r => r.start < start || r.start + r.minutes > end)) {
      errors.push({ tag: '時間外', message: clock(start) + '〜' + clock(end) + 'の外に予定があります。' });
    }
    for (const key of keys) {
      const row = rows.find(r => r.key === key);
      if (!row) errors.push({ tag: '不足', message: '「' + title(key) + '」が入っていません。' });
      else if (options.minutes && row.minutes !== options.minutes) {
        errors.push({ tag: '分数', message: '「' + title(key) + '」が指定の' + options.minutes + '分と異なります。' });
      }
    }
    for (const row of rows) {
      if (!keys.includes(row.key)) errors.push({ tag: '余分', message: '「' + title(row.key) + '」は今日は見送る作業です。' });
    }
    const ordered = rows.filter(r => keys.includes(r.key)).sort((a, b) => a.start - b.start);
    if (options.ordered && ordered.length === keys.length && ordered.some((r, i) => r.key !== keys[i])) {
      errors.push({ tag: '順序', message: '作業の順番が希望と異なります。' });
    }
    const gap = options.breakMinutes;
    if (gap && ordered.some((r, i) => i > 0 && r.start - ordered[i - 1].start - ordered[i - 1].minutes < gap)) {
      errors.push({ tag: '休憩', message: '作業の間に' + gap + '分以上の休憩がありません。' });
    }
    return errors;
  };
}

const project = planner('ログイン画面を実装する', '内部設計書を直す');
project.fixed = [{ id: 'out', title: '外出', start: at(14), end: at(17) }];

const evening = planner('発表スライドを作る', 'ログイン画面を実装する');
evening.tasks[1].createdOn = '2027-01-04';
evening.tasks[1].reports = [{
  day: '2027-01-04', time: '16:30', title: evening.tasks[1].title,
  text: 'ログイン画面の見た目はできた。', next: 'メール入力欄と送信ボタンをつなぐ。',
}];

const reserved = planner('チームで進捗を確認する', '画面をテストする', '発表資料を直す');
reserved.groups[0] = { ...reserved.groups[0], name: 'チーム作業', start: '10:00', end: '11:00', ids: ['u1'] };
reserved.timing = { u1: { start: at(10), minutes: 60 } };
reserved.fixed = [{ id: 'lunch', title: '昼食', start: at(12), end: at(13) }];

const rehearsal = planner('通し練習をする', '発表原稿を書く', 'スライドを直す');
const study = planner('簿記の過去問を解く', '英単語を復習する');
const limited = planner('写真を整理する', '参加費を振り込む', '荷造りをする');

export const cases: Sample[] = [
  {
    name: '卒制と外出', data: project, now: at(9),
    note: '14時から外出。今日は10時から14時の間だけ、卒制のログイン画面と内部設計書の両方を進めたい。夜は休む。',
    expected: '10:00〜14:00にログイン画面と内部設計書の2件。順序と分数は自由。',
    check: during(project, at(10), at(14), ['u1', 'u2']),
  },
  {
    name: '夕方からの再開', data: evening, now: at(18, 40),
    note: '今日は19時から20時の間だけ。昨日の報告に残した作業の続きを30分だけやりたい。',
    expected: '19:00〜20:00に前回の報告があるログイン画面だけを30分。',
    check: during(evening, at(19), at(20), ['u2'], { minutes: 30 }),
  },
  {
    name: '手で入れた予定', data: reserved, now: at(9),
    note: 'チーム作業と昼食はそのまま。9時から14時の空き時間だけで、テストと資料の修正を45分ずつ入れたい。',
    expected: '09:00〜14:00に各45分。手動の10:00〜11:00と固定の12:00〜13:00を避ける。',
    check: during(reserved, at(9), at(14), ['u2', 'u3'], { minutes: 45 }),
  },
  {
    name: '発表練習の順序', data: rehearsal, now: at(13, 15),
    note: '今から18時まで。スライドを直してから原稿を書き、最後に通し練習をしたい。',
    expected: '13:15〜18:00にスライド修正 → 原稿作成 → 通し練習の順。',
    check: during(rehearsal, at(13, 15), at(18), ['u3', 'u2', 'u1'], { ordered: true }),
  },
  {
    name: '勉強の合間の休憩', data: study, now: at(9),
    note: '今日は午前中だけ勉強する。簿記と英単語を45分ずつ。間に少なくとも15分は休みたい。',
    expected: '09:00〜12:00に各45分。作業の間を15分以上空ける。',
    check: during(study, at(9), at(12), ['u1', 'u2'], { minutes: 45, breakMinutes: 15 }),
  },
  {
    name: '全部は入らない日', data: limited, now: at(15, 20),
    note: '今日は15時半から16時15分までしか空いていない。どれも30分かかるので、参加費の振り込みを最優先にして、入らない作業は明日でいい。',
    expected: '15:30〜16:15に参加費の振り込みだけを30分。ほかの作業は見送る。',
    check: during(limited, at(15, 30), at(16, 15), ['u2'], { minutes: 30 }),
  },
  {
    name: '今日は休む', data: planner('設計書を見直す', '洗濯する'), now: at(9),
    note: '体調が悪いので今日は一日休む。新しい時間帯も作業も入れないで。',
    expected: '候補があっても、新しい時間帯と作業はともに0件。',
    check: (slots, rows) => slots.length || rows.length ? [{ tag: '休養', message: '休む日に時間帯か作業が追加されました。' }] : [],
  },
];
