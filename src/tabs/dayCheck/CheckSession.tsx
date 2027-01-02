import { useEffect, useRef, useState, type ReactNode, type Dispatch, type SetStateAction } from 'react';
import { CalendarClock, Play, Square } from 'lucide-react';
import { nanoAvailability } from '../../roadmap/nano';
import { prepareNano } from '../../focus/reportNano';
import { cases } from './cases';
import './check.css';

type Props<T> = {
  intent?: boolean;
  title: string;
  description: string;
  done: string;
  measure(index: number, round: number, signal: AbortSignal): Promise<T>;
  action?(readings: T[]): ReactNode;
  children(readings: T[], setReadings: Dispatch<SetStateAction<T[]>>, running: boolean): ReactNode;
};

export function CheckSession<T>({ intent, title, description, done, measure, action, children }: Props<T>) {
  const [availability, setAvailability] = useState<Awaited<ReturnType<typeof nanoAvailability>>>();
  const [readings, setReadings] = useState<T[]>([]);
  const [rounds, setRounds] = useState(1);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState('');
  const request = useRef<AbortController | null>(null);
  const ready = availability === 'available';
  const unsupported = availability === 'unavailable';

  useEffect(() => {
    document.title = title + ' | Plana';
    void nanoAvailability().then(setAvailability);
    return () => request.current?.abort();
  }, [title]);

  function stop() {
    request.current?.abort();
    request.current = null;
    setRunning(false);
    setStatus('測定を中止しました。');
    void nanoAvailability().then(setAvailability);
  }

  async function run() {
    if (request.current) return;
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    setRunning(true);
    setReadings([]);
    setStatus('Gemini Nano を準備中…');
    try {
      if (!ready) {
        await prepareNano(signal, fraction => setStatus('ダウンロード中　' + Math.round(fraction * 100) + '%'));
        signal.throwIfAborted();
        setAvailability('available');
      }
      for (let round = 1; round <= rounds; round++) {
        for (const [i, sample] of cases.entries()) {
          const n = (round - 1) * cases.length + i + 1;
          setStatus(n + ' / ' + (rounds * cases.length) + '　' + sample.name + 'を測定中…');
          const reading = await measure(i, round, signal);
          signal.throwIfAborted();
          setReadings(prev => [...prev, reading]);
        }
      }
      setStatus('測定が終わりました。' + done);
    } catch {
      if (!signal.aborted) setStatus('測定を続けられませんでした。Chrome の利用状況を確認してください。');
    } finally {
      if (request.current === controller) {
        request.current = null;
        setRunning(false);
      }
    }
  }

  return <main className="day-check">
    <div className="dc-content">
      <header><CalendarClock size={18}/> Plana <span>Gemini Nano</span>
        <nav aria-label="測定の種類">
          <a href="?mode=intent" aria-current={intent ? 'page' : undefined}>希望の読み取り</a>
          <a href="?mode=plan" aria-current={!intent ? 'page' : undefined}>予定の作成</a>
        </nav>
      </header>
      <h1>{title}</h1>
      <p>{description}</p>
      <div className="dc-actions">
        <select aria-label="各例の測定回数" disabled={running} value={rounds}
          onChange={e => setRounds(Number(e.target.value))}>
          <option value={1}>各1回</option><option value={3}>各3回</option>
        </select>
        {running ? <button className="dc-main" onClick={stop}><Square size={13}/>中止する</button>
          : <button className="dc-main" disabled={!availability || unsupported} onClick={run}>
            <Play size={14}/>{!availability || unsupported || ready ? '7例を測定' : 'ダウンロードして測定'}
          </button>}
        {!!readings.length && action?.(readings)}
      </div>
      <p role="status">{status || (!availability ? '利用状況を確認中…'
        : unsupported ? '日本語の Gemini Nano を利用できません。対応する Chrome で localhost の測定ページを開いてください。'
        : ready ? 'この端末の Gemini Nano を使います。登録中の予定には触れません。'
        : '測定を始めると Chrome がモデルをダウンロードします。')}</p>
      {children(readings, setReadings, running)}
    </div>
  </main>;
}
