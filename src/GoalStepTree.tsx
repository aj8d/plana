import type { ReactNode } from 'react';
import { Check, Circle } from 'lucide-react';
import type { WorkspaceGoal, WorkspaceStep } from './goal-workspace';
import { locatePassage } from './passage-range';

export function StepMenu({ label, children }: { label: string; children: ReactNode }) {
  return <details className="gw-step-menu" onClick={event => {
    if (event.target instanceof Element && event.target.closest('button')) event.currentTarget.open = false;
  }} onKeyDown={event => {
    if (event.key === 'Escape' && event.currentTarget.open) {
      event.currentTarget.open = false;
      event.currentTarget.querySelector('summary')?.focus();
    }
  }}>
    <summary aria-label={label}>···</summary>
    <div>{children}</div>
  </details>;
}

export default function GoalStepTree({ goal, steps, fromNoteId, openSource, addToToday, divide }: {
  goal: WorkspaceGoal;
  steps: WorkspaceStep[];
  fromNoteId?: string;
  openSource: (step: WorkspaceStep) => void;
  addToToday: (step: WorkspaceStep) => void;
  divide: (step: WorkspaceStep) => void;
}) {
  const ids = new Set(steps.map(step => step.id));
  const byParent = new Map<string | null, WorkspaceStep[]>();
  for (const step of steps) {
    const parent = step.parentId && ids.has(step.parentId) ? step.parentId : null;
    const children = byParent.get(parent) ?? [];
    children.push(step);
    byParent.set(parent, children);
  }

  function branch(parent: string | null): ReactNode {
    const children = byParent.get(parent);
    if (!children?.length) return null;
    return <ul className="gw-path-list">
      {children.map(step => {
        const file = fromNoteId ? goal.notes.find(note => note.id === step.source.noteId) : undefined;
        const otherFile = file && file.id !== fromNoteId;
        const missingPassage = file && locatePassage(file.body, step.source) < 0;
        return <li key={step.id}>
          <div className="gw-path-row" data-done={!!step.completedOn}>
            {step.completedOn ? <Check size={14} /> : <Circle size={9} />}
            <div className="gw-path-text">
              <button className="gw-step-link" onClick={() => openSource(step)} title="元のメモへ">
                {step.source.text}
                {fromNoteId && <span className="gw-sr-only">{step.completedOn ? '（完了）' : '（未完了）'}</span>}
              </button>
              {otherFile && <small>{file.title.trim() || '無題のメモ'}</small>}
              {missingPassage && <small>元の一節は編集済み</small>}
            </div>
            <StepMenu label={step.source.text + 'の道筋での操作'}>
              {!step.completedOn && !goal.todayIds.includes(step.id) &&
                <button onClick={() => addToToday(step)}>今日取り組む</button>}
              <button onClick={() => divide(step)}>細分化する</button>
            </StepMenu>
          </div>
          {branch(step.id)}
        </li>;
      })}
    </ul>;
  }

  return branch(null);
}
