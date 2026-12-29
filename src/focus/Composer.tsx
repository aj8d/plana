import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowUp, Check, MapPin, MessageCircleMore, Pencil, Square } from 'lucide-react';
import { nanoAvailability } from '../roadmap/nano';
import { interpretLocal, interpretNano } from './interpret';
import { dayLabel, shiftDay, validDay } from './dates';
import type { Analysis, Change, ReportContext } from './types';
import type { Preference } from './storage';
import './composer.css';

type Props = {
  ctx: ReportContext;
  preference: Preference;
  example: boolean;
  draft: string;
  write: (text: string) => void;
  save: (changes: Change[]) => void;
};
const names = { goal: '新しい目標', task: 'タスクを追加', complete: '完了にする', schedule: '予定日を設定', progress: '引継ぎメモ' };

export function Composer({ ctx, preference, example, draft, write, save }: Props) {
  const [availability, setAvailability] = useState<Awaited<ReturnType<typeof nanoAvailability>>>();
  const [waiting, setWaiting] = useState(false);
  const [fraction, setFraction] = useState<number>();
  const [problem, setProblem] = useState('');
  const [answer, setAnswer] = useState<Analysis & { text: string }>();
  const [picked, setPicked] = useState<boolean[]>([]);
  const [editing, setEditing] = useState<number>();
  const [source, setSource] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  const request = useRef<AbortController | null>(null);
  const auto = preference === 'auto';
  const nano = auto && !!availability && availability !== 'unavailable';
  const download = nano && availability !== 'available';
  const [allowDownload, setAllowDownload] = useState(false);
  const useModel = nano && (!download || allowDownload);
  const input = draft.trim();

  useEffect(() => {
    if (auto) void nanoAvailability().then(setAvailability);
    field.current?.focus();
    return () => request.current?.abort();
  }, [auto]);

  function cancel() {
    request.current?.abort();
    request.current = null;
    setWaiting(false);
    setFraction(undefined);
    field.current?.focus();
  }

  async function send(useNano: boolean) {
    if (waiting || !input || (auto && !availability)) return;
    setProblem('');
    setWaiting(true);
    const controller = new AbortController();
    request.current = controller;
    const timer = window.setTimeout(() => {
      if (request.current !== controller) return;
      cancel();
      setProblem('応答に時間がかかっています。入力内容は残っています。');
    }, useNano && download ? 600000 : 60000);
    try {
      const result = useNano ? await interpretNano(ctx, input, controller.signal, setFraction) : interpretLocal(ctx, input);
      if (controller.signal.aborted) return;
      if (useNano) setAvailability('available');
      setSource(useNano ? 'Gemini Nano' : '簡易解析');
      setAnswer({ ...result, text: input });
      if (result.question) write('');
      setPicked(result.changes.map(c => c.kind !== 'goal' || !ctx.goal || result.changes.length === 1));
    } catch {
      if (!controller.signal.aborted) setProblem('内蔵AIから回答を取得できませんでした。再送するか、簡易解析で続けられます。');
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
  const choices = answer?.changes.filter((_, i) => picked[i]) ?? [];
  const invalid = choices.some(c => !c.title.trim() || (c.day && !validDay(c.day)) || (c.kind === 'schedule' && !c.day));
  const moveExample = ctx.current?.day === shiftDay(ctx.today, 1) ? '今の作業を今日に移動して。' : '今の作業を明日に移動して。';
  const samples = example && ctx.current?.id === 'demo-3'
    ? ['ログイン画面の見た目はできた。明日は入力欄と送信ボタンをつなぐ。', 'まだ途中。入力欄の余白を調整した。']
    : ctx.current ? ['今のタスクが終わった。', moveExample] : ['今月中に簿記3級に合格したい。明日は過去問を解く。'];

  if (answer) return <div className="fc-report">
    <div className="fc-said">{answer.text}</div>
    <div className="fc-reply" role="status"><MessageCircleMore size={20}/><div>{answer.reply}</div></div>
    {!answer.question && <>
      {!!answer.changes.length && <p className="fc-hint">チェックした変更と報告文を保存します。</p>}
      {answer.changes.map((change, index) => {
        const existing = ctx.tasks.find(t => t.id === change.taskId);
        const label = change.kind === 'progress' && !existing ? '経過を記録' : names[change.kind];
        const when = change.day ? dayLabel(change.day) : '';
        const editable = change.kind !== 'complete';
        return <div key={index} className="fc-change">
          <label>
            <input type="checkbox" checked={picked[index]} onChange={() => setPicked(picked.map((p, j) => index === j ? !p : p))}/>
            <span><small>{label}{when && '　' + when}</small>
              {change.title || '名称を入力してください'}
              {change.kind === 'progress' && existing && <small>対象　{existing.title}</small>}
            </span>
          </label>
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
      {choices.some(c => c.kind === 'task') &&
        <p className="fc-hint">新しいタスクの追加先　{choices.find(c => c.kind === 'goal')?.title || ctx.goal?.title || '日々のタスク'}</p>}
    </>}
    <div className="fc-bottom">
      <button className="fk-link" onClick={() => back(false)}><ArrowLeft size={16}/>書き直す</button>
      {answer.question ? <button className="fk-action" onClick={() => back(true)}>続けて伝える</button>
        : <button className="fk-action" disabled={invalid} onClick={() => save(choices.map(c => ({ ...c, title: c.title.trim() })))}>
          <Check size={17}/>{choices.length ? '反映する' : '報告だけ保存'}</button>}
    </div>
    <small className="fc-source">{source} ・ {answer.question ? '予定に変更はありません' : 'まだ反映していません'}</small>
  </div>;

  return <form className="fc-report" onSubmit={e => { e.preventDefault(); void send(useModel); }}>
    <p className="fc-context"><MapPin size={15}/>{ctx.current?.title ?? ctx.goal?.title ?? '新しい目標や、今日やりたいこと'}</p>
    <div className="fc-field">
      <textarea ref={field} rows={4} maxLength={1500} readOnly={waiting} aria-label="Planaに伝える内容"
        placeholder="どこまで進んだ？ 次にやりたいことは？" value={draft}
        onChange={e => { write(e.target.value); setProblem(''); }}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
            e.preventDefault();
            void send(useModel);
          }
        }}/>
      <div className="fc-send">
        <span>{waiting ? '一緒に整理しています…' : 'Shift + Enter で改行'}</span>
        {waiting ? <button type="button" aria-label="中止する" onClick={cancel}><Square size={15}/></button>
          : <button type="submit" aria-label="送信" disabled={!input || (auto && !availability)}><ArrowUp size={22}/></button>}
      </div>
    </div>
    {problem && <div role="alert">{problem} <button className="fk-link" type="button" onClick={() => send(false)}>簡易解析で続ける</button></div>}
    <div className="fc-hint" role="status">{waiting && fraction !== undefined && fraction < 1
      ? 'モデルを準備中　' + Math.round(fraction * 100) + '%'
      : auto && !availability ? '利用状況を確認中…'
      : download && !waiting ? <label className="fc-download">
          <input type="checkbox" checked={allowDownload} onChange={e => setAllowDownload(e.target.checked)}/>
          Chrome で Gemini Nano をダウンロードして使う（未選択なら簡易解析）
        </label>
      : download ? 'モデルを準備中…'
      : nano ? 'Gemini Nano が端末内で整理します。'
      : '端末内で簡易解析します。反映前に内容を確認できます。'}</div>
    {!input && <div className="fc-examples"><p>こんなふうに伝えられます</p>
      {[...samples, '昨日どこまでやったっけ？'].map(s => <button key={s} type="button"
        onClick={() => { write(s); field.current?.focus(); }}>{s}</button>)}</div>}
  </form>;
}
