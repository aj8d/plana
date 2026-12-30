import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight, Award, Check, ChevronDown, CircleHelp, Download, GraduationCap,
  Lightbulb, MapPin, Pencil, Plane, RotateCcw, Route, Send, Sparkles, Undo2,
} from 'lucide-react';
import { Dialog, downloadPlan, EditDialog, ModeDialog } from './Controls';
import { demoSuggestions, needsHelp } from './demo';
import { addTurn, blank, type Plan } from './plan';
import { Timeline } from './Timeline';
import { useDraft } from './useDraft';
import { decide, type Draft, type Review } from './review';
import { usePlanner } from './usePlanner';
import guide from './guide.svg';
import summit from './summit.svg';
import './setup.css';

type Panel = 'mode' | 'help' | 'reset' | 'edit';
const examples = [
  { icon: GraduationCap, label: '卒業制作' },
  { icon: Award, label: '資格取得' },
  { icon: Plane, label: '旅行の計画' },
];

function prompt(plan: Plan, suggestions: boolean, result?: Review): ReactNode {
  const latest = plan.steps.at(-1);
  const short = (text: string) => text.length > 30 ? text.slice(0, 28) + '…' : text;
  if (plan.finished) return <>ロードマップができました！<br/>「{short(plan.current ?? plan.goal)}」から始めましょう。</>;
  const proposal = result?.pending[0];
  if (proposal) return <>「{short(plan.steps[proposal.gap])}」のあとに<br/>「{short(proposal.title)}」を入れませんか？</>;
  if (plan.current) return <>「{short(plan.current)}」を<br/>現在地にしますか？</>;
  if (suggestions) return plan.goal ? 'こんな工程はどうですか？' : 'こんなゴールはどうですか？';
  if (!plan.goal) return <>こんにちは！<br/>どんなことを達成したいですか？</>;
  if (!latest) return <>「{short(plan.goal)}」<br/>その前に、何を終えておきたいですか？</>;
  return <>「{short(latest)}」の前に、<br/>何ができているといいですか？</>;
}

