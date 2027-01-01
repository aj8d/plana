import { useState } from 'react';
import type { Plan } from '../roadmap/plan';
import { JourneySetup } from '../focus/JourneySetup';
import { NanoSetup } from '../focus/NanoSetup';
import { useLocalClock } from '../focus/storage';
import { addRoadmap, blankPlanner, changeDay, openPlanner, previousKey } from './personal';
import { planner } from './session';
import { SetupLoading } from './SetupLoading';
import './layout.css';
import './setup.css';

export default function Setup({ initialPlan }: { initialPlan?: Plan }) {
  const { today, time } = useLocalClock();
  const [offerCopy, setOfferCopy] = useState(() => {
    try { return !planner?.data && localStorage.getItem(previousKey) !== null; }
    catch { return false; }
  });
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
  if (offerCopy) return <main className="fk-shell fk-setup">
    <section className="fk-sheet">
      <h1>前のPlanaから続けますか？</h1>
      <p>このブラウザの目標・予定・報告をコピーします。前の版のデータはそのまま残ります。</p>
      {warning && <p role="alert">{warning}</p>}
      <div className="js-actions">
        <button className="fk-action" onClick={() => {
          try {
            const source = openPlanner({ getItem: () => localStorage.getItem(previousKey), setItem: () => {} }).data;
            if (!source) throw new Error('コピー元が見つかりません。');
            changeDay(source, today);
            source.preferences = { checkInMinutes: 0, showLastReport: true, ...source.preferences, startPage: 'home' };
            save(source);
            board();
          } catch {
            setWarning('コピーできませんでした。元のデータは変更していません。');
          }
        }}>コピーして始める</button>
        <button onClick={() => { setOfferCopy(false); setWarning(''); }}>新しく始める</button>
      </div>
    </section>
  </main>;
  return <NanoSetup checking={<SetupLoading/>}>
    <JourneySetup goals={goals} today={today} time={time} warning={warning} slots={data.groups}
      initialPlan={initialPlan} cancel={goals.length ? board : undefined}
      start={(input, slot) => {
        try {
          const next = addRoadmap(data, today, input, slot);
          next.preferences ??= { startPage: 'home', checkInMinutes: 0, showLastReport: true };
          save(next);
          board();
        } catch (error) {
          setWarning(error instanceof Error && !(error instanceof DOMException) ? error.message
            : '保存できませんでした。入力は残っています。ブラウザの保存設定や空き容量を確認してください。');
        }
      }}/>
  </NanoSetup>;
}
