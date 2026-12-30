import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Inbox, Mail, Plus, X } from 'lucide-react';
import './paper-handoff.css';

const related = ['メール入力欄と送信ボタンをつなぐ', 'ログイン失敗時の戻り先を書く'];
const suggested = ['タスク期限を確認する', '企業選びの決め手を一言メモする'];
const hasMemo = new URLSearchParams(location.search).get('memo') !== 'none';

export default function PaperHandoff() {
  const [step, setStep] = useState<'entry' | 'memo' | 'plan' | 'started'>(hasMemo ? 'entry' : 'plan');
  const [today, setToday] = useState<string[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [step]);

  function candidates(title: string, tasks: string[]) {
    return <section>
      <h2>{title}</h2>
      {tasks.map(task => {
        const added = today.includes(task);
        return <div className="ph-row" key={task}>
          {task}
          <button disabled={added} aria-label={task + (added ? ' 追加済み' : ' を追加')}
            onClick={() => setToday(list => list.includes(task) ? list : [...list, task])}>
            {added ? '追加済み' : <><Plus size={15}/>追加</>}
          </button>
        </div>;
      })}
    </section>;
  }

  const planning = step === 'plan';
  return <main className="ph">
    {step === 'entry' ? <div className="ph-entry">
      <button onClick={() => setStep('memo')}>
        <span><Mail size={44}/><Inbox size={56}/></span>
        前回のメモを開く
      </button>
      <button onClick={() => setStep('plan')}>今日の予定へ <ArrowRight size={15}/></button>
    </div> : step === 'memo' ? <article className="ph-note">
      <time dateTime="2026-12-16">12月16日（水）</time>
      <h1 ref={heading} tabIndex={-1}>引継ぎメモ</h1>
      <h2>前回まで</h2>
      <p>内部設計書の修正点は見えてきた。ログイン画面は見た目までできた。</p>
      <h2>まずここから</h2>
      <p>ログイン画面のコードを開いて、送信ボタンを押したときにメール入力欄の値を渡す。</p>
      <h2>関連タスク</h2>
      <ul>{related.map(task => <li key={task}>{task}</li>)}</ul>
      <button className="ph-primary" onClick={() => setStep('plan')}>今日の予定を決める <ArrowRight size={18}/></button>
    </article> : <div className="ph-stack">
      {planning && hasMemo && <button className="ph-tab" onClick={() => setStep('memo')}><Mail size={16}/>引継ぎメモ</button>}
      <div className="ph-card">
        {planning && <div>
          {hasMemo && candidates('引継ぎメモから', related)}
          {candidates('Plana のおすすめ', suggested)}
        </div>}
        <section>
          <h1 tabIndex={-1} ref={heading}>今日の予定</h1>
          <div aria-live="polite">
            {!today.length && <p>候補の「＋追加」で予定を選べます。</p>}
            {today.map((task, i) => <div className="ph-row" key={task}>
              <small>{i + 1}</small>{task}
              {planning && <button aria-label={task + ' を外す'} onClick={() => setToday(list => list.filter(item => item !== task))}><X size={16}/>外す</button>}
            </div>)}
          </div>
          {planning ? <button className="ph-primary" disabled={!today.length} onClick={() => setStep('started')}>この予定で始める <ArrowRight size={18}/></button>
            : <p role="status">{today.length}件の予定を確定しました。</p>}
        </section>
      </div>
    </div>}
  </main>;
}
