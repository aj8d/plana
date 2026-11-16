import { lazy, Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowDownLeft, ArrowLeft, ArrowRight, Bookmark, Check, ChevronRight, CircleHelp, CornerDownLeft, Ellipsis, LayoutGrid, Leaf, List, Network, Pencil, Plus, Trash2, X } from 'lucide-react';
import { addChild, findTask, getTaskPath, readWorkspace, STORAGE_KEY, toggleTask, updateTask, type Task } from './model';
import TaskBoard from './TaskBoard';
import FocusMap from './FocusMap';
import './overview.css';

const ForceLab = lazy(() => import('./ForceLab'));

const VIEW_KEY = 'plana.view.v1';
type ViewMode = 'board' | 'map' | 'list' | 'physics';

function readInitialState() {
  let raw: string | null = null;
  let view: { selectedId?: string; nextId?: string | null; mode?: ViewMode } = {};
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = JSON.parse(localStorage.getItem(VIEW_KEY) || '{}');
    if (parsed && typeof parsed === 'object') view = parsed;
  } catch { /* The workspace remains usable when browser storage is unavailable. */ }
  const workspace = readWorkspace(raw);
  let hashId: string | undefined;
  try { hashId = decodeURIComponent(window.location.hash.replace(/^#task\//, '')); } catch { /* Ignore an invalid URL. */ }
  const selectedId = [hashId, view.selectedId, 'wbs'].find((id) => typeof id === 'string' && findTask(workspace.root, id)) || workspace.root.id;
  const nextId = typeof view.nextId === 'string' && findTask(workspace.root, view.nextId) ? view.nextId : null;
  const mode: ViewMode = view.mode === 'map' || view.mode === 'list' || view.mode === 'physics' ? view.mode : 'board';
  return { workspace, selectedId, nextId, mode };
}

function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!previousFocus.current && document.activeElement instanceof HTMLElement) previousFocus.current = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      requestAnimationFrame(() => {
        if (!dialog.open && previousFocus.current?.isConnected) previousFocus.current.focus({ preventScroll: true });
      });
    };
  }, []);
  return <dialog ref={ref} className="dialog" aria-labelledby="dialog-title" onCancel={onClose} onClick={(event) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    if (event.target === event.currentTarget && (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom)) onClose();
  }}>
    <div className="dialog-heading"><h2 id="dialog-title">{title}</h2><button type="button" className="icon-button" onClick={onClose} aria-label="閉じる"><X size={19} /></button></div>
    {children}
  </dialog>;
}

function Brand() {
  return <span className="brand"><svg width="35" height="35" viewBox="0 0 40 40" fill="none" aria-hidden="true"><rect width="40" height="40" rx="12" fill="currentColor" opacity=".09"/><path d="M13 29V16a7 7 0 1 1 7 7h-7" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round"/><circle cx="20" cy="16" r="1.8" fill="currentColor"/></svg><span>plana<span className="brand-dot">.</span></span></span>;
}

