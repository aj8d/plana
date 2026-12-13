import { useRef, useState } from 'react';
import { Bookmark, ChevronDown } from 'lucide-react';
import './handoff-note.css';

// Fixed sample day, matching the interaction mock. Only references move between lists.
const tasks = {
  check: { goal: '卒業制作', title: 'タスク期限を確認する', due: null },
  login: { goal: '卒業制作', title: 'ログイン失敗時の戻り先を書く', due: '2026-12-18' },
  talk: { goal: '就活プレゼン', title: '企業選びの決め手を一言メモする', due: null },
} as const;
type TaskId = keyof typeof tasks;
const yesterday: TaskId[] = ['check', 'login', 'talk'];
const initialPlan: TaskId[] = ['check'];

function TaskText({ id }: { id: TaskId }) {
  const { title, goal, due } = tasks[id];
  return <span className="handoff-task">
    <strong>{title}</strong><small>{goal}{due && <> · <time dateTime={due}>締切 {Number(due.slice(5, 7))}/{Number(due.slice(8))}</time></>}</small>
  </span>;
}

export default function HandoffNote() {
  const [today, setToday] = useState<TaskId[]>(initialPlan);
  const [excluded, setExcluded] = useState<TaskId[]>([]);
  const [lastAdded, setLastAdded] = useState<TaskId[]>([]);
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const candidates = yesterday.filter(id => !today.includes(id));
  const selected = candidates.filter(id => !excluded.includes(id));

  function addSelection() {
    if (!selected.length) return;
    setToday([...today, ...selected]);
    setLastAdded(selected);
    setOpen(false);
    heading.current?.focus();
  }

  function undo() {
    setToday(today.filter(id => !lastAdded.includes(id)));
    setLastAdded([]);
    setOpen(true);
    toggle.current?.focus();
  }

  function reset() {
    setToday(initialPlan);
    setExcluded([]);
    setLastAdded([]);
    setOpen(false);
    toggle.current?.focus();
  }

  return <div className="handoff">
    <header><strong><span aria-hidden="true">✦</span> Plana</strong><small>操作モック</small></header>
    <main>
      <article>
        <small><time dateTime="2026-12-16">12月16日 水曜日</time>　·　今日のノート</small>
        <h1>今日をひらく</h1>
        <p className="handoff-intro">昨日の自分が、作業の続きにしおりを残しました。</p>
        <section className="handoff-letter" aria-labelledby="handoff-yesterday">
          <h2 id="handoff-yesterday"><Bookmark size={16} aria-hidden="true" />昨日の自分から　·　12月15日</h2>
          <p>ログインの成功パターンは書いた。次は、失敗したときの戻り先を1つ決めるところから。</p>
          <button ref={toggle} aria-expanded={open} aria-controls="handoff-picker" onClick={() => setOpen(!open)}>
            {open ? '引き継ぎの候補をたたむ' : '引き継ぎの候補を見る'} <ChevronDown size={16} aria-hidden="true" />
          </button>
          <div hidden={!open} id="handoff-picker">
            {candidates.map(id => <label key={id}>
              <input type="checkbox" checked={!excluded.includes(id)} onChange={event =>
                setExcluded(event.target.checked ? excluded.filter(item => item !== id) : [...excluded, id])} />
              <TaskText id={id} />
            </label>)}
            {!candidates.length && <small>候補はすべて今日の予定に入っています。</small>}
            <div className="handoff-actions">
              <button className="handoff-primary" disabled={!selected.length} onClick={addSelection}>{selected.length}件を今日の予定に追加</button>
              <button onClick={() => { setOpen(false); toggle.current?.focus(); }}>閉じる</button>
            </div>
          </div>
          <div className="handoff-result">
            <span role="status">{lastAdded.length > 0 && lastAdded.length + '件を今日の予定に追加しました'}</span>
            {lastAdded.length > 0 && <button onClick={undo}>元に戻す</button>}
          </div>
        </section>
        <section aria-labelledby="handoff-today">
          <div className="handoff-heading"><h2 id="handoff-today" ref={heading} tabIndex={-1}>今日の予定</h2><small>{today.length}件</small></div>
          <ol>{today.map((id, index) => <li key={id} data-task-id={id}>
            <span aria-hidden="true">{index + 1}</span><TaskText id={id} />
          </li>)}</ol>
        </section>
      </article>
      <footer><small>デモ用データ · この画面内でのみ有効</small><button onClick={reset}>デモをリセット</button></footer>
    </main>
  </div>;
}
