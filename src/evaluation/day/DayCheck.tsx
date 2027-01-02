import { useState } from 'react';
import { ChevronDown, Download } from 'lucide-react';
import { CheckSession } from './CheckSession';
import { HybridCheck } from './HybridCheck';
import { IntentCheck } from './IntentCheck';
import { clock } from '../../tabs/timePlan';
import { cases } from './cases';
import { holdout } from './holdout';
import { context, describe, matched, measure, methodology, ratings, report, scores, seconds, type Reading } from './measure';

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

export default function DayCheck({ initialMode = 'plan' }: { initialMode?: string }) {
  const query = new URLSearchParams(location.search);
  const mode = query.get('mode') || initialMode;
  if (mode === 'hybrid' || mode === 'holdout') {
    const set = query.get('set') ?? (mode === 'holdout' ? '20' : '7');
    return <HybridCheck samples={set === '20' ? holdout : cases}/>;
  }
  if (mode === 'intent') return <IntentCheck/>;
  return <CheckSession title="今日の予定を測定" measure={measure}
    description="「今日を組む」で、時間帯と作業の割り当てを一緒に提案します。架空の7例だけを使います。"
    done="各例を開くと、回答と実際の配置を比べられます。"
    action={rows => <button className="dc-download" onClick={() => save(rows)}><Download size={15}/>結果を保存</button>}>
    {(readings, setReadings) => <>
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
    </>}
  </CheckSession>;
}
