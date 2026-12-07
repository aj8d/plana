import { goalColor, type GoalColor } from './goal-colors';
import type { WorkspaceGoal, WorkspaceStep } from './goal-workspace';
import { selectedPassage, type PassageRange } from './passage-range';

type SearchEntry = {
  key: string;
  goalId: string;
  title: string;
  color: GoalColor;
  detail?: string;
};

export type WorkspaceMatch = SearchEntry & (
  | { kind: 'goal' | 'note'; noteId: string; passage?: PassageRange }
  | { kind: 'task'; step: WorkspaceStep }
);

function normalize(text: string) {
  return text.normalize('NFKC').toLowerCase();
}

function matchingLine(body: string, words: string[]): PassageRange | null {
  let fallback: PassageRange | null = null;
  for (const match of body.matchAll(/[^\n]+/g)) {
    const line = match[0];
    const start = match.index;
    const text = normalize(line);
    if (words.every(word => text.includes(word))) return selectedPassage(body, start, start + line.length);
    if (!fallback && words.some(word => text.includes(word))) fallback = selectedPassage(body, start, start + line.length);
  }
  return fallback;
}

export function searchWorkspace(goals: WorkspaceGoal[], term: string): WorkspaceMatch[] {
  const query = normalize(term).trim().replace(/\s+/g, ' ');
  if (!query) return [];
  const words = query.split(' ');
  const matches: { entry: WorkspaceMatch; rank: number }[] = [];

  function titleRank(title: string) {
    const normalized = normalize(title).trim().replace(/\s+/g, ' ');
    if (!words.every(word => normalized.includes(word))) return 0;
    if (normalized === query) return 3;
    return normalized.startsWith(query) ? 2 : 1;
  }

  for (const goal of goals) {
    const color = goalColor(goal);
    const target = { goalId: goal.id, color };
    const rank = titleRank(goal.title);
    const active = goal.notes.find(note => note.id === goal.activeNoteId) ?? goal.notes[0];
    if (rank && active) matches.push({ rank, entry: {
      ...target, kind: 'goal', key: JSON.stringify(['goal', goal.id]), title: goal.title, noteId: active.id,
    } });

    const noteNames = new Map(goal.notes.map(note => [note.id, note.title.trim() || '無題のメモ']));
    for (const note of goal.notes) {
      const title = noteNames.get(note.id)!;
      const noteRank = titleRank(title);
      const body = noteRank ? '' : normalize(note.body);
      if (!noteRank && !words.every(word => body.includes(word))) continue;
      const passage = noteRank ? undefined : matchingLine(note.body, words) ?? undefined;
      matches.push({ rank: noteRank, entry: {
        ...target, kind: 'note', key: JSON.stringify(['note', goal.id, note.id]), title, noteId: note.id,
        detail: passage ? goal.title + ' / ' + passage.text : goal.title, passage,
      } });
    }

    for (const step of goal.steps) {
      const stepRank = titleRank(step.source.text);
      if (!stepRank) continue;
      const noteName = noteNames.get(step.source.noteId);
      matches.push({ rank: stepRank, entry: {
        ...target, kind: 'task', key: JSON.stringify(['task', goal.id, step.id]), title: step.source.text, step,
        detail: noteName ? goal.title + ' / ' + noteName : goal.title,
      } });
    }
  }

  return matches.sort((a, b) => b.rank - a.rank).map(({ entry }) => entry);
}
