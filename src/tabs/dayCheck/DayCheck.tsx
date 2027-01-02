import { useEffect, useRef, useState } from 'react';
import { CalendarClock, ChevronDown, Download, Play, Square } from 'lucide-react';
import { nanoAvailability } from '../../roadmap/nano';
import { prepareNano } from '../../focus/reportNano';
import { clock } from '../timePlan';
import { cases } from './cases';
import { context, describe, matched, measure, methodology, ratings, report, scores, seconds, type Reading } from './measure';
import './check.css';

function save(readings: Reading[]) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob(['\uFEFF', report(readings)], { type: 'text/plain;charset=utf-8' }));
  link.download = 'Plana-Day-Nano.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

function Comparison({ reading, rate }: { reading: Reading; rate: (rating: Reading['rating']) => void }) {
  const { result, raw, error, ms, round, index } = reading;
  const [show, setShow] = useState(false);
  return <section className="dc-trial">
    <div className="dc-metadata">
      <b>{round}回目</b><span>{seconds(ms)}</span>
      {raw !== undefined && <button aria-expanded={show} onClick={() => setShow(!show)}>回答の原文</button>}
    </div>
    {show && <pre>{raw}</pre>}
    {error && <p className="dc-problem">{error}</p>}
    {result && <>
      <div className="dc-comparison">
        {(['nano', 'plana'] as const).map(side => {
          const view = result[side];
          return <section key={side}>
            <h3>{side === 'nano' ? 'Nanoの回答' : 'Planaの表示'}
              <span className={matched(reading, side) ? 'dc-match' : 'dc-problem'}>
                {!view ? '表示できず' : view.issues.length ? '条件外' : '条件一致'}
              </span>
            </h3>
            {view ? <>
              {describe(cases[index], view, side).map((line, i) =>
                <p key={i} className={line.startsWith('最初に　') ? 'dc-step' : ''}>{line}</p>)}
              {view.issues.map((issue, i) => <p className="dc-problem" key={i}>{issue}</p>)}
            </> : <p className="dc-problem">{result.rejection}</p>}
          </section>;
        })}
      </div>
      {result.plana && <div className="dc-rate" role="group" aria-label="この予定の使いやすさ">
        <span>自分なら</span>
        {ratings.map(label => <button key={label} aria-pressed={reading.rating === label}
          onClick={() => rate(reading.rating === label ? undefined : label)}>{label}</button>)}
      </div>}
    </>}
  </section>;
}

export default function DayCheck() {
  const [availability, setAvailability] = useState<Awaited<ReturnType<typeof nanoAvailability>>>();
  const [readings, setReadings] = useState<Reading[]>([]);
  const [rounds, setRounds] = useState(1);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState('');
  const request = useRef<AbortController | null>(null);
  const ready = availability === 'available';
  const unsupported = availability === 'unavailable';

  useEffect(() => {
    document.title = '今日の予定を測定 | Plana';
    void nanoAvailability().then(setAvailability);
    return () => request.current?.abort();
  }, []);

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
      setStatus('測定が終わりました。各例を開くと、回答と実際の配置を比べられます。');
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
      <header><CalendarClock size={18}/> Plana <span>Gemini Nano</span></header>
      <h1>今日の予定を測定</h1>
      <p>「今日を組む」で、時間帯と作業の割り当てを一緒に提案します。架空の7例だけを使います。</p>
      <div className="dc-actions">
        <select aria-label="各例の測定回数" disabled={running} value={rounds}
          onChange={e => setRounds(Number(e.target.value))}>
          <option value={1}>各1回</option><option value={3}>各3回</option>
        </select>
        {running ? <button className="dc-main" onClick={stop}><Square size={13}/>中止する</button>
          : <button className="dc-main" disabled={!availability || unsupported} onClick={run}>
            <Play size={14}/>{!availability || unsupported || ready ? '7例を測定' : 'ダウンロードして測定'}
          </button>}
        {!!readings.length && <button className="dc-download" onClick={() => save(readings)}><Download size={15}/>結果を保存</button>}
      </div>
      <p role="status">{status || (!availability ? '利用状況を確認中…'
        : unsupported ? '日本語の Gemini Nano を利用できません。対応する Chrome で localhost の測定ページを開いてください。'
        : ready ? 'この端末の Gemini Nano を使います。登録中の予定には触れません。'
        : '測定を始めると Chrome がモデルをダウンロードします。')}</p>
      {!!readings.length && <section className="dc-scores" aria-label="集計">
        {scores(readings).map(([name, value]) => <div key={name}>{name}<strong>{value}</strong></div>)}
      </section>}
      <section className="dc-list" aria-label="測定例">
        {cases.map((sample, index) => {
          const results = readings.filter(r => r.index === index);
          const single = results.length === 1;
          const count = (side: 'nano' | 'plana') => results.filter(r => matched(r, side)).length;
          return <details key={sample.name}>
            <summary>
              <span className="dc-num">{String(index + 1).padStart(2, '0')}</span>
              <b>{sample.name}</b>
              {!results.length ? <small>{clock(sample.now)} 時点</small>
                : single && results[0].error ? <small className="dc-problem">取得・形式エラー</small>
                : (['nano', 'plana'] as const).map(side =>
                  <small key={side} className={count(side) === results.length ? 'dc-match' : 'dc-problem'}>
                    {side === 'nano' ? 'Nano' : 'Plana'}　{single ? (count(side) ? '一致' : '要確認') : count(side) + '/' + results.length}
                  </small>)}
              <ChevronDown size={15}/>
            </summary>
            <div className="dc-detail">
              <p className="dc-note"><time>{clock(sample.now)}</time>{sample.note}</p>
              <dl>{context(sample).map(([name, value]) =>
                <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
              {results.map(r => <Comparison key={r.round} reading={r}
                rate={rating => setReadings(prev => prev.map(row => row === r ? { ...row, rating } : row))}/>)}
            </div>
          </details>;
        })}
      </section>
      <footer>
        <p>{methodology}</p>
        <p>所要時間の妥当性や最初の一手の質は、各例の「自分なら」で任意に評価できます。測定結果は再読み込みで消えます。</p>
      </footer>
    </div>
  </main>;
}
