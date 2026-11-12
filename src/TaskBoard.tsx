import { useState } from 'react';
import { Bookmark, Check, ChevronDown, ChevronRight, Plus } from 'lucide-react';
import type { Task } from './model';

type Props = {
  root: Task;
  selectedId: string;
  nextId: string | null;
  onSelect: (id: string) => void;
  onAdd: (id: string) => void;
  onToggle: (task: Task) => void;
};

export default function TaskBoard(props: Props) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  function toggleBranch(id: string) {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function check(task: Task) {
    return <button className={`board-check${task.completed ? ' checked' : ''}`} role="checkbox" aria-checked={task.completed} aria-label={`${task.title}を${task.completed ? '未完了に戻す' : '完了にする'}`} onClick={() => props.onToggle(task)}>{task.completed && <Check size={13} />}</button>;
  }

  function items(tasks: Task[]) {
    return <ul className="board-tree">{tasks.map((task) => <li key={task.id}>
      <div className={`board-item${task.id === props.selectedId ? ' selected' : ''}${task.completed ? ' done' : ''}`}>
        {check(task)}
        <button className="board-item-title" onClick={() => props.onSelect(task.id)} aria-label={`${task.title}を選ぶ`} aria-pressed={task.id === props.selectedId}>{task.title}{props.nextId === task.id && !task.completed && <Bookmark size={12} aria-label="次にやる" />}</button>
        {task.children.length > 0 && <button className="board-fold" aria-label={`${task.title}の下を${collapsed.has(task.id) ? '展開' : '折りたたむ'}`} aria-expanded={!collapsed.has(task.id)} onClick={() => toggleBranch(task.id)}>{collapsed.has(task.id) ? <ChevronRight size={13} /> : <ChevronDown size={13} />}<span>{task.children.length}</span></button>}
        <button className="board-add icon-button" onClick={() => props.onAdd(task.id)} aria-label={`${task.title}の下に追加`} title="この作業の下に追加"><Plus size={15} /></button>
      </div>
      {task.children.length > 0 && !collapsed.has(task.id) && items(task.children)}
    </li>)}</ul>;
  }

  return <section className="board-view" aria-label="枝を見渡すボード">
    <div className="overview-root"><span className="overview-root-line" /><button onClick={() => props.onSelect(props.root.id)} aria-pressed={props.root.id === props.selectedId}>{props.root.title}</button><button className="icon-button" onClick={() => props.onAdd(props.root.id)} aria-label="目標の下に枝を追加"><Plus size={16} /></button></div>
    <div className="branch-grid">{props.root.children.map((branch, index) => <section key={branch.id} className={`branch-card${branch.id === props.selectedId ? ' selected-branch' : ''}`} aria-label={`${branch.title}の枝`}>
      <div className="branch-accent" style={{ background: ['#91a77e', '#afa58b', '#91a7aa', '#b8a0a0'][index % 4] }} />
      <header className="branch-header"><div className="branch-index">{String(index + 1).padStart(2, '0')}<span>{branch.children.length}つの作業</span></div><div className="branch-title-row">{check(branch)}<button className="branch-title" aria-label={`${branch.title}を選ぶ`} aria-pressed={branch.id === props.selectedId} onClick={() => props.onSelect(branch.id)}>{branch.title}</button>{props.nextId === branch.id && !branch.completed && <Bookmark size={13} />}</div>{branch.note && <p>{branch.note}</p>}</header>
      <div className="branch-content">{branch.children.length ? items(branch.children) : <p className="branch-empty">まだ分けていない作業です。<br />思いついたことから追加できます。</p>}</div>
      <button className="branch-add" onClick={() => props.onAdd(branch.id)}><Plus size={15} />この枝に追加</button>
    </section>)}</div>
    {props.root.children.length === 0 && <p className="board-empty">まだ枝がありません。下の入力欄から、思いついた作業を書いてみましょう。</p>}
  </section>;
}
