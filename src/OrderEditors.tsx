import { useState } from 'react';
import { ArrowDown, ArrowUp, CalendarArrowUp, Trash2 } from 'lucide-react';
import { Dialog } from './PlanEditors';
import { planTransferLabel } from './OrderedAgenda';
import { findTask } from './model';
import { cueLabel, effortLabel, makeCueItem, type CueItem, type CueType, type Effort,
  type OrderedPlan, type PlanItem, type TaskItem } from './ordered-plan';
import './order-editors.css';

type EditorProps = {
  plan: OrderedPlan;
  day: string;
  today: string;
  close: () => void;
  onMove: (delta: number) => void;
  onTransfer: () => void;
  onRemove: () => void;
};

type Actions = Pick<EditorProps, 'onMove' | 'onTransfer' | 'onRemove'>;

function ItemActions({ items, item, day, today, onMove, onTransfer, onRemove }: Actions & {
  items: PlanItem[];
  item: PlanItem;
} & Pick<EditorProps, 'day' | 'today'>) {
  const index = items.findIndex(entry => entry.kind === item.kind && entry.id === item.id);
  return <div className="order-item-actions" role="group" aria-label="プランの操作">
    <button type="button" aria-label="上へ移動" title="上へ移動" disabled={index <= 0}
      onClick={() => onMove(-1)}><ArrowUp size={16}/></button>
    <button type="button" aria-label="下へ移動" title="下へ移動" disabled={index < 0 || index >= items.length - 1}
      onClick={() => onMove(1)}><ArrowDown size={16}/></button>
    <button type="button" onClick={onTransfer}>
      <CalendarArrowUp size={15}/>{planTransferLabel(day, today)}
    </button>
    <button type="button" aria-label="プランから外す" title="プランから外す" onClick={onRemove}><Trash2 size={16}/></button>
  </div>;
}

export function TaskPlanEditor({ plan, day, today, item, onSave, close, ...actions }: EditorProps & {
  item: TaskItem;
  onSave: (item: TaskItem, effort: Effort) => void;
}) {
  const [start, setStart] = useState(item.start);
  const [effort, setEffort] = useState<Effort>(plan.efforts[item.id] ?? 'medium');
  const [cueId, setCueId] = useState(item.cueId ?? '');
  const items = plan.days[day] ?? [];
  const cues = items.filter((entry): entry is CueItem =>
    entry.kind === 'cue' && !(entry.cueType === 'completion' && entry.value === item.id));
  const efforts: Effort[] = ['light', 'medium', 'heavy'];
  const dirty = start !== item.start || (cueId || null) !== item.cueId || effort !== (plan.efforts[item.id] ?? 'medium');

  return <Dialog heading="プランの詳細" close={close}>
    <h3>{findTask(plan.root, item.id)?.title}</h3>
    <form onSubmit={event => {
      event.preventDefault();
      onSave({ ...item, start, cueId: cueId || null }, effort);
    }}>
      <div className="form-grid">
        <label>取り組む負担
          <select aria-label="取り組む負担" value={effort} onChange={event => setEffort(event.target.value as Effort)}>
            {efforts.map(option => <option key={option} value={option}>{effortLabel(option)}</option>)}
          </select>
        </label>
        <label>開始時刻
          <input type="time" value={start} onChange={event => setStart(event.target.value)}/>
        </label>
      </div>
      <label>きっかけ
        <select aria-label="きっかけ" value={cueId} onChange={event => setCueId(event.target.value)}>
          <option value="">指定しない</option>
          {cues.map(cue => <option key={cue.id} value={cue.id}>{cueLabel(cue, plan.root)}</option>)}
        </select>
      </label>
      <div className="dialog-actions order-dialog-footer">
        {!dirty && <ItemActions items={items} item={item} day={day} today={today} {...actions}/>}
        <button className="plan-primary" type="submit">変更を保存</button>
      </div>
    </form>
  </Dialog>;
}

export function CueEditor({ plan, day, today, item, onSave, close, ...actions }: EditorProps & {
  item: CueItem | null;
  onSave: (item: CueItem) => void;
}) {
  const items = plan.days[day] ?? [];
  const [type, setType] = useState<CueType>(item?.cueType ?? 'routine');
  const [routine, setRoutine] = useState(item?.cueType === 'routine' ? item.value : '');
  const [time, setTime] = useState(item?.cueType === 'time' ? item.value : '');
  const [source, setSource] = useState(item?.cueType === 'completion' ? item.value : '');
  const value = type === 'routine' ? routine.trim() : type === 'time' ? time : source;
  const sourceIds = items.filter((entry): entry is TaskItem =>
    entry.kind === 'task' && (!item || entry.cueId !== item.id)).map(entry => entry.id);
  if (item?.cueType === 'completion' && !sourceIds.includes(item.value) && findTask(plan.root, item.value)) {
    sourceIds.push(item.value);
  }
  const dirty = item && (item.cueType !== type || item.value !== value);

  return <Dialog heading={item ? 'きっかけを編集' : 'きっかけを追加'} close={close}>
    <form onSubmit={event => {
      event.preventDefault();
      if (value) onSave(item ? { ...item, cueType: type, value } : makeCueItem(type, value));
    }}>
      <label>きっかけの種類
        <select aria-label="きっかけの種類" value={type} onChange={event => setType(event.target.value as CueType)}>
          <option value="routine">生活習慣・出来事</option>
          <option value="time">時刻</option>
          <option value="completion" disabled={!sourceIds.length}>タスクの完了</option>
        </select>
      </label>
      {type === 'routine' && <label>出来事
        <input autoFocus required maxLength={160} placeholder="夕食を食べ終えたら" value={routine}
          onChange={event => setRoutine(event.target.value)}/>
      </label>}
      {type === 'time' && <label>時刻
        <input type="time" required value={time} onChange={event => setTime(event.target.value)}/>
      </label>}
      {type === 'completion' && <label>完了するタスク
        <select aria-label="完了するタスク" required value={source} onChange={event => setSource(event.target.value)}>
          <option value="">タスクを選択</option>
          {sourceIds.map(id => <option key={id} value={id}>{findTask(plan.root, id)?.title}</option>)}
        </select>
      </label>}
      <div className="dialog-actions order-dialog-footer">
        {item && !dirty && <ItemActions items={items} item={item} day={day} today={today} {...actions}/>}
        <button type="submit" className="plan-primary" disabled={!value}>{item ? '変更を保存' : '追加する'}</button>
      </div>
    </form>
  </Dialog>;
}
