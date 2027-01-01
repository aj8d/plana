import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { JourneySetup } from '../../src/focus/JourneySetup';
import { addRoadmap, blankPlanner } from '../../src/tabs/personal';
import { localToday } from '../../src/tabs/dates.js';
import '../../src/tabs/layout.css';
import '../../src/tabs/loading.css';
import '../../src/tabs/setup.css';

const today = localToday();
const data = window.demo.data ?? blankPlanner(today);
const root = createRoot(document.getElementById('root')!);
const board = (next = data) => {
  root.unmount();
  window.demo.open('board', next);
};
function Setup() {
  const [warning, setWarning] = useState('');
  return <JourneySetup today={today} time={window.demo.ai ? '10:45' : '09:30'} slots={data.groups} warning={warning}
    goals={data.tasks.filter(t => t.id === 'root')}
    cancel={data.tasks.length ? () => board() : undefined}
    start={(input, slot) => {
      try {
        const next = addRoadmap(data, today, input, slot);
        board(next);
      } catch (error) {
        setWarning(error instanceof Error ? error.message : '目標と今日の作業を確認してください。');
      }
    }}/>;
}
root.render(<Setup/>);
