import { useLayoutEffect, useRef, useState } from 'react';
import {
  Coffee, Clock3, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Circle,
  Flag, LocateFixed, MapPin, Pencil, Plus,
} from 'lucide-react';
import { getPlan, periodAt, periodLabel, periods } from './daily';
import { dayLabel, localDay, shiftDay } from './dates';
import type { Task, ViewProps } from './types';
import './views.css';

function Status({ task, current }: { task: Task; current: boolean }) {
  if (task.doneOn) return <CheckCircle2 size={18} className="fv-done" aria-label="完了" />;
  return current ? <MapPin size={18} className="fv-now" /> : <Circle size={15} />;
}

export function GoalMap({ data, today, openTask, addTask, editGoal, addGoal, selectGoal }: ViewProps) {
  const goal = data.goals.find(g => g.id === data.activeGoalId) ?? data.goals[0];
  const tasks = data.tasks.filter(t => t.goalId === goal?.id);
  const canvas = useRef<HTMLDivElement>(null);
  const current = useRef<HTMLButtonElement>(null);

  // Only the explicit "現在地へ" action should move keyboard focus or scroll the page.
  function locate(focus = false) {
    const area = canvas.current;
    if (!area) return;
    const item = current.current ?? area.querySelector('button');
    if (!item) return;
    const box = area.getBoundingClientRect();
    const target = item.getBoundingClientRect();
    area.scrollBy(target.left - box.left + (target.width - box.width) / 2,
      target.top - box.top + (target.height - box.height) / 2);
    if (focus) item.focus();
  }
  useLayoutEffect(() => locate(), [goal?.id, data.currentId]);

  if (!goal) return <section className="fv-page fv-empty" aria-label="目標の全体図">
    <Flag size={26} /><h2>最初の目標を決めましょう</h2>
    <button className="fv-add" onClick={addGoal}><Plus size={16} />目標を追加</button>
  </section>;

  const groups = new Map<string | null, Task[]>();
  const ids = new Set(tasks.map(task => task.id));
  for (const task of tasks) {
    const parent = task.parentId && ids.has(task.parentId) ? task.parentId : null;
    if (!groups.has(parent)) groups.set(parent, []);
    groups.get(parent)!.push(task);
  }

  function branches(parent: string | null) {
    const children = groups.get(parent);
    if (!children) return null;
    return <ul>{children.map(task => {
      const active = task.id === data.currentId;
      const date = task.doneOn ?? task.day;
      return <li key={task.id}>
        <div className="fv-node" data-active={active} data-done={!!task.doneOn}>
          <button ref={active ? current : undefined} onClick={() => openTask(task.id)}
            aria-current={active ? 'step' : undefined}>
            <Status task={task} current={active} />
            <span>{task.title}
              {(active || date) && <small>
                {active && <b>現在地</b>}
                {date && (date === today ? '今日' : dayLabel(date))}{task.doneOn && ' 完了'}
              </small>}
            </span>
          </button>
          <button className="fv-icon" aria-label={task.title + 'の子タスクを追加'}
            title="子タスクを追加" onClick={() => addTask(task.goalId, task.id)}><Plus size={17} /></button>
        </div>
        {branches(task.id)}
      </li>;
    })}</ul>;
  }

  return <section className="fv-page" aria-label="目標の全体図">
    <div className="fv-bar">
      <div className="fv-tools">
        <h2>全体図</h2>
        <select value={goal.id} onChange={e => selectGoal(e.target.value)} aria-label="表示する目標">
          {data.goals.map(g => <option key={g.id} value={g.id}>{g.title}</option>)}
        </select>
      </div>
      <div className="fv-tools">
        <button className="fv-action" onClick={addGoal}><Plus size={16} />目標を追加</button>
        <button className="fv-add" onClick={() => addTask(goal.id)}><Plus size={16} />タスクを追加</button>
      </div>
    </div>
    <div className="fv-sheet">
      <div className="fv-bar fv-map-meta">
        <span>完了　{tasks.filter(t => t.doneOn).length} / {tasks.length} 件</span>
        {data.currentId && ids.has(data.currentId) &&
          <button className="fv-action" onClick={() => locate(true)}><LocateFixed size={16} />現在地へ</button>}
      </div>
      <div className="fv-canvas" ref={canvas} tabIndex={0} role="region" aria-label="タスクの親子関係">
        <div className="fv-tree">
          <button className="fv-root" aria-label={goal.title + 'を編集'} onClick={() => editGoal(goal.id)}>
            <small><Flag size={15} />{goal.doneOn ? '達成済みの目標' : '目標'}<Pencil size={14} /></small>
            {goal.title}
          </button>
          {branches(null)}
          {!tasks.length && <p className="fv-hint">「タスクを追加」で最初の一歩を決めましょう。</p>}
        </div>
      </div>
    </div>
  </section>;
}

const offset: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
const dateOf = (day: string) => new Date(day + 'T12:00:00');

