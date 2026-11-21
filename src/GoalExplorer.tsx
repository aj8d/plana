import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { ChevronDown, ChevronRight, Plus } from 'lucide-react';
import { getTaskPath, type Task } from './model';
import './goal-explorer.css';

type Props = {
  root: Task;
  selectedId: string;
  onSelect: (id: string) => void;
  onAdd: (parentId: string) => void;
};

export default function GoalExplorer({ root, selectedId, onSelect, onAdd }: Props) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [focusedId, setFocusedId] = useState(selectedId);
  const elements = useRef(new Map<string, HTMLLIElement>());
  const path = useMemo(() => getTaskPath(root, selectedId), [root, selectedId]);
  const selected = path.at(-1) || root;
  const selectedPath = JSON.stringify(path.map((task) => task.id));

  const visibleIds = useMemo(() => {
    const ids: string[] = [];
    function collect(task: Task) {
      ids.push(task.id);
      if (!collapsed.has(task.id)) task.children.forEach(collect);
    }
    collect(root);
    return ids;
  }, [root, collapsed]);

  // Reveal externally selected tasks without unfolding a branch on every memo edit.
  useEffect(() => {
    const ancestors = path.slice(0, -1);
    setCollapsed((previous) => {
      if (!ancestors.some((task) => previous.has(task.id))) return previous;
      const next = new Set(previous);
      for (const task of ancestors) next.delete(task.id);
      return next;
    });
    setFocusedId(selected.id);
    const frame = requestAnimationFrame(() => elements.current.get(selected.id)?.firstElementChild?.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
    return () => cancelAnimationFrame(frame);
  }, [selected.id, selectedPath]);

  const tabStop = visibleIds.includes(focusedId) ? focusedId : root.id;

  function focus(id: string, select = true) {
    setFocusedId(id);
    if (select) onSelect(id);
    requestAnimationFrame(() => elements.current.get(id)?.focus());
  }

  function toggle(id: string) {
    setCollapsed((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function keydown(event: KeyboardEvent<HTMLLIElement>, task: Task, parentId: string | null) {
    if (event.target !== event.currentTarget) return;
    const index = visibleIds.indexOf(task.id);
    const firstChild = task.children[0];
    switch (event.key) {
      case 'ArrowDown': event.preventDefault(); if (index < visibleIds.length - 1) focus(visibleIds[index + 1]!); break;
      case 'ArrowUp': event.preventDefault(); if (index > 0) focus(visibleIds[index - 1]!); break;
      case 'Home': event.preventDefault(); focus(root.id); break;
      case 'End': event.preventDefault(); focus(visibleIds.at(-1)!); break;
      case 'ArrowRight':
        event.preventDefault();
        if (firstChild && collapsed.has(task.id)) toggle(task.id);
        else if (firstChild) focus(firstChild.id);
        break;
      case 'ArrowLeft':
        event.preventDefault();
        if (firstChild && !collapsed.has(task.id)) toggle(task.id);
        else if (parentId) focus(parentId);
        break;
      case 'Enter': case ' ': event.preventDefault(); onSelect(task.id); break;
    }
  }

  function renderTask(task: Task, depth: number, parentId: string | null): ReactNode {
    const expandable = task.children.length > 0;
    const expanded = !collapsed.has(task.id);
    const isSelected = selected.id === task.id;
    const tabIndex = tabStop === task.id ? 0 : -1;
    return <li key={task.id} style={{ '--tree-depth': depth } as CSSProperties}
      ref={(element) => { if (element) elements.current.set(task.id, element); else elements.current.delete(task.id); }}
      role="treeitem" aria-label={task.title} aria-selected={isSelected} aria-description={task.completed ? '完了' : undefined}
      aria-expanded={expandable ? expanded : undefined} aria-level={depth + 1}
      tabIndex={tabIndex} onKeyDown={(event) => keydown(event, task, parentId)}
      onFocus={(event) => { if (event.target === event.currentTarget) setFocusedId(task.id); }}>
      <div className={`goal-tree-row${task.completed ? ' completed' : ''}`}
        onClick={() => focus(task.id)}>
        {expandable ? <button type="button" className="goal-tree-fold" tabIndex={-1}
          aria-label={`${task.title}を${expanded ? '折りたたむ' : '展開'}`}
          onClick={(event) => { event.stopPropagation(); toggle(task.id); focus(task.id, false); }}>
          {expanded ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
        </button> : <span className="goal-tree-fold-space" />}
        <span className="goal-tree-name" title={task.title}>{task.title}</span>
        <button type="button" className="goal-tree-add" tabIndex={tabIndex}
          aria-label={`${task.title}を分ける`} title="子タスクを追加"
          onClick={(event) => { event.stopPropagation(); onAdd(task.id); }}><Plus size={15} aria-hidden="true" /></button>
      </div>
      {expanded && expandable && <ul role="group">{task.children.map((child) => renderTask(child, depth + 1, task.id))}</ul>}
    </li>;
  }

  return <div className="goal-explorer">
    <header className="goal-explorer-heading"><h2>目標と作業</h2></header>
    <div className="goal-explorer-scroll">
      <ul className="goal-tree" role="tree" aria-label="目標と作業">{renderTask(root, 0, null)}</ul>
    </div>
  </div>;
}
