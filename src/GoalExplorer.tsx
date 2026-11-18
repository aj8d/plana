import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown, ChevronRight, Circle, Folder, FolderOpen, Plus, Search, Sprout, X } from 'lucide-react';
import type { Task } from './model';
import './goal-explorer.css';

type Props = {
  root: Task;
  selectedId: string;
  onSelect: (id: string) => void;
  onAdd: (parentId: string) => void;
};

type Entry = { task: Task; parentId: string | null; depth: number; path: string[] };

export default function GoalExplorer({ root, selectedId, onSelect, onAdd }: Props) {
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [focusedId, setFocusedId] = useState(selectedId);
  const elements = useRef(new Map<string, HTMLLIElement>());
  const queryRef = useRef(query);
  queryRef.current = query;

  const entries = useMemo(() => {
    const result = new Map<string, Entry>();
    function collect(task: Task, parentId: string | null, depth: number, path: string[]) {
      const nextPath = [...path, task.id];
      result.set(task.id, { task, parentId, depth, path: nextPath });
      for (const child of task.children) collect(child, task.id, depth + 1, nextPath);
    }
    collect(root, null, 0, []);
    return result;
  }, [root]);

  const selected = entries.get(selectedId) || entries.get(root.id)!;
  const selectedPath = selected.path.join('\u0000');
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const matching = useMemo(() => {
    if (!normalizedQuery) return null;
    const ids = new Set<string>();
    for (const entry of entries.values()) {
      if (entry.task.title.toLocaleLowerCase().includes(normalizedQuery)) for (const id of entry.path) ids.add(id);
    }
    return ids;
  }, [entries, normalizedQuery]);

  const visible = useMemo(() => {
    const result: Entry[] = [];
    function collect(task: Task) {
      if (matching && !matching.has(task.id)) return;
      result.push(entries.get(task.id)!);
      if (matching || !collapsed.has(task.id)) for (const child of task.children) collect(child);
    }
    collect(root);
    return result;
  }, [root, entries, matching, collapsed]);

  // A graph selection reveals its path, without undoing a deliberate fold when
  // the selected ID and ancestry stay unchanged.
  useEffect(() => {
    const ancestors = selected.path.slice(0, -1);
    setCollapsed((previous) => {
      if (!ancestors.some((id) => previous.has(id))) return previous;
      const next = new Set(previous);
      for (const id of ancestors) next.delete(id);
      return next;
    });
    const activeQuery = queryRef.current.trim().toLocaleLowerCase();
    if (activeQuery) {
      let included = false;
      for (const entry of entries.values()) {
        if (entry.task.title.toLocaleLowerCase().includes(activeQuery) && entry.path.includes(selected.task.id)) included = true;
      }
      if (!included) setQuery('');
    }
    setFocusedId(selected.task.id);
    const frame = requestAnimationFrame(() => elements.current.get(selected.task.id)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
    return () => cancelAnimationFrame(frame);
  }, [selectedId, selectedPath]);

  const tabStop = visible.some((entry) => entry.task.id === focusedId) ? focusedId : visible[0]?.task.id;

  function focus(id: string, selectItem = true) {
    setFocusedId(id);
    if (selectItem) onSelect(id);
    requestAnimationFrame(() => elements.current.get(id)?.focus({ preventScroll: false }));
  }

  function toggle(id: string) {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function keydown(event: KeyboardEvent<HTMLLIElement>, entry: Entry) {
    if (event.target !== event.currentTarget) return;
    const index = visible.findIndex((item) => item.task.id === entry.task.id);
    const children = entry.task.children.filter((child) => !matching || matching.has(child.id));
    const expanded = !!matching || !collapsed.has(entry.task.id);
    switch (event.key) {
      case 'ArrowDown': event.preventDefault(); if (visible[index + 1]) focus(visible[index + 1]!.task.id); break;
      case 'ArrowUp': event.preventDefault(); if (visible[index - 1]) focus(visible[index - 1]!.task.id); break;
      case 'Home': event.preventDefault(); if (visible[0]) focus(visible[0].task.id); break;
      case 'End': event.preventDefault(); if (visible.at(-1)) focus(visible.at(-1)!.task.id); break;
      case 'ArrowRight':
        event.preventDefault();
        if (children.length && !expanded) toggle(entry.task.id);
        else if (children[0]) focus(children[0].id);
        break;
      case 'ArrowLeft':
        event.preventDefault();
        if (entry.task.children.length && expanded && !matching) toggle(entry.task.id);
        else if (entry.parentId) focus(entry.parentId);
        break;
      case 'Enter': case ' ': event.preventDefault(); onSelect(entry.task.id); break;
    }
  }

  function renderTask(task: Task): React.ReactNode {
    if (matching && !matching.has(task.id)) return null;
    const entry = entries.get(task.id)!;
    const expandable = task.children.length > 0;
    const expanded = !!matching || !collapsed.has(task.id);
    const children = task.children.filter((child) => !matching || matching.has(child.id));
    const Icon = task.completed ? Check : expandable ? expanded ? FolderOpen : Folder : Circle;
    return <li key={task.id} style={{ '--tree-depth': entry.depth } as React.CSSProperties} data-on-path={selected.path.includes(task.id)}
      ref={(element) => { if (element) elements.current.set(task.id, element); else elements.current.delete(task.id); }}
      role="treeitem" aria-label={task.title} aria-selected={selected.task.id === task.id}
      aria-expanded={expandable ? expanded : undefined} aria-level={entry.depth + 1}
      tabIndex={tabStop === task.id ? 0 : -1} onKeyDown={(event) => keydown(event, entry)}
      onFocus={(event) => { if (event.target === event.currentTarget) setFocusedId(task.id); }}>
      <div className={`goal-tree-row${selected.task.id === task.id ? ' selected' : ''}${task.completed ? ' completed' : ''}`}
        onClick={() => { onSelect(task.id); setFocusedId(task.id); elements.current.get(task.id)?.focus({ preventScroll: true }); }}>
        {expandable ? <button className="goal-tree-fold" tabIndex={-1}
          aria-label={`${task.title}を${expanded ? '折りたたむ' : '展開'}`} disabled={!!matching}
          onClick={(event) => { event.stopPropagation(); toggle(task.id); focus(task.id, false); }}>
          {expanded ? <ChevronDown size={14} strokeWidth={2.3} /> : <ChevronRight size={14} strokeWidth={2.3} />}
        </button> : <span className="goal-tree-fold-space" />}
        <Icon className={`goal-tree-icon${!expandable && !task.completed ? ' leaf' : ''}`} size={16} strokeWidth={2} aria-hidden="true" />
        <span className="goal-tree-name" title={task.title}>{task.title}</span>
        <button className="goal-tree-add" tabIndex={-1} aria-label={`${task.title}を分ける`}
          onClick={(event) => { event.stopPropagation(); onAdd(task.id); }}><Plus size={15} strokeWidth={2.4} aria-hidden="true" /></button>
      </div>
      {expanded && children.length > 0 && <ul role="group">{children.map(renderTask)}</ul>}
    </li>;
  }

  return <aside className="goal-explorer" aria-label="目標のエクスプローラー">
    <header className="goal-explorer-heading"><span><Sprout size={19} strokeWidth={2.2} aria-hidden="true" />目標と作業</span></header>
    <div className="goal-explorer-search"><Search size={16} strokeWidth={2.2} aria-hidden="true" /><input type="search" aria-label="作業を探す" placeholder="名前で探す" value={query} onChange={(event) => setQuery(event.target.value)} autoComplete="off" spellCheck={false} />{query && <button onClick={() => setQuery('')} aria-label="検索をクリア"><X size={14} strokeWidth={2.2} aria-hidden="true" /></button>}</div>
    <div className="goal-explorer-scroll"><ul className="goal-tree" role="tree" aria-label="目標と作業">{renderTask(root)}</ul>{visible.length === 0 && <p className="goal-explorer-empty" role="status">見つかりませんでした。</p>}</div>
    <footer className="goal-explorer-footer"><button className="goal-explorer-add" onClick={() => onAdd(selected.task.id)}><Plus size={17} strokeWidth={2.4} aria-hidden="true" />作業を追加</button><span title={`${selected.task.title}の下に追加`}>{selected.task.title}の下に追加</span></footer>
  </aside>;
}
