import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight, CalendarDays, Check, ChevronDown, ChevronRight, History, House, MessageCircleMore,
  NotebookPen, Settings2, Undo2, Waypoints, X,
} from 'lucide-react';
import { dayLabel } from './dates';
import { Composer } from './Composer';
import { Editor, type EditorTarget } from './Editor';
import { CalendarView, GoalMap } from './PlanningViews';
import { Trail } from './Trail';
import { context, focus, moveTask, putGoal, putTask, record, removeItem } from './workspace';
import { usePreference, useToday, useWorkspace, type Space } from './storage';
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

function Waves() {
  return <svg className="fk-waves" aria-hidden="true" viewBox="0 0 1440 420" preserveAspectRatio="none">
    <defs>
      <linearGradient id="fk-brush"><stop stopColor="#799fff"/><stop offset=".53" stopColor="#72c4ff"/>
        <stop offset="1" stopColor="#a8a6fa" stopOpacity=".12"/></linearGradient>
    </defs>
    {Array.from({ length: 31 }, (_, i) =>
      <path key={i} d={`M-5 ${38 + i * 7} C390 ${40 + i * 1.4}, 500 ${523 - i * 4}, 910 ${308 + i * 2} S1290 ${225 + i * 4}, 1450 ${190 + i * 6}`}
        fill="none" stroke="url(#fk-brush)" opacity={.19 - i * .004}/>)}
  </svg>;
}

function Speak({ onClick, hasDraft }: { onClick: () => void; hasDraft: boolean }) {
  return <button className="fk-speak" onClick={onClick} aria-label="Planaに伝える">
    <span className="fk-rings" aria-hidden="true">
      <span className="fk-orb"><span className="fk-sheen"/><MessageCircleMore strokeWidth={1.65}/></span>
    </span>
    <span>Planaに伝える</span>
    <small>{hasDraft ? '下書きの続きから' : '作業の報告や、これからの予定を'}</small>
  </button>;
}

export default function FocusHome() {
  const [space, switchSpace] = usePreference('space', 'sample', 'personal');
  return <Desk key={space} space={space} switchSpace={switchSpace}/>;
}

function Desk({ space, switchSpace }: { space: Space; switchSpace: (next: Space) => void }) {
  const today = useToday();
  const { data, commit, undo, error, blocked } = useWorkspace(space, today);
  const [preference, setPreference] = usePreference('interpreter', 'auto', 'local');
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
    {view === 0 && <Waves/>}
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
          <Speak onClick={() => setPanel('report')} hasDraft={!!draft.trim()}/>
          <Trail {...actions}/>
        </div>
        <footer className="fk-foot">
          {reminder && <button className="fk-reminder" onClick={showNote}>
            <NotebookPen size={18}/><span>{ctx.current?.note ? '引継ぎメモ' : '前回の報告'}</span>
            <span>{reminder}</span><ChevronRight size={15}/>
          </button>}
          {example && <button className="fk-link" onClick={() => setPanel('space')}>自分のデータで始める<ArrowRight size={15}/></button>}
        </footer>
      </> : view === 1 ? <GoalMap {...actions}/> : <CalendarView {...actions}/>}
    </div>
    {notice && !panel && !error && <div className="fk-toast" role="status"><Check size={17}/>{notice}
      {undo && <button onClick={undoChange}>元に戻す</button>}
    </div>}
    {panel === 'report' && !blocked && <Modal name="Planaに伝える" close={close}>
      <Composer ctx={ctx} example={example} preference={preference} draft={draft} write={setDraft}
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
        <label><input type="checkbox" checked={preference === 'auto'} onChange={e => setPreference(e.target.checked ? 'auto' : 'local')}/>
          Chrome の内蔵AIを使う</label>
        <p>対応する端末では Gemini Nano が報告を整理します。オフの場合や非対応の端末では、日付や言い回しをもとに簡易解析します。</p>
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
      {!data.reports.length && <p>「Planaに伝える」で残した報告がここに並びます。</p>}
      {data.reports.map(entry => <article className="fk-entry" key={entry.id}>
        <small>{entry.day}　{data.goals.filter(g => g.id === entry.goalId || g.id === entry.relatedGoalId).map(g => g.title).join('・')}</small>
        <p>{entry.text}</p>
        {entry.summary.map((s, i) => <div key={i}>{s}</div>)}
      </article>)}
    </Modal>}
  </main>;
}
