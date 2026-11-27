import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import {
  ArrowDownToLine, CalendarArrowUp, CalendarDays, ChevronLeft, ChevronRight,
  Clock3, Ellipsis, Flag, GripVertical, Link2, ListChecks, Plus, Undo2,
} from 'lucide-react';
import { nextDay } from './day-plan';
import { findTask } from './model';
import { cueLabel, effortLabel, type OrderedPlan, type PlanItem } from './ordered-plan';
import './ordered-agenda.css';

type Props = {
  plan: OrderedPlan;
  day: string;
  today: string;
  inert: boolean;
  dragId: string | null;
  insertion: number | null;
  message: string;
  canUndo: boolean;
  onDay: (day: string) => void;
  onUndo: () => void;
  onGrab: (event: PointerEvent<HTMLElement>, id: string) => void;
  onEdit: (id: string) => void;
  onToggle: (id: string) => void;
  onCue: () => void;
  onTransfer: (ids: string[], destDay: string) => void;
};

const emptyDay: PlanItem[] = [];
const dateFormatter = new Intl.DateTimeFormat('ja-JP', { month: 'long', day: 'numeric', weekday: 'long' });

export function planTransferDay(day: string, today: string) {
  return day === nextDay(today) ? today : nextDay(day);
}

export function planTransferLabel(day: string, today: string) {
  if (day === today) return '明日へ移す';
  if (day === nextDay(today)) return '今日へ戻す';
  return nextDay(day) === today ? '今日へ移す' : '翌日へ移す';
}

export function insertionAt(x: number, y: number): number | null {
  const surface = document.elementFromPoint(x, y)?.closest('[data-order-list]');
  if (!surface) return null;
  const rows = surface.querySelectorAll<HTMLElement>('[data-order-id]');
  for (let index = 0; index < rows.length; index++) {
    const { top, height } = rows[index].getBoundingClientRect();
    if (y < top + height / 2) return index;
  }
  return rows.length;
}

function DropLine({ index, tail = false }: { index: number; tail?: boolean }) {
  return <span aria-hidden="true" className={'order-drop-line' + (tail ? ' tail' : '')} data-insertion-index={index}/>;
}

