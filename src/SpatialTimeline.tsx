import { useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, GripVertical, ListPlus, LockKeyhole, Undo2 } from 'lucide-react';
import { DAY, STEP, clockTime, durationOf, nextDay, type Plan, type Slot, type Placement } from './day-plan';
import { findTask } from './model';
import { taskColor } from './PlanMap';

const hours = Array.from({ length: 24 }, (_, i) => i);
export type Drop = { start: number | null };
export type Dragging = { id: string; x: number; y: number; offset: number };
function minuteAt(y: number, grid: Element) {
  const rect = grid.getBoundingClientRect();
  return (y - rect.top) * DAY / rect.height;
}
export function dropAt(x: number, y: number, offset: number, slots: Slot[], id: string): Drop | null {
  const el = document.elementFromPoint(x, y);
  if (el?.closest('[data-untimed]')) return { start: null };
  const grid = el?.closest('[data-clock-grid]');
  if (!grid) return null;
  const raw = minuteAt(y, grid);
  const occupied = slots.find(s => s.id !== id && s.start !== null && s.start <= raw && raw < s.start + s.duration);
  if (occupied?.start != null)
    return { start: occupied.start + (raw < occupied.start + occupied.duration / 2 ? 0 : occupied.duration) };
  return { start: Math.min(DAY - STEP, Math.max(0, Math.floor((raw - offset) / STEP) * STEP)) };
}

type Props = { plan: Plan; day: string; today: string; slots: Slot[]; selected: string; inert: boolean; drag: Dragging | null;
  preview: Placement | null; target: Drop | null; message: string; canUndo: boolean;
  onDate: (offset: number | 'today') => void; onUndo: () => void;
  onEdit: (id: string, start?: number | null) => void;
  onGrab: (e: PointerEvent<HTMLElement>, id: string, offset: number) => void };
export default function SpatialTimeline({ plan, day, today, slots, selected, inert, drag, preview, target, message, canUndo, onDate, onUndo, onEdit, onGrab }: Props) {
  const scroll = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = scroll.current!;
    const times = slots.flatMap(s => s.start === null ? [] : [s.start]);
    const from = Math.max(0, (times.length ? Math.min(...times) : 540) - 60);
    el.scrollTop = el.scrollHeight * from / DAY;
    setHover(null);
  }, [day]);
  const date = new Date(day + 'T12:00:00');
  const projected = preview && 'slot' in preview ? preview : null;
  const untimed = slots.filter(s => s.start === null);
  const selectedDuration = slots.find(s => s.id === selected)?.duration ?? durationOf(plan,selected);
  const title = (id: string) => findTask(plan.root, id)?.title ?? '';
  const percent = (minute: number) => minute / DAY * 100 + '%';
  function grab(event: PointerEvent<HTMLElement>, slot: Slot) {
    if (slot.fixed) return;
    const grid = event.currentTarget.closest('[data-clock-grid]');
    const offset = grid && slot.start !== null ? Math.floor((minuteAt(event.clientY, grid) - slot.start) / STEP) * STEP : 0;
    onGrab(event, slot.id, Math.max(0, offset));
  }
  return <aside className="plan-agenda" aria-label="予定の時間軸" inert={inert}>
    <header className="agenda-heading"><div className="agenda-title"><CalendarDays size={19}/><h2>{day === today ? '今日の予定' : day === nextDay(today) ? '明日の予定' : '一日の予定'}</h2></div>
      <div className="date-row"><span>{date.toLocaleDateString('ja-JP', { month:'long', day:'numeric', weekday:'long' })}</span><div>
        {day !== today && <button className="back-today" onClick={() => onDate('today')}>今日</button>}
        <button aria-label="前の日" onClick={() => onDate(-1)}><ChevronLeft size={16}/></button>
        <button aria-label="次の日" onClick={() => onDate(1)}><ChevronRight size={16}/></button></div></div></header>
    <div className={'loose-zone' + (drag && target?.start === null ? ' over' : '')} data-untimed="">
      <button className="loose-head" title="選択中の作業を時刻未定に置く" onClick={() => onEdit(selected, null)}>
        <ListPlus size={16}/>時刻未定<span>＋</span></button>
      {untimed.map(slot => <button key={slot.id} className="loose-slot" data-event-id={slot.id}
        onPointerDown={e => grab(e, slot)} onClick={() => onEdit(slot.id)}><GripVertical size={14}/>{title(slot.id)}</button>)}
    </div>
    <div className="clock-scroll" data-clock-scroll="" ref={scroll}>
      <div className="clock-grid" data-clock-grid="" onPointerLeave={() => setHover(null)}
        onPointerMove={e => { if (!drag && !(e.target as Element).closest('button')) setHover(dropAt(e.clientX,e.clientY,0,slots,selected)?.start ?? null); }}
        onClick={e => { if ((e.target as Element).closest('button')) return;
          const p = dropAt(e.clientX, e.clientY, 0, slots, selected);
          if (p) onEdit(selected, p.start); }}>
        {hours.map(h => <div key={h} className="clock-rule" style={{ top: percent(h * 60) }}><time>{clockTime(h * 60)}</time><i/></div>)}
        {slots.filter(s => s.start !== null).map(slot => {
          const shown = projected?.slots.find(s => s.id === slot.id && s.day === day);
          const start = (slot.id === drag?.id ? slot.start : shown?.start ?? slot.start)!;
          const end = start + slot.duration;
          return <button key={slot.id} data-event-id={slot.id} data-start={start} className={'clock-event' +
            (slot.id === drag?.id ? ' lifting' : '') + (slot.duration === STEP ? ' short' : '') + (start !== slot.start ? ' shifted' : '')}
            style={{ top: percent(start), height: 'calc(' + percent(slot.duration) + ' - 2px)', '--branch': taskColor(plan.root, slot.id) } as CSSProperties}
            onPointerEnter={() => setHover(null)} onPointerDown={e => grab(e,slot)} onClick={() => onEdit(slot.id)}>
            <strong>{title(slot.id)}</strong><span>{clockTime(start)} – {clockTime(end)}</span>{slot.fixed ? <LockKeyhole size={13}/> : <GripVertical size={14}/>}
          </button>;
        })}
        {projected?.slot.start != null && <div className="clock-preview" data-insertion={projected.slot.start}
          style={{top:percent(projected.slot.start),height:percent(projected.slot.duration)}}>
          <span>{clockTime(projected.slot.start)} – {clockTime(projected.slot.start + projected.slot.duration)}</span>
        </div>}
        {!drag && hover !== null && hover + selectedDuration <= DAY && !slots.some(s => s.start !== null && s.start <= hover && hover < s.start + s.duration) &&
          <div className="clock-hover" style={{top:percent(hover)}}>＋ {clockTime(hover)} – {clockTime(hover + selectedDuration)}</div>}
      </div>
    </div>
    <footer className="agenda-footer"><span role="status">{preview && 'error' in preview ? preview.error : projected ?
      (projected.shifted ? '後ろの予定を' + projected.shifted + '件移動' : projected.slot.start === null ? '時刻を決めずに置く' : '離して配置') : message}</span>
      <button aria-label="予定の変更を元に戻す" title="元に戻す" disabled={!canUndo} onClick={onUndo}><Undo2 size={15}/>元に戻す</button></footer>
  </aside>;
}
