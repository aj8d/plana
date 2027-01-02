import type { Context, Turn } from '../../roadmap/types';

function normalize(s: string) {
  return s.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
}

// The model can paraphrase the goal, but only the review is allowed to invent an
// intermediate step. Keep existing user labels intact (including hand edits).
export function groundTurn(context: Context, input: string, raw: Turn): Turn {
  const text = normalize(input);
  const existing = new Map([context.goal, ...context.steps].map(s => [normalize(s), s]));
  function grounded(label: string) {
    const key = normalize(label);
    return existing.get(key) ?? (key && text.includes(key) ? label.trim() : '');
  }

  const current = (raw.current && grounded(raw.current)) || null;
  const steps = new Map<string, string>();
  function include(label: string) {
    const k = normalize(label);
    if (k && !existing.has(k) && k !== normalize(raw.goal) && !steps.has(k)) steps.set(k, label);
  }
  for (const name of raw.steps) include(grounded(name));
  if (current) include(current);

  // Recover short, explicit prior milestones omitted by the model. Do not mark
  // them complete: "ほぼ完成" is a location cue, not a completion event.
  const prior = new Set<string>();
  if (current) {
    for (const clause of input.split(/[。、,，\n！？!?]/)) {
      const match = clause.trim().match(/^(.{1,24}?)(?:は|が)(?:もう|すでに|大体|だいたい|ほぼ|ほとんど)*(?:完了した|完了済み|終わった|終わって|決めた|完成した|完成して|できた)/);
      if (!match || /^(?:い?ない|い?ません|から|ら)/.test(clause.trim().slice(match[0].length))) continue;
      const label = match[1].trim();
      const name = normalize(label);
      if (!name || name === normalize(current)) continue;
      if (existing.has(name)) {
        prior.add(name);
        continue;
      }
      const key = [...steps.keys()].find(k => k.includes(name) || name.includes(k));
      if (!key) include(label);
      prior.add(key ?? name);
    }
  }

  // Prefer the order explicitly supplied by the user to the model's ordering.
  const entries = [...steps.entries()];
  const ordered = input.split(/[。\n]/).map(normalize).find(sentence => {
    if (!entries.every(([k]) => sentence.includes(k))) return false;
    if (/の順[にで]|→/.test(sentence)) return true;
    const list = sentence.split(/[、,]/);
    return list.length > 1 && list.every(item => steps.has(item));
  });
  if (ordered) {
    entries.sort(([a], [b]) => ordered.indexOf(b) - ordered.indexOf(a));
  } else if (current) {
    // Stable sort keeps the inferred order when the sentence supplies no cue.
    const phase = (k: string) => {
      if (k === normalize(current)) return 0;
      if (prior.has(k)) return -1;
      if (['次は', '次に', 'その後', '最後に'].some(prefix => text.includes(prefix + k))) return 1;
      return 0;
    };
    entries.sort(([a], [b]) => phase(b) - phase(a));
  }
  const result: Turn = { goal: context.goal || raw.goal, steps: entries.map(([, title]) => title), current };
  if (current && !existing.has(normalize(current))) {
    // The first named past step in goal-first order is the most recent one.
    const after = context.steps.find(step => prior.has(normalize(step)));
    if (after) result.after = after;
  }
  return result;
}

export const blank: Turn = { goal: '', steps: [], current: null };

export function addTurn(plan: Turn, turn: Turn): Turn {
  const goal = plan.goal || turn.goal.trim();
  const known = new Set([goal, ...plan.steps]);
  const added = new Set(turn.steps.map(title => title.trim()));
  // A model can mention the current milestone only in the current field.
  const current = turn.current?.trim() || null;
  if (current) added.add(current);
  const fresh = [...added].filter(title => title && !known.has(title));
  if (!goal || (plan.goal && !fresh.length && !current)) return plan;
  // In goal-first order, work after an explicit prior milestone sits above it.
  const anchor = turn.after ? plan.steps.indexOf(turn.after) : -1;
  const index = anchor < 0 ? plan.steps.length : anchor;
  const steps = [...plan.steps.slice(0, index), ...fresh, ...plan.steps.slice(index)];
  return { goal, steps, current };
}
