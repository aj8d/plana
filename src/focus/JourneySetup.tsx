import { Fragment, useEffect, useRef, useState } from 'react';
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, CalendarCheck, Check, CornerDownRight, Flag, GitFork,
  GraduationCap, LoaderCircle, MapPin, Plus, Route, X,
} from 'lucide-react';
import type { Plan } from '../roadmap/plan';
import { Brand } from './Brand';
import { BackwardSetup } from './BackwardSetup';
import { dayLabel } from './dates';
import { periodAt, periodLabel, periods, type Period } from './daily';
import { acceptProposal, sameTitle, type FirstDay } from './journey';
import { NanoReplyError, nanoAvailability } from '../roadmap/nano';
import { NanoSetup } from './NanoSetup';
import { NanoStartError, planRoadmap, suggestStep, type RoadmapDraft } from './setupNano';
import type { Goal } from './types';

type Props = {
  goals: Pick<Goal, 'title'>[]; today: string; time: string; initialPlan?: Plan; warning: string;
  cancel?: () => void;
  initialGoal?: string;
  slots?: { id: string; name: string; start: string; end: string }[];
  start: (plan: FirstDay, slot?: string) => void;
};
const example = '卒業制作でPlanaというタスク管理アプリを作りたい。設計書は大体できた。今はコーディング中で、ログイン画面の見た目までできている。次は入力欄と送信ボタンをつなぎたい。';
const stages = ['目標', 'ロードマップ', '今日の作業'];

function fromPlan(plan?: Plan): RoadmapDraft {
  const steps = [...(plan?.steps ?? [])].reverse();
  return { goal: plan?.goal ?? '', steps, current: plan?.current ?? null, proposals: [], reviewFailed: false };
}

// Fast replies never move the input panel. When a result takes longer,
// reserve its actual place and leave the user's text and cancel button usable.
function PendingResult() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(true), 150);
    return () => window.clearTimeout(timer);
  }, []);
  if (!visible) return null;
  return <div className="js-suggestion" data-skeleton="suggestion" aria-hidden="true">
    <i/><i/><i/>
  </div>;
}

function Roadmap({ draft, current, change }: {
  draft: RoadmapDraft; current: number;
  change: (next: RoadmapDraft, index: number) => void;
}) {
  const { steps, proposals } = draft;
  const focusIndex = useRef<number | null>(null);
  const pending = steps.some(s => !s.trim());
  // Suggestions are numbered from the goal. Inserting a prerequisite before
  // the current step leaves those gaps intact. Never suggest a manual addition.
  function update(labels: string[], index: number) {
    const sameRoute = current >= 0 && index >= 0 && steps.length - current === labels.length - index &&
      steps.slice(current).every((s, i) => s === labels[index + i]);
    const keep = sameRoute ? proposals.filter(p => !labels.some(s => sameTitle(s, p.title))) : [];
    change({ ...draft, steps: labels, proposals: keep }, index);
  }
  function insert(i: number) {
    const labels = [...steps];
    labels.splice(i, 0, '');
    focusIndex.current = i;
    update(labels, current < 0 ? i : current >= i ? current + 1 : current);
  }
  function move(i: number, by: number) {
    const labels = [...steps];
    labels.splice(i + by, 0, ...labels.splice(i, 1));
    update(labels, current === i ? i + by : current === i + by ? i : current);
  }
  return <section aria-label="ロードマップ" className="js-map">
    <div className="js-map-heading">
      <h2><Route size={18}/> ロードマップ</h2>
      <button type="button" disabled={pending} onClick={() => insert(steps.length)}>
        <Plus size={15}/>工程を追加</button>
    </div>
    <p>{steps.length ? '今日の工程を選び、抜けがあれば＋で追加してください。'
      : '目標の前に何ができている必要がありますか？　今日の作業から始めても大丈夫です。'}</p>
    <ol>
      <li className="js-goal"><Flag size={17}/>{draft.goal || '目標'}</li>
      {[...steps].reverse().map((step, gap) => {
        // The display and proposals count from the goal. Edits use chronological indices.
        const i = steps.length - 1 - gap;
        const proposal = proposals.find(p => p.gap === gap);
        return <Fragment key={i}>
          {proposal && <li className="js-suggestion">
            <strong>{proposal.title}</strong><p>{proposal.reason}</p>
            <button type="button" aria-label={proposal.title + 'を追加'}
              onClick={() => change(acceptProposal(draft, proposal.gap), current)}><Plus size={14}/>追加する</button>
            <button type="button" onClick={() => change({ ...draft, proposals: proposals.filter(p => p !== proposal) }, current)}>見送る</button>
          </li>}
          <li className="js-step" data-current={current === i}>
            <input type="radio" name="current" checked={current === i} aria-label={step + 'を現在地にする'}
              onChange={() => change({ ...draft, proposals: [] }, i)}/>
            <input type="text" aria-label={'工程' + (i + 1)} value={step} placeholder="工程を入力"
              ref={field => {
                if (field && focusIndex.current === i) {
                  focusIndex.current = null;
                  field.focus();
                }
              }}
              onChange={e => update(steps.map((s, j) => j === i ? e.target.value : s), current)}/>
            {current === i && <small>現在地</small>}
            {current === i + 1 && step.trim() && <small className="js-previous">直前</small>}
            <button type="button" aria-label={step + 'を上へ'} disabled={i === steps.length - 1} onClick={() => move(i, 1)}><ArrowUp size={15}/></button>
            <button type="button" aria-label={step + 'を下へ'} disabled={i === 0} onClick={() => move(i, -1)}><ArrowDown size={15}/></button>
            <button type="button" aria-label={step + 'を外す'} onClick={() => update(steps.filter((_, j) => i !== j),
              current === i ? -1 : current > i ? current - 1 : current)}><X size={15}/></button>
            <button type="button" className="js-insert" disabled={pending}
              aria-label={step + 'の直前に工程を追加'} title={step + 'の直前に工程を追加'}
              onClick={() => insert(i)}>
              <Plus size={14}/>{i === 0 && !pending && <span>前の工程を追加</span>}
            </button>
          </li>
        </Fragment>;
      })}
    </ol>
    {draft.reviewFailed && <p role="status">追加の提案は取得できませんでした。読み取った工程で続けられます。</p>}
  </section>;
}

