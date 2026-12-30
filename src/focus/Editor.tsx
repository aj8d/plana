import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronRight, Flag, GitFork, MapPin, Trash2 } from 'lucide-react';
import type { Goal, Task, Workspace } from './types';
import './editor.css';

export type EditorTarget =
  | { kind: 'goal'; id?: string }
  | { kind: 'task'; goalId: string; id?: string; parentId?: string; day?: string };

type Props = {
  target: EditorTarget;
  data: Workspace;
  today: string;
  saveGoal: (goal: Goal) => void;
  saveTask: (task: Task) => void;
  setCurrent: (id: string) => void;
  addChild: (task: Task) => void;
  remove: (target: EditorTarget) => void;
  move: (id: string, offset: 1 | -1) => void;
};

export function Editor(props: Props) {
  const { target } = props;
  // A child can be added without closing the surrounding dialog.
  const key = target.id ?? (target.kind === 'task' ? target.parentId ?? target.goalId : 'new-goal');
  return <EditForm key={target.kind + (target.id ? '-edit-' : '-new-') + key} {...props}/>;
}

function EditForm({ target, data, today, saveGoal, saveTask, setCurrent, addChild, move, remove }: Props) {
  const isTask = target.kind === 'task';
  const task = isTask ? data.tasks.find(t => t.id === target.id) : undefined;
  const existing = isTask ? task : data.goals.find(g => g.id === target.id);
  const source = isTask ? task ?? target : undefined;
  const parentId = source?.parentId ?? null;
  const parent = data.tasks.find(t => t.id === parentId);
  const originalDay = source?.day ?? '';
  const [goalId, setGoalId] = useState(source?.goalId ?? '');
  const [title, setTitle] = useState(existing?.title ?? '');
  const originalPurpose = !isTask && existing && 'purpose' in existing ? existing.purpose : undefined;
  const [purpose, setPurpose] = useState(originalPurpose ?? '');
  const [note, setNote] = useState(task?.note ?? '');
  const [day, setDay] = useState(originalDay);
  const [done, setDone] = useState(!!existing?.doneOn);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (existing) return;
    const id = requestAnimationFrame(() => field.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [existing]);

  if (target.id && !existing) return <p role="alert">この項目は削除されました。</p>;

  const dirty = purpose !== (originalPurpose ?? '') || title !== (existing?.title ?? '') || done !== !!existing?.doneOn ||
    day !== originalDay || note !== (task?.note ?? '') || goalId !== (source?.goalId ?? '');
  const goal = data.goals.find(g => g.id === goalId);
  const siblings = data.tasks.filter(t => t.goalId === goalId && t.parentId === parentId);
  const position = siblings.findIndex(t => t.id === task?.id);
  const current = task && data.currentId === task.id;
  const canSave = !!title.trim() && (!isTask || !!goal);

  function save() {
    if (!canSave) return;
    const item = {
      id: existing?.id ?? '',
      title: title.trim(),
      doneOn: done ? existing?.doneOn ?? today : null,
    };
    if (isTask) saveTask({ ...item, goalId, parentId, note, day: day || null });
    else saveGoal({ ...item, purpose: purpose.trim() });
  }

  return <form className="fe-editor" data-dirty={dirty} onSubmit={event => { event.preventDefault(); save(); }}>
    {isTask && (!task && !parentId && data.goals.length > 1
      ? <label className="fe-field">目標
          <select value={goalId} onChange={e => setGoalId(e.target.value)}>
            {!goal && <option value="">目標を選択</option>}
            {data.goals.map(g => <option key={g.id} value={g.id}>{g.title}</option>)}
          </select>
        </label>
      : <div className="fe-path">
          <Flag size={15} aria-hidden/>{goal?.title}
          {parent && <><ChevronRight size={14} aria-hidden/>{parent.title}</>}
        </div>)}
    <label className="fe-field">{isTask ? 'タスク名' : '目標名'}
      <input ref={field} required value={title} onChange={e => setTitle(e.target.value)}
        placeholder={isTask ? '次に取り組むこと' : '達成したいこと'} />
    </label>
    {!isTask && <label className="fe-field">実現したいこと
      <textarea rows={2} value={purpose} maxLength={300} onChange={e => setPurpose(e.target.value)}
        placeholder="どうなったら、達成できたと思えそうですか？"/>
    </label>}
    {isTask && <>
      <label className="fe-field">引継ぎメモ
        <textarea rows={3} value={note} onChange={e => setNote(e.target.value)}
          placeholder="どこまで進んだ？ 次はどこから？"/>
      </label>
      <div className="fe-line">
        <label className="fe-field fe-date">予定日
          <input type="date" value={day} min="0001-01-01" max="9999-12-31" onChange={e => setDay(e.target.value)}/>
        </label>
        <button type="button" disabled={day === today} onClick={() => setDay(today)}>今日</button>
        <button type="button" disabled={!day} onClick={() => setDay('')}>未定</button>
      </div>
    </>}
    <label className="fe-check">
      <input type="checkbox" checked={done} onChange={e => setDone(e.target.checked)}/>
      {isTask ? 'タスクを完了' : '目標を達成'}
    </label>
    {!isTask && <div className="fe-hint">未完了のタスクが残っていても目標を達成できます。</div>}
    {task && <div className="fe-tools">
      <div className="fe-line">
        {current ? <span className="fe-here"><MapPin size={15}/>現在地</span>
          : !task.doneOn && <button type="button" disabled={dirty} onClick={() => setCurrent(task.id)}>
              <MapPin size={15}/>現在地にする
            </button>}
        <button type="button" disabled={dirty} onClick={() => addChild(task)}><GitFork size={15}/>細分化する</button>
      </div>
      {siblings.length > 1 && <div className="fe-line">
        <span className="fe-position" role="status">順番　{position + 1} / {siblings.length}</span>
        <button type="button" disabled={dirty || position < 1} onClick={() => move(task.id, -1)}>
          <ArrowLeft size={15}/>一つ前へ
        </button>
        <button type="button" disabled={dirty || position >= siblings.length - 1} onClick={() => move(task.id, 1)}>
          一つ後へ<ArrowRight size={15}/>
        </button>
      </div>}
      {dirty && <span className="fe-hint" role="status">他の操作をするには、先に変更を保存してください。</span>}
    </div>}
    <div className="fe-end">
      {existing && <button className="fe-delete" type="button" disabled={dirty} onClick={() => remove(target)}>
        <Trash2 size={16}/>削除
      </button>}
      <button className="fe-save" type="submit" disabled={!canSave}>
        <Check size={17}/>{existing ? '保存する' : '追加する'}
      </button>
    </div>
  </form>;
}
