import { useEffect, useState } from 'react';
import { nextDay } from './day-plan';
import { NOTEBOOK_KEY, readSavedNotebook, type Notebook } from './notebook';
import { validDay } from './today-schedule';

const lastDayKey = 'plana.last-notebook-day.v1';
const dateLabel = new Intl.DateTimeFormat('ja-JP', { month: 'long', day: 'numeric', weekday: 'long' });

function savedNotes(): Notebook['notes'] {
  try { return readSavedNotebook(localStorage.getItem(NOTEBOOK_KEY))?.notes ?? {}; }
  catch { return {}; }
}

function selectedDay() {
  try {
    const saved = sessionStorage.getItem(lastDayKey);
    return validDay(saved) ? saved : null;
  } catch { return null; }
}

export default function GoalWorkspaceDays({ today }: { today: string }) {
  const [notes, setNotes] = useState(savedNotes);
  const [selected, setSelected] = useState(selectedDay);

  useEffect(() => {
    function refresh() {
      setNotes(savedNotes());
      setSelected(selectedDay());
    }
    function refreshStorage(event: StorageEvent) {
      if (event.key === NOTEBOOK_KEY || event.key === null) refresh();
    }
    window.addEventListener('pageshow', refresh);
    window.addEventListener('focus', refresh);
    window.addEventListener('storage', refreshStorage);
    return () => {
      window.removeEventListener('pageshow', refresh);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('storage', refreshStorage);
    };
  }, []);

  return <footer className="gw-days-footer">
    <nav className="gw-days" aria-label="直近7日の日別メモ">
      {Array.from({ length: 7 }, (_, index) => {
        const day = nextDay(today, index - 6);
        const hasNote = !!notes[day]?.trim();
        const label = dateLabel.format(new Date(day + 'T12:00:00'));
        return <a key={day} href={'/notebook?day=' + day}
          aria-current={day === selected ? 'date' : undefined} data-today={day === today}
          aria-label={label + (day === today ? '、今日' : '') + (hasNote ? '、メモあり' : '')}
          onClick={() => {
            setSelected(day);
            try { sessionStorage.setItem(lastDayKey, day); }
            catch { /* The link still opens the requested day. */ }
          }}>
          <time dateTime={day}>{Number(day.slice(5, 7))}/{Number(day.slice(8, 10))}</time>
          {hasNote && <span className="gw-day-dot" aria-hidden="true" />}
        </a>;
      })}
    </nav>
  </footer>;
}
