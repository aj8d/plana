import { createSession } from '../../focus/nanoSession';
import { unassignedCandidates } from '../../tabs/dayProposal';
import { clock } from '../../tabs/timePlan';
import type { Sample } from './cases';
import type { Intent } from './intentPlan';

const instructions = `note から本人が希望する条件だけを抜き出し、JSON で返してください。予定を組んだり、空き時間を計算したりしません。
start と end は作業できる時間の開始と終了です。24時間制の HH:MM で、指定のない側は空文字です。「今から」は現在時刻 now、「午前中だけ」は now から 12:00 です。
items の title と note を照合し、今日希望された作業だけを実行順に tasks に入れます。値は必ず候補の key を一度ずつ。入力の配列順や番号順に戻しません。「続き」は last で特定します。禁止・明日回しの作業を除き、該当なしは []。
「BをしてからA」「Aの前にB」は共に B の key、A の key の順です。最初・次・最後の指定を守ります。
最優先の指定があれば priority にその作業の key を入れ、同じ key を必ず tasks にも入れます。作業名や順位の数字を返しません。順番だけの指定や優先指定なしは空文字です。
minutes は明示された作業1件あたりの分数、breakMinutes は明示された休憩の分数です。各々、指定がなければ 0 です。
rest は終日休むときだけ true です。一部の時間だけ休む場合も含め、ほかは false です。`;

const string = { type: 'string' };
const duration = { type: 'integer', minimum: 0 };
function constraint(keys: string[]) {
  const properties = {
    start: string, end: string,
    tasks: { type: 'array', items: keys.length ? { type: 'string', enum: keys } : string },
    priority: { type: 'string', enum: ['', ...keys] },
    minutes: duration, breakMinutes: duration, rest: { type: 'boolean' },
  } satisfies Record<keyof Intent, object>;
  return { type: 'object', properties, required: Object.keys(properties) };
}

// A fresh session sees only the request and its references. Keep even malformed
// answers intact so the measurement can distinguish format and reading errors.
export async function readIntent({ note, now, data }: Sample, signal: AbortSignal): Promise<string> {
  const items = unassignedCandidates(data).map(({ key, title, last }) => ({ key, title, last }));
  const responseConstraint = constraint(items.map(item => item.key));
  const session = await createSession(signal, () => {}, instructions);
  try {
    signal.throwIfAborted();
    const raw = await session.prompt(JSON.stringify({ note, now: clock(now), items }), { signal, responseConstraint });
    signal.throwIfAborted();
    return raw;
  } finally {
    session.destroy();
  }
}
