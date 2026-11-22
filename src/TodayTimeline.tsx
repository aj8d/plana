import { useLayoutEffect, useRef, useState, type DragEvent } from 'react';
import { GripVertical, Plus, SlidersHorizontal, X } from 'lucide-react';
import { formatHour } from './clock-interaction';
import type { Task } from './model';
import './today-timeline.css';

type ScheduledTask = { task: Task; hour: number };
type Props = {
  selectedTask: Task;
  schedule: ScheduledTask[];
  unavailableToday: Set<number>;
  draggingGraph: { id: string; x: number; y: number } | null;
  onAssign: (id: string, hour: number) => void;
  onClear: (id: string) => void;
  onSelect: (id: string) => void;
  onSettings: () => void;
  onClose: () => void;
  message: string;
};

const hours = Array.from({ length: 24 }, (_, hour) => hour);

export function scheduleHourAtPoint(x: number, y: number): number | null {
  const row = document.elementFromPoint(x, y)?.closest<HTMLElement>('.today-timeline [data-schedule-hour]');
  return row ? Number(row.dataset.scheduleHour) : null;
}

export default function TodayTimeline({
  selectedTask, schedule, unavailableToday, draggingGraph, onAssign, onClear, onSelect, onSettings, onClose, message,
}: Props) {
  const scroller = useRef<HTMLOListElement>(null);
  const nativeTask = useRef<string | null>(null);
  const [nativeHover, setNativeHover] = useState<number | null>(null);
  const [graphHover, setGraphHover] = useState<number | null>(null);
  const initiallyShownHour = useRef(schedule.find(({ task }) => task.id === selectedTask.id)?.hour ?? new Date().getHours());
  const tasksAt: Task[][] = hours.map(() => []);
  for (const { task, hour } of schedule) tasksAt[hour]!.push(task);

  useLayoutEffect(() => {
    const list = scroller.current;
    const row = list?.children[initiallyShownHour.current];
    if (list && row) list.scrollTop += row.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientHeight / 4;
  }, []);

  // Graph drags retain pointer capture on the SVG, including over the timeline.
  useLayoutEffect(() => {
    const list = scroller.current;
    if (!list || !draggingGraph) return;
    const { x, y } = draggingGraph;
    let frame = 0;
    function track() {
      setGraphHover(scheduleHourAtPoint(x, y));
      const bounds = list!.getBoundingClientRect();
      if (x < bounds.left || x >= bounds.right || y < bounds.top || y >= bounds.bottom) return;
      const edge = Math.min(48, bounds.height / 4);
      const distance = y - bounds.top < edge ? y - bounds.top - edge : Math.max(0, edge - (bounds.bottom - y));
      if (!distance) return;
      const before = list!.scrollTop;
      list!.scrollTop += Math.sign(distance) * Math.ceil(6 * Math.abs(distance) / edge);
      if (list!.scrollTop !== before) frame = requestAnimationFrame(track);
    }
    track();
    return () => cancelAnimationFrame(frame);
  }, [draggingGraph]);

  function startDrag(event: DragEvent<HTMLElement>, id: string) {
    nativeTask.current = id;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('application/x-plana-task', id);
  }

  function endDrag() {
    nativeTask.current = null;
    setNativeHover(null);
  }

  function overHour(event: DragEvent<HTMLLIElement>, hour: number) {
    if (!nativeTask.current) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = unavailableToday.has(hour) ? 'none' : 'move';
    setNativeHover(hour);
  }

  function dropTask(event: DragEvent<HTMLLIElement>, hour: number) {
    const id = nativeTask.current;
    endDrag();
    if (!id) return;
    event.preventDefault();
    if (!unavailableToday.has(hour)) onAssign(id, hour);
  }

  const hoverHour = draggingGraph ? graphHover : nativeHover;
  return <section className="today-timeline" id="mvp-today" aria-label="今日の時間">
    <header className="timeline-header">
      <div><h2>今日の時間</h2><span>{new Date().toLocaleDateString('ja-JP', { month: 'long', day: 'numeric', weekday: 'short' })}</span></div>
      <button type="button" className="timeline-icon" onClick={onClose} aria-label="今日の時間を閉じる" title="今日の時間を閉じる"><X size={17} aria-hidden="true" /></button>
    </header>
    <div className="timeline-selection">
      <div className="timeline-pick" draggable onDragStart={event => startDrag(event, selectedTask.id)} onDragEnd={endDrag}>
        <GripVertical size={16} aria-hidden="true" /><span>{selectedTask.title}</span>
      </div>
      <p>{unavailableToday.size === 24 ? '今日は選べる時刻がありません。' : '作業を時刻へドラッグ。時刻をクリックしても配置できます。'}</p>
    </div>
    <ol ref={scroller} className="timeline-hours" aria-label="今日の開始時刻"
      onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setNativeHover(null); }}>
      {hours.map(hour => {
        const time = formatHour(hour);
        const blocked = unavailableToday.has(hour);
        const tasks = tasksAt[hour]!;
        return <li key={hour} data-schedule-hour={hour} data-blocked={blocked} data-over={hoverHour === hour}
          onDragOver={event => overHour(event, hour)} onDrop={event => dropTask(event, hour)}>
          <button type="button" className="timeline-hour" disabled={blocked}
            aria-label={`${time}に割り当てる`} onClick={() => onAssign(selectedTask.id, hour)}>
            <time dateTime={time}>{time}</time>
          </button>
          <div className="timeline-lane">
            {tasks.map(task => <div key={task.id} className="timeline-event" data-task-id={task.id}>
              <button type="button" className="timeline-event-title" draggable
                onDragStart={event => startDrag(event, task.id)} onDragEnd={endDrag} onClick={() => onSelect(task.id)}>
                <GripVertical size={13} aria-hidden="true" /><span>{task.title}</span>
              </button>
              <button className="timeline-icon" type="button" aria-label={`${task.title}の時刻を解除`} title="時刻を解除"
                onClick={() => onClear(task.id)}><X size={14} aria-hidden="true" /></button>
            </div>)}
            {blocked
              ? <span className="timeline-blocked">{tasks.length ? '使えない時間と重なっています' : '使えない時間'}</span>
              : !tasks.length && <Plus className="timeline-place" size={15} aria-hidden="true" />}
          </div>
        </li>;
      })}
    </ol>
    <footer className="timeline-footer">
      <button type="button" onClick={onSettings} aria-label="使えない時間を設定">
        <SlidersHorizontal size={15} aria-hidden="true" />使えない時間
      </button>
      <span className="timeline-feedback" role="status">{message}</span>
    </footer>
  </section>;
}
