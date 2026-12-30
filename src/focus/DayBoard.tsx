import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  ArrowDown, ArrowUp, Check, Clock3, Coffee, GripVertical, ListPlus, LockKeyhole,
  Moon, Play, Plus, Sun, Sunrise, Target, X,
} from 'lucide-react';
import {
  addPlacements, candidates, getPlan, moveItem, newId, periodAt, periodLabel, periods, removeItem,
  type DayPlan, type FixedEvent, type Period, type Placement, type PlanItem,
} from './daily';
import { dayLabel } from './dates';
import { suggestDay } from './daySuggestions';
import type { Task, ViewProps } from './types';
import './dayBoard.css';

type Props = ViewProps & {
  onChange: (plan: DayPlan) => void;
  start: (taskId: string) => void;
  editTarget: (taskId: string) => void;
};
const icons = { morning: Sunrise, afternoon: Sun, evening: Moon };

function FixedForm({ add }: { add: (event: FixedEvent) => void }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button className="fd-secondary" onClick={() => setOpen(true)}>
    <Clock3 size={16}/>固定予定を追加</button>;
  return <form className="fd-form" onKeyDown={e => { if (e.key === 'Escape') setOpen(false); }}
    onSubmit={e => {
      e.preventDefault();
      const form = new FormData(e.currentTarget);
      const title = String(form.get('title')).trim();
      if (!title) return;
      add({ id: newId(), time: String(form.get('time')), title });
      setOpen(false);
    }}>
    <input name="time" type="time" required aria-label="固定する時刻" autoFocus/>
    <input name="title" required pattern=".*\S.*" maxLength={120} aria-label="固定予定の名前" placeholder="例　チームレビュー"/>
    <button className="fd-primary">固定する</button>
    <button type="button" className="fd-icon" onClick={() => setOpen(false)} aria-label="キャンセル"><X size={16}/></button>
  </form>;
}

function useSuggestions(data: Props['data'], today: string) {
  const [picks, setPicks] = useState<Placement[]>([]);
  const [waiting, setWaiting] = useState(false);
  const [message, setMessage] = useState('');
  const request = useRef<AbortController | null>(null);

  function cancel() {
    request.current?.abort();
    request.current = null;
    setWaiting(false);
    setMessage('');
  }

  // Never apply a response to a board that changed while the model was busy.
  useEffect(() => {
    setWaiting(false);
    setMessage('');
    return () => request.current?.abort();
  }, [data, today]);
  useEffect(() => setPicks([]), [today]);

  async function suggest() {
    cancel();
    const controller = new AbortController();
    request.current = controller;
    setWaiting(true);
    try {
      const result = await suggestDay(data, today, controller.signal);
      if (controller.signal.aborted) return;
      setPicks(result);
      if (!result.length) setMessage('今回は提案がありません。時間帯を選んで追加できます。');
    } catch {
      if (!controller.signal.aborted) setMessage('提案を取得できませんでした。もう一度お試しください。');
    } finally {
      if (request.current === controller && !controller.signal.aborted) {
        request.current = null;
        setWaiting(false);
      }
    }
  }
  return { picks, setPicks, waiting, message, cancel, suggest };
}

