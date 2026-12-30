import type { KeyboardEvent } from 'react';
import {
  BookOpen, Check, ChevronDown, ChevronRight, Flag, PenLine, Plus, Target,
} from 'lucide-react';
import { getPlan, periodLabel } from './daily';
import { dayLabel } from './dates';
import { dateTag, upcoming } from './timeline';
import type { ReportContext, ViewProps } from './types';
import './trail.css';

type Props = ViewProps & {
  ctx: ReportContext;
  time: string;
  next?: string;
  draft: boolean;
  report: () => void;
  note: () => void;
  planDay: () => void;
  editTarget: (id: string) => void;
};

// Move focus, not the current task. Enter opens the existing editor.
function navigate(e: KeyboardEvent<HTMLElement>) {
  if (!(e.target instanceof HTMLButtonElement) || !e.target.hasAttribute('data-step')) return;
  if (!['ArrowDown', 'ArrowUp', 'Escape'].includes(e.key)) return;
  const list = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[data-step]'));
  const index = list.indexOf(e.target) + (e.key === 'ArrowDown' ? 1 : -1);
  e.preventDefault();
  list[e.key === 'Escape' ? 0 : index]?.focus();
}

export function Trail({ data, today, ctx, time, next, draft, openTask, addTask, addGoal, selectGoal, editGoal,
  report, note, planDay, editTarget }: Props) {
  const { goal, current } = ctx;
  const plan = getPlan(data, today);
  const slot = plan.items.find(i => i.kind === 'task' && i.taskId === current?.id);
  const target = current && plan.targets[current.id];
  const when = slot ? slot.time || periodLabel[slot.period]
    : current?.day && current.day !== today ? dateTag(current.day, today) : '';
  const rows = upcoming(data, today, time);

  return <div className="ft-stage">
    <section className="ft-trail" aria-label="目標と現在地" onKeyDown={navigate}>
      <div className="ft-clock">
        <time dateTime={today + 'T' + time}>{time}</time>
        <button onClick={planDay} title="今日の予定を開く">{dayLabel(today)}</button>
      </div>
      <div className="ft-now" role="group" aria-current={current ? 'step' : undefined} key={current?.id ?? goal?.id ?? 'empty'}>
        <div className="ft-label">
          {current ? '現在のタスク' : !goal ? 'はじめに' : ctx.tasks.length ? 'すべて完了' : '次の一歩'}
          {when && <span>{when}{slot?.time && ' 〜'}</span>}
        </div>
        {current ? <h1><button data-step onClick={() => openTask(current.id)} title={current.title}>
          {current.title}
        </button></h1> : <h1>{!goal ? '最初の目標' : ctx.tasks.length ? 'おつかれさまでした' : '何から始めますか？'}</h1>}
        {goal ? <div className="ft-goals">
          <button className="ft-goal" onClick={() => editGoal(goal.id)} title={goal.title}>
            <Flag size={15}/><span>{goal.title}</span>{goal.doneOn && <Check size={15} aria-label="達成済み"/>}
          </button>
          {data.goals.length > 1 && <label className="ft-switch">
            <ChevronDown size={16}/>
            <select value={goal.id} aria-label="目標を切り替える" onChange={e => selectGoal(e.target.value)}>
              {data.goals.map(g => <option key={g.id} value={g.id}>{g.title}</option>)}
            </select>
          </label>}
        </div> : <p>「作業を記録する」から、やりたいことを教えてください。</p>}
        {current && <div className="ft-actions">
          {current.note && <button className="ft-note" onClick={note} title={next}>
            <BookOpen size={16}/><span>引継ぎメモ</span>
            {next && <strong>{next}</strong>}<ChevronRight size={14}/>
          </button>}
          <button className="fk-target" onClick={() => editTarget(current.id)} title={target || undefined}>
            <Target size={16}/><span>{target ? '今日の到達点' : '今日の到達点を決める'}</span>
            {target && <strong>{target}</strong>}<ChevronRight size={14}/>
          </button>
        </div>}
      </div>
      {!!rows.length && <ol aria-label="このあとの予定" className="ft-upcoming" key={rows[0].id}>
        {rows.map(row => <li key={row.id}>
          <button data-step onClick={() => row.taskId ? openTask(row.taskId) : planDay()}
            title={row.taskId ? row.title : '今日の予定を開く'}>
            {row.time ? <time dateTime={today + 'T' + row.time}>{row.when} 〜</time> : <span>{row.when}</span>}
            <strong>{row.title}</strong>
          </button>
        </li>)}
      </ol>}
      <button className="ft-add" onClick={() => goal ? addTask(goal.id) : addGoal()}>
        <Plus size={16}/>{goal ? 'タスクを追加' : '手入力で目標を作る'}
      </button>
    </section>
    <div className="ft-compose">
      <button onClick={report}>
        <span><PenLine size={34} strokeWidth={1.65}/></span>
        作業を記録する
      </button>
      {draft && <small>下書きがあります</small>}
    </div>
  </div>;
}
