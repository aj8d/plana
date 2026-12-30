import { useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Flag, LocateFixed, MapPin, Plus } from 'lucide-react';
import { getPlan, periodLabel } from './daily';
import { dayLabel, shiftDay } from './dates';
import type { ViewProps } from './types';
import './trail.css';

export function Trail({ data, today, openTask, addTask, addGoal, selectGoal, editGoal }: ViewProps) {
  const goal = data.goals.find(g => g.id === data.activeGoalId);
  const steps = data.tasks.filter(t => t.goalId === goal?.id);
  const slots = new Map(getPlan(data, today).items.filter(i => i.kind === 'task').map(i => [i.taskId, periodLabel[i.period]]));
  const rail = useRef<HTMLDivElement>(null);
  const anchor = useRef<HTMLButtonElement>(null);
  const [browsing, setBrowsing] = useState(false);
  const [away, setAway] = useState(false);

  function center(animate: boolean) {
    const target = anchor.current;
    const area = rail.current;
    if (!area || !target) return;
    const smooth = animate && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    area.scrollTo({ top: target.offsetTop - (area.clientHeight - target.offsetHeight) / 2, behavior: smooth ? 'smooth' : 'instant' });
    setAway(false);
  }

  useLayoutEffect(() => {
    const el = rail.current;
    if (!el) return;
    const resize = new ResizeObserver(() => center(false));
    resize.observe(el);
    center(false);
    setBrowsing(false);
    return () => resize.disconnect();
  }, [goal?.id, data.currentId, steps.length, data.tasks]);

  function label(day: string) {
    return day === today ? '今日' : day === shiftDay(today, 1) ? '明日' : dayLabel(day);
  }
  if (!goal) return <section className="ft-trail ft-empty">
    <Flag size={24}/><h2>最初の目標</h2>
    <p>作業を記録すると、ここにタスクが並びます。</p>
    <button className="fk-link" onClick={addGoal}><Plus size={16}/>手入力で目標を作る</button>
  </section>;
  return <section className="ft-trail" aria-label="目標と現在地" data-browse={browsing}
    onMouseEnter={() => setBrowsing(true)}
    onMouseLeave={() => {
      if (!rail.current?.contains(document.activeElement)) { setBrowsing(false); center(true); }
    }}
    onFocus={() => setBrowsing(true)}
    onBlur={e => {
      if (!e.currentTarget.contains(e.relatedTarget) && !e.currentTarget.matches(':hover')) {
        setBrowsing(false); center(true);
      }
    }}>
    <div className="ft-heading">
      <button onClick={() => editGoal(goal.id)} className="ft-goal"><Flag size={16} fill="currentColor"/>
        <span>{goal.title}</span>{goal.doneOn && <Check size={15} aria-label="達成済み"/>}</button>
      {data.goals.length > 1 && <label className="ft-select"><ChevronDown size={17}/>
        <select value={goal.id} aria-label="目標を切り替える" onChange={e => selectGoal(e.target.value)}>
          {data.goals.map(g => <option key={g.id} value={g.id}>{g.title}</option>)}
        </select>
      </label>}
    </div>
    {!!steps.length ? <>
      <div ref={rail} className="ft-rail" tabIndex={0} role="region" aria-label="タスクの流れ　下が次の作業"
        onPointerDown={() => setBrowsing(true)}
        onScroll={e => {
          const item = anchor.current, box = e.currentTarget;
          if (item) setAway(Math.abs(item.offsetTop + item.offsetHeight / 2 - box.scrollTop - box.clientHeight / 2) > item.offsetHeight * .65);
        }}
        onKeyDown={e => {
          if (e.key === 'Escape') {
            e.preventDefault();
            anchor.current?.focus({ preventScroll: true });
            center(true);
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            const from = e.target instanceof HTMLButtonElement ? e.target : anchor.current;
            const to = e.key === 'ArrowUp' ? from?.previousElementSibling : from?.nextElementSibling;
            e.preventDefault();
            if (to instanceof HTMLButtonElement) to.focus({ preventScroll: true });
          }
        }}>
        {steps.map((task, i) => {
          const current = task.id === data.currentId;
          const isAnchor = current || (!data.currentId && i === steps.length - 1);
          return <button key={task.id} ref={isAnchor ? anchor : undefined} className="ft-step"
            aria-current={current ? 'step' : undefined} data-done={!!task.doneOn}
            onClick={() => openTask(task.id)}
            onFocus={e => {
              const el = e.currentTarget;
              if (el.matches(':focus-visible')) {
                const box = rail.current!;
                box.scrollTop = el.offsetTop - (box.clientHeight - el.offsetHeight) / 2;
              }
            }}>
            <span className="ft-node">{current ? <MapPin size={17}/> : task.doneOn ? <Check size={12} strokeWidth={3} aria-label="完了"/> : null}</span>
            <span className="ft-info">
              {current && <span className="ft-now">現在地</span>}
              <span className="ft-label">{task.title}</span>
              {!task.doneOn && (slots.has(task.id) ? <small>今日の{slots.get(task.id)}</small>
                : task.day && <small>{label(task.day)}</small>)}
            </span>
            <ChevronRight className="ft-open" size={16}/>
          </button>;
        })}
      </div>
      <div className="ft-end">
        {away && data.currentId ? <button className="fk-link" onClick={() => center(true)}><LocateFixed size={15}/>現在地に戻る</button>
          : <button className="fk-link" onClick={() => addTask(goal.id)}><Plus size={15}/>タスクを追加</button>}
        {!data.currentId && <span>すべて完了</span>}
      </div>
    </> : <div className="ft-empty">
      <p>最初の一歩を決めましょう。</p>
      <button className="fk-link" onClick={() => addTask(goal.id)}><Plus size={16}/>タスクを追加</button>
    </div>}
  </section>;
}
