import { expect, test } from 'bun:test';
import { extractStep, sampleWorkspace, reviseWorkspaceNote, stepsFromNote, type WorkspaceStep } from './goal-workspace';
import { locatePassage, selectedPassage } from './passage-range';

test('a step keeps its original wording even after its note changes', () => {
  const goal = sampleWorkspace().goals[0];
  const note = goal.notes[0];
  const quote = 'ログインに失敗する入力例を1件書く';
  const start = note.body.indexOf(quote);
  const range = selectedPassage(note.body, start, start + quote.length)!;
  const source = { noteId: note.id, ...range };
  const draft = extractStep(goal, source, 'first', null, false, '2026-12-06');
  const planned = extractStep(draft, source, 'duplicate', null, true, '2026-12-06');
  expect(planned.steps).toEqual(draft.steps);
  expect(planned.todayIds).toEqual(['first']);

  const shifted = reviseWorkspaceNote(planned, note, '追記\n' + note.body);
  expect(shifted.steps[0].source.start).toBe(start + 3);
  const removed = reviseWorkspaceNote(shifted, shifted.notes[0], '本文を変更');
  expect(removed.steps[0].source).toEqual({ noteId: note.id, start: -1, text: quote });
  const ambiguous = reviseWorkspaceNote(removed, removed.notes[0], quote + '\n' + quote);
  expect(locatePassage(ambiguous.notes[0].body, ambiguous.steps[0].source)).toBe(-1);
  const restored = reviseWorkspaceNote(ambiguous, ambiguous.notes[0], quote);
  expect(restored.steps[0].source.start).toBe(0);
});

test('note branches reveal ancestors and descendants across notes without unrelated siblings', () => {
  const step = (id: string, noteId: string, parentId: string | null): WorkspaceStep => ({
    id, source: { noteId, text: id, start: 0 }, parentId, completedOn: null,
  });
  const steps = [step('root', 'a', null), step('child', 'b', 'root'), step('sibling', 'c', 'root'),
    step('grandchild', 'd', 'child'), step('separate', 'c', null)];

  expect(stepsFromNote(steps, 'a').map(item => item.id)).toEqual(['root', 'child', 'sibling', 'grandchild']);
  expect(stepsFromNote(steps, 'b').map(item => item.id)).toEqual(['root', 'child', 'grandchild']);
  expect(stepsFromNote(steps, 'empty')).toEqual([]);
});
