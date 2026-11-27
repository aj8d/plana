import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type { Task } from './model';

export function Dialog({ heading, children, close }: { heading: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const el = ref.current!; el.showModal(); return () => el.close(); }, []);
  return <dialog ref={ref} className="plan-dialog" onCancel={e => { e.preventDefault(); close(); }} aria-labelledby="plan-dialog-title">
    <header><h2 id="plan-dialog-title">{heading}</h2><button aria-label="閉じる" onClick={close}><X size={18}/></button></header>{children}</dialog>;
}
export function TaskEditor({ mode, task, close, save }: { mode: 'note' | 'child'; task: Task; close: () => void;
  save: (title: string, note: string) => void }) {
  const [title, setTitle] = useState(mode === 'child' ? '' : task.title);
  const [note, setNote] = useState(mode === 'child' ? '' : task.note);
  return <Dialog heading={mode === 'child' ? '子タスクを追加' : '作業のメモ'} close={close}>
    <form onSubmit={e => { e.preventDefault(); if (title.trim()) save(title.trim(),note); }}>
      {mode === 'child' && <p className="editor-parent">{task.title} の下に追加</p>}
      <label>作業名<input autoFocus required maxLength={160} value={title} onChange={e => setTitle(e.target.value)}/></label>
      <label>メモ<textarea rows={3} value={note} onChange={e => setNote(e.target.value)}/></label>
      <div className="dialog-actions"><button className="plan-primary" disabled={!title.trim()}>{mode === 'child' ? '追加する' : '保存する'}</button></div>
    </form></Dialog>;
}
