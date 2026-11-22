import { useId, useLayoutEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import { Plus } from 'lucide-react';
import type { Task } from './model';
import './task-notes.css';

type TaskNotesProps = {
  task: Task;
  noteInput: RefObject<HTMLTextAreaElement | null>;
  onNoteChange: (note: string) => void;
  onToggleChild: (id: string) => void;
  onSelectChild: (id: string) => void;
  onAddChild: (title: string) => void;
};

// Each task owns its input draft; an unfinished child title never moves to a
// different task when the graph selection changes.
export default function TaskNotes(props: TaskNotesProps) {
  return <TaskNotesEditor key={props.task.id} {...props} />;
}

function TaskNotesEditor({ task, noteInput, onNoteChange, onToggleChild, onSelectChild, onAddChild }: TaskNotesProps) {
  const id = useId();
  const [childTitle, setChildTitle] = useState('');
  const childInput = useRef<HTMLInputElement>(null);
  const composing = useRef(false);

  function fitNote() {
    const input = noteInput.current;
    if (!input) return;
    const panel = input.closest<HTMLElement>('.interaction-inspector');
    const scrollTop = panel?.scrollTop || 0;
    input.style.height = '0px';
    input.style.height = `${input.scrollHeight}px`;
    // Measuring a shorter draft must not jump the whole pane while typing.
    if (panel) panel.scrollTop = scrollTop;
  }

  useLayoutEffect(fitNote, [task.note]);

  useLayoutEffect(() => {
    const input = noteInput.current;
    if (!input) return;
    const panel = input.closest<HTMLElement>('.interaction-inspector');
    if (panel) panel.scrollTop = 0;
    let width = 0;
    let frame = 0;
    const observer = new ResizeObserver(([entry]) => {
      const nextWidth = entry!.contentRect.width;
      if (nextWidth === width) return;
      width = nextWidth;
      cancelAnimationFrame(frame);
      // Resize the observed textarea after the observer finishes delivery.
      if (width > 0) frame = requestAnimationFrame(fitNote);
    });
    observer.observe(input);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  function addChild(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = childTitle.trim();
    if (composing.current || !title) return;
    onAddChild(title);
    setChildTitle('');
    childInput.current?.focus();
  }

  return <div className="task-notes">
    <section className="task-notes-writing" aria-label="作業のメモ">
      <label htmlFor={`${id}-note`}>メモ</label>
      <textarea ref={noteInput} id={`${id}-note`} rows={6} value={task.note} onChange={(event) => onNoteChange(event.target.value)} placeholder="メモを書く…" />
    </section>
    <section id={`${id}-child-tasks`} className="task-notes-children" aria-labelledby={`${id}-children`}>
      <h2 id={`${id}-children`}>子タスク</h2>
      {task.children.length > 0 ? <ul>
        {task.children.map((child) => <li key={child.id} className={child.completed ? 'is-complete' : ''}>
          <input type="checkbox" checked={child.completed} aria-label={`${child.title}を完了`} onChange={() => onToggleChild(child.id)} />
          <button type="button" onClick={() => onSelectChild(child.id)} className="task-notes-open">{child.title}</button>
        </li>)}
      </ul> : null}
      <form className="task-notes-add" onSubmit={addChild}>
        <label className="task-notes-input-label" htmlFor={`${id}-child`}>子タスク名</label>
        <div>
          <input ref={childInput} id={`${id}-child`} value={childTitle} onChange={(event) => setChildTitle(event.target.value)} placeholder="次の一歩を書き足す" autoComplete="off" maxLength={160}
            onCompositionStart={() => { composing.current = true; }} onCompositionEnd={() => { composing.current = false; }}
            onKeyDown={(event) => { if (event.key === 'Enter' && (composing.current || event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault(); }} />
          <button type="submit" aria-label="子タスクを追加" title="子タスクを追加" disabled={!childTitle.trim()}><Plus size={18} strokeWidth={2.4} aria-hidden="true" /></button>
        </div>
      </form>
    </section>
  </div>;
}