export function DayBoard({ data, today, start, editTarget, addGoal, addTask, onChange }: Props) {
  const plan = getPlan(data, today);
  const options = candidates(data, today);
  const future = options.filter(t => t.day && t.day > today);
  const tasks = new Map(data.tasks.map(t => [t.id, t]));
  const suggestions = useSuggestions(data, today);
  const picks = suggestions.picks.filter(p => options.some(t => t.id === p.taskId));
  const [drag, setDrag] = useState<PlanItem>();
  const [drop, setDrop] = useState<{ zone: Period | 'candidates'; before?: string }>();

  function change(next: DayPlan) {
    suggestions.cancel();
    // An individual pick leaves the rest available, excluding anything already placed.
    suggestions.setPicks(picks.filter(p => !next.items.some(i => i.kind === 'task' && i.taskId === p.taskId)));
    onChange(next);
  }
  function begin(e: DragEvent, item: PlanItem) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', item.id);
    setDrag(item);
  }
  function clear() { setDrag(undefined); setDrop(undefined); }
  function position(e: DragEvent<HTMLElement>) {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-item]');
    if (!row) return;
    const rect = row.getBoundingClientRect();
    return e.clientY < rect.top + rect.height / 2 ? row.dataset.item
      : row.nextElementSibling?.getAttribute('data-item') ?? undefined;
  }

  function candidate(task: Task) {
    const suggestion = picks.find(p => p.taskId === task.id);
    const goal = data.goals.find(g => g.id === task.goalId);
    const date = task.day && (task.day === today ? '今日' : dayLabel(task.day));
    return <li className="fd-option" key={task.id} draggable onDragStart={e =>
      begin(e, { id: task.id, taskId: task.id, kind: 'task', period: 'morning' })}>
      <GripVertical className="fd-grip" size={16}/>
      <div className="fd-copy">
        <strong>{task.title}</strong>
        <small title={goal?.title}>{date && <span>{date}　</span>}{goal?.title}</small>
      </div>
      <div className="fd-choose">
        {periods.map(period => <button key={period} data-pick={suggestion?.period === period}
          aria-label={task.title + 'を' + periodLabel[period] + 'に追加'}
          aria-description={suggestion?.period === period ? '提案された時間帯' : undefined}
          onClick={() => change(addPlacements(plan, [{ taskId: task.id, period }]))}>
          {periodLabel[period]}</button>)}
      </div>
    </li>;
  }

  function placed(item: PlanItem, index: number, rows: PlanItem[]) {
    const task = item.kind === 'task' ? tasks.get(item.taskId) : undefined;
    if (item.kind === 'task' && !task) return null;
    const label = item.kind === 'break' ? item.title : task!.title;
    const done = !!task?.doneOn;
    return <li key={item.id} data-item={item.id} className="fd-item" data-kind={item.kind}
      data-before={drop?.before === item.id} draggable={!done} onDragStart={e => begin(e, item)}>
      {done ? <Check size={16}/> : <GripVertical className="fd-grip" size={16}/>}
      <div className="fd-copy">
        <strong>{item.kind === 'break' && <Coffee size={15}/>}{label}{done && '　完了'}</strong>
        {task && !done && <button className="fd-target" aria-label={label + 'の今日の到達点'}
          aria-description={plan.targets[task.id]} onClick={() => editTarget(task.id)}><Target size={14}/>
          {plan.targets[task.id] || '今日の到達点を決める'}</button>}
      </div>
      {!done && <>
        {task && <button className="fd-start" aria-label={label + 'を始める'} onClick={() => start(task.id)}>
          <Play size={12}/>始める</button>}
        <select aria-label={label + 'の時間帯'} value={item.period}
          onChange={e => change(moveItem(plan, { ...item, period: e.target.value as Period }))}>
          {periods.map(p => <option value={p} key={p}>{periodLabel[p]}</option>)}
        </select>
        <button className="fd-icon" aria-label={label + 'を上へ'} disabled={!index}
          onClick={() => change(moveItem(plan, item, rows[index - 1].id))}><ArrowUp size={15}/></button>
        <button className="fd-icon" aria-label={label + 'を下へ'} disabled={index === rows.length - 1}
          onClick={() => change(moveItem(plan, item, rows[index + 2]?.id))}><ArrowDown size={15}/></button>
        <button className="fd-icon" aria-label={label + (task ? 'を候補に戻す' : 'を外す')}
          title={task ? '候補に戻す' : '予定から外す'} onClick={() => change(removeItem(plan, item.id))}><X size={16}/></button>
      </>}
    </li>;
  }

  function slot(period: Period) {
    const name = periodLabel[period];
    const Icon = icons[period];
    const rows = plan.items.filter(i => i.period === period);
    const fixed = plan.fixed.filter(f => periodAt(f.time) === period)
      .sort((a, b) => a.time.localeCompare(b.time));
    return <section className="fd-slot" key={period} aria-label={name} data-slot={period}
      data-over={drop?.zone === period} onDragOver={e => {
        if (!drag) return;
        e.preventDefault();
        setDrop({ zone: period, before: position(e) });
      }} onDrop={e => {
        if (!drag) return;
        e.preventDefault();
        const before = position(e);
        if (before !== drag.id) change(moveItem(plan, { ...drag, period }, before));
        clear();
      }}>
      <header>
        <h3><Icon size={18}/>{name}</h3>
        {['休憩', '自由時間'].map(title => <button className="fd-text" key={title}
          aria-label={name + 'に' + title + 'を追加'}
          onClick={() => change(moveItem(plan, { id: newId(), kind: 'break', period, title }))}>
          <Plus size={13}/>{title}</button>)}
      </header>
      {fixed.map(f => <div className="fd-fixed" key={f.id}>
        <LockKeyhole size={14} aria-label="固定"/><time>{f.time}</time><strong>{f.title}</strong>
        <button className="fd-icon" aria-label={f.title + 'の固定を解除'} title="固定予定を外す"
          onClick={() => change({ ...plan, fixed: plan.fixed.filter(event => event.id !== f.id) })}><X size={15}/></button>
      </div>)}
      {rows.length ? <ul data-end={drop?.zone === period && !drop.before}>{rows.map(placed)}</ul>
        : <div className="fd-empty">ここにタスクをドロップ</div>}
    </section>;
  }

  const canReturn = drag?.kind === 'task' && plan.items.some(i => i.id === drag.id);
  return <section className="fd-board" aria-label="今日の予定" onDragEnd={clear}>
    <header className="fd-top">
      <h2>今日の予定</h2>
      <p>時間帯を選ぶか、ドラッグして並べられます。</p>
      <FixedForm add={entry => change({ ...plan, fixed: [...plan.fixed, entry] })}/>
    </header>
    <div className="fd-columns">
      <section aria-label="未配置の候補" className="fd-pool" data-over={drop?.zone === 'candidates'}
        onDragOver={e => {
          if (!canReturn) return;
          e.preventDefault();
          setDrop({ zone: 'candidates' });
        }} onDrop={e => {
          if (!canReturn) return;
          e.preventDefault();
          change(removeItem(plan, drag.id));
          clear();
        }}>
        <header>
          <h3>未配置の候補 <small>{options.length}</small></h3>
          {suggestions.waiting ? <button className="fd-text" onClick={suggestions.cancel}>提案を中止</button>
            : picks.length ? <button className="fd-text" onClick={() => suggestions.setPicks([])}>提案を閉じる</button>
            : <button className="fd-secondary" onClick={suggestions.suggest}
              title="今日までの予定と日付のないタスクから、最大3件を提案します" disabled={future.length === options.length}>
              <ListPlus size={16}/>並べ方を提案</button>}
        </header>
        {picks.length > 0 && <div className="fd-suggest">
          <span>青色が提案の時間帯です</span>
          <button className="fd-primary" onClick={() => change(addPlacements(plan, picks))}>まとめて追加</button>
        </div>}
        <div role="status">{suggestions.waiting ? '候補を整理しています…' : suggestions.message}</div>
        {options.length === 0 && <p className="fd-none">未配置のタスクはありません。</p>}
        <ul>{options.filter(t => !t.day || t.day <= today).map(candidate)}</ul>
        {!!future.length && <details open={options.length <= 6}>
          <summary>明日以降の予定　{future.length}件</summary>
          <p>今日に追加しても元の予定日は残ります。</p>
          <ul>{future.map(candidate)}</ul>
        </details>}
        <button className="fd-text" onClick={() => data.activeGoalId ? addTask(data.activeGoalId, undefined, today) : addGoal()}>
          <Plus size={15}/>{data.activeGoalId ? 'タスクを追加' : '目標を追加'}</button>
      </section>
      <div className="fd-schedule">{periods.map(slot)}</div>
    </div>
  </section>;
}
