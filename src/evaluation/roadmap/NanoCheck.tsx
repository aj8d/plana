import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Download, Play, Route, Square } from 'lucide-react';
import { cases } from './cases';
import { details, measure, report, scores, type Reading } from './measure';
import { createNano, nanoAvailability, type Nano } from '../../roadmap/nano';
import './nano-check.css';

function save(readings: Reading[]) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([report(readings)], { type: 'text/plain;charset=utf-8' }));
  link.download = 'Plana-Nano.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export default function NanoCheck() {
  const [availability, setAvailability] = useState<Awaited<ReturnType<typeof nanoAvailability>>>();
  const [readings, setReadings] = useState<Reading[]>([]);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState('');
  const request = useRef<AbortController | null>(null);
  const ready = availability === 'available';
  const unsupported = availability === 'unavailable';

  useEffect(() => {
    document.title = 'Gemini Nano の測定 | Plana';
    void nanoAvailability().then(setAvailability);
    return () => request.current?.abort();
  }, []);

  function stop() {
    request.current?.abort();
    request.current = null;
    setRunning(false);
    setStatus('測定を中止しました。');
  }

  async function run() {
    const controller = new AbortController();
    const { signal } = controller;
    request.current = controller;
    setRunning(true);
    setReadings([]);
    setStatus('Gemini Nano を準備中…');
    let model: Nano | undefined;
    try {
      model = await createNano(signal, amount => {
        if (!signal.aborted) setStatus('ダウンロード中　' + Math.round(amount * 100) + '%');
      });
      signal.throwIfAborted();
      setAvailability('available');
      for (const [i, sample] of cases.entries()) {
        setStatus((i + 1) + ' / ' + cases.length + '　' + sample.name + 'を測定中…');
        const result = await measure(model, sample.input, signal);
        signal.throwIfAborted();
        setReadings(prev => [...prev, result]);
      }
      setStatus('測定が終わりました。各例を開いて提案の位置と理由を確認できます。');
    } catch {
      if (!signal.aborted) setStatus('測定を開始できませんでした。Chrome で再度お試しください。');
    } finally {
      model?.destroy();
      if (request.current === controller) {
        request.current = null;
        setRunning(false);
      }
    }
  }

  return <main className="nano-check">
    <article>
      <header><Route size={21}/> Plana <span>ロードマップの検証</span></header>
      <h1>Gemini Nano の測定</h1>
      <p>5つの例文を順に読み取り、目標・現在地・工程の順番をキーワードで照合します。提案の内容は、前後の工程と理由を見て判断してください。</p>
      <div className="nc-tools">
        {running ? <button onClick={stop}><Square size={15}/>中止する</button>
          : <button disabled={!availability || unsupported} onClick={run}>
            <Play size={16}/>{!availability || unsupported || ready ? '5例を測定' : 'ダウンロードして測定'}
          </button>}
        {!!readings.length && <button className="nc-save" onClick={() => save(readings)}><Download size={16}/>結果を保存</button>}
      </div>
      <p role="status">{status || (!availability ? '利用状況を確認中…'
        : unsupported ? 'このブラウザでは日本語の Gemini Nano を利用できません。対応する Chrome で開いてください。'
        : ready ? 'Gemini Nano を利用できます。処理はこの端末内で完結します。'
        : '測定を始めると Chrome がモデルをダウンロードします。')}</p>
      {!!readings.length && <div className="nc-scores">
        {scores(readings).map(([name, value]) => <div key={name}>{name}<strong>{value}</strong></div>)}
      </div>}
      <h2>測定する例文</h2>
      {cases.map(({ name, input, expected, matches }, i) => {
        const result = readings[i];
        return <details key={name}>
          <summary>
            <span className="nc-num">0{i + 1}</span>
            <span>{name}</span>
            {result && <small>{result.error ? 'エラー' : result.plan && matches(result.plan) ? '補正後に一致' : '要確認'}</small>}
            <ChevronDown size={17}/>
          </summary>
          <div>
            <p>{input}</p>
            <dl>
              <div><dt>期待する順番</dt><dd>{expected}</dd></div>
              {result && details(i, result).map(([label, value], j) =>
                <div key={j}><dt>{label}</dt><dd>{value}</dd></div>)}
            </dl>
          </div>
        </details>;
      })}
      <footer>工程は取り組む順に表示します。所要時間はモデルの準備を除き、一致数は読み取りに成功した例を対象に集計します。結果は再読み込みで消えます。</footer>
    </article>
  </main>;
}
