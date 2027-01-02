import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { clock } from '../../tabs/timePlan';
import { cases, type Sample } from './cases';
import { CheckSession, CopyResults } from './CheckSession';
import { hybridBrief, hybridScores, measureHybrid, planned, ratio, type HybridReading } from './hybrid';
import { differences, exact } from './intent';
import { context, interval, seconds } from './measure';

function Trial({ sample, reading }: { sample: Sample; reading: HybridReading }) {
  const [show, setShow] = useState(false);
  const { error, intent, raw, plana, rejection, deferred } = reading;
  const title = (key: string) => sample.data.tasks.find(t => t.key === key)?.title ?? key;
  const errorText = error === '取得' ? '取得失敗' : error === '時間切れ' ? '時間切れ' : '形式エラー';
  return <section className="dc-trial">
    <div className="dc-metadata">
      <b>{reading.round}回目</b><span>Nano {seconds(reading.ms)}</span>
      {raw !== undefined && <button aria-expanded={show} onClick={() => setShow(!show)}>回答の原文</button>}
    </div>
    {show && <pre>{raw}</pre>}
    <div className="dc-comparison">
      <section>
        <h3>Nanoの読み取り<span className={exact(reading) ? 'dc-match' : 'dc-problem'}>
          {error ? errorText : exact(reading) ? '一致' : '相違あり'}
        </span></h3>
        {intent && <>
          <p>{intent.rest ? '終日休養' : [intent.start || '指定なし', intent.end || '指定なし'].join('–')}</p>
          <p>{intent.tasks.map(title).join(' → ') || '作業なし'}</p>
          {intent.priority && <p>最優先　{title(intent.priority)}</p>}
          {!!intent.minutes && <p>各{intent.minutes}分</p>}
          {!!intent.breakMinutes && <p>休憩　{intent.breakMinutes}分</p>}
        </>}
        {differences(reading).map(d => <p key={d.name} className="dc-problem">{d.name}　{d.actual}（期待値　{d.wanted}）</p>)}
      </section>
      <section>
        <h3>Planaの予定<span className={planned(reading) ? 'dc-match' : 'dc-problem'}>
          {error ? '未実施' : rejection ? '作成失敗' : planned(reading) ? '一致' : '条件外'}
        </span></h3>
        {error && <p>希望を取得できなかったため、予定を組んでいません。</p>}
        {rejection && <p className="dc-problem">{rejection}</p>}
        {plana && <>
          {!plana.rows.length && <p>新しい予定なし</p>}
          {plana.rows.map(r => <p key={r.key}>
            <time>{interval({ start: r.start, end: r.start + r.minutes })}</time>{title(r.key)}
          </p>)}
          {!!deferred?.length && <p>時間に入らず見送り　{deferred.map(title).join('、')}</p>}
          {!!plana.omitted.length && <p>配置できず除外　{plana.omitted.map(title).join('、')}</p>}
          {plana.issues.map(issue => <p key={issue} className="dc-problem">{issue}</p>)}
        </>}
      </section>
    </div>
  </section>;
}

export function HybridCheck() {
  return <CheckSession mode="hybrid" title="Planaで組んだ予定を測定" measure={measureHybrid}
    description="同じ7例で、Nanoが希望を読み取り、Planaが空き時間に作業を入れます。"
    done="各例を開くと、読み取った希望と実際の予定を比べられます。">
    {(rows, _, running) => <>
      {!!rows.length && <>
        <section className="dc-scores" aria-label="集計">
          {hybridScores(rows).map(([name, value]) => <div key={name}>{name}<strong>{value}</strong></div>)}
        </section>
        {!running && <CopyResults text={hybridBrief(rows)}/>}
      </>}
      <section className="dc-list" aria-label="測定例">
        {cases.map((sample, index) => {
          const runs = rows.filter(r => r.index === index);
          return <details key={sample.name}>
            <summary>
              <span className="dc-num">{String(index + 1).padStart(2, '0')}</span>
              <b>{sample.name}</b>
              {runs.length ? <>
                <small className={runs.every(exact) ? 'dc-match' : 'dc-problem'}>希望　{ratio(runs, exact)}</small>
                <small className={runs.every(planned) ? 'dc-match' : 'dc-problem'}>予定　{ratio(runs, planned)}</small>
              </> : <small>{clock(sample.now)} 時点</small>}
              <ChevronDown size={15}/>
            </summary>
            <div className="dc-detail">
              <p className="dc-note"><time>{clock(sample.now)}</time>{sample.note}</p>
              <dl>{context(sample).map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
              {runs.map(r => <Trial key={r.round} sample={sample} reading={r}/>)}
            </div>
          </details>;
        })}
      </section>
      <footer>
        <p>希望は読み取った全項目、予定は実際の配置で判定します。エラーも分母に含みます。</p>
        <p>最優先の作業を先頭に置き、残りは回答順に入れます。分数の指定がなければ各30分、終日休養なら追加はありません。</p>
      </footer>
    </>}
  </CheckSession>;
}