export function JourneySetup({ goals, initialPlan, initialGoal, today, time, warning, cancel, slots, start }: Props) {
  const guided = !!slots;
  const [stage, setStage] = useState(initialPlan ? 1 : 0);
  const [input, setInput] = useState(() => {
    if (!initialPlan) return '';
    return [initialPlan.goal, [...initialPlan.steps].reverse().join(' → '),
      initialPlan.current ? '現在地　' + initialPlan.current : ''].filter(Boolean).join('\n');
  });
  const [draft, setDraft] = useState(() => fromPlan(initialPlan));
  const [current, setCurrent] = useState(() => draft.steps.indexOf(draft.current ?? ''));
  const [purpose, setPurpose] = useState('');
  const [closeEarlier, setCloseEarlier] = useState(false);
  const [period, setPeriod] = useState<Period>();
  const [slot, setSlot] = useState<string>();
  const [action, setAction] = useState('');
  const [target, setTarget] = useState('');
  const [idea, setIdea] = useState<{action: string; target: string}>();
  const [problem, setProblem] = useState('');
  const [recovery, setRecovery] = useState<'offer' | 'checking'>();
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const text = useRef<HTMLTextAreaElement>(null);
  const step = draft.steps[current]?.trim() ?? '';
  const chosen = period ?? periodAt(time);
  const selectedSlot = slot ?? slots?.find(s => s.start && s.start <= time && time < s.end)?.id
    ?? slots?.find(s => s.name === periodLabel[chosen])?.id ?? slots?.[0]?.id;
  const duplicate = goals.some(g => sameTitle(g.title, draft.goal));
  const repeated = draft.steps.some((s, i) => draft.steps.slice(0, i).some(t => sameTitle(s, t)));
  const invalid = !draft.goal.trim() || duplicate || repeated ||
    draft.steps.some(s => !s.trim()) || (!!draft.steps.length && !step);
  const matchesOther = draft.steps.some((s, i) => current !== i && sameTitle(s, action));

  useEffect(() => () => request.current?.abort(), []);
  const checkingNano = recovery === 'checking';
  useEffect(() => { if (stage) heading.current?.focus(); else text.current?.focus(); }, [stage, checkingNano, guided]);

  function go(next: number) {
    setProblem('');
    setRecovery(undefined);
    setIdea(undefined);
    setStage(next);
  }
  function stop() {
    request.current?.abort();
    request.current = null;
    setBusy(false);
  }
  async function ask() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setProblem('');
    setRecovery(undefined);
    setBusy(true);
    const timer = window.setTimeout(() => {
      if (request.current === controller) {
        stop();
        setProblem('時間がかかっています。入力は残っています。もう一度お試しください。');
      }
    }, 60000);
    try {
      if (stage === 0) {
        const map = await planRoadmap(input.trim(), controller.signal);
        if (controller.signal.aborted) return;
        setDraft(map);
        setCurrent(map.steps.indexOf(map.current ?? ''));
        setCloseEarlier(false);
        setAction('');
        setTarget('');
        go(1);
      } else {
        const suggestion = await suggestStep({
          goal: draft.goal.trim(), purpose: purpose.trim(), current: action.trim() || step || draft.goal, input,
        }, controller.signal);
        if (!controller.signal.aborted) setIdea(suggestion);
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      // Chrome may evict the model while the form is open. Probe without
      // downloading and keep the draft in this component during recovery.
      const availability = await nanoAvailability();
      if (controller.signal.aborted) return;
      if (availability !== 'available') {
        setProblem(availability === 'unavailable'
          ? 'Chrome で Gemini Nano を利用できません。入力は残っています。'
          : 'Gemini Nano の準備が必要です。入力は残っています。');
        setRecovery('offer');
      } else {
        const reason = error instanceof NanoStartError ? error.message
          : error instanceof SyntaxError || error instanceof NanoReplyError
            ? 'Gemini Nano の回答を読み取れませんでした。'
            : 'Gemini Nano の処理が中断されました。';
        setProblem(reason + '入力は残っています。もう一度お試しください。');
      }
    } finally {
      window.clearTimeout(timer);
      if (request.current === controller) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  function submit() {
    if (busy) return;
    if (!guided && !stage && input.trim()) void ask();
    if (stage === 1 && !invalid) {
      if (!action) setAction(step);
      go(2);
    }
    if (stage === 2 && action.trim() && !matchesOther && !invalid) {
      start({ goal: draft.goal, purpose, steps: draft.steps, current, action, target, period: chosen, closeEarlier }, selectedSlot);
    }
  }

  if (checkingNano) return <NanoSetup onReturn={ready => {
    setRecovery(ready ? undefined : 'offer');
    if (ready) setProblem('');
  }}/>;

  const StageIcon = [Flag, MapPin, CalendarCheck][stage];
  return <main className="fk-shell js-setup" data-stage={stage}>
    <header className="fk-header">
      {!slots && <Brand/>}
      <ol className="js-path" aria-label="セットアップの進み具合">
        {(guided ? ['目標から逆算', '現在地の確認', '今日の作業'] : stages).map((label, i) => <li key={label} aria-current={stage === i ? 'step' : undefined} data-reached={stage >= i}>
          <span>{stage > i ? <Check size={14}/> : i + 1}</span>{label}</li>)}
      </ol>
      {cancel && <button className="js-cancel" onClick={cancel}><X size={16}/>登録せずに戻る</button>}
    </header>
    {warning && <p className="fk-error" role="alert">{warning}</p>}
    {guided && stage === 0 ? <BackwardSetup goals={goals} initialGoal={initialGoal}
      path={draft.goal || draft.steps.length ? [draft.goal, ...draft.steps.slice().reverse()].map(s => s.trim()) : []}
      review={({ goal, steps }) => {
        // The questions go down from the goal. The review and registration
        // share chronological order, starting with the last answer.
        const first = steps.at(-1) ?? '';
        if (step !== first) { setAction(''); setTarget(''); }
        setDraft({ goal, steps: [...steps].reverse(), current: first || null, proposals: [], reviewFailed: false });
        setCurrent(first ? 0 : -1);
        setCloseEarlier(false);
        setInput('');
        go(1);
      }}/> : <form className="js-body" onSubmit={e => { e.preventDefault(); submit(); }}>
      <section className="js-main" key={stage}>
        {stage > 0 && <button type="button" className="js-back" disabled={busy} onClick={() => go(stage - 1)}>
          <ArrowLeft size={16}/>{stage === 1 ? guided ? '逆算に戻る' : '入力に戻る' : 'ロードマップに戻る'}
        </button>}
        <h1 ref={heading} tabIndex={-1}>
          {slots && <span className="window-mark"><StageIcon size={15}/></span>}
          {guided && stage === 1 ? 'ここから始めますか？' : ['何をしたいですか？', 'どこから始めますか？', '今日は、どこまで？'][stage]}
        </h1>
        {stage === 0 ? <>
          {!slots && <p>やりたいことを、自分の言葉で。<br/>進んでいるところもあれば、一緒に教えてください。</p>}
          <textarea ref={text} aria-label="目標と今の状況" className="js-story" value={input} maxLength={1200} readOnly={busy}
            placeholder="卒業制作で、タスク管理アプリを作りたい。今は…" rows={4}
            onChange={e => { setInput(e.target.value); setProblem(''); setRecovery(undefined); }}
            onKeyDown={e => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault(); submit();
              }
            }}/>
        </> : stage === 1 ? <>
          {!slots && <p>ロードマップは下から上へ、目標に向かって進みます。</p>}
          {input && <details className="js-original" open><summary>最初に書いたこと</summary><p>{input}</p></details>}
          <label className="js-field">目標名
            <input value={draft.goal} maxLength={160} onChange={e => setDraft({ ...draft, goal: e.target.value })}/>
          </label>
          <label className="js-field">実現したいこと<small>任意</small>
            <textarea rows={2} maxLength={300} aria-label="実現したいこと" value={purpose} onChange={e => setPurpose(e.target.value)}
              placeholder="どんな状態になれば、目標を達成したと言えますか？"/>
          </label>
          {current > 0 && <label className="js-done"><input type="checkbox" checked={closeEarlier}
            onChange={e => setCloseEarlier(e.target.checked)}/>現在地より下の{current}件を今日付で完了にする</label>}
          {duplicate && <p role="alert">同じ名前の目標があります。名前を変えるか、戻って登録済みの目標を選んでください。</p>}
          {repeated && <p role="alert">同じ名前の工程があります。名前を変えるか、一つにまとめてください。</p>}
          {!!draft.steps.length && current === -1 && <p role="status">工程の左側の丸を選ぶと、現在地を決められます。</p>}
        </> : <>
          <div className="js-context"><Flag size={16}/>{draft.goal}</div>
          {purpose && <p className="js-purpose">{purpose}</p>}
          {!!step && <div className="js-context">
            {current > 0 && <><span>{draft.steps[current - 1]}</span><ArrowRight size={14}/></>}
            <MapPin size={16}/>{step}
          </div>}
          <label className="js-field">今日の作業
            <input maxLength={160} value={action} readOnly={busy} placeholder="最初に手をつけること"
              onChange={e => { setAction(e.target.value); setIdea(undefined); }}/>
          </label>
          {matchesOther && <p role="alert">同じ名前の工程があります。ロードマップに戻って、その工程を現在地にしてください。</p>}
          {!busy && !idea && <div className="js-split">
            <button type="button" onClick={ask}><GitFork size={16}/>小さく分ける</button>
            <small>{step && action.trim() && !sameTitle(step, action)
              ? '選んだ工程の子タスクになります。' : '迷ったら、最初の作業と区切りを提案します。'}</small>
          </div>}
          {busy && slots && <PendingResult/>}
          {idea && <div className="js-suggestion" role="group" aria-label="小さな作業の提案">
            <strong>{idea.action}</strong><p><CornerDownRight size={14}/> {idea.target}</p>
            <button type="button" onClick={() => { setAction(idea.action); setTarget(idea.target); setIdea(undefined); }}>
              <Check size={15}/>この案を使う</button>
            <button type="button" onClick={() => setIdea(undefined)}>見送る</button>
          </div>}
          <label className="js-field">今日の到達点<small>任意</small>
            <textarea rows={2} maxLength={240} aria-label="今日の到達点" value={target} readOnly={busy}
              placeholder="どこまでできたら、今日は一区切りですか？"
              onChange={e => { setTarget(e.target.value); setIdea(undefined); }}/>
          </label>
          {slots?.length !== 0 && <fieldset className="js-periods"><legend>{dayLabel(today)}</legend>
            {slots ? slots.map(s => <label key={s.id}>
              <input type="radio" name="period" checked={selectedSlot === s.id}
                onChange={() => setSlot(s.id)}/>{s.name}</label>)
              : periods.map(p => <label key={p}><input type="radio" name="period" checked={chosen === p}
                onChange={() => setPeriod(p)}/>{periodLabel[p]}</label>)}
          </fieldset>}
        </>}
        {problem && <p role="alert">{problem}</p>}
        {recovery === 'offer' && <button type="button" onClick={() => setRecovery('checking')}>
          Gemini Nano の利用状況を確認する
        </button>}
        <div className="js-actions">
          {busy ? <>
            <span role="status">{!slots && <LoaderCircle size={17}/>}{stage ? '小さな作業を考えています…' : '工程と提案を整理しています…'}</span>
            <button type="button" key="cancel-request" onClick={stop}>中止する</button>
          </> : <>
            {!slots && stage === 0 && !input.trim() && <button type="button" className="js-example" onClick={() => {
              setInput(example); text.current?.focus();
            }}><GraduationCap size={18}/>卒制の例を使う</button>}
            <button type="submit" className="fk-action" disabled={stage === 0 ? !input.trim() : stage === 1 ? invalid : !action.trim() || matchesOther}>
              {['ロードマップを作る', '今日の作業を決める', 'この予定で始める'][stage]}<ArrowRight size={17}/>
            </button>
          </>}
        </div>
      </section>
      {stage === 1 && <Roadmap draft={draft} current={current} change={(next, index) => {
        if ((next.steps[index]?.trim() ?? '') !== step) { setAction(''); setTarget(''); }
        if (index !== current || next.steps.slice(0, index).some((s, i) => s !== draft.steps[i])) setCloseEarlier(false);
        setDraft(next);
        setCurrent(index);
      }}/>}
    </form>}
  </main>;
}
