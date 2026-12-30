import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight, CalendarDays, Check, ChevronDown, ChevronRight, History, House, MapPin,
  NotebookPen, SquarePen, Settings2, Undo2, Waypoints, X,
} from 'lucide-react';
import { dayLabel } from './dates';
import { Composer } from './Composer';
import { Editor, type EditorTarget } from './Editor';
import { CalendarView, GoalMap } from './PlanningViews';
import { NanoSetup } from './NanoSetup';
import { Trail } from './Trail';
import { context, focus, moveTask, putGoal, putTask, record, removeItem } from './workspace';
import { useSpace, useToday, useWorkspace, type Space } from './storage';
import type { ViewProps, Workspace } from './types';
import './focus.css';

const views = [
  { name: 'ホーム', Icon: House },
  { name: '全体図', Icon: Waypoints },
  { name: 'カレンダー', Icon: CalendarDays },
];
type Panel = 'report' | 'reports' | 'settings' | 'space' | 'note' | EditorTarget | null;

function Modal({ name, close, children }: { name: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = ref.current!;
    element.showModal();
    return () => element.close();
  }, []);
  function dismiss() {
    if (ref.current?.querySelector('[data-dirty="true"]') && !window.confirm('保存せずに閉じますか？')) return;
    close();
  }
  return <dialog ref={ref} aria-labelledby="fk-heading" className="fk-dialog"
    onCancel={e => { e.preventDefault(); dismiss(); }}
    onClick={e => { if (e.target === e.currentTarget) dismiss(); }}>
    <div className="fk-inner">
      <header><h2 id="fk-heading">{name}</h2><button aria-label="閉じる" className="fk-icon" onClick={dismiss}><X size={19}/></button></header>
      {children}
    </div>
  </dialog>;
}

export default function FocusHome() {
  const [space, switchSpace] = useSpace();
  return <NanoSetup><Desk key={space} space={space} switchSpace={switchSpace}/></NanoSetup>;
}

