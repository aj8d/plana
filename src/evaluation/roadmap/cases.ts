import type { Turn } from '../../roadmap/types';

function normalize(value: string) {
  return value.normalize('NFKC').replace(/\s+/g, '');
}

// The examples and patterns read chronologically. Turn.steps runs goal-first.
function matchesRoute(goal: RegExp, milestones: RegExp[], position: number) {
  return (turn: Turn) => {
    if (!goal.test(normalize(turn.goal)) || !turn.current) return false;
    // Score the returned steps themselves. The current field cannot supply a missing step.
    if (!milestones[position].test(normalize(turn.current))) return false;
    const steps = turn.steps.map(normalize).reverse();
    return steps.length === milestones.length && steps.every((step, i) => milestones[i].test(step));
  };
}

const app = /(?:タスク[をの]?管理|ToDo(?:管理)?)(?:用|の|する)?アプリ/i;
const design = /設計/;
const coding = /コーディング|実装|プログラミング|コードを?(?:書|作成)/;

export const cases = [
  {
    name: '卒業制作',
    input: '卒業制作でタスク管理アプリを作りたい。設計書は大体完成してるけど、コーディングはまだほとんど進んでない。',
    expected: '設計書 → コーディング（現在地）→ タスク管理アプリ完成',
    matches: matchesRoute(app, [design, coding], 1),
  },
  {
    name: '台湾旅行',
    input: '台湾旅行に行きたい。出発前に荷造りをする予定。今は航空券の予約中で、日程はもう決めた。',
    expected: '日程決定 → 航空券の予約（現在地）→ 荷造り → 台湾旅行',
    matches: matchesRoute(/台湾(?:へ?の?旅行|[にへ]行|渡航)/, [
      /日程|旅行日|日付/, /航空券|飛行機|フライト/, /荷造り|荷物の?準備|パッキング/,
    ], 1),
  },
  {
    name: '簿記3級',
    input: '簿記3級に合格したい。参考書を読み終えて、今は過去問を解いている。',
    expected: '参考書を読む → 過去問を解く（現在地）→ 簿記3級合格',
    matches: matchesRoute(/簿記(?:検定)?[3三]級/, [/参考書|テキスト|教材/, /過去問|過去の問題/], 1),
  },
  {
    name: '写真展',
    input: '写真展を開きたい。撮影は終わって、今は作品を選んでいるところ。次は印刷する。',
    expected: '撮影 → 作品選び（現在地）→ 印刷 → 写真展開催',
    matches: matchesRoute(/写真展|写真の?展示会/, [
      /撮影|写真を撮/, /(?:写真|作品)(?:を|の)?(?:選|セレクト)/, /印刷|プリント/,
    ], 1),
  },
  {
    name: 'アプリ開発（全工程）',
    input: 'タスク管理アプリを完成させたい。設計書、コーディング、テスト、発表準備の順で進める。今はコーディング中。',
    expected: '設計書 → コーディング（現在地）→ テスト → 発表準備 → アプリ完成',
    matches: matchesRoute(app, [design, coding, /テスト|動作を?確認/, /発表|プレゼン/], 1),
  },
];
