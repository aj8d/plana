import type { Intent } from './intentPlan';

type Candidate = { key: string; title: string };
type Mention = { key: string; start: number; end: number };
const words = new Intl.Segmenter('ja', { granularity: 'word' });
const normalize = (s: string) => s.normalize('NFKC').toLowerCase();

// Require a whole, distinctive word. A shared word such as 資料 cannot
// distinguish two different tasks, even if Nano selected just one of them.
function mentions(note: string, items: Candidate[]) {
  const keys = new Map<string, string | null>();
  for (const item of items) {
    for (const { segment } of words.segment(normalize(item.title))) {
      if (segment.length < 2 || !/^[\p{Script=Han}\p{Script=Katakana}ーa-z0-9]+$/u.test(segment)) continue;
      const previous = keys.get(segment);
      keys.set(segment, previous === undefined || previous === item.key ? item.key : null);
    }
  }
  const found: Mention[] = [];
  for (const { segment, index } of words.segment(note)) {
    const key = keys.get(segment);
    if (!key) continue;
    const last = found.at(-1);
    if (last?.key === key && !/[。、,\n]/.test(note.slice(last.end, index))) last.end = index + segment.length;
    else found.push({ key, start: index, end: index + segment.length });
  }
  return found;
}

function sequence(note: string, found: Mention[], tasks: string[]) {
  const order = found.map(m => m.key);
  if (tasks.length < 2 || found.length !== tasks.length || new Set(order).size !== tasks.length
    || !order.every(key => tasks.includes(key))) return;
  const gaps = found.slice(1).map((m, i) => note.slice(found[i].end, m.start));
  const reverse = /^\s*(?:の前に|より(?:も)?先に|に先立って)/;
  if (gaps.some(gap => reverse.test(gap))) {
    if (gaps.length === 1) return order.reverse();
    return;
  }
  const suffix = note.slice(found.at(-1)!.end);
  if (gaps.some(gap => /を最後に|を後回し|より後に/.test(gap))) return;
  if (/^[^。]{0,10}(?:の|この)順(?:番)?(?:で|に|。|$)/.test(suffix)
    || gaps.every(gap => /(?:て|で)から|の(?:後|あと)に|次(?:に|は)|続いて|それから|(?:^|[。、,])\s*最後に|終えたら|→/.test(gap))) {
    return order;
  }
}

function priorityTask(note: string, items: Candidate[]) {
  const markers = [...note.matchAll(/(?:最)?優先/g)];
  if (markers.length !== 1) return;
  const { 0: word, index } = markers[0];
  const after = note.slice(index + word.length);
  if (/^(?:順位|度)/.test(after)
    || /しな|したくな|な[いく]|では|じゃ|せず|限ら/.test(after.split(/[。、,\n]/)[0])) return;
  const before = note.slice(0, index).split(/[。、,\n]/).at(-1)!.trim();
  const target = /^(?:は|するのは|したいのは|[:：])/.test(after)
    ? after.split(/[。、,\n]/)[0] : /(?:を|が|は|で)$/.test(before) ? before : '';
  const matches = mentions(target, items);
  if (matches.length === 1 && !/以外|除く|後回し/.test(target)) return matches[0].key;
}

// The resolver cannot see case IDs, expected fields or scores. It never
// adds or drops a task, guesses a time, or rewrites the recorded Nano reply.
export function applyHints(text: string, items: Candidate[], raw: Intent) {
  const corrections: string[] = [];
  const note = normalize(text);
  const intent = { ...raw };
  if (raw.rest || !raw.tasks.length || new Set(raw.tasks).size !== raw.tasks.length
    || raw.tasks.some(key => !items.some(item => item.key === key))) return { intent, corrections };
  const priority = priorityTask(note, items);
  if (priority && raw.tasks.includes(priority) && priority !== raw.priority) {
    intent.priority = priority;
    corrections.push('最優先');
  }
  if (!/順不同|順番は自由|どちらでも|しない|やらない|やめ|不要|除外|ではなく|じゃなく/.test(note)) {
    const order = sequence(note, mentions(note, items), raw.tasks);
    if (order && (!note.includes('優先') || priority === order[0])) {
      if (order.some((key, i) => key !== raw.tasks[i]) || (intent.priority && intent.priority !== order[0])) {
        intent.tasks = order;
        intent.priority = priority ?? '';
        corrections.push('順序');
      }
    }
  }
  return { intent, corrections };
}
