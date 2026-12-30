import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, MapPin, Pencil, Square } from 'lucide-react';
import { ReviewFields } from './ReviewFields';
import { fields } from './handoff';
import { interpretNano } from './interpret';
import { dayLabel, shiftDay, validDay } from './dates';
import type { Analysis, Change, ReportContext } from './types';
import './composer.css';

type Props = {
  ctx: ReportContext;
  example: boolean;
  draft: string;
  write: (text: string) => void;
  save: (changes: Change[], reportDay: string) => void;
};
const names = { goal: '新しい目標', task: 'タスクを追加', complete: '完了にする', schedule: '予定日を設定', progress: '引継ぎメモ' };

export function Composer({ ctx, example, draft, write, save }: Props) {
  const [waiting, setWaiting] = useState(false);
  const [fraction, setFraction] = useState<number>();
  const [problem, setProblem] = useState('');
  const [answer, setAnswer] = useState<Analysis & { text: string; context: ReportContext }>();
  const [picked, setPicked] = useState<boolean[]>([]);
  const [editing, setEditing] = useState<number>();
  const field = useRef<HTMLTextAreaElement>(null);
  const request = useRef<AbortController | null>(null);
  const input = draft.trim();

  useEffect(() => {
    field.current?.focus();
    return () => request.current?.abort();
  }, []);

  function cancel() {
    request.current?.abort();
    request.current = null;
    setWaiting(false);
    setFraction(undefined);
    field.current?.focus();
  }

  async function send() {
    if (waiting || !input) return;
    setProblem('');
    setWaiting(true);
    const controller = new AbortController();
    request.current = controller;
    const timer = window.setTimeout(() => {
      if (request.current !== controller) return;
      cancel();
      setProblem('応答に時間がかかっています。入力内容は残っています。');
    }, 60000);
    try {
      const result = await interpretNano(ctx, input, controller.signal, setFraction);
      if (controller.signal.aborted) return;
      // The day and target used for today's review must match the prompt,
      // including when the user leaves this dialog open over midnight.
      setAnswer({ ...result, text: input, context: ctx });
      if (result.question) write('');
      setPicked(result.changes.map(c => c.kind !== 'goal' || !ctx.goal || result.changes.length === 1));
    } catch {
      if (!controller.signal.aborted) setProblem('記録を整理できませんでした。入力内容は残っています。もう一度お試しください。');
    } finally {
      window.clearTimeout(timer);
      if (request.current === controller) {
        request.current = null;
        setFraction(undefined);
        setWaiting(false);
      }
    }
  }

  function back(clear: boolean) {
    write(clear ? '' : answer?.text ?? draft);
    setAnswer(undefined);
    setEditing(undefined);
    requestAnimationFrame(() => field.current?.focus());
  }
  function revise(index: number, patch: Partial<Change>) {
    if (answer) setAnswer({ ...answer, changes: answer.changes.map((c, i) => i === index ? { ...c, ...patch } : c) });
  }
  const choices = answer?.changes.filter((_, i) => picked[i]).map(c => {
    if (!c.handoff) return c;
    const title = fields.map(k => c.handoff![k].trim()).find(Boolean);
    if (!title && c.kind === 'complete') return { ...c, handoff: undefined };
    return c.kind === 'progress' ? { ...c, title: title || '' } : c;
  }) ?? [];
  const reviewed = choices.filter(c => c.taskId && (c.kind === 'progress' || c.kind === 'complete'));
  const duplicate = new Set(reviewed.map(c => c.taskId)).size < reviewed.length;
  const invalid = choices.some(c => !c.title.trim() || (c.day && !validDay(c.day)) || (c.kind === 'schedule' && !c.day));
  const moveExample = ctx.current?.day === shiftDay(ctx.today, 1) ? '今の作業を今日に移動して。' : '今の作業を明日に移動して。';
  const samples = example && ctx.current?.id === 'demo-3'
    ? ['ログイン画面の見た目はできた。明日は入力欄と送信ボタンをつなぐ。', 'まだ途中。入力欄の余白を調整した。', '余白は調整できた。ボタンの位置はまだ途中。次は送信ボタンを入力欄の右端に揃える。']
    : ctx.current ? ['今のタスクが終わった。', moveExample] : ['今月中に簿記3級に合格したい。明日は過去問を解く。'];

  if (answer) return <div className="fc-report">
    <div className="fc-said">{answer.text}</div>
    <div className="fc-reply" role="status">{answer.reply}</div>
    {!answer.question && <>
      {answer.context.today !== ctx.today && <p className="fc-hint">送信した{dayLabel(answer.context.today)}の報告として記録します。</p>}
      {!!answer.changes.length && <p className="fc-hint">チェックした変更と報告文を保存します。</p>}
      {answer.changes.map((change, index) => {
        const existing = ctx.tasks.find(t => t.id === change.taskId);
        const label = change.kind === 'progress' && !existing ? '経過を記録' : names[change.kind];
        const when = change.day ? dayLabel(change.day) : '';
        const editable = change.kind === 'task' || change.kind === 'goal' || change.kind === 'schedule';
        const showReview = change.kind === 'progress' || (change.kind === 'complete' &&
          (change.handoff || (change.taskId && answer.context.targets?.[change.taskId])));
        return <div key={index} className="fc-change">
          <label>
            <input type="checkbox" checked={picked[index]} onChange={() => setPicked(picked.map((p, j) => index === j ? !p : p))}/>
            <span><small>{label}{when && '　' + when}</small>
              {change.kind === 'progress' && change.handoff
                ? change.handoff.result || change.handoff.paused || change.handoff.next || '内容を入力してください'
                : change.title || '名称を入力してください'}
            </span>
          </label>
          {picked[index] && showReview && <ReviewFields change={change} ctx={answer.context} revise={patch => revise(index, patch)}/>}
          {editable && <button aria-label={label + 'を編集'} aria-expanded={editing === index} className="fk-icon"
            onClick={() => setEditing(index === editing ? undefined : index)}><Pencil size={16}/></button>}
          {editing === index && <div className="fc-patch">
            {change.kind !== 'schedule' && <input value={change.title} aria-label={label + 'の内容'}
              onChange={e => revise(index, { title: e.target.value })}/>}
            {['schedule','task'].includes(change.kind) && <input type="date" aria-label="予定日" value={change.day || ''}
              min="0001-01-01" max="9999-12-31" onChange={e => revise(index, { day: e.target.value || undefined })}/>}
          </div>}
        </div>;
      })}
      {ctx.current && !answer.changes.some(c => c.kind === 'progress') && !reviewed.some(c => c.taskId === ctx.current?.id) &&
        <button className="fk-link" onClick={() => {
          setAnswer({ ...answer, changes: [...answer.changes, { kind: 'progress', taskId: ctx.current!.id, title: answer.text }] });
          setPicked([...picked, true]);
        }}>＋ 引継ぎメモを残す</button>}
      {duplicate && <p role="alert">同じ作業に対しては、完了か途中経過のどちらか一つを選んでください。</p>}
      {choices.some(c => c.kind === 'task') &&
        <p className="fc-hint">新しいタスクの追加先　{choices.find(c => c.kind === 'goal')?.title || ctx.goal?.title || '日々のタスク'}</p>}
    </>}
    <div className="fc-bottom">
      <button className="fk-link" onClick={() => back(false)}><ArrowLeft size={16}/>書き直す</button>
      {answer.question ? <button className="fk-action" onClick={() => back(true)}>続けて書く</button>
        : <button className="fk-action" disabled={invalid || duplicate}
          onClick={() => save(choices.map(c => ({ ...c, title: c.title.trim() })), answer.context.today)}>
          <Check size={17}/>{choices.length ? '反映する' : '報告だけ保存'}</button>}
    </div>
    <small className="fc-source">{answer.question ? '予定に変更はありません' : 'まだ反映していません'}</small>
  </div>;

  return <form className="fc-report" onSubmit={e => { e.preventDefault(); void send(); }}>
    <p className="fc-context"><MapPin size={15}/>{ctx.current?.title ?? ctx.goal?.title ?? '新しい目標や、今日やりたいこと'}</p>
    {ctx.current && ctx.targets?.[ctx.current.id] && <p className="fc-hint">今日の到達点　{ctx.targets[ctx.current.id]}</p>}
    <div className="fc-field">
      <textarea ref={field} rows={4} maxLength={1500} readOnly={waiting} aria-label="作業メモ"
        placeholder={ctx.current ? 'できたこと、止まったところ、次に試したいことを、ひとことで。' : '進んだこと、次にやること、予定の変更など'} value={draft}
        onChange={e => { write(e.target.value); setProblem(''); }}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
            e.preventDefault();
            void send();
          }
        }}/>
      <div className="fc-send">
        <span>{waiting ? '記録を整理しています…' : 'Shift + Enter で改行'}</span>
        {waiting ? <button type="button" aria-label="中止する" onClick={cancel}><Square size={15}/></button>
          : <button type="submit" aria-label="送信" disabled={!input}>送信<ArrowRight size={16}/></button>}
      </div>
    </div>
    {problem && <div role="alert">{problem}</div>}
    {waiting && fraction !== undefined && fraction < 1 && <div className="fc-hint" role="status">
      準備中　{Math.round(fraction * 100)}%
    </div>}
    {!input && <div className="fc-examples"><p>記入例</p>
      {[...samples, '昨日どこまでやったっけ？'].map(s => <button key={s} type="button"
        onClick={() => { write(s); field.current?.focus(); }}>{s}</button>)}</div>}
  </form>;
}
