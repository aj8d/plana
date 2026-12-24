import type { Context, Turn } from './types';

// Offline demo. Preserve free-form labels and only infer a position from an explicit cue.
const now = /^(?:今は|現在地?は?|現状は|いまは|今ちょうど|(?:I'm |I am )?(?:currently |working on ))\s*/i;
const progress = /(?:終わった|完了した|完了済み?|(?:ほぼ|ほとんど)(?:完成|完了)|できた|(?:終わって|できて|進めて|取り組んで|やって|して)(?:いる|る|います)(?:ところ)?|作業中|途中|(?<!集|熱)中| is in progress)$/i;
const ready = /(?:始められる|始められます|始めたい|始める|できそう|取りかかれ(?:る|ます)|着手できる|ready to start|I can start now)$/i;
const thisStep = /^(?:ここ|これ|それ|この工程|この作業)(?:から|で|は|なら)?(?:なら)?$/;

export function needsHelp(input: string) {
  const words = input.trim().replace(now, '').replace(/^(?:まだ|全然|よく|ちょっと|何も)*/, '')
    .replace(/(?:です)?[。！!？?]*$/, '');
  return !words || /^(?:分からない|分かりません|わからない|わかりません|思いつかない|思いつきません|教えて|ヒント|候補を見たい|提案して|わかんない|どうしよう|(?:始めて|決めて|して|できて)(?:い?ない|いません)|未着手)$/.test(words);
}

function positionTitle(item: string) {
  if (thisStep.test(item) || /^(?:ここから|ここなら|これなら)?(?:今すぐ|今から)?(?:できる|できます|OK)$/i.test(item)) return '';
  if (now.test(item) || progress.test(item) || ready.test(item)) {
    const title = item.replace(now, '').replace(progress, '').replace(ready, '')
      .replace(/(?:[がをはに]|まで|から|なら|の)?(?:もう|すでに|既に|今すぐ|今から|すぐに?)?(?:ほとんど|ほぼ|だいたい)?$/, '').trim();
    return thisStep.test(title) ? '' : title;
  }
  return null;
}

function label(value: string) {
  return value.trim().replace(/^(?:[-*・●]|\d+[.)．])\s*/, '')
    .replace(/^(?:その前に|まずは?|次に|次は|それから|最後に|そして|あとは|then )\s*/i, '')
    .replace(/(?:かな|かも|だ?と思います|だ?と思う|です|ですね|だね|になります|\.)$/, '').trim();
}

export function demoTurn(context: Context, input: string): Turn {
  const sentences = input.trim().split(/(?:[。！？!]+|\.\s+|[、,]\s*(?=今は|現在は|いまは|まず|currently ))/i);
  if (!context.goal) {
    const [goal, ...rest] = sentences.shift()!.split(/\n|(?<=たい|です)[、,]/);
    sentences.unshift(rest.join('\n'));
    context = { goal: label(goal).replace(/^(?:私の)?(?:目標|ゴール)は\s*/, ''), steps: [] };
  }
  const known = new Map([context.goal, ...context.steps].map(value => [value.toLowerCase(), value]));
  const steps: string[] = [];
  let current: string | null = null;
  // Separate answers follow the interview backwards. Reverse chronological lists within each.
  for (const sentence of sentences.flatMap(value => value.split(/←|その前に|の前に/))) {
    const added: string[] = [];
    const parts = sentence.split(/(?<!て)、|[,，→・;；\n]+|->| then | and /i);
    for (const part of parts) {
      const item = label(part);
      if (!item || needsHelp(item)) continue;
      const latest = added.at(-1) ?? steps.at(-1) ?? context.steps.at(-1) ?? context.goal;
      const position = positionTitle(item);
      const title = position ?? item;
      const key = title.toLowerCase();
      if (position !== null) current = known.get(key) ?? (title || latest);
      if (title && !known.has(key)) {
        added.push(title);
        known.set(key, title);
      }
    }
    steps.push(...added.reverse());
  }
  return { goal: context.goal, steps, current };
}

// Each set runs backwards so that asking for help again offers an earlier step.
const examples: [RegExp, string[]][] = [
  [/卒業制作|アプリ|サイト|開発|プログラ|app|website/i,
    ['発表準備', 'テスト', 'コーディング', '画面設計', '要件整理', '使う人を決める']],
  [/試験|受験|資格|検定|英語|TOEIC|exam/i,
    ['模擬試験を受ける', '苦手分野の復習', '過去問を解く', '教材を選ぶ', '試験範囲を確認する']],
  [/旅|観光|trip|travel/i,
    ['荷物を準備する', '交通手段と宿を予約する', '旅程を決める', '行き先を決める', '予算を決める']],
  [/就職|転職|就活|内定|仕事探し/,
    ['面接対策', '応募書類の提出', '自己分析', '企業研究', '希望条件の整理']],
  [/マラソン|ランニング|走る|走り|marathon/i,
    ['本番の距離に挑戦する', '長距離の練習', '短い距離を走る', '練習の日を決める']],
];

export function demoSuggestions({ goal, steps }: Context): string[] {
  if (!goal) return ['卒業制作でアプリを完成させたい', '資格試験に合格したい', '海外旅行に行きたい'];
  const stages = examples.find(([pattern]) => pattern.test(goal))?.[1] ?? [];
  let next = 0;
  stages.forEach((stage, index) => {
    if (steps.some(step => step.includes(stage) || stage.includes(step))) next = index + 1;
  });
  const general = ['一度試してみる', '必要なものを準備する', '手順を調べる', '条件を整理する', '使える時間を確認する'];
  return [...stages.slice(next), ...general].filter(item => item !== goal && !steps.includes(item)).slice(0, 3);
}
