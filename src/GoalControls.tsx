import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Plus, RefreshCw, Wrench } from 'lucide-react';
import { goalColor, goalColorOptions, type GoalColor } from './goal-colors';
import type { WorkspaceGoal } from './goal-workspace';

type Panel = 'switch' | 'edit' | 'create';

export default function GoalControls({ active, goals, onSwitch, onEdit, onCreate }: {
  active: WorkspaceGoal;
  goals: WorkspaceGoal[];
  onSwitch: (id: string) => void;
  onEdit: (title: string, color: GoalColor) => void;
  onCreate: (title: string, color: GoalColor) => void;
}) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [title, setTitle] = useState('');
  const [color, setColor] = useState<GoalColor>(() => goalColor(active));
  const controls = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelBody = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const nameId = useId();

  useEffect(() => {
    if (!panel) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !controls.current?.contains(event.target)) setPanel(null);
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [panel]);

  useLayoutEffect(() => {
    if (panel === 'switch') panelBody.current?.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus();
    else if (panel) panelBody.current?.querySelector('input')?.focus();
  }, [panel]);

  function togglePanel(next: Panel, button: HTMLButtonElement) {
    trigger.current = button;
    setTitle(next === 'edit' ? active.title : '');
    if (next === 'create') {
      const usedColors = new Set(goals.map(goalColor));
      const available = goalColorOptions.find(option => !usedColors.has(option.id));
      setColor((available ?? goalColorOptions[goals.length % goalColorOptions.length]).id);
    } else if (next === 'edit') {
      setColor(goalColor(active));
    }
    setPanel(panel === next ? null : next);
  }

  function closePanel() {
    setPanel(null);
    trigger.current?.focus();
  }

  return <header className="gw-topbar">
    <div className="gw-goal-controls" role="group" aria-label="目標の操作" ref={controls} onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setPanel(null);
    }} onKeyDown={event => {
      if (event.key === 'Escape' && panel && !event.nativeEvent.isComposing) {
        event.preventDefault();
        closePanel();
      }
    }}>
      <div className="gw-goal-buttons">
        <button type="button" className="gw-switch-goal gw-goal-gradient" title="目標を切り替える" aria-label="目標を切り替える"
          aria-describedby={nameId} aria-expanded={panel === 'switch'} aria-controls={panel === 'switch' ? panelId : undefined}
          onClick={event => togglePanel('switch', event.currentTarget)}><RefreshCw size={18} /></button>
        <button type="button" className="gw-goal-tool" title="目標を編集" aria-label="目標を編集"
          aria-expanded={panel === 'edit'} aria-controls={panel === 'edit' ? panelId : undefined}
          onClick={event => togglePanel('edit', event.currentTarget)}><Wrench size={19} /></button>
        <button type="button" className="gw-goal-tool" title="目標を追加" aria-label="目標を追加"
          aria-expanded={panel === 'create'} aria-controls={panel === 'create' ? panelId : undefined}
          onClick={event => togglePanel('create', event.currentTarget)}><Plus size={21} /></button>
      </div>
      {panel && <div className="gw-goal-panel" id={panelId} ref={panelBody}>
        {panel === 'switch'
          ? <nav className="gw-goals" aria-label="切り替える目標">
            {goals.map(goal => <button type="button" key={goal.id} data-color={goalColor(goal)}
              aria-current={goal.id === active.id} onClick={() => {
                onSwitch(goal.id);
                closePanel();
              }}><span className="gw-goal-dot gw-goal-gradient" /><span>{goal.title}</span></button>)}
          </nav>
          : <form className="gw-goal-form" aria-label={panel === 'edit' ? '目標を編集' : '目標を作成'} onSubmit={event => {
            event.preventDefault();
            const name = title.trim();
            if (!name) return;
            if (panel === 'edit') {
              onEdit(name, color);
              closePanel();
            } else {
              onCreate(name, color);
              setPanel(null);
            }
          }}>
            <label htmlFor={panelId + '-name'}>{panel === 'edit' ? '目標名' : '新しい目標名'}</label>
            <input type="text" id={panelId + '-name'} value={title} onChange={event => setTitle(event.target.value)} required />
            <fieldset className="gw-goal-palette">
              <legend>目標の色</legend>
              {goalColorOptions.map(option => <label key={option.id} title={option.label} data-color={option.id}>
                <input type="radio" className="gw-sr-only" name={panelId + '-color'} value={option.id}
                  checked={color === option.id} onChange={() => setColor(option.id)} />
                <span className="gw-color-swatch gw-goal-gradient" />
                <span className="gw-sr-only">{option.label}</span>
              </label>)}
            </fieldset>
            <div className="gw-goal-form-actions">
              <button type="button" onClick={closePanel}>キャンセル</button>
              <button type="submit" disabled={!title.trim()}>{panel === 'edit' ? '保存' : '作成'}</button>
            </div>
          </form>}
      </div>}
    </div>
    <span className="gw-current-goal" id={nameId}>{active.title}</span>
  </header>;
}
