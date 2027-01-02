import { useRef, useState } from 'react';
import { Check, ChevronDown, Copy } from 'lucide-react';
import { clock } from '../timePlan';
import { unassignedCandidates } from '../dayProposal';
import { cases, type Sample } from './cases';
import { CheckSession } from './CheckSession';
import { brief, differences, exact, expected, intentScores, measureIntent, type IntentReading } from './intent';
import { seconds } from './measure';

function CopyResults({ rows }: { rows: IntentReading[] }) {
  const [state, setState] = useState<'ready' | 'copied' | 'manual'>('ready');
  const area = useRef<HTMLTextAreaElement>(null);
  const text = brief(rows);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState('copied');
    } catch {
      setState('manual');
      area.current?.focus();
      area.current?.select();
    }
  }

  return <section className="dc-share">
    <div>
      <button onClick={copy} aria-label="結果をコピー">
        {state === 'copied' ? <Check size={15}/> : <Copy size={15}/>}
        {state === 'copied' ? 'コピーしました' : '結果をコピー'}
      </button>
      <p aria-live="polite">{state === 'manual' ? '選択した結果を Ctrl+C または ⌘C でコピーできます。'
        : 'チャットに貼り付ける要約です。'}</p>
    </div>
    <textarea ref={area} aria-label="貼り付け用の結果" readOnly value={text} rows={text.split('\n').length}
      onFocus={event => event.target.select()}/>
  </section>;
}

function Inputs({ sample }: { sample: Sample }) {
  const candidates = unassignedCandidates(sample.data);
  const goal = expected(sample);
  const task = (key: string) => candidates.find(t => t.key === key)?.title;
  const conditions = goal.rest ? ['終日休養', '作業なし', '時刻の指定なし'] : [
    goal.start + '–' + goal.end, goal.tasks.map(task).join(goal.ordered ? ' → ' : '、'),
    goal.priority && '最優先は「' + task(goal.priority) + '」',
    goal.minutes ? '各' + goal.minutes + '分' : '分数の指定なし',
    goal.breakMinutes && '休憩' + goal.breakMinutes + '分以上',
  ];
  return <>
    <p className="dc-note"><time>{clock(sample.now)}</time>{sample.note}</p>
    <dl>
      <div><dt>候補</dt><dd>{candidates.map(c => c.key + ' ' + c.title).join(' ／ ')}</dd></div>
      {candidates.filter(c => c.last).map(c => <div key={c.key}>
        <dt>前回の報告</dt><dd>{c.key}　{c.last}</dd>
      </div>)}
      <div><dt>判定条件</dt><dd>{conditions.filter(Boolean).join(' ／ ')}</dd></div>
    </dl>
  </>;
}

function Trial({ reading }: { reading: IntentReading }) {
  const [show, setShow] = useState(false);
  const problems = differences(reading);
  return <section className="dc-trial">
    <div className="dc-metadata">
      <b>{reading.round}回目</b><span>{seconds(reading.ms)}</span>
      <span className={exact(reading) ? 'dc-match' : 'dc-problem'}>
        {reading.error ? reading.error === '取得' ? '取得失敗' : reading.error === '形式' ? '形式エラー' : '時間切れ'
          : problems.length ? '相違あり' : '完全一致'}
      </span>
      {reading.raw !== undefined && <button aria-expanded={show} onClick={() => setShow(!show)}>回答の原文</button>}
    </div>
    {show && <pre>{reading.raw}</pre>}
    {problems.length > 0 && <table className="dc-diff">
      <thead><tr><th>項目</th><th>期待した内容</th><th>Nanoの回答</th></tr></thead>
      <tbody>{problems.map(p => <tr key={p.name}>
        <th scope="row">{p.name}</th><td>{p.wanted}</td><td className="dc-problem">{p.actual}</td>
      </tr>)}</tbody>
    </table>}
  </section>;
}

export function IntentCheck() {
  return <CheckSession intent title="希望の読み取りを測定" measure={measureIntent}
    description="前回と同じ7例で、希望の時間や作業を読み取ります。予定の割り当てや補正は行いません。"
    done="各例を開くと、読み違えた箇所を確認できます。">
    {(rows, _, running) => <>
      {!!rows.length && <>
        <section className="dc-scores" aria-label="集計">
          {intentScores(rows).map(([name, value]) => <div key={name}>{name}<strong>{value}</strong></div>)}
        </section>
        {!running && <CopyResults rows={rows}/>}
      </>}
      <section className="dc-list" aria-label="測定例">
        {cases.map((sample, index) => {
          const runs = rows.filter(r => r.index === index);
          const matches = runs.filter(exact).length;
          const issues = new Set(runs.flatMap(r => [
            ...(r.error ? [r.error] : []), ...differences(r).map(d => d.name),
          ]));
          return <details key={sample.name}>
            <summary>
              <span className="dc-num">{String(index + 1).padStart(2, '0')}</span>
              <b>{sample.name}</b>
              {!runs.length ? <small>{clock(sample.now)} 時点</small> :
                <small className={issues.size ? 'dc-problem' : 'dc-match'}>
                  {issues.size ? [...issues].join('・') : '完全一致'}
                  {runs.length > 1 && '　' + matches + '/' + runs.length}
                </small>}
              <ChevronDown size={15}/>
            </summary>
            <div className="dc-detail">
              <Inputs sample={sample}/>
              {runs.map(r => <Trial key={r.round} reading={r}/>)}
            </div>
          </details>;
        })}
      </section>
      <footer>
        <p>完全一致は時刻・作業・指定順・優先・分数・休憩・終日休養をすべて満たした回数です。指定のない条件を付け足した場合や取得エラーも分母に含めます。</p>
        <p>「今から」は現在時刻、「午前中」は現在時刻から正午までとします。結果はページ移動や再測定で消えます。</p>
      </footer>
    </>}
  </CheckSession>;
}
