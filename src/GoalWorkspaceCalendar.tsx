import { Check, ChevronLeft, ChevronRight, Circle } from 'lucide-react';
import { nextDay } from './day-plan';
import type { WorkspaceGoal, WorkspaceStep } from './goal-workspace';
import { goalColor } from './goal-colors';
import { localDay } from './today-schedule';

type CalendarStep = { owner: WorkspaceGoal; step: WorkspaceStep };
const monthFormat = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long' });
const dateFormat = new Intl.DateTimeFormat('ja-JP', { month: 'long', day: 'numeric', weekday: 'long' });
const weekdays = ['月', '火', '水', '木', '金', '土', '日'];
const dateOf = (day: string) => new Date(day + 'T12:00:00');

export default function GoalWorkspaceCalendar({ goals, today, todaySteps, selected, setSelected, openSource }: {
  goals: WorkspaceGoal[];
  today: string;
  todaySteps: CalendarStep[];
  selected: string;
  setSelected: (day: string) => void;
  openSource: (step: WorkspaceStep, goalId: string) => void;
}) {
  const month = selected.slice(0, 7) + '-01';
  const date = dateOf(month);
  const padding = (date.getDay() + 6) % weekdays.length;
  const days = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  const entries = new Map<string, CalendarStep[]>([[today, todaySteps.filter(({ step }) => !step.completedOn)]]);
  for (const owner of goals) {
    for (const step of owner.steps) {
      if (!step.completedOn) continue;
      const tasks = entries.get(step.completedOn) ?? [];
      tasks.push({ owner, step });
      entries.set(step.completedOn, tasks);
    }
  }

  function changeMonth(offset: number) {
    const next = dateOf(month);
    next.setMonth(next.getMonth() + offset);
    setSelected(localDay(next));
  }

  return <section className="gw-calendar" aria-label="月間カレンダー">
    <div className="gw-calendar-heading">
      <h2>{monthFormat.format(date)}</h2>
      <div>
        <button type="button" onClick={() => setSelected(today)}>今日</button>
        <button className="gw-icon" type="button" aria-label="前の月" onClick={() => changeMonth(-1)}><ChevronLeft size={17} /></button>
        <button className="gw-icon" type="button" aria-label="次の月" onClick={() => changeMonth(1)}><ChevronRight size={17} /></button>
      </div>
    </div>
    <div className="gw-month">
      {weekdays.map(label => <span key={label} className="gw-weekday">{label}</span>)}
      {Array.from({ length: padding }, (_, index) => <span key={'gap-' + index} />)}
      {Array.from({ length: days }, (_, index) => {
        const day = nextDay(month, index);
        const count = entries.get(day)?.length ?? 0;
        return <button type="button" key={day} aria-current={day === today ? 'date' : undefined} aria-pressed={day === selected}
          aria-label={dateFormat.format(dateOf(day)) + (count ? '、' + count + '件' : '')} onClick={() => setSelected(day)}>
          <span>{index + 1}</span>{count > 0 && <span className="gw-calendar-dot" />}
        </button>;
      })}
    </div>
    <section className="gw-calendar-entries" aria-label="選んだ日のタスク">
      <h2>{dateFormat.format(dateOf(selected))}</h2>
      {entries.get(selected)?.length ? <ul>
        {entries.get(selected)?.map(({ owner, step }) => <li key={JSON.stringify([owner.id, step.id])} data-color={goalColor(owner)}>
          {step.completedOn ? <Check size={15} /> : <Circle size={12} />}
          <button className="gw-step-link" type="button" onClick={() => openSource(step, owner.id)}>{step.source.text}</button>
          <small>{owner.title}</small>
        </li>)}
      </ul> : <p className="gw-empty">この日の記録はありません。</p>}
    </section>
  </section>;
}