export function CalendarView({ data, today, openTask, addTask, addGoal }: ViewProps) {
  const [picked, pick] = useState('');
  const selected = picked || today;
  const month = selected.slice(0, 7);
  const first = month + '-01';
  const date = dateOf(first);
  const start = shiftDay(first, -((date.getDay() + 6) % 7));
  const selectedButton = useRef<HTMLButtonElement>(null);
  const active = data.goals.find(g => g.id === data.activeGoalId) ?? data.goals[0];

  function stepMonth(direction: number) {
    const next = dateOf(first);
    next.setMonth(next.getMonth() + direction);
    pick(localDay(next));
  }

  // Preserve the planned date as well as the actual completion date. Merge same-day entries.
  const counts = new Map<string, { planned: number; done: number }>();
  function count(day: string, kind: 'planned' | 'done') {
    const bucket = counts.get(day) ?? { planned: 0, done: 0 };
    bucket[kind]++;
    counts.set(day, bucket);
  }
  for (const task of data.tasks) {
    if (task.day && task.day !== task.doneOn) count(task.day, 'planned');
    if (task.doneOn) count(task.doneOn, 'done');
  }
  const byId = new Map(data.tasks.map(t => [t.id, t]));
  for (const [day, plan] of Object.entries(data.plans ?? {})) {
    for (const item of plan.items) {
      const task = item.kind === 'task' && byId.get(item.taskId);
      if (!task || (day !== task.day && day !== task.doneOn)) count(day, 'planned');
    }
    for (const event of plan.fixed) count(day, 'planned');
  }
  const plan = getPlan(data, selected);
  const placed = new Set(plan.items.filter(i => i.kind === 'task').map(i => i.taskId));
  const items = data.tasks.filter(t => !placed.has(t.id) && (t.day === selected || t.doneOn === selected));
  const hasPlan = plan.items.length + plan.fixed.length > 0;

  function taskButton(task: Task) {
    return <button className="fv-entry" key={task.id} onClick={() => openTask(task.id)}>
      <Status task={task} current={task.id === data.currentId} />
      <span>{task.title}<small>{data.goals.find(g => g.id === task.goalId)?.title}
        {task.doneOn === selected ? ' · 完了' : task.doneOn ? ' · ' + dayLabel(task.doneOn) + 'に完了' : ' · 予定'}
      </small>
      {plan.targets[task.id] && <small>到達点　{plan.targets[task.id]}</small>}</span>
      <ChevronRight size={16} />
    </button>;
  }

  return <section className="fv-page fv-calendar" aria-label="カレンダー">
    <div className="fv-sheet fv-month">
      <div className="fv-bar">
        <h2 aria-live="polite">{date.getFullYear()}年{date.getMonth() + 1}月</h2>
        <div className="fv-tools">
          <button className="fv-action" onClick={() => pick('')}>今日</button>
          <button className="fv-icon" aria-label="前の月" onClick={() => stepMonth(-1)}><ChevronLeft size={18} /></button>
          <button className="fv-icon" aria-label="次の月" onClick={() => stepMonth(1)}><ChevronRight size={18} /></button>
        </div>
      </div>
      <div className="fv-grid" role="group" aria-label="日付を選択">
        {Array.from('月火水木金土日').map(d => <span key={d}>{d}</span>)}
        {Array.from({ length: 42 }, (_, i) => {
          const day = shiftDay(start, i);
          const info = counts.get(day);
          return <button key={day} data-other={!day.startsWith(month)} ref={day === selected ? selectedButton : undefined}
            tabIndex={day === selected ? 0 : -1} aria-pressed={day === selected}
            aria-current={day === today ? 'date' : undefined}
            aria-label={dayLabel(day) + (info ? '、予定' + info.planned + '件、完了' + info.done + '件' : '')}
            onClick={() => pick(day)} onKeyDown={e => {
              if (!offset[e.key]) return;
              e.preventDefault();
              pick(shiftDay(day, offset[e.key]));
              requestAnimationFrame(() => selectedButton.current?.focus());
            }}>
            {Number(day.slice(-2))}
            <span className="fv-marks">
              {!!info?.planned && <i />}{!!info?.done && <i className="fv-finished" />}
            </span>
          </button>;
        })}
      </div>
      <div className="fv-key"><i />予定<i className="fv-finished" />完了</div>
    </div>
    <section className="fv-sheet fv-agenda" aria-label="選んだ日のタスク">
      <div className="fv-bar">
        <h2 aria-live="polite">{dayLabel(selected)}</h2>
        {active && <button className="fv-action" onClick={() => addTask(active.id, undefined, selected)}>
          <Plus size={15} />予定を追加
        </button>}
      </div>
      {!items.length && !hasPlan && <div className="fv-empty"><CalendarDays size={26} />
        <p>この日の予定や完了記録はありません。</p>
        {!active && <button className="fv-add" onClick={addGoal}><Plus size={16} />目標を追加</button>}
      </div>}
      {periods.map(period => {
        const events = plan.fixed.filter(e => periodAt(e.time) === period).sort((a,b) => a.time.localeCompare(b.time));
        const rows = plan.items.filter(i => i.period === period);
        if (!events.length && !rows.length) return null;
        return <section key={period} className="fv-period">
          <h3>{periodLabel[period]}</h3>
          {events.map(e => <div className="fv-fixed" key={e.id}><Clock3 size={15}/>{e.time}　{e.title}</div>)}
          {rows.map(i => i.kind === 'task' ? taskButton(byId.get(i.taskId)!)
            : <div className="fv-break" key={i.id}><Coffee size={15}/>{i.title}</div>)}
        </section>;
      })}
      {hasPlan && !!items.length && <h3>その他の予定・完了記録</h3>}
      {items.map(taskButton)}
    </section>
  </section>;
}
