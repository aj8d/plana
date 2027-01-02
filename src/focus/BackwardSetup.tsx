import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUp, ChevronRight, Flag, Lightbulb, MapPin, Plus, Route, Undo2, X } from 'lucide-react';
import type { Context } from '../roadmap/types';
import { sameTitle } from './journey';
import { suggestPrevious } from './setupNano';

type Props = {
  initialGoal?: string;
  path: string[];
  goals: { title: string }[];
  review: (path: Context) => void;
};

// Keep the conversation in reading order. Moving back reopens a line for
// editing, with later answers available as drafts if the user advances again.
export function BackwardSetup({ initialGoal, path: initialPath, goals, review }: Props) {
  const [lines, setLines] = useState(() => initialPath.length ? initialPath : [initialGoal ?? '']);
  const [index, setIndex] = useState(() => {
    const empty = initialPath.indexOf('');
    return empty < 0 ? initialPath.length : empty;
  });
  const [choices, setChoices] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState('');
  const active = useRef<AbortController | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const hints = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const path = lines.slice(0, index);
  const goal = path[0];
  const steps = path.slice(1);
  const target = path.at(-1);
  const answer = lines[index] ?? '';
  const title = answer.trim();
  const duplicate = title && (index ? path.some(s => sameTitle(s, title)) : goals.some(g => sameTitle(g.title, title)));
  const valid = !!title && !duplicate;

  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    field.current?.focus();
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [index]);
  useEffect(() => {
    if (choices.length && document.activeElement === trigger.current) {
      hints.current?.querySelector('button')?.focus();
    }
  }, [choices]);

  function clear() {
    active.current?.abort();
    active.current = null;
    setLoading(false);
    setChoices([]);
    setProblem('');
  }

  function write(value: string) {
    const next = lines.slice();
    next[index] = value;
    setLines(next);
    setProblem('');
  }

  function advance() {
    if (!valid) return;
    clear();
    write(title);
    setIndex(index + 1);
  }

  async function suggest() {
    if (!goal || active.current) return;
    const request = active.current = new AbortController();
    setProblem('');
    setLoading(true);
    const timer = window.setTimeout(() => {
      if (active.current !== request) return;
      clear();
      setProblem('時間がかかっています。自分で書くか、もう一度試せます。');
    }, 60000);
    try {
      const next = await suggestPrevious({ goal, steps }, request.signal);
      if (active.current !== request) return;
      if (next.length) setChoices(next);
      else setProblem('別の候補が見つかりませんでした。');
    } catch {
      if (active.current === request) setProblem('候補を取得できませんでした。手入力で続けられます。');
    } finally {
      window.clearTimeout(timer);
      if (active.current === request) {
        active.current = null;
        setLoading(false);
      }
    }
  }

  const startHere = <button type="button" onClick={() => {
    clear();
    review({ goal, steps: title ? [...steps, title] : steps });
  }}><MapPin size={14}/>ここから始める</button>;

  return <form className="js-body backwards" onSubmit={event => {
    event.preventDefault();
    advance();
  }} onKeyDown={e => {
    if (e.key === 'Escape' && !e.nativeEvent.isComposing && (choices.length || loading || problem)) {
      clear();
      field.current?.focus();
    }
  }}>
    <section className="js-main">
      <header>
        <span className="window-mark">{goal ? <ArrowUp size={16}/> : <Flag size={15}/>}</span>
        {goal ? 'その前に' : '目標'}
        {goal && <button type="button" onClick={() => { clear(); setIndex(index - 1); }}>
          <Undo2 size={14}/>一つ戻す
        </button>}
      </header>
      <div className="question">
        <h1 aria-live="polite" aria-atomic="true" id="setup-question">
          {!target ? '何を達成したいですか？' : <>
            <strong>「{target}」</strong><br/>
            その前に、何ができていればいいですか？
          </>}
        </h1>
        {loading && <div className="previous-loading" role="status" aria-label="候補を考えています">
          <div data-skeleton="previous" aria-hidden="true"><i/><i/><i/></div>
        </div>}
        {!!choices.length && <div ref={hints} className="previous-choices" role="group" aria-label="前の工程の候補">
          {choices.map(option => <button key={option} type="button" onClick={() => {
            clear();
            write(option);
            field.current?.focus();
          }}>{option}<ChevronRight size={13}/></button>)}
        </div>}
        {problem && <p role="alert">{problem}</p>}
        {duplicate && <p role="alert">{goal ? '目標や工程と同じ名前です。' : '同じ名前の目標があります。'}</p>}
      </div>
      <div className="answer-line">
        <input ref={field} type="text" autoComplete="off" maxLength={160}
          aria-label={goal ? 'その前に必要なこと' : '目標'} aria-describedby="setup-question"
          placeholder={goal ? '必要なことを一つ' : '例　卒業制作でPlanaを完成させる'}
          value={answer} onChange={e => write(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229)) e.preventDefault();
          }}/>
        <button className="fk-action" type="submit" disabled={!valid}>
          {goal ? <><Plus size={15}/>追加</> : <>次へ<ArrowRight size={15}/></>}
        </button>
      </div>
      <footer>
        {goal && <button ref={trigger} type="button" onClick={() => {
          if (loading || choices.length) {
            clear();
            field.current?.focus();
          } else void suggest();
        }}>
          {loading || choices.length
            ? <><X size={14}/>{loading ? '中止する' : '候補を閉じる'}</>
            : <><Lightbulb size={14}/>候補を見る</>}
        </button>}
      </footer>
    </section>
    <section className="js-map" aria-label="ロードマップ">
      <h2><Route size={18}/>ロードマップ</h2>
      <ol ref={list} className="reverse-path">
        {!goal && <li className="path-start"><Flag size={16}/>{title || 'あなたの目標'}</li>}
        {path.map((line, i) => <li key={i} className={i === 0 ? 'path-goal' : 'path-entry'}>
          {i === 0 ? <Flag size={16}/> : <span className="path-dot"/>}
          <span title={line}>{line}</span>
          {i === index - 1 && !title && startHere}
        </li>)}
        {goal && <li className="path-next" key={'next-' + index}>
          <span className="path-dot"/><span>{title || 'その前に必要なこと'}</span>
          {valid && startHere}
        </li>}
      </ol>
    </section>
  </form>;
}