function Desk({ space, switchSpace }: { space: Space; switchSpace: (next: Space) => void }) {
  const today = useToday();
  const { data, commit, undo, error, blocked } = useWorkspace(space, today);
  const [view, setView] = useState(0);
  const [panel, setPanel] = useState<Panel>(null);
  const [removing, setRemoving] = useState(false);
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState('');
  const ctx = context(data, today);
  const example = space === 'sample';
  const last = ctx.recent[0];
  const reminder = ctx.current?.note || last?.text;
  const isEditor = panel && typeof panel === 'object';
  const close = () => { setPanel(null); setRemoving(false); };

  useEffect(() => { document.title = 'Plana — ' + views[view].name; }, [view]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 6500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (blocked) { setPanel(null); setRemoving(false); setNotice(''); }
  }, [blocked]);

  function apply(next: Workspace, message: string) {
    commit(next);
    setNotice(message);
    close();
  }
  const openTask = (id: string) => {
    const task = data.tasks.find(t => t.id === id);
    if (task) setPanel({ kind: 'task', goalId: task.goalId, id });
  };
  const actions: ViewProps = {
    data, today, openTask, addGoal: () => setPanel({ kind: 'goal' }), editGoal: id => setPanel({ kind: 'goal', id }),
    addTask: (goalId, parentId, day) => setPanel({ kind: 'task', goalId, parentId, day }),
    selectGoal: goalId => { commit(focus(data, goalId), false); setNotice(''); },
  };
  const undoChange = () => { undo?.(); setNotice(''); close(); };
  const title = isEditor ? (panel.kind === 'task' ? 'タスク' : '目標') + (panel.id ? 'を編集' : 'を追加') : '';
  const showNote = () => setPanel(ctx.current?.note ? 'note' : 'reports');

  return <main className="fk-shell" data-view={view}>
    <header className="fk-header">
      <div className="fk-left">
        <div className="fk-brand"><svg viewBox="0 0 32 32" width="33" height="33" aria-hidden="true">
          <path d="M4 27V14A11 11 0 1 1 15 25h-4v-6h4a5 5 0 1 0-5-5v13a3 3 0 0 1-6 0" fill="#3478fa"/>
          <circle cx="15" cy="14" r="2.7" fill="#3478fa"/>
        </svg>Plana</div>
        <button className="fk-space" onClick={() => setPanel('space')}>{example ? 'サンプル' : '自分用'}<ChevronDown size={13}/></button>
      </div>
      <nav aria-label="メイン">
        {views.map(({ name, Icon }, i) => <button key={name} aria-current={i === view ? 'page' : undefined}
          onClick={() => setView(i)}><Icon size={17}/>{name}</button>)}
      </nav>
      <div className="fk-right">
        <time dateTime={today}>{dayLabel(today)}</time>
        <button className="fk-icon" aria-label="報告履歴" title="報告履歴" onClick={() => setPanel('reports')}><History size={20}/></button>
        <button className="fk-icon" aria-label="設定" title="設定" onClick={() => setPanel('settings')}><Settings2 size={20}/></button>
      </div>
    </header>
    {error && <p className="fk-error" role="alert">{error} {blocked && <button onClick={() => location.reload()}>再読み込み</button>}</p>}
    <div className="fk-body" inert={blocked}>
      {view === 0 ? <>
        <div className="fk-stage">
          <section className="fk-sheet fk-resume" aria-labelledby="fk-current">
            <div className="fk-kicker">
              <MapPin size={16}/>{ctx.current ? 'ここから再開' : ctx.goal ? '次の一歩' : 'はじめに'}
              {ctx.current?.day && <time dateTime={ctx.current.day}>
                {ctx.current.day === today ? '今日の予定' : dayLabel(ctx.current.day) + 'の予定'}
              </time>}
            </div>
            <h1 id="fk-current">{ctx.current?.title ?? ctx.goal?.title ?? 'やりたいことを書いてみよう'}</h1>
            {reminder ? <button className="fk-reminder" onClick={showNote}>
              <span><NotebookPen size={16}/>{ctx.current?.note ? '引継ぎメモ' : '前回の報告'}<ChevronRight size={16}/></span>
              <span>{reminder}</span>
            </button> : <p>{ctx.current ? '途中まで進んだことや、次にやることを記録できます。'
              : ctx.goal ? '次に取り組むことを記録すると、タスクに追加できます。'
              : '例えば「簿記3級に合格したい。明日は過去問を解く。」と書くと、目標と予定を一緒に作れます。'}</p>}
            <div className="fk-record">
              <button className="fk-action" onClick={() => setPanel('report')}><SquarePen size={17}/>作業を記録する</button>
              {draft.trim() && <span>下書きがあります</span>}
            </div>
          </section>
          <Trail {...actions}/>
        </div>
        <footer className="fk-foot">
          {example && <button className="fk-link" onClick={() => setPanel('space')}>自分のデータで始める<ArrowRight size={15}/></button>}
        </footer>
      </> : view === 1 ? <GoalMap {...actions}/> : <CalendarView {...actions}/>}
    </div>
    {notice && !panel && !error && <div className="fk-toast" role="status"><Check size={17}/>{notice}
      {undo && <button onClick={undoChange}>元に戻す</button>}
    </div>}
    {panel === 'report' && !blocked && <Modal name="作業を記録する" close={close}>
      <Composer ctx={ctx} example={example} draft={draft} write={setDraft}
        save={changes => {
          const next = record(data, draft.trim(), changes, today);
          apply(next, next.reports[0].summary.length ? '報告を反映しました' : '報告を記録しました');
          setDraft('');
        }}/>
    </Modal>}
    {isEditor && (removing ? <Modal name="削除しますか？" close={close}>
      <p>{panel.kind === 'goal' ? 'この目標と所属するタスクをすべて削除します。' : 'このタスクを削除します。子タスクは一つ上の階層に残ります。'} 過去の報告は残ります。</p>
      <div className="fk-row"><button className="fk-link" onClick={() => setRemoving(false)}>キャンセル</button>
        <button className="fk-action fk-delete" onClick={() => apply(removeItem(data, panel.kind, panel.id!), '削除しました')}>削除する</button>
      </div>
    </Modal> : <Modal name={title} close={close}>
      <Editor target={panel} today={today} data={data}
        saveGoal={g => apply(putGoal(data, g), '目標を保存しました')}
        saveTask={t => apply(putTask(data, t), 'タスクを保存しました')}
        setCurrent={id => { apply(focus(data, data.tasks.find(t => t.id === id)?.goalId, id), '現在地を変更しました'); setView(0); }}
        addChild={t => actions.addTask(t.goalId, t.id)}
        remove={() => setRemoving(true)}
        move={(id, by) => { commit(moveTask(data, id, by)); setNotice('順番を変更しました'); }}/>
    </Modal>)}
    {panel === 'space' && <Modal name="作業スペース" close={close}>
      <p>サンプルと自分用のデータは、このブラウザに分けて保存します。いつでも左上から戻れます。</p>
      {!!draft && <p>切り替えると未送信の下書きは消えます。</p>}
      <div className="fk-row"><button className="fk-link" onClick={close}>キャンセル</button>
        <button className="fk-action" onClick={() => switchSpace(example ? 'personal' : 'sample')}>
          {example ? '自分用に切り替える' : 'サンプルに切り替える'}<ArrowRight size={16}/>
        </button></div>
    </Modal>}
    {panel === 'settings' && <Modal name="設定" close={close}>
      <div className="fk-options">
        <strong>この端末での処理と保存</strong>
        <p>作業メモは Chrome の Gemini Nano が端末内で整理します。候補は反映前に確認できます。</p>
        <p>データはこのブラウザに保存されます。端末間の同期や外部AIへの送信はありません。</p>
        <button className="fk-link" onClick={() => setPanel('space')}>作業スペースを切り替える<ChevronRight size={16}/></button>
        {undo && <button className="fk-link" onClick={undoChange}><Undo2 size={15}/>直前の変更を元に戻す</button>}
      </div>
    </Modal>}
    {panel === 'note' && <Modal name="引継ぎメモ" close={close}>
      <h3>{ctx.current?.title}</h3><p className="fk-note">{ctx.current?.note}</p>
      <div className="fk-row"><button className="fk-link" onClick={() => setPanel('reports')}>報告履歴</button>
        <button className="fk-action" onClick={() => openTask(ctx.current!.id)}>タスクを開く</button></div>
    </Modal>}
    {panel === 'reports' && <Modal name="報告履歴" close={close}>
      {!data.reports.length && <p>「作業を記録する」で残した報告がここに並びます。</p>}
      {data.reports.map(entry => <article className="fk-entry" key={entry.id}>
        <small>{entry.day}　{data.goals.filter(g => g.id === entry.goalId || g.id === entry.relatedGoalId).map(g => g.title).join('・')}</small>
        <p>{entry.text}</p>
        {entry.summary.map((s, i) => <div key={i}>{s}</div>)}
      </article>)}
    </Modal>}
  </main>;
}