export default function RoadmapSetup({ onContinue }: { onContinue?: (plan: Plan) => void }) {
  const [input, setInput] = useState('');
  const hasDraft = !!input.trim();
  const [choices, setChoices] = useState<string[]>([]);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [editIndex, setEditIndex] = useState(0);
  const field = useRef<HTMLTextAreaElement>(null);
  const finish = useRef<HTMLButtonElement>(null);
  const map = useRef<HTMLElement>(null);
  const planner = usePlanner();
  const { history, setHistory, plan, result, checking, retry, skip } = useDraft(planner);
  const pending = result?.pending.length ?? 0;
  const { enabled, notice, setNotice } = planner;
  const busy = planner.busy || checking;
  const focus = () => requestAnimationFrame(() => field.current?.focus({ preventScroll: true }));
  const close = () => setPanel(null);
  const edit = (index: number) => { setEditIndex(index); setPanel('edit'); };
  const target = plan.steps.at(-1) ?? plan.goal;

  useEffect(() => { document.title = 'ロードマップを作成 | Plana'; }, []);

  function update(plans: Draft[]) {
    setHistory(plans);
    setNotice('');
    setChoices([]);
    close();
    if (!plans.at(-1)?.current) focus();
  }
  const push = (next: Draft) => update([...history, next]);

  function decideProposal(accept: boolean, keyboard: boolean) {
    push(decide(plan, accept));
    if (keyboard) requestAnimationFrame(() => {
      const next = map.current?.querySelector<HTMLButtonElement>('.rm-actions button');
      (next ?? finish.current)?.focus();
    });
  }

  async function suggest() {
    if (choices.length) {
      setChoices([]);
      return;
    }
    const options = await planner.suggest(plan);
    if (options?.length) setChoices(options);
    else if (options) setNotice('候補をすべて使いました。工程を入力するか、現在地を選べます。');
  }

  async function send() {
    const value = input.trim();
    if (!value || busy) return;
    if (needsHelp(value)) {
      setInput('');
      if (!choices.length) await suggest();
      return;
    }
    const answer = await planner.turn(plan, value);
    if (!answer) return;
    const next = addTurn(plan, answer);
    if (next === plan) {
      setNotice(plan.goal ? '新しい工程が見つかりません。別の言葉で入力するか、入力を消して現在地を選んでください。' : '目標をもう少し詳しく教えてください。');
      return;
    }
    setInput('');
    push(next);
  }

  function fill(value: string) {
    setInput(hasDraft ? input.trimEnd() + '、' + value : value);
    setChoices([]);
    setNotice('');
    focus();
  }

  return <main className="rm-shell">
    <section className="rm-card rm-conversation" aria-label="Plana との対話">
      <header>
        <div className="rm-brand">
          <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
            <path d="M4 27V14A11 11 0 1 1 15 25h-4v-6h4a5 5 0 1 0-5-5v13a3 3 0 0 1-6 0" fill="#3478fa"/>
            <circle cx="15" cy="14" r="2.6" fill="#3478fa"/>
          </svg>Plana
        </div>
        <button className="rm-mode" disabled={busy} onClick={() => setPanel('mode')}>
          <span data-active={enabled}/>{enabled ? '内蔵AI' : 'デモモード'}<ChevronDown size={14}/>
        </button>
      </header>
      <div className={'rm-guide' + (choices.length ? ' has-choices' : '')}>
        <div className="rm-speech" aria-live="polite">
          {busy ? '考えています…' : prompt(plan, !!choices.length, result)}
        </div>
        <img src={guide} alt="" className="rm-robot"/>
      </div>
      {notice && <div className="rm-notice" role="alert">{notice}</div>}
      {checking && plan.current ? <div className="rm-review">
        <button onClick={skip}>見直しを省く</button>
      </div> : plan.current ? <div className="rm-review">
        {plan.finished ? <>
          {onContinue && <button className="rm-primary" onClick={() => onContinue(plan)}>今日の作業を決める<ArrowRight size={18}/></button>}
          <button onClick={() => downloadPlan(plan)}><Download size={18}/>テキストで保存</button>
          <button onClick={() => update(history.slice(0, -1))}>確認に戻る</button>
        </> : <>
          <button ref={finish} className={pending ? 'rm-optional' : 'rm-primary'}
            onClick={() => push({ ...plan, review: undefined, finished: true })}>
            {pending ? '追加せずに完成' : 'ここを現在地にして完成'}<Check size={18}/>
          </button>
          <button onClick={() => push({ ...plan, review: undefined, current: null })}>もう少しさかのぼる</button>
        </>}
      </div> : <div className="rm-controls">
        {choices.length > 0 && <div className="rm-options">
          {choices.map(value => <button key={value} disabled={busy || (!plan.goal && hasDraft)}
            onClick={() => fill(value)}>{value}<ArrowRight size={15}/></button>)}
        </div>}
        <div className="rm-quick">
          {checking ? <button onClick={skip}>見直しを省く</button>
            : busy ? <button onClick={planner.cancel}>中止する</button>
            : !plan.goal && !choices.length ? examples.map(({ icon: Icon, label }, i) =>
              <button key={label} disabled={hasDraft} onClick={() => fill(demoSuggestions(blank)[i])}><Icon size={16}/>{label}</button>)
            : <>
              <button aria-expanded={!!choices.length} onClick={suggest}>
                <Lightbulb size={16}/>{choices.length ? '候補を閉じる' : '候補を見る'}
              </button>
              {plan.goal && <button disabled={hasDraft} onClick={() => push({ ...plan, current: target })}>
                <MapPin size={16}/>ここから始める
              </button>}
            </>}
        </div>
        <form className="rm-compose" onSubmit={e => { e.preventDefault(); void send(); }}>
          <textarea rows={1} ref={field} aria-label={plan.goal ? '工程や今の進み具合' : '目標'} maxLength={1000}
            placeholder={plan.goal ? '工程や今の進み具合を入力…' : '目標を入力してください…'}
            value={input} readOnly={busy}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                e.preventDefault();
                void send();
              }
            }}
            onChange={e => { setInput(e.target.value); setNotice(''); }}/>
          <button aria-label="送信" type="submit" disabled={!input.trim() || busy}><Send size={20}/></button>
        </form>
      </div>}
    </section>
    <section ref={map} aria-busy={busy} className="rm-card rm-map" aria-label="ロードマップ">
      <header>
        <h1><Route size={21}/>ロードマップ</h1>
        <div>
          {plan.goal && <>
            {!plan.finished && <>
              <button aria-label="一つ戻す" title="一つ戻す" disabled={busy} onClick={() => update(history.slice(0, -1))}><Undo2 size={18}/></button>
              <button aria-label="ロードマップを編集" title="編集" disabled={busy} onClick={() => edit(0)}><Pencil size={17}/></button>
            </>}
            <button aria-label="最初からやり直す" title="最初からやり直す" disabled={busy} onClick={() => setPanel('reset')}><RotateCcw size={17}/></button>
          </>}
          <button aria-label="使い方" title="使い方" onClick={() => setPanel('help')}><CircleHelp size={19}/></button>
        </div>
      </header>
      {!plan.goal ? <div className="rm-empty">
        <div>
          <h2>{busy ? '道のりを整理しています' : 'あなたのゴール'}</h2>
          <p>{busy ? '工程と提案をまとめて表示します。' : '対話に合わせて、ここに道のりが描かれます。'}</p>
        </div>
        <img src={summit} alt=""/>
      </div> : <>
        <Timeline plan={plan} edit={edit} disabled={busy || plan.finished}
          review={checking ? undefined : result} onDecide={decideProposal}/>
        <div className="rm-caption" role="status">
          {plan.finished ? 'セットアップ完了'
            : checking ? '工程と提案をまとめています…'
            : result?.failed ? <>提案を取得できませんでした。<button onClick={retry}>もう一度試す</button></>
            : pending ? '「追加する」を選んだ提案だけが残ります。'
            : result?.feedback ? result.feedback
            : result ? '追加の提案はありません。'
            : plan.current ? '現在地を確認してください'
            : plan.steps.length ? '工程は、編集ボタンで並べ替えられます。' : '複数の工程は「、」で区切って入力できます。'}
        </div>
      </>}
    </section>
    {panel === 'edit' && <EditDialog plan={plan} index={editIndex} save={push} close={close}/>}
    {panel === 'reset' && <Dialog title="最初からやり直しますか？" close={close}>
      <p>このロードマップと入力中の内容が消えます。</p>
      <footer><button onClick={close}>キャンセル</button><button className="rm-primary" onClick={() => {
        setInput(''); update([blank]);
      }}>やり直す</button></footer>
    </Dialog>}
    {panel === 'mode' && <ModeDialog planner={planner} close={() => { setChoices([]); close(); }}/>}
    {panel === 'help' && <Dialog title="ロードマップの作り方" close={close}>
      <h3>1　ゴールをひとつ書く</h3>
      <p>例のボタンからも始められます。「デモモード」から内蔵AIの利用状況を確認できます。</p>
      <h3>2　その前に必要なことを話す</h3>
      <p>「設計、実装、テスト」のように取り組む順に書くと、ゴールに近い工程から上に並びます。迷ったら「候補を見る」を押してください。</p>
      <h3>3　今の自分にたどり着いたら</h3>
      <p>「今は設計中」と入力するか、「ここから始める」を選びます。鉛筆ボタンから名前や順番、現在地を変更できます。</p>
      <h3>4　ゴールまでの道のりを見直す</h3>
      <p>現在地を選ぶと、途中に必要そうな工程があれば点線で提案します。「追加する」か「見送る」を選べます。そのまま完成すると未選択の提案は入りません。</p>
      <p>この試作では再読み込みで内容が消えます。完成後はテキストで保存できます。</p>
      <footer><button className="rm-primary" onClick={close}><Sparkles size={16}/>続ける</button></footer>
    </Dialog>}
  </main>;
}