export default function OrderedAgenda({
  plan, day, today, inert, dragId, insertion, message, canUndo,
  onDay, onUndo, onGrab, onEdit, onToggle, onCue, onTransfer,
}: Props) {
  const items = plan.days[day] ?? emptyDay;
  const tomorrow = nextDay(today);
  const relativeDay = day === today ? '今日' : day === tomorrow ? '明日' : '';
  const [batch, setBatch] = useState<{ day: string; ids: string[] } | null>(null);
  const selecting = batch?.day === day;
  const selected = new Set(selecting ? batch.ids : []);
  const nextTask = items.find(item => item.kind === 'task' && !item.done);
  const batchIds = items.filter(item => selected.has(item.id)).map(item => item.id);
  const transferLabel = planTransferLabel(day, today);
  const Card = selecting ? 'label' : 'div';
  const scroll = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const previous = useRef<{ day: string; positions: Map<string, number> } | null>(null);

  useLayoutEffect(() => {
    if (scroll.current) scroll.current.scrollTop = 0;
  }, [day]);

  // Animate card contents after a committed reorder. Hit testing always uses the stationary list rows.
  useLayoutEffect(() => {
    const rows = list.current?.querySelectorAll<HTMLElement>('[data-order-id]');
    if (!rows) return;
    const canAnimate = !dragId && previous.current?.day === day &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const positions = new Map<string, number>();
    for (const row of rows) {
      const id = row.dataset.orderId!;
      positions.set(id, row.offsetTop);
      const body = row.firstElementChild;
      const oldTop = previous.current?.positions.get(id);
      if (!body || typeof body.animate !== 'function') continue;
      if (dragId) body.getAnimations().forEach(animation => animation.cancel());
      if (canAnimate && oldTop !== undefined && oldTop !== row.offsetTop) {
        body.animate([{ transform: 'translateY(' + (oldTop - row.offsetTop) + 'px)' }, { transform: 'none' }],
          { duration: 140, easing: 'ease-out' });
      }
    }
    previous.current = { day, positions };
  }, [day, items, dragId]);

  function changeDay(newDay: string) {
    setBatch(null);
    onDay(newDay);
  }
  function choose(id: string) {
    setBatch({ day, ids: selected.has(id) ? batchIds.filter(value => value !== id) : [...batchIds, id] });
  }
  function transfer() {
    onTransfer(batchIds, planTransferDay(day, today));
    setBatch(null);
  }

  return <aside className="plan-agenda ordered-agenda" aria-label="プラン" inert={inert}>
    <header className="order-header">
      <div className="order-heading">
        <div>
          <p className="order-date"><CalendarDays size={14} aria-hidden="true"/>
            <time dateTime={day}>{dateFormatter.format(new Date(day + 'T12:00:00'))}</time>
          </p>
          <h2>{relativeDay ? relativeDay + 'のプラン' : '一日のプラン'}</h2>
        </div>
        <div className="order-date-arrows">
          <button type="button" aria-label="前の日" onClick={() => changeDay(nextDay(day, -1))}><ChevronLeft size={15}/></button>
          <button type="button" aria-label="次の日" onClick={() => changeDay(nextDay(day))}><ChevronRight size={15}/></button>
        </div>
      </div>
      <div className="order-day-switch" role="group" aria-label="表示するプラン">
        <button type="button" aria-pressed={day === today} onClick={() => changeDay(today)}>今日</button>
        <button type="button" aria-pressed={day === tomorrow} onClick={() => changeDay(tomorrow)}>明日</button>
      </div>
    </header>
    <div className="order-tools">
      <button type="button" className="order-add-cue" onClick={onCue}><Plus size={14}/>きっかけを追加</button>
      <button type="button" aria-pressed={selecting} disabled={!items.length && !selecting} className="order-batch-toggle"
        onClick={() => setBatch(selecting ? null : { day, ids: [] })}>
        <ListChecks size={15}/>{selecting ? '選択を終了' : '複数選択'}
      </button>
    </div>
    {selecting && <div className="order-batch-bar">
      <button type="button" onClick={() => setBatch({ day, ids: items.filter(item => item.kind === 'task' && !item.done).map(item => item.id) })}>
        未完了をすべて選択
      </button>
      <button type="button" disabled={batchIds.length === 0} onClick={transfer} aria-label={transferLabel}>
        <CalendarArrowUp size={14}/>{transferLabel}{batchIds.length > 0 && <span>({batchIds.length})</span>}
      </button>
    </div>}
    <div className="order-scroll" data-order-list="" data-order-scroll="" ref={scroll}>
      <ol className="order-list" aria-label="実行する順番" ref={list}>
        {items.map((item, index) => {
          const isTask = item.kind === 'task';
          const title = isTask ? findTask(plan.root, item.id)?.title ?? item.id : cueLabel(item, plan.root);
          const isNext = item === nextTask;
          const linkedCue = isTask && item.cueId ? items.find(candidate => candidate.kind === 'cue' && candidate.id === item.cueId) : null;
          const linkedTitle = linkedCue?.kind === 'cue' ? cueLabel(linkedCue, plan.root) : '';
          const effort = isTask ? plan.efforts[item.id] ?? 'medium' : null;
          return <li key={item.id} className="order-item" data-order-id={item.id} data-order-kind={item.kind}
            data-next={isNext} data-done={isTask && item.done} data-lifted={dragId === item.id}>
            <Card className={'order-card' + (selecting ? ' picking' : '') + (selected.has(item.id) ? ' is-chosen' : '')}
              onPointerDown={(event: PointerEvent<HTMLElement>) => {
                if (selecting || event.pointerType === 'touch' || (event.target as Element).closest('button, input, label')) return;
                onGrab(event, item.id);
              }}>
              {selecting ? <input type="checkbox" className="order-picker" aria-label={title + 'を選択'}
                checked={selected.has(item.id)} onChange={() => choose(item.id)}/> :
                <button type="button" className="order-grip" aria-label={title + 'をドラッグ'}
                  onPointerDown={event => onGrab(event, item.id)}
                  onClick={event => { if (event.detail === 0) onEdit(item.id); }}>
                  <GripVertical size={15} aria-hidden="true"/>
                </button>}
              {!selecting && (isTask
                ? <label className="order-check-target"><input className="order-check" type="checkbox" aria-label={title + 'を完了'}
                    checked={item.done} onChange={() => onToggle(item.id)}/></label>
                : <span className="order-cue-icon" aria-hidden="true"><Flag size={14}/></span>)}
              <span className="order-copy">
                {isTask ? <>
                  <span className="order-task-title" title={title}>{title}</span>
                  <span className="order-meta">
                    {isNext && <span className="order-next"><i/>次の一歩</span>}
                    <span className="order-effort" data-effort={effort} title={'取り組む負担：' + effortLabel(effort!)}>
                      <span className="order-effort-bars" aria-hidden="true"><i/><i/><i/></span>{effortLabel(effort!)}
                    </span>
                    {item.start && <time className="order-start"><Clock3 size={11}/>{item.start}</time>}
                  </span>
                  {linkedTitle && <span className="order-linked" title={'きっかけ：' + linkedTitle}>
                    <Link2 size={11}/><span>{linkedTitle}</span>
                  </span>}
                </> : <>
                  <span className="order-cue-kicker">きっかけ</span>
                  <span className="order-cue-title" title={title}>{title}</span>
                </>}
              </span>
              {!selecting && <button type="button" className="order-details" aria-label={title + 'の詳細'} title="詳細・順序の変更"
                onClick={() => onEdit(item.id)}><Ellipsis size={17}/></button>}
            </Card>
            {dragId && insertion === index && <DropLine index={index}/>}
            {dragId && insertion === items.length && index === items.length - 1 && <DropLine index={items.length} tail/>}
          </li>;
        })}
      </ol>
      <div className={'order-drop-space' + (dragId && insertion === items.length ? ' active' : '')}>
        {dragId && !items.length && insertion === 0 && <DropLine index={0}/>}
        <ArrowDownToLine size={15} aria-hidden="true"/><span>ノードをここにドロップ</span>
      </div>
    </div>
    <footer className="order-footer">
      <span role="status">{message}</span>
      <button type="button" disabled={!canUndo} onClick={onUndo}><Undo2 size={14}/>元に戻す</button>
    </footer>
  </aside>;
}
