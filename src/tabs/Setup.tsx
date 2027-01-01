import { useState } from 'react';
import type { Plan } from '../roadmap/plan';
import { JourneySetup } from '../focus/JourneySetup';
import { NanoSetup } from '../focus/NanoSetup';
import { useLocalClock } from '../focus/storage';
import { addRoadmap, blankPlanner } from './personal';
import { planner } from './session';
import { SetupLoading } from './SetupLoading';
import './layout.css';
import './setup.css';

export default function Setup({ initialPlan }: { initialPlan?: Plan }) {
  const { today, time } = useLocalClock();
  const [warning, setWarning] = useState('');
  if (!planner) return <main className="fk-shell fk-setup">
    <section className="fk-sheet">
      <h1>保存データを開けませんでした</h1>
      <p role="alert">上書きを停止しました。ブラウザの保存設定を確認してください。</p>
      <button className="fk-action" onClick={() => location.reload()}>もう一度確認する</button>
    </section>
  </main>;

  const { save } = planner;
  const data = planner.data ?? blankPlanner(today);
  const goals = data.tasks.filter(t => t.id === 'root');
  const board = () => location.replace('/');
  return <NanoSetup checking={<SetupLoading/>}>
    <JourneySetup goals={goals} today={today} time={time} warning={warning} slots={data.groups}
      initialPlan={initialPlan} cancel={goals.length ? board : undefined}
      start={(input, slot) => {
        try {
          save(addRoadmap(data, today, input, slot));
          board();
        } catch (error) {
          setWarning(error instanceof Error && !(error instanceof DOMException) ? error.message
            : '保存できませんでした。入力は残っています。ブラウザの保存設定や空き容量を確認してください。');
        }
      }}/>
  </NanoSetup>;
}
