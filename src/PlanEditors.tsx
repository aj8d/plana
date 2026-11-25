import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, CalendarArrowUp, Trash2, X } from 'lucide-react';
import { clockTime, nextDay, placeSlot, type Plan, type Slot } from './day-plan';
import type { Task } from './model';

function Dialog({ heading, children, close }: { heading: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const el = ref.current!; el.showModal(); return () => el.close(); }, []);
  return <dialog ref={ref} className="plan-dialog" onCancel={e => { e.preventDefault(); close(); }} aria-labelledby="plan-dialog-title">
    <header><h2 id="plan-dialog-title">{heading}</h2><button aria-label="閉じる" onClick={close}><X size={18}/></button></header>{children}</dialog>;
}
export function SlotEditor({ plan, task, initial, existing, close, save, remove }: { plan: Plan; task: Task; initial: Slot; existing: boolean;
  close: () => void; save: (slot: Slot) => void; remove: () => void }) {
  const [time, setTime] = useState(clockTime(initial.start ?? 540));
  const [untimed, setUntimed] = useState(initial.start === null);
  const [duration, setDuration] = useState(String(initial.duration));
  const [fixed, setFixed] = useState(initial.fixed);
  const [error, setError] = useState('');
  const [h,m] = time.split(':').map(Number);
  const slot = { ...initial, start: untimed ? null : h! * 60 + m!, duration: Number(duration), fixed: !untimed && fixed };
  const proposed = placeSlot(plan.slots, slot, initial.day);
  function submit(moveDay: boolean) {
    const candidate = { ...slot, day: moveDay ? nextDay(initial.day) : initial.day };
    const result = placeSlot(plan.slots, candidate, initial.day);
    if ('error' in result) setError(result.error); else save(candidate);
  }
  return <Dialog heading={existing ? '予定を編集' : '予定に置く'} close={close}><h3>{task.title}</h3>
    <form onSubmit={e => { e.preventDefault(); submit(false); }}>
      <div className="form-grid"><label>開始時刻<input aria-label="開始時刻" type="time" step="900" required={!untimed} disabled={untimed} value={time} onChange={e => {setTime(e.target.value); setError('');}}/></label>
      <label>所要時間（分）<input type="number" min="15" max="1440" step="15" required value={duration} onChange={e => {setDuration(e.target.value); setError('');}}/></label></div>
      <label className="plan-check"><input type="checkbox" checked={untimed} onChange={e => {setUntimed(e.target.checked); setFixed(false); setError('');}}/>時刻はあとで決める</label>
      {!untimed && <label className="plan-check"><input type="checkbox" checked={fixed} onChange={e => {setFixed(e.target.checked); setError('');}}/>開始時刻を固定する</label>}
      <p className="form-feedback" role="status">{error || ('error' in proposed ? proposed.error : (proposed.shifted ? '後ろの予定を' + proposed.shifted + '件移動します。' : ''))}</p>
      <div className="dialog-actions">{existing && <button type="button" className="icon-btn" title="予定から外す" aria-label="予定から外す" onClick={remove}><Trash2 size={16}/></button>}
        <button type="button" onClick={() => submit(true)}><CalendarArrowUp size={15}/>翌日へ移す</button>
        <button className="plan-primary" type="submit">{existing ? '変更を保存' : '配置する'}<ArrowRight size={15}/></button></div>
    </form></Dialog>;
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
