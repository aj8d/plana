import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { CheckCircle2, FileText, Flag, Search } from 'lucide-react';
import type { WorkspaceGoal } from './goal-workspace';
import { searchWorkspace, type WorkspaceMatch } from './workspace-search';

const matchKinds = {
  goal: { icon: Flag, label: '目標' },
  note: { icon: FileText, label: 'メモ' },
  task: { icon: CheckCircle2, label: 'タスク' },
};

export default function GoalWorkspaceSearch({ goals, onChoose }: {
  goals: WorkspaceGoal[];
  onChoose: (result: WorkspaceMatch) => void;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const activeOption = useRef<HTMLLIElement>(null);
  const optionsId = useId();
  const results = useMemo(() => searchWorkspace(goals, query), [goals, query]);
  const selected = Math.min(index, Math.max(0, results.length - 1));
  const expanded = open && !!query.trim();
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);

  useEffect(() => {
    function shortcut(event: globalThis.KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.isComposing
        || event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      setOpen(true);
      input.current?.focus();
      input.current?.select();
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);

  useEffect(() => {
    if (expanded) activeOption.current?.scrollIntoView({ block: 'nearest' });
  }, [expanded, selected, results]);

  function choose(result: WorkspaceMatch) {
    setOpen(false);
    setQuery('');
    setIndex(0);
    onChoose(result);
  }

  function keySearch(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
      return;
    }
    if (!results.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      const next = open ? (selected + direction + results.length) % results.length : 0;
      setIndex(next);
    } else if (event.key === 'Enter' && expanded) {
      event.preventDefault();
      choose(results[selected]);
    }
  }

  return <header className="gw-search-header">
    <div className="gw-search" role="search" aria-label="ワークスペース検索"
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}>
      <div className="gw-search-field">
        <Search size={16} aria-hidden="true" />
        <input ref={input} type="text" role="combobox" aria-label="目標・メモ・タスクを検索"
          placeholder="目標・メモ・タスクを検索" autoComplete="off" spellCheck={false}
          aria-expanded={expanded} aria-controls={expanded ? optionsId : undefined} aria-autocomplete="list"
          aria-activedescendant={expanded && results.length ? optionsId + '-' + selected : undefined}
          aria-keyshortcuts="Control+K Meta+K" value={query}
          onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onKeyDown={keySearch}
          onChange={event => {
            setQuery(event.target.value);
            setIndex(0);
            setOpen(true);
          }} />
        <kbd aria-hidden="true">{mac ? '⌘ K' : 'Ctrl K'}</kbd>
      </div>
      {expanded && <div className="gw-search-popup">
        <ul id={optionsId} className="gw-search-results" role="listbox" aria-label="検索結果">
          {results.map((result, position) => {
            const { icon: Icon, label } = matchKinds[result.kind];
            return <li key={result.key} id={optionsId + '-' + position} ref={position === selected ? activeOption : null}
              role="option" aria-selected={position === selected} data-color={result.color}
              onMouseMove={() => setIndex(position)} onMouseDown={event => event.preventDefault()} onClick={() => choose(result)}>
              <Icon size={16} className="gw-search-result-icon" aria-hidden="true" />
              <span className="gw-search-result-text">
                <span>{result.title}</span>
                {result.detail && <small>{result.detail}</small>}
              </span>
              <span className="gw-search-kind">{label}</span>
            </li>;
          })}
        </ul>
        {!results.length && <p className="gw-empty gw-search-empty" role="status">一致する項目がありません。</p>}
      </div>}
    </div>
  </header>;
}