export default function App() {
  const [initial] = useState(readInitialState);
  const [workspace, setWorkspace] = useState(initial.workspace);
  const [selectedId, setSelectedId] = useState(initial.selectedId);
  const [nextId, setNextId] = useState<string | null>(initial.nextId);
  const [viewMode, setViewMode] = useState<ViewMode>(initial.mode);
  const [newTitle, setNewTitle] = useState('');
  const [dialog, setDialog] = useState<'help' | 'edit' | 'delete' | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [storageError, setStorageError] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const headingRef = useRef<HTMLHeadingElement>(null);
  const addRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDetailsElement>(null);
  const current = findTask(workspace.root, selectedId) || workspace.root;
  const path = getTaskPath(workspace.root, current.id);
  const parent = path.at(-2);
  const candidate = nextId ? findTask(workspace.root, nextId) : undefined;
  const nextTask = candidate && !candidate.completed ? candidate : undefined;
  const completedCount = current.children.filter((task) => task.completed).length;

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
      localStorage.setItem(VIEW_KEY, JSON.stringify({ selectedId: current.id, nextId, mode: viewMode }));
      setStorageError(false);
    } catch { setStorageError(true); }
  }, [workspace, current.id, nextId, viewMode]);

  useEffect(() => {
    const handleHash = () => {
      try {
        const id = decodeURIComponent(window.location.hash.replace(/^#task\//, ''));
        setSelectedId(id || initial.selectedId);
        setNewTitle('');
        setDialog(null);
      } catch { /* A malformed hash must not prevent using the app. */ }
    };
    window.addEventListener('hashchange', handleHash);
    return () => window.removeEventListener('hashchange', handleHash);
  }, [initial.selectedId]);

  useEffect(() => {
    const closeMenu = (event: PointerEvent) => {
      if (menuRef.current?.open && !menuRef.current.contains(event.target as Node)) menuRef.current.open = false;
    };
    const handleEscape = (event: KeyboardEvent) => { if (event.key === 'Escape' && menuRef.current) menuRef.current.open = false; };
    document.addEventListener('pointerdown', closeMenu);
    document.addEventListener('keydown', handleEscape);
    return () => { document.removeEventListener('pointerdown', closeMenu); document.removeEventListener('keydown', handleEscape); };
  }, []);

  useEffect(() => { document.title = `${current.title} · Plana`; }, [current.title]);

  function navigate(id: string) {
    setSelectedId(id);
    setNewTitle('');
    setDialog(null);
    if (menuRef.current) menuRef.current.open = false;
    window.location.hash = `task/${encodeURIComponent(id)}`;
    requestAnimationFrame(() => headingRef.current?.focus({ preventScroll: true }));
  }

  function changeRoot(updater: (root: Task) => Task) {
    setWorkspace((previous) => ({ ...previous, root: updater(previous.root) }));
  }

  function prepareAdd(id: string) {
    navigate(id);
    requestAnimationFrame(() => addRef.current?.focus({ preventScroll: false }));
  }

  function addTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newTitle.trim()) return;
    changeRoot((root) => addChild(root, current.id, newTitle));
    setNewTitle('');
    setAnnouncement('作業を追加しました。');
    addRef.current?.focus();
  }

  function toggleComplete(task: Task) {
    changeRoot((root) => toggleTask(root, task.id));
    if (!task.completed && nextId === task.id) setNextId(null);
    setAnnouncement(task.completed ? '未完了に戻しました。' : '作業を完了にしました。');
  }

  function chooseNext(task: Task) {
    setNextId((previous) => previous === task.id ? null : task.id);
    setAnnouncement(nextId === task.id ? '次にやる作業を解除しました。' : `「${task.title}」を次にやる作業にしました。`);
  }

  function openDialog(kind: 'edit' | 'delete') {
    if (menuRef.current) menuRef.current.open = false;
    setEditTitle(current.title);
    setDialog(kind);
  }

  function saveTitle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editTitle.trim()) return;
    changeRoot((root) => updateTask(root, current.id, (task) => ({ ...task, title: editTitle.trim() })));
    setDialog(null);
    setAnnouncement('作業名を変更しました。');
  }

  function deleteCurrent() {
    if (!parent) return;
    if (nextId && findTask(current, nextId)) setNextId(null);
    changeRoot((root) => updateTask(root, parent.id, (task) => ({ ...task, children: task.children.filter((child) => child.id !== current.id) })));
    navigate(parent.id);
    setAnnouncement('作業を削除しました。');
  }

  return <div className="app-shell">
    <header className="app-header">
      <button className="brand-button" onClick={() => navigate(workspace.root.id)} aria-label="目標の先頭へ"><Brand /></button>
      <div className="header-right"><a className="interaction-prototype-link" href="/interaction">ドラッグと時計</a><span className="header-tagline">ひとつずつ、かたちに。</span><span className="header-divider" /><button className="help-button" onClick={() => setDialog('help')}><CircleHelp size={17} /><span>使い方</span></button></div>
    </header>

    <main className={`workspace${viewMode !== 'list' ? ' workspace-overview' : ''}`}>
      <div className="view-toolbar"><span className="view-caption">つながりを眺めて、考えをひろげる。</span><div className="view-switch" role="group" aria-label="表示方法">{([
        ['board', 'ボード', LayoutGrid], ['map', 'マップ', Network], ['list', '一段ずつ', List], ['physics', '動き比較', Network],
      ] as const).map(([mode, label, Icon]) => <button key={mode} aria-pressed={viewMode === mode} onClick={() => setViewMode(mode)}><Icon size={14} />{label}</button>)}</div></div>
      <nav className="breadcrumbs" aria-label="現在地">
        {path.map((task, index) => <span className="breadcrumb-item" key={task.id}>{index > 0 && <ChevronRight size={14} aria-hidden="true" />}{index === path.length - 1 ? <span aria-current="page">{task.title}</span> : <button onClick={() => navigate(task.id)}>{task.title}</button>}</span>)}
      </nav>

      {nextTask && nextTask.id !== current.id && <aside className="next-step" aria-label="次にやる作業">
        <Bookmark size={17} aria-hidden="true" /><div className="next-step-content"><span className="next-label">次にやる</span><button onClick={() => navigate(nextTask.id)}>{nextTask.title}<ArrowRight size={15} /></button></div><button className="icon-button" onClick={() => setNextId(null)} aria-label="次にやる作業を解除"><X size={16} /></button>
      </aside>}

      <section className="task-heading" aria-labelledby="task-title">
        <div className="heading-eyebrow"><span className="tiny-dot" />{current.id === workspace.root.id ? 'いま、目指していること' : 'いま、考えること'}</div>
        <div className="title-row"><h1 id="task-title" ref={headingRef} tabIndex={-1} className={current.completed ? 'completed-heading' : ''}>{current.title}</h1>
          <details ref={menuRef} className="task-menu"><summary className="icon-button" aria-label="作業の操作"><Ellipsis size={22} /></summary><div className="menu-content"><button onClick={() => openDialog('edit')}><Pencil size={15} />名前を変える</button>{parent && <button className="danger-text" onClick={() => openDialog('delete')}><Trash2 size={15} />この作業を削除</button>}</div></details>
        </div>
        <textarea key={current.id} className="task-note" rows={2} maxLength={2000} aria-label="この作業のメモ" placeholder="どんな状態にしたい？ メモを残しておけます。" value={current.note} onChange={(event) => { const note = event.target.value; changeRoot((root) => updateTask(root, current.id, (task) => ({ ...task, note }))); }} />
      </section>

      {viewMode === 'physics' && <Suspense fallback={<p role="status">比較画面を準備しています…</p>}><ForceLab root={workspace.root} selectedId={current.id} onSelect={navigate} /></Suspense>}

      {(viewMode === 'board' || viewMode === 'map') && <section className="overview-section" aria-label="つながりを見渡す">
        <div className="overview-heading"><h2>{viewMode === 'board' ? '枝を並べて、見渡す' : 'ひとつに注目し、周りも見る'}</h2><p>{viewMode === 'board' ? '子や孫を同時に表示。作業を選び、必要なところから分けられます。' : '選んだ作業の下を2段まで表示。続きのある作業を選ぶと、その先が見えます。'}</p></div>
        {viewMode === 'board' ? <TaskBoard root={workspace.root} selectedId={current.id} nextId={nextId} onSelect={navigate} onAdd={prepareAdd} onToggle={toggleComplete} /> : <FocusMap root={workspace.root} selectedId={current.id} nextId={nextId} onSelect={navigate} onAdd={prepareAdd} onToggle={toggleComplete} />}
        <div className="overview-add"><label htmlFor="overview-new-task"><Plus size={13} />「{current.title}」の下に追加</label><form className="add-form" onSubmit={addTask}><Plus size={19} aria-hidden="true" /><input id="overview-new-task" ref={addRef} value={newTitle} onChange={(event) => setNewTitle(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault(); }} aria-label="追加する作業" placeholder="思いついた作業を、ひとつ書く" maxLength={160} autoComplete="off" /><button className="add-button" type="submit" disabled={!newTitle.trim()} aria-label="作業を追加"><span>追加</span><CornerDownLeft size={14} /></button></form></div>
      </section>}

      {viewMode === 'list' && <section className="steps-section" aria-labelledby="steps-title">
        <div className="section-heading"><h2 id="steps-title">取り組める大きさに</h2>{current.children.length > 0 && <span className="step-count"><span>{completedCount}</span> / {current.children.length} 完了</span>}</div>
        <div className="steps-card">
          {current.children.length > 0 ? <ul className="task-list">{current.children.map((task) => <li key={task.id} className={`task-row${task.completed ? ' is-complete' : ''}${nextId === task.id ? ' is-next' : ''}`}>
            <button className="task-checkbox" role="checkbox" aria-checked={task.completed} aria-label={`${task.title}を${task.completed ? '未完了に戻す' : '完了にする'}`} onClick={() => toggleComplete(task)}>{task.completed && <Check size={15} strokeWidth={2.7} />}</button>
            <button className="task-open" onClick={() => navigate(task.id)}><span className="task-row-title">{task.title}</span>{task.children.length > 0 && <span className="child-count">{task.children.length}つの作業</span>}</button>
            {!task.completed && <button className={`next-button${nextId === task.id ? ' selected' : ''}`} aria-label={`${task.title}を次にやる${nextId === task.id ? 'から解除' : 'に設定'}`} aria-pressed={nextId === task.id} onClick={() => chooseNext(task)} title="次にやる作業として残す"><Bookmark size={14} fill={nextId === task.id ? 'currentColor' : 'none'} /><span>次にやる</span></button>}
            <button className="row-chevron icon-button" onClick={() => navigate(task.id)} aria-label={`${task.title}を開く`}><ChevronRight size={19} /></button>
          </li>)}</ul> : <div className="empty-steps"><div className="empty-symbol"><ArrowDownLeft size={24} strokeWidth={1.3} /></div><h3>ここから、もう少し具体的に。</h3><p>そのまま始められそうなら、<br className="mobile-break" />これ以上分けなくても大丈夫。</p></div>}
          <form className="add-form" onSubmit={addTask}><Plus size={19} aria-hidden="true" /><input ref={addRef} value={newTitle} onChange={(event) => setNewTitle(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault(); }} aria-label="追加する作業" placeholder="やることを、ひとつ書く" maxLength={160} autoComplete="off" /><button className="add-button" type="submit" disabled={!newTitle.trim()} aria-label="作業を追加"><span>追加</span><CornerDownLeft size={14} /></button></form>
          {current.children.length > 0 && <div className="progress-track" role="progressbar" aria-label="直下の作業の完了数" aria-valuenow={completedCount} aria-valuemin={0} aria-valuemax={current.children.length}><span style={{ width: `${completedCount / current.children.length * 100}%` }} /></div>}
        </div>
        <div className="list-caption"><span className="caption-mark" /><span>作業名を開くと、その先を考えられます。</span></div>
      </section>}

      <div className="current-actions">
        {parent && <button className="back-button" onClick={() => navigate(parent.id)}><ArrowLeft size={16} /><span>{parent.title}に戻る</span></button>}
        <div className="current-action-buttons">{!current.completed && <button className={`button button-soft${nextId === current.id ? ' active' : ''}`} aria-pressed={nextId === current.id} onClick={() => chooseNext(current)}><Bookmark size={15} fill={nextId === current.id ? 'currentColor' : 'none'} />{nextId === current.id ? '次にやるに設定済み' : 'この作業を次にやる'}</button>}<button className={`button ${current.completed ? 'button-soft' : 'button-primary'}`} aria-pressed={current.completed} onClick={() => toggleComplete(current)}><Check size={16} />{current.completed ? '完了済み · 元に戻す' : 'この作業を完了'}</button></div>
      </div>

      {storageError && <p className="storage-error" role="alert">このブラウザに保存できません。ページを閉じると変更が失われます。ブラウザの保存設定と空き容量を確認してください。</p>}
      <footer className="workspace-footer"><Leaf size={16} strokeWidth={1.4} /><span>思い浮かぶところから、あなたのペースで。</span></footer>
    </main>

    <div className="sr-only" role="status" aria-live="polite">{announcement}</div>

    {dialog === 'help' && <Dialog title="つながりを見ながら、考えをひろげる。" onClose={() => setDialog(null)}><div className="help-content"><p>同じ作業を、ボード・マップ・一段表示で見比べられます。切り替えても内容は共通です。</p><ol><li><strong>ボードで、枝の中身を見渡す</strong><span>複数の枝と、その下の作業を同時に見られます。「＋」で追加先を選べます。</span></li><li><strong>マップで、気になる作業に注目する</strong><span>作業名を選ぶと、その下を2段まで表示します。親や兄弟も残り、元の目標をたどれます。余白のドラッグで移動、左下のボタンで拡大・縮小できます。</span></li><li><strong>次の一歩を残す</strong><span>選んだ作業に「次にやる」を付けておくと、次に開いたときにも見つかります。</span></li></ol><p className="help-storage">内容はこのブラウザに保存されます。別の端末には同期されません。親と子の完了は、それぞれ自分で決められます。</p></div><div className="dialog-actions"><button className="button button-primary" onClick={() => setDialog(null)}>やってみる<ArrowRight size={15} /></button></div></Dialog>}
    {dialog === 'edit' && <Dialog title="作業の名前を変える" onClose={() => setDialog(null)}><form onSubmit={saveTitle}><label className="field-label" htmlFor="edit-title">作業名</label><input id="edit-title" className="text-field" value={editTitle} onChange={(event) => setEditTitle(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault(); }} maxLength={160} autoFocus required /><div className="dialog-actions"><button type="button" className="button button-soft" onClick={() => setDialog(null)}>キャンセル</button><button className="button button-primary" disabled={!editTitle.trim()}>変更する</button></div></form></Dialog>}
    {dialog === 'delete' && <Dialog title="この作業を削除しますか？" onClose={() => setDialog(null)}><p className="delete-description">「{current.title}」{current.children.length > 0 ? 'と、その下にあるすべての作業' : ''}を削除します。この操作は取り消せません。</p><div className="dialog-actions"><button className="button button-soft" onClick={() => setDialog(null)}>キャンセル</button><button className="button button-danger" onClick={deleteCurrent}>削除する</button></div></Dialog>}
  </div>;
}
