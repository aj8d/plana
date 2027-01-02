import { useEffect, useState } from 'react';
import { JourneySetup } from '../focus/JourneySetup';
import { NanoSetup } from '../focus/NanoSetup';
import { localDay } from '../focus/dates';
import { addRoadmap, blankPlanner, changeDay, openPlanner, previousKey } from './personal';
import { planner, logout, needsLogin } from './session';
import { SetupLoading } from './SetupLoading';
import './layout.css';
import './setup.css';

function useLocalClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: number;
    const refresh = () => {
      const current = new Date();
      setNow(current);
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, 60000 - current.getTime() % 60000);
    };
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return { today: localDay(now), time: now.toTimeString().slice(0, 5) };
}

export default function Setup() {
  const { today, time } = useLocalClock();
  const [offerCopy, setOfferCopy] = useState(() => {
    try { return !!planner && !logout && !planner.data && localStorage.getItem(previousKey) !== null; }
    catch { return false; }
  });
  const [warning, setWarning] = useState('');
  const [logoutError, setLogoutError] = useState(false);
  const account = logout && <aside className="setup-account">
    {logoutError && <span role="alert">ログアウトできませんでした。</span>}
    <button type="button" onClick={() => logout?.().catch(() => setLogoutError(true))}>ログアウト</button>
  </aside>;
  if (needsLogin) return null;
  if (!planner) return <main className="fk-shell fk-setup">
    <section className="fk-sheet">
      {account}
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
  return <>{account}<NanoSetup checking={<SetupLoading/>}>
    <JourneySetup goals={goals} today={today} time={time} warning={warning} slots={data.groups}
      cancel={goals.length ? board : undefined}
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
  </NanoSetup></>;
}
