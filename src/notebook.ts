import { nextDay } from './day-plan';
import { validDay } from './today-schedule';

export const NOTEBOOK_KEY = 'plana.notebook.v1';

export type Passage = { day: string; start: number; text: string };
export type FlowItem = { id: string; source: Passage; done: boolean; movedTo?: string };
export type Goal = { id: string; title: string; passages: Passage[] };
export type Notebook = {
  notes: Record<string, string>;
  flow: Record<string, FlowItem[]>;
  closed: string[];
  goals: Goal[];
};

export function sampleNotebook(today: string): Notebook {
  const yesterday = nextDay(today, -1);
  const question = '先生にテストの完成例を聞く';
  const step = 'ログイン失敗時の入力例を1件書く';
  const previous = 'レビューで、テスト内容がまだ抽象的だと言われた。\n\n' + question + '。';
  const note = 'WBSの修正\n  テスト内容を具体化する\n    ' + step + '\n\n提出前に、テストを実施する人が迷わないか確認したい。';
  return {
    notes: { [today]: note, [yesterday]: previous },
    flow: { [today]: [{ id: 'sample-step', source: { day: today, start: note.indexOf(step), text: step }, done: false }] },
    closed: [yesterday],
    goals: [{ id: 'sample-goal', title: '卒業制作', passages: [{ day: yesterday, start: previous.indexOf(question), text: question }] }],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function isPassage(value: unknown): value is Passage {
  return isRecord(value) && typeof value.day === 'string' && validDay(value.day)
    && typeof value.start === 'number' && Number.isInteger(value.start) && value.start >= -1
    && typeof value.text === 'string' && !!value.text.trim();
}

export function readNotebook(raw: string | null, today: string): Notebook {
  if (raw) {
    try {
      const value: unknown = JSON.parse(raw);
      if (isRecord(value) && isRecord(value.notes) && isRecord(value.flow)
        && Array.isArray(value.closed) && Array.isArray(value.goals)) {
        const notes = Object.fromEntries(Object.entries(value.notes).filter(
          (entry): entry is [string, string] => validDay(entry[0]) && typeof entry[1] === 'string'));
        const flow = Object.fromEntries(Object.entries(value.flow).filter(([day]) => validDay(day)).map(([day, items]) => [
          day, Array.isArray(items) ? items.filter(item => isRecord(item) && typeof item.id === 'string'
            && isPassage(item.source) && typeof item.done === 'boolean'
            && (item.movedTo === undefined || typeof item.movedTo === 'string' && validDay(item.movedTo))) : [],
        ]));
        const goals = value.goals.filter(goal => isRecord(goal) && typeof goal.id === 'string'
          && typeof goal.title === 'string' && goal.title.trim() && Array.isArray(goal.passages))
          .map(goal => ({ ...goal, passages: goal.passages.filter(isPassage) }));
        return { notes, flow, closed: value.closed.filter(day => typeof day === 'string' && validDay(day)), goals };
      }
    } catch { /* A malformed snapshot cannot be opened. */ }
  }
  return sampleNotebook(today);
}

export function samePassage(a: Passage, b: Passage) {
  return a.day === b.day && a.start === b.start && a.text === b.text;
}

export function passageAt(day: string, note: string, start: number, end: number): Passage | null {
  if (start === end) {
    const newline = start === 0 ? -1 : note.lastIndexOf('\n', start - 1);
    end = note.indexOf('\n', start);
    start = newline + 1;
    if (end < 0) end = note.length;
  }
  const selected = note.slice(start, end);
  const text = selected.trim();
  return text ? { day, start: start + selected.length - selected.trimStart().length, text } : null;
}

export function outlineParent(note: string, source: Passage) {
  if (source.start < 0) return '';
  const lines = note.slice(0, source.start).split('\n');
  const indentation = (line: string) => line.match(/^[ \t]*/)?.[0].replaceAll('\t', '  ').length ?? 0;
  const depth = indentation(lines.pop() ?? '');
  if (!depth) return '';
  return lines.reverse().find(line => line.trim() && indentation(line) < depth)?.trim() ?? '';
}

export function reviseNote(book: Notebook, day: string, text: string): Notebook {
  const previous = book.notes[day] ?? '';
  if (previous === text) return book;
  let prefix = 0;
  while (prefix < Math.min(previous.length, text.length) && previous[prefix] === text[prefix]) prefix++;
  let suffix = 0;
  while (suffix < Math.min(previous.length, text.length) - prefix
    && previous[previous.length - suffix - 1] === text[text.length - suffix - 1]) suffix++;
  function update(source: Passage): Passage {
    if (source.day !== day || source.start < 0) return source;
    const oldEnd = source.start + source.text.length;
    if (oldEnd <= prefix) return source;
    if (source.start >= previous.length - suffix) {
      return { ...source, start: source.start + text.length - previous.length };
    }
    // Keep the quoted words when the edited region touches them. Only relink an unambiguous match.
    const match = text.indexOf(source.text);
    return { ...source, start: match >= 0 && match === text.lastIndexOf(source.text) ? match : -1 };
  }
  const flow = Object.fromEntries(Object.entries(book.flow).map(([date, items]) => [
    date, items.map(item => ({ ...item, source: update(item.source) })),
  ]));
  const goals = book.goals.map(goal => ({ ...goal, passages: goal.passages.map(update) }));
  return { ...book, notes: { ...book.notes, [day]: text }, flow, goals };
}

export function setFlow(book: Notebook, day: string, items: FlowItem[]): Notebook {
  const closed = items.some(item => !item.done && !item.movedTo) ? book.closed.filter(date => date !== day) : book.closed;
  const history = (book.flow[day] ?? []).filter(item => item.movedTo);
  return { ...book, flow: { ...book.flow, [day]: [...items, ...history] }, closed };
}

export function finishDay(book: Notebook, day: string): Notebook {
  const tomorrow = nextDay(day);
  const items = book.flow[day] ?? [];
  const next = [...(book.flow[tomorrow] ?? [])];
  const history = items.map(item => {
    if (item.done || item.movedTo) return item;
    if (!next.some(other => !other.movedTo && samePassage(other.source, item.source))) {
      next.push({ ...item, done: false });
    }
    return { ...item, movedTo: tomorrow };
  });
  return { ...book, flow: { ...book.flow, [day]: history, [tomorrow]: next },
    closed: [...new Set([...book.closed, day])] };
}
